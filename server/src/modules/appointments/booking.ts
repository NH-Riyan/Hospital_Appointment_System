import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../../db/client";
import { appointmentRecords, appointments, doctors, doctorSchedules, medicalRecords, patients, users } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { bookingWindow, estimatedTime, weekdayOf } from "../../lib/time";
import { isClosedForToday, isOpen } from "../doctors/availability";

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

      if (!bookingWindow(now).includes(input.date)) {
        throw new HttpError(422, "outside_window", "Date is outside the booking window");
      }
      const [schedule] = await tx
        .select()
        .from(doctorSchedules)
        .where(and(eq(doctorSchedules.doctorId, doctor.id), eq(doctorSchedules.weekday, weekdayOf(input.date))));
      if (!schedule) throw new HttpError(422, "not_working_day", "Doctor does not work on that day");
      if (isClosedForToday(input.date, schedule.endTime, now)) {
        throw new HttpError(422, "closed_for_today", "Today's session has ended");
      }

      const [{ active, maxSerial }] = await tx
        .select({
          active: sql<number>`count(*) filter (where ${appointments.status} <> 'cancelled')`.mapWith(Number),
          maxSerial: sql<number>`coalesce(max(${appointments.serialNo}), 0)`.mapWith(Number),
        })
        .from(appointments)
        .where(and(eq(appointments.doctorId, doctor.id), eq(appointments.date, input.date)));
      // isOpen is the shared "bookable" verdict; closed-for-today was already ruled out above.
      if (!isOpen({ capacity: schedule.maxPatients, booked: active, endTime: schedule.endTime, date: input.date, now })) {
        throw new HttpError(409, "doctor_full", "No serials remaining for that day");
      }

      const [patient] = await tx
        .select({ id: patients.id })
        .from(patients)
        .where(and(eq(patients.id, input.patientId), eq(patients.accountUserId, input.userId)));
      if (!patient) throw new HttpError(403, "forbidden", "That patient profile is not yours");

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
      if (recordIds.length) {
        await tx.insert(appointmentRecords).values(recordIds.map((recordId) => ({ appointmentId: appt.id, recordId })));
      }
      return {
        id: appt.id,
        serialNo,
        date: input.date,
        estimatedTime: estimatedTime(schedule.startTime.slice(0, 5), serialNo, schedule.avgMinutes),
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
