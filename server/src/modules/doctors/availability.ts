import { and, count, eq, inArray, ne } from "drizzle-orm";
import type { Db } from "../../db/client";
import { appointments, doctorSchedules } from "../../db/schema";
import { bookingWindow, dhakaNowTime, dhakaToday, weekdayOf } from "../../lib/time";

export type DayAvailability = {
  date: string;
  working: boolean;
  startTime?: string;
  endTime?: string;
  capacity: number;
  booked: number;
  remaining: number;
  open: boolean;
};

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

export async function getAvailability(db: Db, doctorId: string, now: Date): Promise<DayAvailability[]> {
  const window = bookingWindow(now);
  const schedules = await db.select().from(doctorSchedules).where(eq(doctorSchedules.doctorId, doctorId));
  const byWeekday = new Map(schedules.map((s) => [s.weekday, s]));
  const counts = await bookedCounts(db, [doctorId], window);

  return window.map((date) => {
    const s = byWeekday.get(weekdayOf(date));
    if (!s) return { date, working: false, capacity: 0, booked: 0, remaining: 0, open: false };
    const booked = counts.get(`${doctorId}|${date}`) ?? 0;
    return {
      date,
      working: true,
      startTime: s.startTime.slice(0, 5),
      endTime: s.endTime.slice(0, 5),
      capacity: s.maxPatients,
      booked,
      remaining: Math.max(s.maxPatients - booked, 0),
      open: isOpen({ capacity: s.maxPatients, booked, endTime: s.endTime, date, now }),
    };
  });
}
