import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "../../db/client";
import { appointments, doctors } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { dhakaToday } from "../../lib/time";

/**
 * Queue actions shared by the doctor and the doctor's assistant. Each takes an appointment the
 * caller is already allowed to act on and throws HttpError on a refused change.
 */
export type VisitRow = { id: string; doctorId: string; date: string };

function todayOnly(row: VisitRow, now: Date, message: string) {
  if (row.date !== dhakaToday(now)) throw new HttpError(409, "not_today", message);
}

/** Calls a waiting patient in: today only, one patient with the doctor at a time. */
export async function startVisit(db: Db, row: VisitRow, now: Date) {
  todayOnly(row, now, "Only today's patients can be called in");
  const started = await db.transaction(async (tx) => {
    // Lock the doctor's row so two quick clicks cannot start two visits.
    await tx.select({ id: doctors.id }).from(doctors).where(eq(doctors.id, row.doctorId)).for("update");
    const [busy] = await tx
      .select({ id: appointments.id, serialNo: appointments.serialNo })
      .from(appointments)
      .where(and(eq(appointments.doctorId, row.doctorId), eq(appointments.date, row.date), eq(appointments.status, "in_progress")));
    if (busy && busy.id !== row.id) {
      throw new HttpError(409, "visit_in_progress", `Serial ${busy.serialNo} is still with the doctor. Finish that visit first.`, {
        serialNo: busy.serialNo,
      });
    }
    return tx
      .update(appointments)
      .set({ status: "in_progress" })
      .where(and(eq(appointments.id, row.id), inArray(appointments.status, ["booked", "checked_in", "no_show", "in_progress"])))
      .returning({ id: appointments.id });
  });
  if (started.length === 0) throw new HttpError(409, "invalid_transition", "This patient cannot be called in");
}

/**
 * Skips a patient whose turn came but who is not there. They stop counting as "ahead" for the
 * others; if they arrive later they can still be called in (start allows no_show).
 */
export async function skipVisit(db: Db, row: VisitRow, now: Date) {
  todayOnly(row, now, "Only today's patients can be skipped");
  const updated = await db
    .update(appointments)
    .set({ status: "no_show" })
    .where(and(eq(appointments.id, row.id), inArray(appointments.status, ["booked", "checked_in", "in_progress"])))
    .returning({ id: appointments.id });
  if (updated.length === 0) throw new HttpError(409, "invalid_transition", "This patient cannot be skipped");
}

/** Undo a call-in made by mistake: the patient goes back to waiting with the same serial. */
export async function returnVisit(db: Db, row: VisitRow) {
  const updated = await db
    .update(appointments)
    .set({ status: "booked" })
    .where(and(eq(appointments.id, row.id), eq(appointments.status, "in_progress")))
    .returning({ id: appointments.id });
  if (updated.length === 0) throw new HttpError(409, "invalid_transition", "This patient is not with the doctor right now");
}

/** Marks the patient as arrived. Today only; also allowed for a skipped patient who turns up late. */
export async function checkInVisit(db: Db, row: VisitRow, now: Date) {
  todayOnly(row, now, "Only today's patients can be checked in");
  const updated = await db
    .update(appointments)
    .set({ status: "checked_in", checkedInAt: now })
    .where(and(eq(appointments.id, row.id), inArray(appointments.status, ["booked", "no_show"])))
    .returning({ id: appointments.id });
  if (updated.length === 0) throw new HttpError(409, "invalid_transition", "This patient cannot be checked in");
}

/** Undo a check-in made by mistake: back to booked. */
export async function undoCheckInVisit(db: Db, row: VisitRow) {
  const updated = await db
    .update(appointments)
    .set({ status: "booked", checkedInAt: null })
    .where(and(eq(appointments.id, row.id), eq(appointments.status, "checked_in")))
    .returning({ id: appointments.id });
  if (updated.length === 0) throw new HttpError(409, "invalid_transition", "This patient is not checked in");
}
