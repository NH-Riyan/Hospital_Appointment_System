// Dhaka (Asia/Dhaka, UTC+6, no DST) time helpers. Pure: no database, no clock reads.

const TZ = "Asia/Dhaka";
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const dhakaParts = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function partsOf(now: Date): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of dhakaParts.formatToParts(now)) out[p.type] = p.value;
  return out;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Today's calendar date in Dhaka, as "YYYY-MM-DD". */
export function dhakaToday(now: Date): string {
  const p = partsOf(now);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Current time in Dhaka, as "HH:MM" (24-hour). */
export function dhakaNowTime(now: Date): string {
  const p = partsOf(now);
  return `${p.hour}:${p.minute}`;
}

function toUtcMidnight(date: string): Date {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`invalid date string: ${date}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/** Adds n calendar days to a "YYYY-MM-DD" date (n may be negative). */
export function addDays(date: string, n: number): string {
  const d = toUtcMidnight(date);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Day of week for a "YYYY-MM-DD" date: 0 = Sunday ... 6 = Saturday. */
export function weekdayOf(date: string): number {
  return toUtcMidnight(date).getUTCDay();
}

/** Longest booking window a doctor can choose. */
export const MAX_BOOKING_DAYS = 7;

/** The bookable dates: Dhaka today through today + days - 1 (default and maximum 7). */
export function bookingWindow(now: Date, days: number = MAX_BOOKING_DAYS): string[] {
  const today = dhakaToday(now);
  return Array.from({ length: days }, (_, i) => addDays(today, i));
}

/**
 * Estimated consultation time for the patient with `before` non-cancelled bookings ahead of them
 * that day: start + before * avgMinutes, wrapping past midnight. Returns "HH:MM".
 * Serial numbers are never reused, so a cancelled serial must not push later patients back:
 * pass the count of earlier non-cancelled bookings, not the serial number.
 */
export function estimatedTime(startTime: string, before: number, avgMinutes: number): string {
  const [h, m] = startTime.split(":").map(Number);
  const total = (h * 60 + m + before * avgMinutes) % (24 * 60);
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** True only for a real calendar date in "YYYY-MM-DD" form (rejects e.g. 2026-02-30). */
export function isDateString(s: string): boolean {
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** Whole years between a YYYY-MM-DD birth date and a YYYY-MM-DD day. */
export function ageOn(dob: string, day: string): number {
  const [by, bm, bd] = dob.split("-").map(Number);
  const [y, m, d] = day.split("-").map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}
