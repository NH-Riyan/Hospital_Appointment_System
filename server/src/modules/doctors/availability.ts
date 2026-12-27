import { and, count, eq, inArray, ne, sql } from "drizzle-orm";
import type { Db } from "../../db/client";
import { appointments, doctorLeaves, doctors } from "../../db/schema";
import { liveOfferCounts } from "../waitlist/service";
import { bookingWindow, dhakaNowTime, dhakaToday, estimatedTime } from "../../lib/time";
import { loadScheduleState, sessionOn } from "./schedules";

export type DayAvailability = {
  date: string;
  working: boolean;
  onLeave?: boolean;
  startTime?: string;
  endTime?: string;
  capacity: number;
  booked: number;
  remaining: number;
  open: boolean;
  full?: boolean;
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
 * A booked visit can be cancelled up to the start of its session: any later date, or
 * today while the Dhaka clock is before the session start ("HH:MM[:SS]"). Today with
 * no session on the schedule counts as cancellable.
 */
export function isCancellable(p: { status: string; date: string; startTime: string | null; now: Date }): boolean {
  if (p.status !== "booked") return false;
  const today = dhakaToday(p.now);
  if (p.date > today) return true;
  if (p.date < today) return false;
  return p.startTime === null || dhakaNowTime(p.now) < p.startTime.slice(0, 5);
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
/**
 * Taken seats per "doctorId|date": bookings that are not cancelled, plus seats held by a
 * live waitlist offer when `now` is given.
 */
export async function bookedCounts(db: Db, doctorIds: string[], dates: string[], now?: Date) {
  const map = new Map<string, number>();
  if (!doctorIds.length || !dates.length) return map;
  if (now) {
    for (const [k, n] of await liveOfferCounts(db, doctorIds, dates, now)) map.set(k, n);
  }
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
  for (const r of rows) map.set(`${r.doctorId}|${r.date}`, (map.get(`${r.doctorId}|${r.date}`) ?? 0) + r.n);
  return map;
}

/** Days off per (doctor, date) for the given doctors and dates, as "doctorId|date" keys. */
export async function leaveKeys(db: Db, doctorIds: string[], dates: string[]) {
  const set = new Set<string>();
  if (!doctorIds.length || !dates.length) return set;
  const rows = await db
    .select({ doctorId: doctorLeaves.doctorId, date: doctorLeaves.date })
    .from(doctorLeaves)
    .where(and(inArray(doctorLeaves.doctorId, doctorIds), inArray(doctorLeaves.date, dates)));
  for (const r of rows) set.add(`${r.doctorId}|${r.date}`);
  return set;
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
  const [doc] = await db
    .select({ bookingDays: doctors.bookingDays, pendingChanges: doctors.pendingChanges })
    .from(doctors)
    .where(eq(doctors.id, doctorId));
  // While a profile change waits for admin review nobody can book, so no day is open.
  const underReview = doc?.pendingChanges != null;
  const window = bookingWindow(now, doc?.bookingDays);
  const scheduleState = await loadScheduleState(db, [doctorId]);
  const [counts, serials, leaves] = await Promise.all([
    bookedCounts(db, [doctorId], window, now),
    maxSerials(db, doctorId, window),
    leaveKeys(db, [doctorId], window),
  ]);

  return window.map((date) => {
    const s = sessionOn(scheduleState, doctorId, date);
    if (!s) return { date, working: false, capacity: 0, booked: 0, remaining: 0, open: false };
    if (leaves.has(`${doctorId}|${date}`)) {
      return { date, working: false, onLeave: true, capacity: 0, booked: 0, remaining: 0, open: false };
    }
    const booked = counts.get(`${doctorId}|${date}`) ?? 0;
    const nextSerial = (serials.get(date) ?? 0) + 1;
    const startTime = s.startTime.slice(0, 5);
    const endTime = s.endTime.slice(0, 5);
    // The next patient waits behind every non-cancelled booking, whatever their serials.
    const estMinutes = toMinutes(startTime) + booked * s.avgMinutes;
    return {
      date,
      working: true,
      startTime,
      endTime,
      capacity: s.maxPatients,
      booked,
      remaining: Math.max(s.maxPatients - booked, 0),
      open: !underReview && isOpen({ capacity: s.maxPatients, booked, endTime: s.endTime, date, now }),
      // Every seat is taken (or held by a waitlist offer) and the session has not ended: patients may join the waitlist.
      full: !underReview && booked >= s.maxPatients && !isClosedForToday(date, s.endTime, now),
      nextSerial,
      avgMinutes: s.avgMinutes,
      estimatedTime: estMinutes >= toMinutes(endTime) ? null : estimatedTime(startTime, booked, s.avgMinutes),
    };
  });
}
