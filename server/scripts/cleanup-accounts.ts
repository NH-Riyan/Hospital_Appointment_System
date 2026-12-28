/**
 * Lists accounts and removes the ones you choose, with everything that belongs to them.
 * Nothing is deleted unless you pass both --delete and --yes.
 *
 *   npx tsx scripts/cleanup-accounts.ts                                  list every account (no changes)
 *   npx tsx scripts/cleanup-accounts.ts --delete a@x.com,b@y.com         show what would be deleted (no changes)
 *   npx tsx scripts/cleanup-accounts.ts --delete a@x.com,b@y.com --yes   delete it
 *
 * Deleting an account removes its patient and family profiles, their appointments, prescriptions,
 * lab orders, records and uploaded files; for a doctor, the doctor profile, schedule, documents and
 * every appointment with that doctor; its site reviews, notifications and audit log entries.
 * Admin accounts are never deleted. The Firebase login stays: delete it in the Firebase console.
 */
import { and, count, inArray, notInArray, or, sql } from "drizzle-orm";
import { requireConfig } from "../src/config";
import { createDb } from "../src/db/client";
import {
  appointments,
  auditLogs,
  doctorAssistants,
  doctorDocuments,
  doctors,
  labOrders,
  medicalRecords,
  patients,
  siteReviews,
  users,
  waitlistEntries,
} from "../src/db/schema";
import { cloudinaryStorage, type FileStorage } from "../src/storage/storage";

type Db = ReturnType<typeof createDb>["db"];

const NONE = "00000000-0000-0000-0000-000000000000";
/** inArray with an empty list is not valid SQL; this keeps every query well formed. */
const ids = (list: string[]) => (list.length ? list : [NONE]);

/** users.id spelled out with its table, so the subqueries below do not read it as their own id. */
const UID = sql.raw('"users"."id"');

export async function listAccounts(db: Db, { print = true } = {}) {
  const rows = await db
    .select({
      email: users.email,
      name: users.name,
      role: users.role,
      created: users.createdAt,
      profiles: sql<number>`(select count(*) from patients p where p.account_user_id = ${UID})::int`,
      appts: sql<number>`(select count(*) from appointments a join patients p on p.id = a.patient_id where p.account_user_id = ${UID})::int
        + (select count(*) from appointments a join doctors d on d.id = a.doctor_id where d.user_id = ${UID})::int`,
      labOrders: sql<number>`(select count(*) from lab_orders l join patients p on p.id = l.patient_id where p.account_user_id = ${UID})::int`,
      records: sql<number>`(select count(*) from medical_records r join patients p on p.id = r.patient_id where p.account_user_id = ${UID})::int`,
    })
    .from(users)
    .orderBy(users.role, users.createdAt);

  if (!print) return rows;
  console.table(
    rows.map((r) => ({
      email: r.email,
      name: r.name,
      role: r.role,
      created: r.created.toISOString().slice(0, 10),
      profiles: r.profiles,
      appointments: r.appts,
      "lab orders": r.labOrders,
      records: r.records,
    })),
  );
  console.log(`${rows.length} accounts. To preview a deletion: npx tsx scripts/cleanup-accounts.ts --delete email1,email2`);
  return rows;
}

export async function planDeletion(db: Db, emails: string[]) {
  const found = await db.select().from(users).where(inArray(users.email, emails));
  const missing = emails.filter((e) => !found.some((u) => u.email === e));
  const admins = found.filter((u) => u.role === "admin");
  const targets = found.filter((u) => u.role !== "admin");
  const userIds = targets.map((u) => u.id);
  const targetEmails = targets.map((u) => u.email);

  const patientIds = (await db.select({ id: patients.id }).from(patients).where(inArray(patients.accountUserId, ids(userIds)))).map((r) => r.id);
  const doctorIds = (await db.select({ id: doctors.id }).from(doctors).where(inArray(doctors.userId, ids(userIds)))).map((r) => r.id);

  const apptWhere = or(inArray(appointments.patientId, ids(patientIds)), inArray(appointments.doctorId, ids(doctorIds)));
  const [{ n: apptCount }] = await db.select({ n: count() }).from(appointments).where(apptWhere);
  const [{ n: labCount }] = await db.select({ n: count() }).from(labOrders).where(inArray(labOrders.patientId, ids(patientIds)));
  const recordFiles = await db.select({ key: medicalRecords.fileKey }).from(medicalRecords).where(inArray(medicalRecords.patientId, ids(patientIds)));
  const docFiles = await db.select({ key: doctorDocuments.fileKey }).from(doctorDocuments).where(inArray(doctorDocuments.doctorId, ids(doctorIds)));

  // Rows of other people that name these accounts in a required column: deleting would break them.
  const [{ n: bookedForOthers }] = await db
    .select({ n: count() })
    .from(appointments)
    .where(and(inArray(appointments.bookedByUserId, ids(userIds)), notInArray(appointments.patientId, ids(patientIds)), notInArray(appointments.doctorId, ids(doctorIds))));
  const [{ n: joinedForOthers }] = await db
    .select({ n: count() })
    .from(waitlistEntries)
    .where(and(inArray(waitlistEntries.joinedByUserId, ids(userIds)), notInArray(waitlistEntries.patientId, ids(patientIds)), notInArray(waitlistEntries.doctorId, ids(doctorIds))));
  const [{ n: uploadedForOthers }] = await db
    .select({ n: count() })
    .from(medicalRecords)
    .where(and(inArray(medicalRecords.uploadedByUserId, ids(userIds)), notInArray(medicalRecords.patientId, ids(patientIds))));

  return {
    targets,
    missing,
    admins,
    userIds,
    targetEmails,
    patientIds,
    doctorIds,
    apptCount,
    labCount,
    files: [...recordFiles, ...docFiles].map((f) => f.key),
    blockers: { bookedForOthers, joinedForOthers, uploadedForOthers },
  };
}

export async function deleteAccounts(db: Db, plan: Awaited<ReturnType<typeof planDeletion>>, storage: FileStorage) {
  const P = ids(plan.patientIds);
  const D = ids(plan.doctorIds);
  const U = ids(plan.userIds);
  await db.transaction(async (tx) => {
    await tx.update(appointments).set({ cancelledByUserId: null }).where(inArray(appointments.cancelledByUserId, U));
    await tx.update(labOrders).set({ paidBy: null }).where(inArray(labOrders.paidBy, U));
    await tx.update(medicalRecords).set({ relatedDoctorId: null }).where(inArray(medicalRecords.relatedDoctorId, D));
    await tx.delete(medicalRecords).where(inArray(medicalRecords.patientId, P));
    await tx.delete(labOrders).where(inArray(labOrders.patientId, P));
    await tx.delete(waitlistEntries).where(inArray(waitlistEntries.patientId, P));
    await tx.delete(appointments).where(or(inArray(appointments.patientId, P), inArray(appointments.doctorId, D)));
    await tx.delete(doctors).where(inArray(doctors.id, D));
    await tx.delete(patients).where(inArray(patients.id, P));
    await tx.delete(siteReviews).where(inArray(siteReviews.userId, U));
    await tx.delete(auditLogs).where(inArray(auditLogs.actorUserId, U));
    if (plan.targetEmails.length) await tx.delete(doctorAssistants).where(inArray(doctorAssistants.email, plan.targetEmails));
    await tx.delete(users).where(inArray(users.id, U));
  });

  let removed = 0;
  for (const key of plan.files) {
    try {
      await storage.remove(key);
      removed++;
    } catch (e) {
      console.error("could not remove file", key, e);
    }
  }
  console.log(`Deleted ${plan.targets.length} accounts and ${removed} of ${plan.files.length} files.`);
  console.log("Now delete the same emails in Firebase console → Authentication, so they cannot sign in again.");
}

async function main() {
  const i = process.argv.indexOf("--delete");
  const emails =
    i === -1
      ? []
      : (process.argv[i + 1] ?? "")
          .split(",")
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean);
  const confirmed = process.argv.includes("--yes");

  const { db, pool } = createDb(requireConfig("DATABASE_URL"));
  try {
    if (i === -1) {
      await listAccounts(db);
      return;
    }
    if (!emails.length) {
      console.error("usage: npx tsx scripts/cleanup-accounts.ts --delete email1,email2 [--yes]");
      process.exitCode = 1;
      return;
    }

    const plan = await planDeletion(db, emails);
    for (const e of plan.missing) console.log(`not found: ${e}`);
    for (const a of plan.admins) console.log(`skipped (admin accounts are never deleted): ${a.email}`);
    if (!plan.targets.length) return console.log("Nothing to delete.");

    console.log("\nWill delete:");
    for (const u of plan.targets) console.log(`  ${u.role.padEnd(9)} ${u.email}  (${u.name})`);
    console.log(`  ${plan.patientIds.length} patient and family profiles`);
    console.log(`  ${plan.doctorIds.length} doctor profiles`);
    console.log(`  ${plan.apptCount} appointments, with their prescriptions and reviews`);
    console.log(`  ${plan.labCount} lab orders`);
    console.log(`  ${plan.files.length} uploaded files`);
    console.log("  their site reviews, notifications and audit log entries");

    const b = plan.blockers;
    if (b.bookedForOthers || b.joinedForOthers || b.uploadedForOthers) {
      console.log("\nStopped: these accounts did work for patients who are staying:");
      if (b.bookedForOthers) console.log(`  booked ${b.bookedForOthers} appointments for other patients`);
      if (b.joinedForOthers) console.log(`  added ${b.joinedForOthers} waitlist entries for other patients`);
      if (b.uploadedForOthers) console.log(`  uploaded ${b.uploadedForOthers} records for other patients (lab staff reports)`);
      console.log("Leave these accounts in place, or delete those patients too.");
      process.exitCode = 1;
      return;
    }

    if (!confirmed) return console.log("\nNothing was changed. Add --yes to delete.");
    await deleteAccounts(db, plan, cloudinaryStorage());
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
