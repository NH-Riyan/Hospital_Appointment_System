import { eq, inArray } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { deleteAccounts, listAccounts, planDeletion } from "../scripts/cleanup-accounts";
import { appointments, auditLogs, doctors, labOrders, medicalRecords, patients, siteReviews, users } from "../src/db/schema";
import { fakeStorage, getTestDb, makeAdmin, makeDoctor, makePatient, makeStaff, pastConsultation, resetDb } from "./helpers";

const db = getTestDb();

beforeEach(async () => {
  await resetDb(db);
});

async function record(patientId: string, uploadedByUserId: string, fileKey: string, labOrderId?: string) {
  await db.insert(medicalRecords).values({
    patientId,
    uploadedByUserId,
    category: "blood_test",
    title: "CBC",
    fileKey,
    mimeType: "application/pdf",
    sizeBytes: 10,
    source: labOrderId ? "hospital" : "patient",
    labOrderId,
  });
}

describe("cleanup-accounts script", () => {
  it("previews without changing anything, then deletes a patient account with family, visits, lab orders and files", async () => {
    const junk = await makePatient(db);
    const keep = await makePatient(db);
    const { doctor } = await makeDoctor(db);
    const [child] = await db
      .insert(patients)
      .values({ accountUserId: junk.user.id, relation: "child", fullName: "Kid" })
      .returning();
    const apptId = await pastConsultation(db, { patientId: child.id, doctorId: doctor.id, userId: junk.user.id });
    const keptAppt = await pastConsultation(db, { patientId: keep.patient.id, doctorId: doctor.id, userId: keep.user.id, serialNo: 2 });
    const [order] = await db
      .insert(labOrders)
      .values({ patientId: junk.patient.id, appointmentId: apptId, tests: [{ name: "CBC", price: 400 }] })
      .returning();
    await record(junk.patient.id, junk.user.id, "records/a.pdf", order.id);
    await record(keep.patient.id, keep.user.id, "records/keep.pdf");
    await db.insert(siteReviews).values({ userId: junk.user.id, rating: 5, text: "hi" });
    await db.insert(auditLogs).values({
      actorUserId: junk.user.id,
      actorEmail: junk.user.email,
      actorRole: "patient",
      action: "record.upload",
      targetType: "record",
      summary: "x",
    });

    const storage = fakeStorage();
    storage.files.set("records/a.pdf", Buffer.from("a"));
    storage.files.set("records/keep.pdf", Buffer.from("k"));

    const plan = await planDeletion(db, [junk.user.email]);
    expect(plan.patientIds).toHaveLength(2);
    expect(plan.apptCount).toBe(1);
    expect(plan.labCount).toBe(1);
    expect(plan.files).toEqual(["records/a.pdf"]);
    expect(await db.select().from(users).where(eq(users.id, junk.user.id))).toHaveLength(1);

    await deleteAccounts(db, plan, storage);

    expect(await db.select().from(users).where(eq(users.id, junk.user.id))).toHaveLength(0);
    expect(await db.select().from(patients).where(eq(patients.accountUserId, junk.user.id))).toHaveLength(0);
    expect(await db.select().from(appointments).where(eq(appointments.id, apptId))).toHaveLength(0);
    expect(await db.select().from(labOrders)).toHaveLength(0);
    expect(await db.select().from(siteReviews)).toHaveLength(0);
    expect(await db.select().from(auditLogs)).toHaveLength(0);
    expect([...storage.files.keys()]).toEqual(["records/keep.pdf"]);
    // The other patient and the doctor stay.
    expect(await db.select().from(appointments).where(eq(appointments.id, keptAppt))).toHaveLength(1);
    expect(await db.select().from(doctors).where(eq(doctors.id, doctor.id))).toHaveLength(1);
    expect(await db.select().from(medicalRecords)).toHaveLength(1);
  });

  it("deletes a doctor with every appointment booked with them and unlinks other patients' records", async () => {
    const { user, doctor } = await makeDoctor(db);
    const p = await makePatient(db);
    await pastConsultation(db, { patientId: p.patient.id, doctorId: doctor.id, userId: p.user.id });
    await db.insert(medicalRecords).values({
      patientId: p.patient.id,
      uploadedByUserId: p.user.id,
      relatedDoctorId: doctor.id,
      category: "other",
      title: "Note",
      fileKey: "records/n.pdf",
      mimeType: "application/pdf",
      sizeBytes: 1,
      source: "patient",
    });

    const plan = await planDeletion(db, [user.email]);
    await deleteAccounts(db, plan, fakeStorage());

    expect(await db.select().from(doctors)).toHaveLength(0);
    expect(await db.select().from(appointments)).toHaveLength(0);
    const [rec] = await db.select().from(medicalRecords);
    expect(rec.relatedDoctorId).toBeNull();
    expect(await db.select().from(users).where(eq(users.id, p.user.id))).toHaveLength(1);
  });

  it("lists accounts with their counts", async () => {
    const p = await makePatient(db);
    const { doctor } = await makeDoctor(db);
    await pastConsultation(db, { patientId: p.patient.id, doctorId: doctor.id, userId: p.user.id });
    const rows = await listAccounts(db, { print: false });
    const mine = rows.find((r) => r.email === p.user.email);
    expect(mine).toMatchObject({ role: "patient", profiles: 1, appts: 1 });
    expect(rows).toHaveLength(2);
  });

  it("never deletes an admin and reports unknown emails", async () => {
    const { user } = await makeAdmin(db);
    const plan = await planDeletion(db, [user.email, "nobody@test.local"]);
    expect(plan.targets).toHaveLength(0);
    expect(plan.admins.map((a) => a.email)).toEqual([user.email]);
    expect(plan.missing).toEqual(["nobody@test.local"]);
  });

  it("flags lab staff who uploaded reports for patients that are staying", async () => {
    const staff = await makeStaff(db);
    const p = await makePatient(db);
    await record(p.patient.id, staff.user.id, "records/r.pdf");

    const plan = await planDeletion(db, [staff.user.email]);
    expect(plan.blockers.uploadedForOthers).toBe(1);
    expect(await db.select().from(users).where(inArray(users.id, [staff.user.id]))).toHaveLength(1);
  });
});
