import request from "supertest";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { departments, doctorDocuments, doctors, users } from "../src/db/schema";
import { auth, FIXED_NOW, makeAdmin, makeDoctor, makePatient, resetDb, testDeps } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);
const sched = { weekday: 1, startTime: "09:00", endTime: "13:00", maxPatients: 20, avgMinutes: 10 };

async function admin() {
  const { user } = await makeAdmin(db);
  return auth(user.firebaseUid);
}

async function makeCompletePending() {
  const { user, doctor } = await makeDoctor(db, { status: "pending", schedules: [sched] });
  const [dep] = await db
    .insert(departments)
    .values({ name: `Dept-${randomUUID()}`, slug: `dept-${randomUUID()}` })
    .returning();
  await db
    .update(doctors)
    .set({
      departmentId: dep.id,
      specialty: "Heart",
      degrees: "MBBS",
      bmdcRegNo: `A-${randomUUID().slice(0, 8)}`,
      experienceYears: 5,
    })
    .where(eq(doctors.id, doctor.id));
  await db.insert(doctorDocuments).values({ doctorId: doctor.id, label: "MBBS", fileKey: "k", mimeType: "application/pdf" });
  return { user, doctor };
}

describe("admin doctor verification", () => {
  beforeEach(() => resetDb(db));

  it("rejects doctor and patient tokens with 403, anonymous with 401", async () => {
    const { user: du, doctor } = await makeDoctor(db, { status: "pending" });
    const { user: pu } = await makePatient(db);
    for (const h of [auth(du.firebaseUid), auth(pu.firebaseUid)]) {
      expect((await request(app).get("/api/admin/doctors").set(h)).status).toBe(403);
      expect((await request(app).get(`/api/admin/doctors/${doctor.id}`).set(h)).status).toBe(403);
      expect((await request(app).post(`/api/admin/doctors/${doctor.id}/approve`).set(h)).status).toBe(403);
    }
    expect((await request(app).get("/api/admin/doctors")).status).toBe(401);
  });

  it("lists doctors ordered by submittedAt asc nulls last, filtered by status", async () => {
    const h = await admin();
    const [dep] = await db.insert(departments).values({ name: "Cardiology", slug: "cardiology" }).returning();
    const a = await makeDoctor(db, { status: "pending" });
    const b = await makeDoctor(db, { status: "pending" });
    const c = await makeDoctor(db, { status: "draft" });
    await db.update(doctors).set({ submittedAt: new Date("2026-12-10T00:00:00Z"), departmentId: dep.id, bmdcRegNo: "A-1", specialty: "Heart" }).where(eq(doctors.id, b.doctor.id));
    await db.update(doctors).set({ submittedAt: new Date("2026-12-12T00:00:00Z") }).where(eq(doctors.id, a.doctor.id));

    const all = await request(app).get("/api/admin/doctors").set(h);
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(3);
    expect(all.body.page).toBe(1);
    expect(all.body.limit).toBe(20);
    expect(all.body.counts).toEqual({ all: 3, pending: 2, approved: 0, rejected: 0, suspended: 0 });
    expect(all.body.items.map((d: { id: string }) => d.id)).toEqual([b.doctor.id, a.doctor.id, c.doctor.id]);
    expect(all.body.items[0]).toEqual({
      id: b.doctor.id, name: b.user.name, email: b.user.email, specialty: "Heart", departmentName: "Cardiology",
      bmdcRegNo: "A-1", status: "pending", submittedAt: "2026-12-10T00:00:00.000Z", photoUrl: null,
    });
    expect(all.body.items[2].submittedAt).toBeNull();

    const pending = await request(app).get("/api/admin/doctors?status=pending").set(h);
    expect(pending.body.items).toHaveLength(2);
    expect(pending.body.total).toBe(2);
    expect(pending.body.counts).toEqual({ all: 3, pending: 2, approved: 0, rejected: 0, suspended: 0 });
    const draft = await request(app).get("/api/admin/doctors?status=draft").set(h);
    expect(draft.body.items.map((d: { id: string }) => d.id)).toEqual([c.doctor.id]);
    expect(draft.body.total).toBe(1);
    expect(draft.body.counts).toEqual({ all: 3, pending: 2, approved: 0, rejected: 0, suspended: 0 });
    expect((await request(app).get("/api/admin/doctors?status=bogus").set(h)).status).toBe(400);
  });

  it("paginates with totals and keeps counts unaffected by status, page and q", async () => {
    const h = await admin();
    const p1 = await makeDoctor(db, { status: "pending" });
    const p2 = await makeDoctor(db, { status: "pending" });
    const ap = await makeDoctor(db, { status: "approved" });
    const rej = await makeDoctor(db, { status: "rejected" });
    const sus = await makeDoctor(db, { status: "suspended" });
    await db.update(users).set({ name: "Dr Alpha" }).where(eq(users.id, p1.user.id));
    await db.update(users).set({ name: "Dr Beta" }).where(eq(users.id, p2.user.id));
    await db.update(users).set({ name: "Dr Gamma", email: "gamma@clinic.test" }).where(eq(users.id, ap.user.id));
    await db.update(doctors).set({ bmdcRegNo: "BMDC-900" }).where(eq(doctors.id, ap.doctor.id));
    await db.update(doctors).set({ bmdcRegNo: "100%_real" }).where(eq(doctors.id, sus.doctor.id));
    expect(rej.doctor.id).toBeTruthy();

    const expectedCounts = { all: 5, pending: 2, approved: 1, rejected: 1, suspended: 1 };

    const page1 = await request(app).get("/api/admin/doctors?page=1&limit=2").set(h);
    expect(page1.status).toBe(200);
    expect(page1.body).toMatchObject({ total: 5, page: 1, limit: 2, counts: expectedCounts });
    expect(page1.body.items).toHaveLength(2);

    const page3 = await request(app).get("/api/admin/doctors?page=3&limit=2").set(h);
    expect(page3.status).toBe(200);
    expect(page3.body).toMatchObject({ total: 5, page: 3, limit: 2, counts: expectedCounts });
    expect(page3.body.items).toHaveLength(1);

    const byName = await request(app).get("/api/admin/doctors?q=beta").set(h);
    expect(byName.status).toBe(200);
    expect(byName.body.total).toBe(1);
    expect(byName.body.items.map((d: { id: string }) => d.id)).toEqual([p2.doctor.id]);
    expect(byName.body.counts).toEqual(expectedCounts);

    const byEmail = await request(app).get("/api/admin/doctors?q=GAMMA@clinic").set(h);
    expect(byEmail.body.items.map((d: { id: string }) => d.id)).toEqual([ap.doctor.id]);

    const byBmdc = await request(app).get("/api/admin/doctors?q=bmdc-900").set(h);
    expect(byBmdc.body.items.map((d: { id: string }) => d.id)).toEqual([ap.doctor.id]);

    const literalPct = await request(app).get(`/api/admin/doctors?q=${encodeURIComponent("%_")}`).set(h);
    expect(literalPct.status).toBe(200);
    expect(literalPct.body.items.map((d: { id: string }) => d.id)).toEqual([sus.doctor.id]);
    expect(literalPct.body.counts).toEqual(expectedCounts);

    expect((await request(app).get("/api/admin/doctors?page=0").set(h)).status).toBe(400);
    expect((await request(app).get("/api/admin/doctors?limit=101").set(h)).status).toBe(400);
  });

  it("detail returns the profile plus user info; unknown or malformed id is 404", async () => {
    const h = await admin();
    const { user, doctor } = await makeDoctor(db, { status: "pending", schedules: [sched] });
    await db.update(users).set({ phone: "01700000000", photoUrl: "https://img.test/p.png" }).where(eq(users.id, user.id));
    await db.insert(doctorDocuments).values({ doctorId: doctor.id, label: "MBBS", fileKey: "k1", mimeType: "application/pdf" });
    const res = await request(app).get(`/api/admin/doctors/${doctor.id}`).set(h);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: doctor.id, status: "pending", name: user.name, email: user.email, phone: "01700000000",
      photoUrl: "https://img.test/p.png", schedules: [sched], documents: [{ label: "MBBS", mimeType: "application/pdf" }],
    });
    expect(res.body.documents[0]).not.toHaveProperty("fileKey");
    expect((await request(app).get(`/api/admin/doctors/${randomUUID()}`).set(h)).status).toBe(404);
    expect((await request(app).get("/api/admin/doctors/not-a-uuid").set(h)).status).toBe(404);
  });

  it("approves a pending doctor, sets approvedAt and clears the rejection reason", async () => {
    const h = await admin();
    const { doctor } = await makeCompletePending();
    await db.update(doctors).set({ rejectionReason: "old reason" }).where(eq(doctors.id, doctor.id));
    const res = await request(app).post(`/api/admin/doctors/${doctor.id}/approve`).set(h);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("approved");
    expect(res.body.approvedAt).toBe(FIXED_NOW.toISOString());
    expect(res.body.rejectionReason).toBeNull();
    expect(res.body.name).toBeTruthy();
  });

  it("approving an incomplete pending doctor returns 422 incomplete_profile", async () => {
    const h = await admin();
    const { doctor } = await makeDoctor(db, { status: "pending" });
    const res = await request(app).post(`/api/admin/doctors/${doctor.id}/approve`).set(h);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("incomplete_profile");
    expect(res.body.error.message).toBe("Profile is incomplete");
    expect(res.body.error.details).toEqual([
      "departmentId",
      "specialty",
      "degrees",
      "bmdcRegNo",
      "experienceYears",
      "schedule",
      "certificate",
    ]);
    const [row] = await db.select().from(doctors).where(eq(doctors.id, doctor.id));
    expect(row.status).toBe("pending");
  });

  it("approving a draft doctor is 409 invalid_transition; a second approve is 409; unknown id is 404", async () => {
    const h = await admin();
    const { doctor } = await makeDoctor(db, { status: "draft" });
    const res = await request(app).post(`/api/admin/doctors/${doctor.id}/approve`).set(h);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("invalid_transition");
    const p = await makeCompletePending();
    expect((await request(app).post(`/api/admin/doctors/${p.doctor.id}/approve`).set(h)).status).toBe(200);
    expect((await request(app).post(`/api/admin/doctors/${p.doctor.id}/approve`).set(h)).status).toBe(409);
    expect((await request(app).post(`/api/admin/doctors/${randomUUID()}/approve`).set(h)).status).toBe(404);
    expect((await request(app).post("/api/admin/doctors/nope/approve").set(h)).status).toBe(404);
  });

  it("concurrent approves: exactly one succeeds", async () => {
    const h = await admin();
    const { doctor } = await makeCompletePending();
    const rs = await Promise.all([1, 2, 3].map(() => request(app).post(`/api/admin/doctors/${doctor.id}/approve`).set(h)));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  });

  it("reject needs a valid reason (400), then the doctor sees it and can resubmit", async () => {
    const h = await admin();
    const { user, doctor } = await makeDoctor(db, { status: "pending", schedules: [sched] });
    const [dep] = await db.insert(departments).values({ name: "Cardiology", slug: "cardiology" }).returning();
    await db.update(doctors).set({
      departmentId: dep.id, specialty: "Heart", degrees: "MBBS", bmdcRegNo: "A-12345", experienceYears: 3,
    }).where(eq(doctors.id, doctor.id));
    await db.insert(doctorDocuments).values({ doctorId: doctor.id, label: "MBBS", fileKey: "k", mimeType: "application/pdf" });
    const url = `/api/admin/doctors/${doctor.id}/reject`;
    expect((await request(app).post(url).set(h).send({})).status).toBe(400);
    expect((await request(app).post(url).set(h).send({ reason: "bad" })).status).toBe(400);
    expect((await request(app).post(url).set(h).send({ reason: "x".repeat(501) })).status).toBe(400);
    expect((await request(app).post(url).set(h).send({ reason: "Certificate unreadable", extra: 1 })).status).toBe(400);

    const rej = await request(app).post(url).set(h).send({ reason: "  Certificate unreadable  " });
    expect(rej.status).toBe(200);
    expect(rej.body.status).toBe("rejected");
    expect(rej.body.rejectionReason).toBe("Certificate unreadable");

    const dh = auth(user.firebaseUid);
    const prof = await request(app).get("/api/doctor/me/profile").set(dh);
    expect(prof.body.rejectionReason).toBe("Certificate unreadable");
    const sub = await request(app).post("/api/doctor/me/submit").set(dh);
    expect(sub.status).toBe(200);
    expect(sub.body.status).toBe("pending");
    expect(sub.body.rejectionReason).toBeNull();
  });

  it("reject from a non-pending state is 409", async () => {
    const h = await admin();
    const { doctor } = await makeDoctor(db, { status: "approved" });
    const res = await request(app).post(`/api/admin/doctors/${doctor.id}/reject`).set(h).send({ reason: "Not good enough" });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("invalid_transition");
  });

  it("suspends an approved doctor and reinstates, keeping approvedAt", async () => {
    const h = await admin();
    const { doctor } = await makeCompletePending();
    await request(app).post(`/api/admin/doctors/${doctor.id}/approve`).set(h);
    const sus = await request(app).post(`/api/admin/doctors/${doctor.id}/suspend`).set(h);
    expect(sus.status).toBe(200);
    expect(sus.body.status).toBe("suspended");
    expect((await request(app).post(`/api/admin/doctors/${doctor.id}/suspend`).set(h)).status).toBe(409);
    const rein = await request(app).post(`/api/admin/doctors/${doctor.id}/reinstate`).set(h);
    expect(rein.status).toBe(200);
    expect(rein.body.status).toBe("approved");
    expect(rein.body.approvedAt).toBe(FIXED_NOW.toISOString());
    expect((await request(app).post(`/api/admin/doctors/${doctor.id}/reinstate`).set(h)).status).toBe(409);
  });

  it("suspend of a pending doctor and reinstate of an approved one are 409", async () => {
    const h = await admin();
    const p = await makeDoctor(db, { status: "pending" });
    const a = await makeDoctor(db, { status: "approved" });
    expect((await request(app).post(`/api/admin/doctors/${p.doctor.id}/suspend`).set(h)).status).toBe(409);
    expect((await request(app).post(`/api/admin/doctors/${a.doctor.id}/reinstate`).set(h)).status).toBe(409);
  });

  it("document url has ttl=300 and only works for that doctor's own document", async () => {
    const h = await admin();
    const a = await makeDoctor(db, { status: "pending" });
    const b = await makeDoctor(db, { status: "pending" });
    const [docA] = await db.insert(doctorDocuments).values({ doctorId: a.doctor.id, label: "MBBS", fileKey: "doctors/a/file.pdf", mimeType: "application/pdf" }).returning();
    const ok = await request(app).get(`/api/admin/doctors/${a.doctor.id}/documents/${docA.id}/url`).set(h);
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ url: "https://files.test/doctors/a/file.pdf?ttl=300", expiresIn: 300 });
    expect(ok.body.url).toContain("ttl=300");
    expect((await request(app).get(`/api/admin/doctors/${b.doctor.id}/documents/${docA.id}/url`).set(h)).status).toBe(404);
    expect((await request(app).get(`/api/admin/doctors/${a.doctor.id}/documents/${randomUUID()}/url`).set(h)).status).toBe(404);
    expect((await request(app).get(`/api/admin/doctors/${a.doctor.id}/documents/nope/url`).set(h)).status).toBe(404);
  });
});

describe("admin doctor change requests", () => {
  beforeEach(() => resetDb(db));

  it("rejects non-admin callers with 403 and anonymous with 401", async () => {
    const { user: du, doctor } = await makeDoctor(db, { status: "approved" });
    const { user: pu } = await makePatient(db);
    for (const h of [auth(du.firebaseUid), auth(pu.firebaseUid)]) {
      expect((await request(app).get("/api/admin/doctors/change-requests").set(h)).status).toBe(403);
      expect((await request(app).post(`/api/admin/doctors/${doctor.id}/changes/approve`).set(h)).status).toBe(403);
      expect((await request(app).post(`/api/admin/doctors/${doctor.id}/changes/reject`).set(h).send({ note: "No" })).status).toBe(403);
    }
    expect((await request(app).get("/api/admin/doctors/change-requests")).status).toBe(401);
  });

  it("lists approved change requests ordered by pendingChangesAt with resolved department names", async () => {
    const h = await admin();
    const [d1] = await db.insert(departments).values({ name: "Cardiology", slug: "cardiology" }).returning();
    const [d2] = await db.insert(departments).values({ name: "Neurology", slug: "neurology" }).returning();
    const a = await makeDoctor(db, { status: "approved" });
    const b = await makeDoctor(db, { status: "approved" });
    const c = await makeDoctor(db, { status: "suspended" });
    await db.update(users).set({ photoUrl: "https://img.test/a.png" }).where(eq(users.id, a.user.id));
    await db
      .update(doctors)
      .set({
        departmentId: d1.id,
        specialty: "Cardiology",
        consultationFee: 800,
        pendingChanges: { departmentId: d2.id, specialty: "Neurology", consultationFee: 1000 },
        pendingChangesAt: new Date("2026-12-12T00:00:00Z"),
      })
      .where(eq(doctors.id, a.doctor.id));
    await db
      .update(doctors)
      .set({
        degrees: "MBBS",
        pendingChanges: { degrees: "MBBS, FCPS" },
        pendingChangesAt: new Date("2026-12-10T00:00:00Z"),
      })
      .where(eq(doctors.id, b.doctor.id));
    await db
      .update(doctors)
      .set({
        pendingChanges: { bio: "should not appear" },
        pendingChangesAt: new Date("2026-12-09T00:00:00Z"),
      })
      .where(eq(doctors.id, c.doctor.id));

    const res = await request(app).get("/api/admin/doctors/change-requests").set(h);
    expect(res.status).toBe(200);
    expect(res.body.map((r: { id: string }) => r.id)).toEqual([b.doctor.id, a.doctor.id]);
    expect(res.body[1]).toEqual({
      id: a.doctor.id,
      name: a.user.name,
      photoUrl: "https://img.test/a.png",
      pendingChangesAt: "2026-12-12T00:00:00.000Z",
      current: { departmentId: d1.id, departmentName: "Cardiology", specialty: "Cardiology", consultationFee: 800 },
      pending: { departmentId: d2.id, departmentName: "Neurology", specialty: "Neurology", consultationFee: 1000 },
    });
  });

  it("approves pending changes, clears change-request fields, and returns 409 when none pending", async () => {
    const h = await admin();
    const [d1] = await db.insert(departments).values({ name: "Cardiology", slug: "cardiology" }).returning();
    const [d2] = await db.insert(departments).values({ name: "Neurology", slug: "neurology" }).returning();
    const { doctor } = await makeDoctor(db, { status: "approved", fee: 800, reviewFee: 300 });
    await db
      .update(doctors)
      .set({
        departmentId: d1.id,
        specialty: "Cardiology",
        degrees: "MBBS",
        bmdcRegNo: "A-100",
        pendingChanges: { departmentId: d2.id, specialty: "Neurology", degrees: "MBBS, MD", consultationFee: 1200 },
        pendingChangesAt: FIXED_NOW,
        changesReviewNote: "old",
      })
      .where(eq(doctors.id, doctor.id));

    const ok = await request(app).post(`/api/admin/doctors/${doctor.id}/changes/approve`).set(h);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({
      id: doctor.id,
      departmentId: d2.id,
      departmentName: "Neurology",
      specialty: "Neurology",
      degrees: "MBBS, MD",
      consultationFee: 1200,
      pendingChanges: null,
      pendingChangesAt: null,
      changesReviewNote: null,
    });

    const list = await request(app).get("/api/admin/doctors/change-requests").set(h);
    expect(list.body).toEqual([]);

    const again = await request(app).post(`/api/admin/doctors/${doctor.id}/changes/approve`).set(h);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("no_pending_changes");

    expect((await request(app).post(`/api/admin/doctors/${randomUUID()}/changes/approve`).set(h)).status).toBe(404);
    expect((await request(app).post("/api/admin/doctors/not-a-uuid/changes/approve").set(h)).status).toBe(404);
  });

  it("rejects pending changes with note, keeps live fields, and sets changesReviewNote", async () => {
    const h = await admin();
    const { user, doctor } = await makeDoctor(db, { status: "approved", fee: 800, reviewFee: 300 });
    await db
      .update(doctors)
      .set({
        degrees: "MBBS",
        pendingChanges: { degrees: "MBBS, PhD" },
        pendingChangesAt: FIXED_NOW,
      })
      .where(eq(doctors.id, doctor.id));

    const url = `/api/admin/doctors/${doctor.id}/changes/reject`;
    expect((await request(app).post(url).set(h).send({})).status).toBe(400);
    expect((await request(app).post(url).set(h).send({ note: "   " })).status).toBe(400);
    expect((await request(app).post(url).set(h).send({ note: "x".repeat(501) })).status).toBe(400);

    const rej = await request(app).post(url).set(h).send({ note: "  Please upload your PhD certificate first  " });
    expect(rej.status).toBe(200);
    expect(rej.body).toMatchObject({
      degrees: "MBBS",
      pendingChanges: null,
      pendingChangesAt: null,
      changesReviewNote: "Please upload your PhD certificate first",
    });

    const prof = await request(app).get("/api/doctor/me/profile").set(auth(user.firebaseUid));
    expect(prof.body.changesReviewNote).toBe("Please upload your PhD certificate first");
    expect(prof.body.pendingChanges).toBeNull();

    expect((await request(app).post(url).set(h).send({ note: "Again" })).status).toBe(409);
    expect((await request(app).post(`/api/admin/doctors/${randomUUID()}/changes/reject`).set(h).send({ note: "x" })).status).toBe(404);
  });
});

