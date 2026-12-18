// Writes legacy MongoDB data into the new Postgres schema inside ONE transaction.
// A dry run executes the real inserts and then rolls the transaction back.
import { dhakaToday } from "../src/lib/time";
import type { Db } from "../src/db/client";
import { appointments, doctors, doctorSchedules, labOrders, medicalRecords, patients, siteReviews, users } from "../src/db/schema";
import {
  appointmentDateOf,
  legacyNote,
  normEmail,
  str,
  toAppointmentStatus,
  toApptType,
  toDate,
  toDoctorRow,
  toInt,
  toLabTests,
  type LegacyData,
  type LegacyDoc,
} from "./mongo-transform";

export type MigrationSummary = {
  dryRun: boolean;
  counts: {
    users: number;
    patients: number;
    doctors: number;
    schedules: number;
    appointments: number;
    labOrders: number;
    records: number;
    reviews: number;
  };
  /** Extra counters worth eyeballing in a dry run. */
  stats: {
    appointmentsNoShow: number;
    /** appointmentDate values that are not exactly midnight UTC (timezone surprises). */
    appointmentsNonMidnightUtcDate: number;
    /** Appointments / lab orders skipped because the email belongs to a doctor account. */
    skippedDoctorAsPatient: number;
    labOrdersPending: number;
    labOrdersCompleted: number;
    labOrdersCancelled: number;
  };
  /** Accounts / rows left out on purpose (e.g. no Firebase account). */
  skipped: string[];
  problems: string[];
};

export type ResolveUid = (email: string) => Promise<string | null>;

class DryRunRollback extends Error {}

const CHUNK = 500;
function chunks<T>(rows: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += CHUNK) out.push(rows.slice(i, i + CHUNK));
  return out;
}

export async function importLegacy(
  db: Db,
  data: LegacyData,
  resolveUid: ResolveUid,
  opts: { dryRun: boolean; today: string },
): Promise<MigrationSummary> {
  const summary: MigrationSummary = {
    dryRun: opts.dryRun,
    counts: { users: 0, patients: 0, doctors: 0, schedules: 0, appointments: 0, labOrders: 0, records: 0, reviews: 0 },
    stats: {
      appointmentsNoShow: 0,
      appointmentsNonMidnightUtcDate: 0,
      skippedDoctorAsPatient: 0,
      labOrdersPending: 0,
      labOrdersCompleted: 0,
      labOrdersCancelled: 0,
    },
    skipped: [],
    problems: [],
  };
  const { counts, stats, skipped, problems } = summary;

  // Resolve every Firebase uid BEFORE the transaction opens: no network calls inside it.
  const emailSet = new Set<string>();
  for (const d of [...data.doctors, ...data.users]) {
    const e = normEmail(d.email);
    if (e) emailSet.add(e);
  }
  const uidByEmail = new Map<string, string | null>();
  for (const email of emailSet) uidByEmail.set(email, await resolveUid(email));

  try {
    await db.transaction(async (tx) => {
      // ---- accounts: doctors win over users with the same email ----
      type DoctorEntry = ReturnType<typeof toDoctorRow>;
      const doctorByEmail = new Map<string, DoctorEntry>();
      for (const doc of data.doctors) {
        const entry = toDoctorRow(doc);
        problems.push(...entry.problems);
        const email = entry.doctor.email;
        if (!email) {
          skipped.push(`doctor ${str(doc._id)}: no email`);
        } else if (doctorByEmail.has(email)) {
          problems.push(`doctor ${email}: duplicate doctor document ignored`);
        } else {
          doctorByEmail.set(email, entry);
        }
      }
      const userByEmail = new Map<string, LegacyDoc>();
      for (const doc of data.users) {
        const email = normEmail(doc.email);
        if (!email) {
          skipped.push(`user ${str(doc._id)}: no email`);
        } else if (userByEmail.has(email)) {
          problems.push(`user ${email}: duplicate user document ignored`);
        } else {
          userByEmail.set(email, doc);
        }
      }
      for (const email of userByEmail.keys()) {
        if (doctorByEmail.has(email)) problems.push(`${email} exists in both users and doctors; imported as a doctor only`);
      }

      const allEmails = [...new Set([...doctorByEmail.keys(), ...userByEmail.keys()])];
      type Account = { email: string; uid: string; role: "doctor" | "patient"; name: string; phone: string | null; photoUrl: string | null };
      const accounts: Account[] = [];
      const usedUids = new Map<string, string>();
      for (const email of allEmails) {
        const d = doctorByEmail.get(email);
        const u = userByEmail.get(email);
        const kind = d ? "doctor" : "user";
        const uid = uidByEmail.get(email) ?? null;
        if (!uid) {
          skipped.push(`${email} (${kind}): no Firebase account found`);
          continue;
        }
        const other = usedUids.get(uid);
        if (other) {
          skipped.push(`${email} (${kind}): resolves to the same Firebase uid as ${other}`);
          continue;
        }
        usedUids.set(uid, email);
        accounts.push({
          email,
          uid,
          role: d ? "doctor" : "patient",
          name: (d?.doctor.name ?? "") || str(u?.name) || str(u?.displayName) || email,
          phone: d?.doctor.phone ?? (str(u?.phone) || null),
          photoUrl: d?.doctor.photoUrl ?? (str(u?.photoURL) || null),
        });
      }

      // ---- users ----
      const userId = new Map<string, string>(); // email -> users.id
      for (const part of chunks(accounts)) {
        const rows = await tx
          .insert(users)
          .values(part.map((a) => ({ firebaseUid: a.uid, email: a.email, role: a.role, name: a.name, phone: a.phone, photoUrl: a.photoUrl })))
          .returning({ id: users.id, email: users.email });
        for (const r of rows) userId.set(r.email, r.id);
      }
      counts.users = userId.size;

      // ---- patients (self profile) ----
      const patientId = new Map<string, string>(); // email -> patients.id
      const patientAccounts = accounts.filter((a) => a.role === "patient");
      for (const part of chunks(patientAccounts)) {
        const rows = await tx
          .insert(patients)
          .values(part.map((a) => ({ accountUserId: userId.get(a.email)!, relation: "self" as const, fullName: a.name, phone: a.phone })))
          .returning({ id: patients.id, accountUserId: patients.accountUserId });
        const byUser = new Map(rows.map((r) => [r.accountUserId, r.id]));
        for (const a of part) patientId.set(a.email, byUser.get(userId.get(a.email)!)!);
      }
      counts.patients = patientId.size;

      // ---- doctors + schedules ----
      const doctorByLegacyId = new Map<string, string>(); // legacy _id -> doctors.id
      const doctorByAccountEmail = new Map<string, string>(); // email -> doctors.id
      for (const a of accounts.filter((x) => x.role === "doctor")) {
        const entry = doctorByEmail.get(a.email)!;
        const d = entry.doctor;
        const [row] = await tx
          .insert(doctors)
          .values({
            userId: userId.get(a.email)!,
            specialty: d.specialty,
            experienceYears: d.experienceYears,
            consultationFee: d.consultationFee,
            bio: d.bio,
            status: "pending",
          })
          .returning({ id: doctors.id });
        if (d.legacyId) doctorByLegacyId.set(d.legacyId, row.id);
        doctorByAccountEmail.set(a.email, row.id);
        counts.doctors++;
        if (entry.schedules.length) {
          await tx.insert(doctorSchedules).values(entry.schedules.map((s) => ({ ...s, doctorId: row.id })));
          counts.schedules += entry.schedules.length;
        }
      }

      // ---- appointments ----
      type Cand = { idx: number; doc: LegacyDoc; patientId: string; patientUserId: string; doctorId: string; date: string; bookedAt: Date };
      const cands: Cand[] = [];
      data.appointments.forEach((doc, idx) => {
        const tag = `appointment ${str(doc._id) || `#${idx}`}`;
        const pEmail = normEmail(doc.patientEmail);
        const pid = patientId.get(pEmail);
        if (!pid) {
          if (doctorByEmail.has(pEmail)) stats.skippedDoctorAsPatient++;
          else problems.push(`${tag}: patient ${pEmail || "(none)"} was not imported; appointment skipped`);
          return;
        }
        const did = doctorByLegacyId.get(str(doc.doctorId)) ?? doctorByAccountEmail.get(normEmail(doc.doctorEmail));
        if (!did) {
          problems.push(`${tag}: doctor ${str(doc.doctorId) || normEmail(doc.doctorEmail) || "(none)"} was not imported; appointment skipped`);
          return;
        }
        const date = appointmentDateOf(doc);
        if (!date) {
          problems.push(`${tag}: appointmentDate "${str(doc.appointmentDate)}" is not a date; appointment skipped`);
          return;
        }
        const rawDate = toDate(doc.appointmentDate)!;
        if (rawDate.getTime() % 86_400_000 !== 0) stats.appointmentsNonMidnightUtcDate++;
        const bookedAt = toDate(doc.bookedAt) ?? toDate(doc.createdAt) ?? new Date(`${date}T00:00:00Z`);
        cands.push({ idx, doc, patientId: pid, patientUserId: userId.get(pEmail)!, doctorId: did, date, bookedAt });
      });
      cands.sort((a, b) => a.bookedAt.getTime() - b.bookedAt.getTime() || a.idx - b.idx);

      // The DB allows one non-cancelled row per patient/doctor/date: keep the visited one if any, else the earliest.
      const label = (c: Cand) => str(c.doc._id) || `#${c.idx}`;
      const groups = new Map<string, Cand[]>();
      for (const c of cands) {
        const key = `${c.patientId}|${c.doctorId}|${c.date}`;
        groups.set(key, [...(groups.get(key) ?? []), c]);
      }
      const kept: Cand[] = [];
      for (const group of groups.values()) {
        const keeper = group.find((c) => c.doc.visited === true) ?? group[0];
        kept.push(keeper);
        for (const c of group) {
          if (c !== keeper) {
            problems.push(`appointment ${label(c)}: duplicate booking of the same doctor on ${c.date}; skipped (kept ${label(keeper)})`);
          }
        }
      }
      kept.sort((a, b) => a.bookedAt.getTime() - b.bookedAt.getTime() || a.idx - b.idx);

      const serials = new Map<string, number>();
      const apptRows: (typeof appointments.$inferInsert)[] = [];
      for (const c of kept) {
        const sKey = `${c.doctorId}|${c.date}`;
        const serialNo = (serials.get(sKey) ?? 0) + 1;
        serials.set(sKey, serialNo);

        let fee = toInt(c.doc.fee);
        if (fee === null) {
          problems.push(`appointment ${label(c)}: fee "${str(c.doc.fee)}" is not a number; set to 0`);
          fee = 0;
        }
        const status = toAppointmentStatus(c.doc, opts.today);
        if (status === "no_show") stats.appointmentsNoShow++;
        apptRows.push({
          patientId: c.patientId,
          doctorId: c.doctorId,
          bookedByUserId: c.patientUserId,
          date: c.date,
          serialNo,
          type: toApptType(c.doc),
          fee,
          notes: legacyNote(c.doc),
          status,
          completedAt: status === "completed" ? (toDate(c.doc.visitedAt) ?? c.bookedAt) : null,
          createdAt: c.bookedAt,
        });
      }
      for (const part of chunks(apptRows)) await tx.insert(appointments).values(part);
      counts.appointments = apptRows.length;

      // ---- lab orders: every legacy booking; completed + legacy record when a report exists ----
      for (const [idx, doc] of data.tests.entries()) {
        const tag = `lab booking ${str(doc._id) || `#${idx}`}`;
        const url = str(doc.reportPdf);
        const email = normEmail(doc.email);
        const pid = patientId.get(email);
        if (!pid) {
          if (doctorByEmail.has(email)) stats.skippedDoctorAsPatient++;
          else problems.push(`${tag}: patient ${email || "(none)"} was not imported; lab order skipped`);
          continue;
        }
        const { tests, problems: testProblems } = toLabTests(doc);
        problems.push(...testProblems.map((p) => `${tag}: ${p}`));
        if (tests.length === 0) {
          problems.push(`${tag}: no tests listed; lab order skipped`);
          continue;
        }
        const bookedAt = toDate(doc.bookedAt) ?? new Date();
        const status = url ? "completed" : str(doc.status).toLowerCase() === "cancelled" ? "cancelled" : "pending";
        const completedAt = status === "completed" ? (toDate(doc.completedAt) ?? bookedAt) : null;
        const [order] = await tx
          .insert(labOrders)
          .values({ patientId: pid, tests, status, completedAt, createdAt: bookedAt })
          .returning({ id: labOrders.id });
        counts.labOrders++;
        if (status === "completed") stats.labOrdersCompleted++;
        else if (status === "cancelled") stats.labOrdersCancelled++;
        else stats.labOrdersPending++;
        if (status === "completed") {
          await tx.insert(medicalRecords).values({
            patientId: pid,
            category: "other",
            title: "Lab report (legacy)",
            testDate: dhakaToday(completedAt!),
            facility: "Legacy import",
            fileKey: `legacy:${url}`,
            mimeType: "application/pdf",
            sizeBytes: 0,
            source: "hospital",
            uploadedByUserId: userId.get(email)!,
            labOrderId: order.id,
            createdAt: completedAt!,
          });
          counts.records++;
        }
      }

      // ---- site reviews ----
      for (const [idx, doc] of data.reviews.entries()) {
        const tag = `review ${str(doc._id) || `#${idx}`}`;
        const email = normEmail(doc.email);
        const uid = userId.get(email);
        if (!uid) {
          problems.push(`${tag}: author ${email || "(none)"} was not imported; review skipped`);
          continue;
        }
        const text = str(doc.review) || str(doc.text);
        const rating = Math.round(Number(doc.rating));
        if (!text || !(rating >= 1 && rating <= 5)) {
          problems.push(`${tag}: missing text or rating outside 1-5; review skipped`);
          continue;
        }
        await tx.insert(siteReviews).values({ userId: uid, rating, text, createdAt: toDate(doc.createdAt) ?? new Date() });
        counts.reviews++;
      }

      if (opts.dryRun) throw new DryRunRollback();
    });
  } catch (err) {
    if (!(err instanceof DryRunRollback)) throw err;
  }
  return summary;
}
