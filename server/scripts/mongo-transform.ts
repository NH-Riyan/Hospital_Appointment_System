// Pure transforms from legacy MongoDB documents to the new schema's shapes.
// No database, no network, no clock reads: everything here is unit-tested.
import { LAB_TESTS } from "../src/modules/lab-orders/catalog";
import { dhakaToday } from "../src/lib/time";

/** A raw legacy document. `_id` values are pre-converted to strings by the reader. */
export type LegacyDoc = { [key: string]: unknown };

export type LegacyData = {
  users: LegacyDoc[];
  doctors: LegacyDoc[];
  appointments: LegacyDoc[];
  reviews: LegacyDoc[];
  tests: LegacyDoc[];
};

export type ApptStatus = "booked" | "completed" | "no_show";
export type ApptType = "consultation" | "report_review";

export type ScheduleRow = { weekday: number; startTime: string; endTime: string; maxPatients: number; avgMinutes: number };

export type DoctorRow = {
  legacyId: string;
  email: string;
  name: string;
  phone: string | null;
  photoUrl: string | null;
  specialty: string | null;
  experienceYears: number | null;
  consultationFee: number | null;
  bio: string | null;
  status: "pending";
};

/** Trimmed string for strings/numbers; "" for anything else. */
export function str(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return "";
}

export function normEmail(v: unknown): string {
  return str(v).toLowerCase();
}

/** parseInt that returns null for empty / non-numeric / negative input. */
export function toInt(v: unknown): number | null {
  const s = str(v);
  if (!s) return null;
  const n = parseInt(s, 10);
  return Number.isNaN(n) || n < 0 ? null : n;
}

export function toDate(v: unknown): Date | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === "string" || typeof v === "number") {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function dayIndex(token: string): number {
  return DAYS.indexOf(token.slice(0, 3));
}

/** "sat-thu" -> [6,0,1,2,3,4]; "sun,tue" -> [0,2]; anything unparseable -> []. */
export function parseWorkingDays(s: string): number[] {
  const text = (s ?? "")
    .toLowerCase()
    .replace(/\s+to\s+/g, "-")
    .replace(/\s*[-–—]\s*/g, "-")
    .trim();
  if (!text) return [];
  const parts = text.split(/[,&/\s]+|\band\b/).filter(Boolean);
  const out: number[] = [];
  for (const part of parts) {
    if (part.includes("-")) {
      const [a, b, ...rest] = part.split("-");
      const from = dayIndex(a);
      const to = dayIndex(b ?? "");
      if (rest.length || from < 0 || to < 0) return [];
      for (let d = from; ; d = (d + 1) % 7) {
        out.push(d);
        if (d === to) break;
      }
    } else {
      const d = dayIndex(part);
      if (d < 0) return [];
      out.push(d);
    }
  }
  return [...new Set(out)];
}

type Clock = { h: number; m: number; mer: string | null };

function parseClock(raw: string): Clock | null {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/.exec(raw.trim().toLowerCase());
  if (!m) return null;
  return { h: Number(m[1]), m: m[2] ? Number(m[2]) : 0, mer: m[3] ?? null };
}

function to24(c: Clock, mer: string | null): string | null {
  let h = c.h;
  if (c.m > 59) return null;
  if (mer) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (mer === "pm" ? 12 : 0);
  } else if (h > 23) {
    return null;
  }
  return `${String(h).padStart(2, "0")}:${String(c.m).padStart(2, "0")}`;
}

/** "5pm - 9pm" -> {start:"17:00", end:"21:00"}; unparseable -> null. */
export function parseVisitingHours(s: string): { start: string; end: string } | null {
  const parts = (s ?? "")
    .toLowerCase()
    .split(/\s*(?:-|–|—|\bto\b)\s*/)
    .filter((p) => p.length > 0);
  if (parts.length !== 2) return null;
  const a = parseClock(parts[0]);
  const b = parseClock(parts[1]);
  if (!a || !b) return null;
  const start = to24(a, a.mer ?? b.mer);
  const end = to24(b, b.mer);
  return start && end ? { start, end } : null;
}

export function toDoctorRow(doc: LegacyDoc): { doctor: DoctorRow; schedules: ScheduleRow[]; problems: string[] } {
  const problems: string[] = [];
  const email = normEmail(doc.email);
  const name = str(doc.name) || str(doc.fullName) || str(doc.displayName) || email;
  const label = `doctor ${email || str(doc._id)}`;

  const feeRaw = str(doc.fee);
  const fee = toInt(doc.fee);
  if (feeRaw && fee === null) problems.push(`${label}: fee "${feeRaw}" is not a number; left empty`);
  const expRaw = str(doc.experience);
  const exp = toInt(doc.experience);
  if (expRaw && exp === null) problems.push(`${label}: experience "${expRaw}" is not a number; left empty`);

  const daysRaw = str(doc.workingDays);
  const hoursRaw = str(doc.visitingHours);
  const days = parseWorkingDays(daysRaw);
  const hours = parseVisitingHours(hoursRaw);
  let schedules: ScheduleRow[] = [];
  if (days.length === 0) problems.push(`${label}: workingDays "${daysRaw}" could not be parsed; no schedules created`);
  if (!hours) problems.push(`${label}: visitingHours "${hoursRaw}" could not be parsed; no schedules created`);
  if (hours && hours.end <= hours.start) {
    problems.push(`${label}: visitingHours "${hoursRaw}" ends before it starts; no schedules created`);
  } else if (days.length > 0 && hours) {
    schedules = days.map((weekday) => ({ weekday, startTime: hours.start, endTime: hours.end, maxPatients: 30, avgMinutes: 10 }));
  }

  return {
    doctor: {
      legacyId: str(doc._id),
      email,
      name,
      phone: str(doc.phone) || null,
      photoUrl: str(doc.photoURL) || null,
      specialty: str(doc.specialty) || null,
      experienceYears: exp,
      consultationFee: fee,
      bio: str(doc.bio) || null,
      status: "pending",
    },
    schedules,
    problems,
  };
}

/** The Dhaka calendar date of a legacy appointmentDate, or null if unusable. */
export function appointmentDateOf(doc: LegacyDoc): string | null {
  const d = toDate(doc.appointmentDate);
  return d ? dhakaToday(d) : null;
}

/** visited -> completed; past and not visited -> no_show; today or later -> booked. */
export function toAppointmentStatus(doc: LegacyDoc, today: string): ApptStatus {
  if (doc.visited === true) return "completed";
  const date = appointmentDateOf(doc);
  if (date && date < today) return "no_show";
  return "booked";
}

export function toApptType(doc: LegacyDoc): ApptType {
  return /report/i.test(str(doc.appointmentType)) ? "report_review" : "consultation";
}

/** Legacy note, with the old report link appended when there is one. */
export function legacyNote(doc: LegacyDoc): string | null {
  const note = str(doc.note);
  const link = str(doc.reportLink);
  const parts = [note, link ? `Legacy report link: ${link}` : ""].filter(Boolean);
  return parts.length ? parts.join("\n") : null;
}

function normName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Maps legacy booked test names onto catalog codes; unmatched names get code "legacy". */
export function toLabTests(doc: LegacyDoc): { tests: { code: string; name: string; price: number }[]; problems: string[] } {
  const problems: string[] = [];
  const list = Array.isArray(doc.tests) ? (doc.tests as LegacyDoc[]) : [];
  const tests = list.map((t) => {
    const name = str(t?.name);
    const key = normName(name);
    const keyNoParen = normName(name.replace(/\(.*?\)/g, ""));
    const hit = LAB_TESTS.find((c) => {
      const cn = normName(c.name);
      return cn === key || normName(c.code) === key || normName(c.name.replace(/\(.*?\)/g, "")) === keyNoParen;
    });
    let price = toInt(t?.price);
    if (price === null) {
      price = 0;
      problems.push(`lab test "${name}": price "${str(t?.price)}" is not a number; set to 0`);
    }
    if (!hit) problems.push(`lab test "${name}" is not in the catalog; imported with code "legacy"`);
    return { code: hit?.code ?? "legacy", name: hit?.name ?? name, price };
  });
  return { tests, problems };
}
