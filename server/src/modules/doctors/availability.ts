import { and, count, eq, inArray, ne, sql } from "drizzle-orm";
import type { Db } from "../../db/client";
import { appointments, doctorSchedules } from "../../db/schema";
import { bookingWindow, dhakaNowTime, dhakaToday, estimatedTime, weekdayOf } from "../../lib/time";

export type DayAvailability = {
  date: string;
  working: boolean;
  startTime?: string;
  endTime?: string;
  capacity: number;
  booked: number;
  remaining: number;
  open: boolean;
  nextSerial?: number;
  avgMinutes?: number;
  estimatedTime?: string | null;
};

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.slice(0, 5).split(":").map(Number);
  return h * 60 + m;
}

/** True when `date` is Dhaka today and the Dhaka clock has reached the schedule's end time ("HH:MM[:SS]"). */
export function isClosedForToday(date: string, endTime: string, now: Date): boolean {
  return date === dhakaToday(now) && dhakaNowTime(now) >= endTime.slice(0, 5);
}

/**
 * The single definition of "bookable": the doctor works that day, serials remain,
 * and (for today) the Dhaka clock has not reached the end time. endTime is "HH:MM[:SS]".
 */
export function isOpen(p: {
  capacity: number;
  booked: number;
  endTime: string;
  date: string;
  now: Date;
}): boolean {
  if (p.booked >= p.capacity) return false;
  return !isClosedForToday(p.date, p.endTime, p.now);
}

/** Non-cancelled booking counts per (doctor, date) for the given doctors and dates. */
export async function bookedCounts(db: Db, doctorIds: string[], dates: string[]) {
  const map = new Map<string, number>();
  if (!doctorIds.length || !dates.length) return map;
  const rows = await db
    .select({ doctorId: appointments.doctorId, date: appointments.date, n: count() })
    .from(appointments)
    .where(
      and(
        inArray(appointments.doctorId, doctorIds),
        inArray(appointments.date, dates),
        ne(appointments.status, "cancelled"),
      ),
    )
    .groupBy(appointments.doctorId, appointments.date);
  for (const r of rows) map.set(`${r.doctorId}|${r.date}`, r.n);
  return map;
}

/** Highest serial number assigned (including cancelled) per date for a doctor. */
async function maxSerials(db: Db, doctorId: string, dates: string[]) {
  const map = new Map<string, number>();
  if (!dates.length) return map;
  const rows = await db
    .select({
      date: appointments.date,
      maxSerial: sql<number>`coalesce(max(${appointments.serialNo}), 0)`.mapWith(Number),
    })
    .from(appointments)
    .where(and(eq(appointments.doctorId, doctorId), inArray(appointments.date, dates)))
    .groupBy(appointments.date);
  for (const r of rows) map.set(r.date, r.maxSerial);
  return map;
}

export async function getAvailability(db: Db, doctorId: string, now: Date): Promise<DayAvailability[]> {
  const window = bookingWindow(now);
  const schedules = await db.select().from(doctorSchedules).where(eq(doctorSchedules.doctorId, doctorId));
  const byWeekday = new Map(schedules.map((s) => [s.weekday, s]));
  const [counts, serials] = await Promise.all([
    bookedCounts(db, [doctorId], window),
    maxSerials(db, doctorId, window),
  ]);

  return window.map((date) => {
    const s = byWeekday.get(weekdayOf(date));
    if (!s) return { date, working: false, capacity: 0, booked: 0, remaining: 0, open: false };
    const booked = counts.get(`${doctorId}|${date}`) ?? 0;
    const nextSerial = (serials.get(date) ?? 0) + 1;
    const startTime = s.startTime.slice(0, 5);
    const endTime = s.endTime.slice(0, 5);
    const estMinutes = toMinutes(startTime) + (nextSerial - 1) * s.avgMinutes;
    return {
      date,
      working: true,
      startTime,
      endTime,
      capacity: s.maxPatients,
      booked,
      remaining: Math.max(s.maxPatients - booked, 0),
      open: isOpen({ capacity: s.maxPatients, booked, endTime: s.endTime, date, now }),
      nextSerial,
      avgMinutes: s.avgMinutes,
      estimatedTime: estMinutes >= toMinutes(endTime) ? null : estimatedTime(startTime, nextSerial, s.avgMinutes),
    };
  });
}
