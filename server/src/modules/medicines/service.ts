import { and, asc, desc, eq, ne } from "drizzle-orm";
import type { Db } from "../../db/client";
import { appointments, doctors, prescriptions, users } from "../../db/schema";
import { addDays } from "../../lib/time";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const toAscii = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

/** Same medicine across prescriptions: case, spacing and a trailing dot do not matter. */
export function medicineKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ").replace(/\.$/, "");
}

/**
 * Reads a prescription duration such as "7 days", "2 weeks", "1 month", "৭ দিন", "Continue".
 * Returns a number of days, "ongoing" for continue/চলবে, or null when it can't be read.
 */
export function durationDays(duration: string | null): number | "ongoing" | null {
  if (!duration) return null;
  const d = toAscii(duration).trim().toLowerCase();
  if (/(continue|ongoing|regular|life ?long|চলবে|চালিয়ে|নিয়মিত)/.test(d)) return "ongoing";
  const m = d.match(/(\d+(?:\.\d+)?)\s*(d|day|days|দিন|w|wk|week|weeks|সপ্তাহ|m|mo|month|months|মাস)(?![a-z])/);
  if (m) {
    const n = Number(m[1]);
    const unit = m[2];
    const mult = /^(w|wk|week|weeks|সপ্তাহ)$/.test(unit) ? 7 : /^(m|mo|month|months|মাস)$/.test(unit) ? 30 : 1;
    return Math.round(n * mult);
  }
  const bare = d.match(/^(\d+)$/);
  return bare ? Number(bare[1]) : null;
}

export type MedicineEntry = {
  appointmentId: string;
  date: string;
  doctor: { id: string; name: string };
  dose: string | null;
  frequency: string;
  duration: string | null;
  instructions: string | null;
};

export type MedicineSummary = {
  key: string;
  name: string;
  /** current: still within its duration (or "continue") on the latest prescription; past: ended; unknown: no readable duration. */
  status: "current" | "past" | "unknown";
  /** Last day of the latest course (null for ongoing or unknown). */
  endsOn: string | null;
  timesPrescribed: number;
  firstDate: string;
  lastDate: string;
  latest: MedicineEntry;
  /** Every time it was prescribed, newest first. */
  history: MedicineEntry[];
};

/** All medicines ever prescribed to one patient profile (non-cancelled visits), grouped by name. */
export async function medicineHistory(db: Db, patientId: string, today: string): Promise<MedicineSummary[]> {
  const rows = await db
    .select({
      appointmentId: appointments.id,
      date: appointments.date,
      doctorId: doctors.id,
      doctorName: users.name,
      medicines: prescriptions.medicines,
    })
    .from(prescriptions)
    .innerJoin(appointments, eq(appointments.id, prescriptions.appointmentId))
    .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
    .innerJoin(users, eq(users.id, doctors.userId))
    .where(and(eq(appointments.patientId, patientId), ne(appointments.status, "cancelled")))
    .orderBy(desc(appointments.date), desc(appointments.serialNo), asc(appointments.id));

  const groups = new Map<string, { name: string; history: MedicineEntry[] }>();
  for (const r of rows) {
    const seenInVisit = new Set<string>();
    for (const m of r.medicines ?? []) {
      const key = medicineKey(m.name);
      if (!key || seenInVisit.has(key)) continue;
      seenInVisit.add(key);
      const entry: MedicineEntry = {
        appointmentId: r.appointmentId,
        date: r.date,
        doctor: { id: r.doctorId, name: r.doctorName },
        dose: m.dose,
        frequency: m.frequency,
        duration: m.duration,
        instructions: m.instructions,
      };
      const g = groups.get(key);
      // Rows come newest first, so the first spelling seen is the latest one.
      if (g) g.history.push(entry);
      else groups.set(key, { name: m.name.trim(), history: [entry] });
    }
  }

  const out: MedicineSummary[] = [];
  for (const [key, g] of groups) {
    const latest = g.history[0];
    const days = durationDays(latest.duration);
    let status: MedicineSummary["status"] = "unknown";
    let endsOn: string | null = null;
    if (days === "ongoing") status = "current";
    else if (typeof days === "number" && days > 0) {
      endsOn = addDays(latest.date, days - 1);
      status = endsOn >= today ? "current" : "past";
    }
    out.push({
      key,
      name: g.name,
      status,
      endsOn,
      timesPrescribed: g.history.length,
      firstDate: g.history[g.history.length - 1].date,
      lastDate: latest.date,
      latest,
      history: g.history,
    });
  }
  const rank = { current: 0, unknown: 1, past: 2 } as const;
  out.sort((a, b) => rank[a.status] - rank[b.status] || b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name));
  return out;
}
