import { and, eq, inArray, lte } from "drizzle-orm";
import type { Db } from "../../db/client";
import { doctorScheduleChanges, doctorSchedules, type ScheduleSpec } from "../../db/schema";
import { weekdayOf } from "../../lib/time";

/** Anything that can run a select: the db itself or a transaction. */
type Reader = Pick<Db, "select">;

export type DaySchedule = ScheduleSpec & { doctorId: string };

const spec = (s: ScheduleSpec): ScheduleSpec => ({
  weekday: s.weekday,
  startTime: s.startTime.slice(0, 5),
  endTime: s.endTime.slice(0, 5),
  maxPatients: s.maxPatients,
  avgMinutes: s.avgMinutes,
});

/** True when two session definitions (or two missing sessions) are the same for patients. */
export function sameSession(a: ScheduleSpec | undefined, b: ScheduleSpec | undefined): boolean {
  if (!a || !b) return !a && !b;
  const x = spec(a);
  const y = spec(b);
  return (
    x.startTime === y.startTime && x.endTime === y.endTime && x.maxPatients === y.maxPatients && x.avgMinutes === y.avgMinutes
  );
}

/**
 * Makes every schedule change whose effective date has arrived the current weekly schedule.
 * Safe under concurrency: only the request that deletes the change row applies it.
 */
export async function promoteDueScheduleChanges(db: Db, today: string, doctorId?: string): Promise<void> {
  const due = await db
    .select({ doctorId: doctorScheduleChanges.doctorId })
    .from(doctorScheduleChanges)
    .where(
      and(lte(doctorScheduleChanges.effectiveFrom, today), doctorId ? eq(doctorScheduleChanges.doctorId, doctorId) : undefined),
    );
  for (const { doctorId: id } of due) {
    await db.transaction(async (tx) => {
      const [change] = await tx
        .delete(doctorScheduleChanges)
        .where(and(eq(doctorScheduleChanges.doctorId, id), lte(doctorScheduleChanges.effectiveFrom, today)))
        .returning();
      if (!change) return;
      await tx.delete(doctorSchedules).where(eq(doctorSchedules.doctorId, id));
      if (change.schedules.length) {
        await tx.insert(doctorSchedules).values(change.schedules.map((s) => ({ ...spec(s), doctorId: id })));
      }
    });
  }
}

export type ScheduleState = {
  current: Map<string, Map<number, ScheduleSpec>>;
  upcoming: Map<string, { effectiveFrom: string; byWeekday: Map<number, ScheduleSpec>; schedules: ScheduleSpec[] }>;
};

/** Loads the current weekly schedules and any upcoming change for the given doctors. */
export async function loadScheduleState(db: Reader, doctorIds: string[]): Promise<ScheduleState> {
  const state: ScheduleState = { current: new Map(), upcoming: new Map() };
  if (!doctorIds.length) return state;
  const [rows, changes] = await Promise.all([
    db.select().from(doctorSchedules).where(inArray(doctorSchedules.doctorId, doctorIds)),
    db.select().from(doctorScheduleChanges).where(inArray(doctorScheduleChanges.doctorId, doctorIds)),
  ]);
  for (const r of rows) {
    const m = state.current.get(r.doctorId) ?? new Map<number, ScheduleSpec>();
    m.set(r.weekday, spec(r));
    state.current.set(r.doctorId, m);
  }
  for (const c of changes) {
    const schedules = c.schedules.map(spec).sort((a, b) => a.weekday - b.weekday);
    state.upcoming.set(c.doctorId, {
      effectiveFrom: c.effectiveFrom,
      schedules,
      byWeekday: new Map(schedules.map((s) => [s.weekday, s])),
    });
  }
  return state;
}

/** The session that applies to a doctor on a given date: the upcoming schedule from its start date, else the current one. */
export function sessionOn(state: ScheduleState, doctorId: string, date: string): ScheduleSpec | undefined {
  const up = state.upcoming.get(doctorId);
  const weekday = weekdayOf(date);
  if (up && date >= up.effectiveFrom) return up.byWeekday.get(weekday);
  return state.current.get(doctorId)?.get(weekday);
}

/** Convenience: the session for one doctor on one date. */
export async function sessionFor(db: Reader, doctorId: string, date: string): Promise<ScheduleSpec | undefined> {
  return sessionOn(await loadScheduleState(db, [doctorId]), doctorId, date);
}
