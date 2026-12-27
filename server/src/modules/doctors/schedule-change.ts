import { and, eq, gte, inArray } from "drizzle-orm";
import type { Db } from "../../db/client";
import { appointments, doctorScheduleChanges, doctorSchedules, type ScheduleSpec } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { addDays, weekdayOf } from "../../lib/time";
import { scheduleDto } from "../doctor-self/profile";
import { loadScheduleState, promoteDueScheduleChanges, sameSession, sessionOn } from "./schedules";

type DoctorRef = { id: string; bookingDays: number };

const sortSpecs = (list: ScheduleSpec[]) => [...list].sort((a, b) => a.weekday - b.weekday);

// Dates from today on that still have patients waiting (booked, checked in or being seen).
async function datesWithVisits(db: Db, doctorId: string, today: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ date: appointments.date })
    .from(appointments)
    .where(
      and(
        eq(appointments.doctorId, doctorId),
        inArray(appointments.status, ["booked", "checked_in", "in_progress"]),
        gte(appointments.date, today),
      ),
    );
  return rows.map((r) => r.date).sort();
}

/**
 * Works out how a new weekly schedule can take effect without cancelling a booked visit:
 * - "now" if no booked date's session changes;
 * - otherwise "later", from the first date after the booking window (or after the last
 *   affected booking, if later), so patients keep the session they booked.
 * Throws 409 schedule_change_pending when even that would move a booked visit.
 */
export async function planScheduleChange(db: Db, doctor: DoctorRef, body: ScheduleSpec[], today: string) {
  await promoteDueScheduleChanges(db, today, doctor.id);
  const state = await loadScheduleState(db, [doctor.id]);
  const current = state.current.get(doctor.id) ?? new Map<number, ScheduleSpec>();
  const next = new Map(body.map((s) => [s.weekday, s]));
  const visitDates = await datesWithVisits(db, doctor.id, today);
  const changedFor = (outcome: (date: string) => ScheduleSpec | undefined) =>
    visitDates.filter((d) => !sameSession(sessionOn(state, doctor.id, d), outcome(d)));

  const affected = changedFor((d) => next.get(weekdayOf(d)));
  if (affected.length === 0) return { kind: "now" as const, current };

  const afterWindow = addDays(today, doctor.bookingDays);
  const afterLastAffected = addDays(affected[affected.length - 1], 1);
  const effectiveFrom = afterLastAffected > afterWindow ? afterLastAffected : afterWindow;
  const stillChanged = changedFor((d) => (d >= effectiveFrom ? next : current).get(weekdayOf(d)));
  if (stillChanged.length) {
    const pendingFrom = state.upcoming.get(doctor.id)?.effectiveFrom ?? null;
    throw new HttpError(
      409,
      "schedule_change_pending",
      `Patients are booked under the schedule that starts on ${pendingFrom}. Keep it, or change it once it has started.`,
      { effectiveFrom: pendingFrom, dates: stillChanged },
    );
  }
  return { kind: "later" as const, current, effectiveFrom };
}

/** Saves a weekly schedule as planScheduleChange decides, and returns what the doctor now has. */
export async function applyScheduleChange(
  db: Db,
  doctor: DoctorRef,
  body: ScheduleSpec[],
  today: string,
  now: Date,
) {
  const plan = await planScheduleChange(db, doctor, body, today);
  if (plan.kind === "now") {
    const rows = await db.transaction(async (tx) => {
      await tx.delete(doctorScheduleChanges).where(eq(doctorScheduleChanges.doctorId, doctor.id));
      await tx.delete(doctorSchedules).where(eq(doctorSchedules.doctorId, doctor.id));
      if (body.length === 0) return [];
      return tx.insert(doctorSchedules).values(body.map((s) => ({ ...s, doctorId: doctor.id }))).returning();
    });
    return { schedules: sortSpecs(rows).map(scheduleDto), upcomingSchedule: null };
  }
  const { effectiveFrom, current } = plan;
  await db
    .insert(doctorScheduleChanges)
    .values({ doctorId: doctor.id, effectiveFrom, schedules: body })
    .onConflictDoUpdate({
      target: doctorScheduleChanges.doctorId,
      set: { effectiveFrom, schedules: body, createdAt: now },
    });
  return {
    schedules: sortSpecs([...current.values()]).map(scheduleDto),
    upcomingSchedule: { effectiveFrom, schedules: sortSpecs(body).map(scheduleDto) },
  };
}
