import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { Db } from "../../db/client";
import { appointments, doctors, notifications, patients, prescriptions, users } from "../../db/schema";
import { auditDoctorName } from "../../lib/audit";
import { addDays, dhakaToday } from "../../lib/time";
import { loadAppointments } from "../appointments/load";
import { visitDateLabel } from "./notify";
import { advanceForAccount } from "../waitlist/service";

/** A follow-up reminder goes out when the follow-up date is this many days away or closer. */
export const FOLLOW_UP_REMIND_DAYS = 3;
/** A visit booked more recently than this gets no reminder yet: the patient has just seen the details. */
export const FRESH_BOOKING_HOURS = 6;
/** "Your turn is near" goes out once this many patients or fewer are still waiting ahead in a running session. */
export const TURN_NEAR_AHEAD = 3;

/** "18:05" -> "6:05 PM" */
export function time12(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/**
 * Creates the reminders a patient account is due, once each (a unique ref key per reminder):
 * - visit_reminder for a booked visit today or tomorrow;
 * - follow_up_due when a prescription's follow-up date is near and no later visit with that doctor is booked;
 * - turn_near for a visit today once the doctor has started and TURN_NEAR_AHEAD or fewer patients are ahead.
 * Called when the account loads its notifications, so no scheduler is needed.
 */
export async function ensureReminders(db: Db, userId: string, now: Date): Promise<void> {
  // Expired waitlist offers move on when the people waiting look, so no scheduler is needed.
  await advanceForAccount(db, userId, now);
  const today = dhakaToday(now);
  const tomorrow = addDays(today, 1);
  const rows: (typeof notifications.$inferInsert)[] = [];

  const visits = await loadAppointments(
    db,
    and(
      eq(patients.accountUserId, userId),
      inArray(appointments.status, ["booked", "checked_in"]),
      inArray(appointments.date, [today, tomorrow]),
    ),
  );
  const freshSince = now.getTime() - FRESH_BOOKING_HOURS * 3600_000;
  for (const v of visits) {
    const q = v.queue;
    // Only once the doctor is seeing patients, so an early arrival list of two is not "near" at dawn.
    // Waiting ahead: not counting the patient who is with the doctor now.
    const waiting = q ? q.ahead - (q.nowServing !== null && q.nowServing < v.serialNo ? 1 : 0) : 0;
    if (v.date === today && q && (q.nowServing !== null || q.seen > 0) && waiting <= TURN_NEAR_AHEAD) {
      const doctor = auditDoctorName(v.doctor.name);
      const serving = q.nowServing !== null ? ` Now serving #${q.nowServing}.` : "";
      rows.push({
        userId,
        kind: "turn_near",
        refKey: `turn-near:${v.id}`,
        title: waiting === 0 ? `${v.patient.fullName} is next` : `${v.patient.fullName}'s turn is near`,
        body:
          waiting === 0
            ? `Serial #${v.serialNo} with ${doctor} is next.${serving} Please be at the chamber.`
            : `${waiting} ${waiting === 1 ? "patient is" : "patients are"} waiting ahead of serial #${v.serialNo} with ${doctor}.${serving}`,
        link: `/appointment-details/${v.id}`,
      });
    }
    if (new Date(v.createdAt).getTime() > freshSince) continue;
    const when = v.date === today ? "today" : "tomorrow";
    const around = v.estimatedTime ? `, around ${time12(v.estimatedTime)}` : "";
    rows.push({
      userId,
      kind: "visit_reminder",
      refKey: `visit:${v.id}`,
      title: `${v.patient.fullName}'s visit is ${when}`,
      body: `Serial #${v.serialNo} with ${auditDoctorName(v.doctor.name)}${around}.`,
      link: `/appointment-details/${v.id}`,
    });
  }

  const followUps = await db
    .select({
      appointmentId: appointments.id,
      doctorId: appointments.doctorId,
      followUpDate: prescriptions.followUpDate,
      patientName: patients.fullName,
      doctorName: users.name,
    })
    .from(prescriptions)
    .innerJoin(appointments, eq(appointments.id, prescriptions.appointmentId))
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
    .innerJoin(users, eq(users.id, doctors.userId))
    .where(
      and(
        eq(patients.accountUserId, userId),
        gte(prescriptions.followUpDate, today),
        lte(prescriptions.followUpDate, addDays(today, FOLLOW_UP_REMIND_DAYS)),
        // Already booked a later visit with the same doctor: no reminder needed.
        sql`not exists (select 1 from appointments as later where later.patient_id = ${appointments.patientId}
          and later.doctor_id = ${appointments.doctorId} and later.date > ${appointments.date}
          and later.status <> 'cancelled')`,
      ),
    );
  for (const f of followUps) {
    rows.push({
      userId,
      kind: "follow_up_due",
      refKey: `follow-up:${f.appointmentId}`,
      title: `Time to book ${f.patientName}'s follow-up`,
      body: `${auditDoctorName(f.doctorName)} asked to see you again on ${visitDateLabel(f.followUpDate!)}.`,
      link: `/makeappointment/${f.doctorId}?date=${f.followUpDate}`,
    });
  }

  if (rows.length > 0) await db.insert(notifications).values(rows).onConflictDoNothing();
}
