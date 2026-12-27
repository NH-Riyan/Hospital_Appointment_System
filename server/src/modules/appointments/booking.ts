import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import type { Db } from "../../db/client";
import { appointmentRecords, appointments, doctorLeaves, doctors, medicalRecords, patients, users } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { addDays, bookingWindow, estimatedTime } from "../../lib/time";
import { isClosedForToday, isOpen } from "../doctors/availability";
import { sessionFor } from "../doctors/schedules";
import { closeEntryOnBooking, liveOfferCounts, ownLiveOffer } from "../waitlist/service";

export type ApptType = (typeof appointments.$inferSelect)["type"];

export type BookingInput = {
  userId: string;
  patientId: string;
  doctorId: string;
  date: string;
  type: ApptType;
  notes?: string;
  recordIds: string[];
};

export type BookingResult = {
  id: string;
  serialNo: number;
  date: string;
  estimatedTime: string;
  fee: number;
  type: ApptType;
  doctorName: string;
};

/** A report review (lower fee) is for results of a consultation with the same doctor at most this many days earlier. */
export const REPORT_REVIEW_DAYS = 14;

type DbOrTx = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * The patient's latest completed consultation with this doctor before `beforeDate`
 * (a far date gives the latest one), with the last date a report review can be booked on.
 */
export async function reportReviewBasis(
  db: DbOrTx,
  patientId: string,
  doctorId: string,
  beforeDate = "9999-12-31",
): Promise<{ visit: { id: string; date: string } | null; validUntil: string | null }> {
  const [visit] = await db
    .select({ id: appointments.id, date: appointments.date })
    .from(appointments)
    .where(
      and(
        eq(appointments.patientId, patientId),
        eq(appointments.doctorId, doctorId),
        eq(appointments.type, "consultation"),
        eq(appointments.status, "completed"),
        lt(appointments.date, beforeDate),
      ),
    )
    .orderBy(desc(appointments.date))
    .limit(1);
  return visit ? { visit, validUntil: addDays(visit.date, REPORT_REVIEW_DAYS) } : { visit: null, validUntil: null };
}

const ACTIVE_UNIQUE = "appointments_active_patient_doctor_date";

function isAlreadyBooked(err: unknown): boolean {
  const e = err as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } } | null;
  const pg = e?.code === "23505" ? e : e?.cause?.code === "23505" ? e.cause : null;
  return pg?.constraint === ACTIVE_UNIQUE;
}

export async function bookAppointment(db: Db, input: BookingInput, now: Date): Promise<BookingResult> {
  if (!isUuid(input.doctorId)) throw new HttpError(404, "doctor_not_found", "Doctor not found");
  const recordIds = [...new Set(input.recordIds)];

  try {
    return await db.transaction(async (tx) => {
      // Serialises all bookings for this doctor.
      const [doctor] = await tx.select().from(doctors).where(eq(doctors.id, input.doctorId)).for("update");
      if (!doctor || doctor.status !== "approved") throw new HttpError(404, "doctor_not_found", "Doctor not found");
      const [doctorUser] = await tx
        .select({ name: users.name, isActive: users.isActive })
        .from(users)
        .where(eq(users.id, doctor.userId));
      if (!doctorUser?.isActive) throw new HttpError(404, "doctor_not_found", "Doctor not found");
      if (doctor.pendingChanges) {
        throw new HttpError(422, "doctor_under_review", "This doctor's profile changes are waiting for approval, so booking is paused");
      }

      if (!bookingWindow(now, doctor.bookingDays).includes(input.date)) {
        throw new HttpError(422, "outside_window", "Date is outside the booking window");
      }
      const schedule = await sessionFor(tx, doctor.id, input.date);
      if (!schedule) throw new HttpError(422, "not_working_day", "Doctor does not work on that day");
      const [leave] = await tx
        .select({ id: doctorLeaves.id })
        .from(doctorLeaves)
        .where(and(eq(doctorLeaves.doctorId, doctor.id), eq(doctorLeaves.date, input.date)));
      if (leave) throw new HttpError(422, "doctor_on_leave", "The doctor is not available on that day");
      if (isClosedForToday(input.date, schedule.endTime, now)) {
        throw new HttpError(422, "closed_for_today", "Today's session has ended");
      }

      const [patient] = await tx
        .select({ id: patients.id })
        .from(patients)
        .where(and(eq(patients.id, input.patientId), eq(patients.accountUserId, input.userId)));
      if (!patient) throw new HttpError(403, "forbidden", "That patient profile is not yours");

      if (input.type === "report_review") {
        const basis = await reportReviewBasis(tx, patient.id, doctor.id, input.date);
        if (!basis.validUntil || input.date > basis.validUntil) {
          throw new HttpError(
            422,
            "report_review_not_eligible",
            `A report review needs a completed consultation with this doctor in the ${REPORT_REVIEW_DAYS} days before`,
          );
        }
      }

      // Checked before capacity so a patient who already holds a serial hears
      // "already booked", not "doctor full".
      const [existing] = await tx
        .select({ id: appointments.id })
        .from(appointments)
        .where(
          and(
            eq(appointments.patientId, patient.id),
            eq(appointments.doctorId, doctor.id),
            eq(appointments.date, input.date),
            sql`${appointments.status} <> 'cancelled'`,
          ),
        );
      if (existing) {
        throw new HttpError(409, "already_booked", "You already have an appointment with this doctor on that date");
      }

      const [{ active, maxSerial }] = await tx
        .select({
          active: sql<number>`count(*) filter (where ${appointments.status} <> 'cancelled')`.mapWith(Number),
          maxSerial: sql<number>`coalesce(max(${appointments.serialNo}), 0)`.mapWith(Number),
        })
        .from(appointments)
        .where(and(eq(appointments.doctorId, doctor.id), eq(appointments.date, input.date)));
      // Seats held by live waitlist offers count as taken, except the one offered to this patient.
      const offers = (await liveOfferCounts(tx, [doctor.id], [input.date], now)).get(`${doctor.id}|${input.date}`) ?? 0;
      const ownOffer = await ownLiveOffer(tx, patient.id, doctor.id, input.date, now);
      const held = offers - (ownOffer ? 1 : 0);
      // isOpen is the shared "bookable" verdict; closed-for-today was already ruled out above.
      if (!isOpen({ capacity: schedule.maxPatients, booked: active + held, endTime: schedule.endTime, date: input.date, now })) {
        throw new HttpError(409, "doctor_full", "No serials remaining for that day");
      }

      if (recordIds.length) {
        const owned = await tx
          .select({ id: medicalRecords.id })
          .from(medicalRecords)
          .where(and(inArray(medicalRecords.id, recordIds), eq(medicalRecords.patientId, patient.id)));
        if (owned.length !== recordIds.length) {
          throw new HttpError(403, "record_not_owned", "One or more records do not belong to this patient");
        }
      }

      const serialNo = maxSerial + 1;
      const fee = input.type === "consultation" ? doctor.consultationFee : doctor.reportReviewFee;
      // A doctor without a fee for this visit type must not be booked for free.
      if (fee === null || fee === undefined) {
        throw new HttpError(409, "fee_not_set", "This doctor has not set a fee for this visit type yet");
      }
      const [appt] = await tx
        .insert(appointments)
        .values({
          patientId: patient.id,
          doctorId: doctor.id,
          bookedByUserId: input.userId,
          date: input.date,
          serialNo,
          type: input.type,
          fee,
          notes: input.notes ?? null,
        })
        .returning({ id: appointments.id });
      await closeEntryOnBooking(tx, { patientId: patient.id, doctorId: doctor.id, date: input.date, appointmentId: appt.id });
      if (recordIds.length) {
        await tx.insert(appointmentRecords).values(recordIds.map((recordId) => ({ appointmentId: appt.id, recordId })));
      }
      return {
        id: appt.id,
        serialNo,
        date: input.date,
        // Everyone already booked (not cancelled) is ahead of the new serial.
        estimatedTime: estimatedTime(schedule.startTime.slice(0, 5), active, schedule.avgMinutes),
        fee,
        type: input.type,
        doctorName: doctorUser.name,
      };
    });
  } catch (err) {
    if (isAlreadyBooked(err)) throw new HttpError(409, "already_booked", "You already have an appointment with this doctor on that date");
    throw err;
  }
}
