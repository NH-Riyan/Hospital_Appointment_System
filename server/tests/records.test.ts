import request from "supertest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointmentRecords, appointments, medicalRecords, patients, users } from "../src/db/schema";
import { canReadRecord } from "../src/modules/records/access";
import type { ReqUser } from "../src/auth/middleware";
import { auth, fakeStorage, makeAdmin, makeDoctor, makePatient, resetDb, testDeps } from "./helpers";

const storage = fakeStorage();
const deps = testDeps({ storage });
const { db } = deps;
const app = createApp(deps);
const PDF = Buffer.from("%PDF-1.4 test");

beforeEach(async () => {
  await resetDb(db);
  storage.files.clear();
});

const asReq = (u: typeof users.$inferSelect): ReqUser => ({ id: u.id, role: u.role, email: u.email, name: u.name, isActive: u.isActive });

let serial = 0;
async function attach(recordId: string, patientId: string, doctorId: string, status: "booked" | "cancelled" = "booked") {
  const [owner] = await db.select().from(patients).where(eq(patients.id, patientId));
  const [a] = await db
    .insert(appointments)
    .values({
      patientId,
      doctorId,
      bookedByUserId: owner.accountUserId,
      date: "2026-12-19",
      serialNo: ++serial,
      type: "consultation",
      fee: 800,
      status,
    })
    .returning();
  await db.insert(appointmentRecords).values({ appointmentId: a.id, recordId });
  return a;
}

async function upload(uid: string, fields: Record<string, string> = {}) {
  let r = request(app)
    .post("/api/records")
    .set(auth(uid))
    .field("category", fields.category ?? "blood_test")
    .field("title", fields.title ?? "CBC report");
  for (const [k, v] of Object.entries(fields)) if (!["category", "title"].includes(k)) r = r.field(k, v);
  return r.attach("file", PDF, { filename: "a.pdf", contentType: "application/pdf" });
}

async function hospitalRecord(patientId: string, uploader: string) {
  const [r] = await db
    .insert(medicalRecords)
    .values({ patientId, category: "xray", title: "Chest", fileKey: "k/h.pdf", mimeType: "application/pdf", sizeBytes: 5, source: "hospital", uploadedByUserId: uploader })
    .returning();
  return r;
}

describe("POST /api/records and GET /api/records/mine", () => {
  it("uploads then lists with no URL anywhere", async () => {
    const a = await makePatient(db);
    const res = await upload(a.user.firebaseUid, { testDate: "2026-12-01", facility: "Lab X" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      patientId: a.patient.id, category: "blood_test", title: "CBC report", testDate: "2026-12-01", facility: "Lab X",
      mimeType: "application/pdf", sizeBytes: PDF.length, source: "patient", relatedDoctorName: null,
    });
    expect(Object.keys(res.body).sort()).toEqual(
      ["category", "createdAt", "facility", "id", "mimeType", "patientId", "relatedDoctorName", "sizeBytes", "source", "testDate", "title"],
    );
    expect([...storage.files.keys()][0]).toMatch(new RegExp(`^records/${a.patient.id}/`));
    const [row] = await db.select().from(medicalRecords);
    expect(row.uploadedByUserId).toBe(a.user.id);

    const list = await request(app).get("/api/records/mine").set(auth(a.user.firebaseUid));
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(JSON.stringify(list.body)).not.toContain("http");
  });

  it("validates fields before storing the file", async () => {
    const a = await makePatient(db);
    const h = auth(a.user.firebaseUid);
    expect((await upload(a.user.firebaseUid, { category: "nope" })).status).toBe(400);
    expect((await upload(a.user.firebaseUid, { title: "   " })).status).toBe(400);
    expect((await upload(a.user.firebaseUid, { title: "x".repeat(121) })).status).toBe(400);
    expect((await upload(a.user.firebaseUid, { testDate: "2026-02-30" })).status).toBe(400);
    expect((await upload(a.user.firebaseUid, { testDate: "2026-12-19" })).status).toBe(400); // after Dhaka today
    expect((await upload(a.user.firebaseUid, { facility: "x".repeat(121) })).status).toBe(400);
    expect((await upload(a.user.firebaseUid, { patientId: "nope" })).status).toBe(400);
    expect(storage.files.size).toBe(0);
    const noFile = await request(app).post("/api/records").set(h).field("category", "xray").field("title", "t");
    expect(noFile.status).toBe(400);
    expect(noFile.body.error.code).toBe("file_required");
    const bad = await request(app).post("/api/records").set(h).field("category", "xray").field("title", "t")
      .attach("file", Buffer.from("x"), { filename: "a.txt", contentType: "text/plain" });
    expect(bad.status).toBe(415);
  });

  it("allows today as testDate and trims title", async () => {
    const a = await makePatient(db);
    const res = await upload(a.user.firebaseUid, { testDate: "2026-12-18", title: "  Hi  " });
    expect(res.status).toBe(201);
    expect(res.body.title).toBe("Hi");
  });

  it("is patient only", async () => {
    const d = await makeDoctor(db);
    expect((await upload(d.user.firebaseUid)).status).toBe(403);
    const adm = await makeAdmin(db);
    expect((await upload(adm.user.firebaseUid)).status).toBe(403);
    expect((await request(app).post("/api/records")).status).toBe(401);
  });

  it("uploads for another own profile but not someone else's", async () => {
    const a = await makePatient(db);
    const b = await makePatient(db);
    const [child] = await db.insert(patients).values({ accountUserId: a.user.id, relation: "child", fullName: "Kid" }).returning();
    const ok = await upload(a.user.firebaseUid, { patientId: child.id });
    expect(ok.status).toBe(201);
    expect(ok.body.patientId).toBe(child.id);
    const bad = await upload(a.user.firebaseUid, { patientId: b.patient.id });
    expect(bad.status).toBe(403);
    expect(bad.body.error.code).toBe("forbidden");
    const missing = await upload(a.user.firebaseUid, { patientId: randomUUID() });
    expect(missing.status).toBe(403);
    expect(storage.files.size).toBe(1);
  });

  it("cleans up the stored file when the insert fails", async () => {
    const a = await makePatient(db);
    const failing = { ...deps, db: new Proxy(db, { get: (t, p, r) => (p === "insert" ? () => { throw new Error("boom"); } : Reflect.get(t, p, r)) }) as typeof db };
    const app2 = createApp(failing);
    const res = await request(app2).post("/api/records").set(auth(a.user.firebaseUid)).field("category", "xray").field("title", "t")
      .attach("file", PDF, { filename: "a.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(500);
    expect(storage.files.size).toBe(0);
  });

  it("lists only own records, newest first, with filters", async () => {
    const a = await makePatient(db);
    const b = await makePatient(db);
    const [child] = await db.insert(patients).values({ accountUserId: a.user.id, relation: "child", fullName: "Kid" }).returning();
    const r1 = await upload(a.user.firebaseUid, { category: "xray", title: "one" });
    const r2 = await upload(a.user.firebaseUid, { category: "blood_test", title: "two" });
    const r3 = await upload(a.user.firebaseUid, { category: "xray", title: "three", patientId: child.id });
    await upload(b.user.firebaseUid, { title: "other" });
    const h = auth(a.user.firebaseUid);
    const all = await request(app).get("/api/records/mine").set(h);
    expect(all.body.map((r: { id: string }) => r.id)).toEqual([r3.body.id, r2.body.id, r1.body.id]);
    const xr = await request(app).get("/api/records/mine?category=xray").set(h);
    expect(xr.body.map((r: { title: string }) => r.title)).toEqual(["three", "one"]);
    const kid = await request(app).get(`/api/records/mine?patientId=${child.id}`).set(h);
    expect(kid.body.map((r: { title: string }) => r.title)).toEqual(["three"]);
    expect((await request(app).get("/api/records/mine?category=zzz").set(h)).status).toBe(400);
    expect((await request(app).get(`/api/records/mine?patientId=${b.patient.id}`).set(h)).status).toBe(403);
    expect((await request(app).get("/api/records/mine?patientId=nope").set(h)).status).toBe(400);
    const d = await makeDoctor(db);
    expect((await request(app).get("/api/records/mine").set(auth(d.user.firebaseUid))).status).toBe(403);
  });

  it("shows relatedDoctorName for hospital records", async () => {
    const a = await makePatient(db);
    const d = await makeDoctor(db);
    await db.insert(medicalRecords).values({
      patientId: a.patient.id, category: "mri", title: "Brain", fileKey: "k", mimeType: "application/pdf", sizeBytes: 1,
      source: "hospital", uploadedByUserId: a.user.id, relatedDoctorId: d.doctor.id,
    });
    const list = await request(app).get("/api/records/mine").set(auth(a.user.firebaseUid));
    expect(list.body[0].relatedDoctorName).toBe(d.user.name);
    expect(list.body[0].source).toBe("hospital");
  });
});

describe("GET /api/records/:id/url", () => {
  it("owner gets a 300s signed url", async () => {
    const a = await makePatient(db);
    const rec = await upload(a.user.firebaseUid);
    const res = await request(app).get(`/api/records/${rec.body.id}/url`).set(auth(a.user.firebaseUid));
    expect(res.status).toBe(200);
    expect(res.body.expiresIn).toBe(300);
    expect(res.body.url).toMatch(/^https:\/\/files\.test\/records\/.+\?ttl=300$/);
  });

  it("another patient is forbidden", async () => {
    const a = await makePatient(db);
    const b = await makePatient(db);
    const rec = await upload(a.user.firebaseUid);
    const res = await request(app).get(`/api/records/${rec.body.id}/url`).set(auth(b.user.firebaseUid));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("forbidden");
  });

  it("doctor: 403 without link, 200 once attached to their appointment", async () => {
    const a = await makePatient(db);
    const d = await makeDoctor(db);
    const rec = await upload(a.user.firebaseUid);
    const url = `/api/records/${rec.body.id}/url`;
    expect((await request(app).get(url).set(auth(d.user.firebaseUid))).status).toBe(403);
    await attach(rec.body.id, a.patient.id, d.doctor.id);
    expect((await request(app).get(url).set(auth(d.user.firebaseUid))).status).toBe(200);
  });

  it("admin never opens record files; staff opens hospital reports but not patient uploads", async () => {
    const a = await makePatient(db);
    const adm = await makeAdmin(db);
    const [staff] = await db.insert(users).values({ firebaseUid: randomUUID(), email: "s@test.local", role: "staff", name: "S" }).returning();
    const own = await upload(a.user.firebaseUid);
    const lab = await hospitalRecord(a.patient.id, a.user.id);
    const url = (id: string) => `/api/records/${id}/url`;
    expect((await request(app).get(url(own.body.id)).set(auth(adm.user.firebaseUid))).status).toBe(403);
    expect((await request(app).get(url(lab.id)).set(auth(adm.user.firebaseUid))).status).toBe(403);
    expect((await request(app).get(url(own.body.id)).set(auth(staff.firebaseUid))).status).toBe(403);
    expect((await request(app).get(url(lab.id)).set(auth(staff.firebaseUid))).status).toBe(200);
  });

  it("404 for malformed or unknown ids", async () => {
    const a = await makePatient(db);
    const h = auth(a.user.firebaseUid);
    expect((await request(app).get("/api/records/not-a-uuid/url").set(h)).status).toBe(404);
    expect((await request(app).get(`/api/records/${randomUUID()}/url`).set(h)).status).toBe(404);
    expect((await request(app).get(`/api/records/${randomUUID()}/url`)).status).toBe(401);
  });
});

describe("DELETE /api/records/:id", () => {
  it("owner deletes row and file", async () => {
    const a = await makePatient(db);
    const rec = await upload(a.user.firebaseUid);
    const res = await request(app).delete(`/api/records/${rec.body.id}`).set(auth(a.user.firebaseUid));
    expect(res.status).toBe(204);
    expect(await db.select().from(medicalRecords)).toHaveLength(0);
    expect(storage.files.size).toBe(0);
  });

  it("non-owner 403, hospital source 403, unknown 404", async () => {
    const a = await makePatient(db);
    const b = await makePatient(db);
    const rec = await upload(a.user.firebaseUid);
    expect((await request(app).delete(`/api/records/${rec.body.id}`).set(auth(b.user.firebaseUid))).status).toBe(403);
    const h = await hospitalRecord(a.patient.id, a.user.id);
    expect((await request(app).delete(`/api/records/${h.id}`).set(auth(a.user.firebaseUid))).status).toBe(403);
    expect((await request(app).delete("/api/records/zzz").set(auth(a.user.firebaseUid))).status).toBe(404);
    expect((await request(app).delete(`/api/records/${randomUUID()}`).set(auth(a.user.firebaseUid))).status).toBe(404);
    expect(await db.select().from(medicalRecords)).toHaveLength(2);
  });

  it("attached to an active appointment: 409; to a cancelled one: deletable", async () => {
    const a = await makePatient(db);
    const d = await makeDoctor(db);
    const rec = await upload(a.user.firebaseUid);
    const appt = await attach(rec.body.id, a.patient.id, d.doctor.id);
    const res = await request(app).delete(`/api/records/${rec.body.id}`).set(auth(a.user.firebaseUid));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("record_in_use");
    await db.update(appointments).set({ status: "cancelled" }).where(eq(appointments.id, appt.id));
    expect((await request(app).delete(`/api/records/${rec.body.id}`).set(auth(a.user.firebaseUid))).status).toBe(204);
  });

  it("still removes the row if the storage remove fails", async () => {
    const a = await makePatient(db);
    const rec = await upload(a.user.firebaseUid);
    const bad = { ...storage, remove: async () => { throw new Error("s3 down"); } };
    const app2 = createApp({ ...deps, storage: bad });
    expect((await request(app2).delete(`/api/records/${rec.body.id}`).set(auth(a.user.firebaseUid))).status).toBe(204);
    expect(await db.select().from(medicalRecords)).toHaveLength(0);
  });
});

describe("canReadRecord", () => {
  it("covers owner, other patient, doctors, cancelled, admin (never), staff (hospital only), missing", async () => {
    const a = await makePatient(db);
    const b = await makePatient(db);
    const d1 = await makeDoctor(db);
    const d2 = await makeDoctor(db);
    const adm = await makeAdmin(db);
    const [staff] = await db.insert(users).values({ firebaseUid: randomUUID(), email: "s2@test.local", role: "staff", name: "S" }).returning();
    const rec = await hospitalRecord(a.patient.id, a.user.id);
    await attach(rec.id, a.patient.id, d1.doctor.id);
    const can = (u: typeof users.$inferSelect, id = rec.id) => canReadRecord(db, asReq(u), id);

    expect(await can(a.user)).toBe(true);
    expect(await can(b.user)).toBe(false);
    expect(await can(d1.user)).toBe(true);
    expect(await can(d2.user)).toBe(false);
    expect(await can(adm.user)).toBe(false);
    expect(await can(staff)).toBe(true);
    expect(await can(staff, randomUUID())).toBe(false);
    expect(await can(a.user, randomUUID())).toBe(false);
    expect(await can(adm.user, randomUUID())).toBe(false);

    const rec2 = await hospitalRecord(a.patient.id, a.user.id);
    const cancelled = await attach(rec2.id, a.patient.id, d2.doctor.id, "cancelled");
    expect(await can(d2.user, rec2.id)).toBe(false);
    await db.update(appointments).set({ status: "booked" }).where(eq(appointments.id, cancelled.id));
    expect(await can(d2.user, rec2.id)).toBe(true);
  });
});
