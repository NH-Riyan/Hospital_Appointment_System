import request from "supertest";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { doctors, departments, doctorDocuments } from "../src/db/schema";
import { missingForSubmission } from "../src/modules/doctor-self/completeness";
import { decodeKey, encodeKey } from "../src/storage/storage";
import { auth, fakeStorage, FIXED_NOW, makeDoctor, makePatient, resetDb, testDeps } from "./helpers";

const storage = fakeStorage();
const deps = testDeps({ storage });
const { db } = deps;
const app = createApp(deps);
const PDF = Buffer.from("%PDF-1.4 test");

async function setup(status: "draft" | "pending" | "approved" | "rejected" | "suspended" = "draft") {
  const { user, doctor } = await makeDoctor(db, { status, fee: 800, reviewFee: 300 });
  await db.update(doctors).set({ consultationFee: null, reportReviewFee: null }).where(eq(doctors.id, doctor.id));
  return { user, doctor, h: auth(user.firebaseUid) };
}

async function dept(name = "Cardiology") {
  const [d] = await db.insert(departments).values({ name, slug: name.toLowerCase() }).returning();
  return d;
}

const sched = { weekday: 1, startTime: "09:00", endTime: "13:00", maxPatients: 20, avgMinutes: 10 };

async function fillAll(h: Record<string, string>) {
  const d = await dept();
  const p = await request(app).put("/api/doctor/me/profile").set(h).send({
    departmentId: d.id,
    specialty: "Cardiologist",
    degrees: "MBBS, FCPS",
    bmdcRegNo: "A-12345",
    experienceYears: 8,
    consultationFee: 800,
    reportReviewFee: 300,
  });
  expect(p.status).toBe(200);
  expect((await request(app).put("/api/doctor/me/schedules").set(h).send([sched])).status).toBe(200);
  const up = await request(app).post("/api/doctor/me/documents").set(h).field("label", "MBBS").attach("file", PDF, { filename: "c.pdf", contentType: "application/pdf" });
  expect(up.status).toBe(201);
}

describe("missingForSubmission", () => {
  const full = { departmentId: "d", specialty: "s", degrees: "x", bmdcRegNo: "b", experienceYears: 0, consultationFee: 1, reportReviewFee: 1 };
  it("lists everything for an empty doctor", () => {
    const empty = { departmentId: null, specialty: null, degrees: null, bmdcRegNo: null, experienceYears: null, consultationFee: null, reportReviewFee: null };
    expect(missingForSubmission(empty, [], [])).toEqual([
      "departmentId", "specialty", "degrees", "bmdcRegNo", "experienceYears", "consultationFee", "reportReviewFee", "schedule", "certificate",
    ]);
  });
  it("treats 0 experience as filled and blank strings as missing", () => {
    expect(missingForSubmission(full, [{}], [{}])).toEqual([]);
    expect(missingForSubmission({ ...full, specialty: null }, [{}], [{}])).toEqual([]);
    expect(missingForSubmission({ ...full, specialty: "  " }, [{}], [{}])).toEqual([]);
    expect(missingForSubmission({ ...full, degrees: "  " }, [{}], [{}])).toEqual(["degrees"]);
    expect(missingForSubmission(full, [], [{}])).toEqual(["schedule"]);
    expect(missingForSubmission(full, [{}], [])).toEqual(["certificate"]);
  });
});

describe("cloudinary key encoding", () => {
  it("round-trips", () => {
    for (const k of [
      { resourceType: "image", format: "pdf", publicId: "doctors/abc/xyz" },
      { resourceType: "raw", format: "", publicId: "doctors/abc/xyz.docx" },
    ]) {
      expect(decodeKey(encodeKey(k))).toEqual(k);
    }
    expect(encodeKey({ resourceType: "image", format: "png", publicId: "a/b" })).toBe("image|png|a/b");
  });
  it("rejects malformed keys", () => {
    expect(() => decodeKey("nonsense")).toThrow();
    expect(() => decodeKey("image|png|")).toThrow();
  });
});

describe("doctor self-service", () => {
  beforeEach(() => resetDb(db));

  it("GET returns an empty draft profile", async () => {
    const { doctor, h } = await setup();
    const res = await request(app).get("/api/doctor/me/profile").set(h);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: doctor.id, departmentId: null, departmentName: null, specialty: null, degrees: null, bmdcRegNo: null,
      experienceYears: null, consultationFee: null, reportReviewFee: null, bio: null, status: "draft",
      rejectionReason: null, submittedAt: null, approvedAt: null,
      pendingChanges: null, pendingChangesAt: null, changesReviewNote: null, bookingDays: 7,
      schedules: [], upcomingSchedule: null, documents: [],
      missing: ["departmentId", "specialty", "degrees", "bmdcRegNo", "experienceYears", "consultationFee", "reportReviewFee", "schedule", "certificate"],
    });
  });

  it("patients and anonymous callers are rejected", async () => {
    await makePatient(db, "pat1");
    const h = auth("pat1");
    expect((await request(app).get("/api/doctor/me/profile").set(h)).status).toBe(403);
    expect((await request(app).put("/api/doctor/me/profile").set(h).send({})).status).toBe(403);
    expect((await request(app).put("/api/doctor/me/schedules").set(h).send([])).status).toBe(403);
    expect((await request(app).post("/api/doctor/me/documents").set(h).field("label", "x").attach("file", PDF, { filename: "c.pdf", contentType: "application/pdf" })).status).toBe(403);
    expect((await request(app).delete("/api/doctor/me/documents/00000000-0000-0000-0000-000000000000").set(h)).status).toBe(403);
    expect((await request(app).post("/api/doctor/me/submit").set(h)).status).toBe(403);
    expect((await request(app).get("/api/doctor/me/profile")).status).toBe(401);
  });

  it("submit on a new doctor is 422 with missing fields", async () => {
    const { h } = await setup();
    const res = await request(app).post("/api/doctor/me/submit").set(h);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("incomplete_profile");
    expect(res.body.error.details).toContain("bmdcRegNo");
    expect(res.body.error.details).toContain("certificate");
  });

  it("full flow: fill, schedule, upload, submit -> pending", async () => {
    const { h } = await setup();
    await fillAll(h);
    const res = await request(app).post("/api/doctor/me/submit").set(h);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("pending");
    expect(res.body.submittedAt).toBe(FIXED_NOW.toISOString());
    expect(res.body.missing).toEqual([]);
    expect(res.body.departmentName).toBe("Cardiology");
    expect(res.body.schedules).toEqual([sched]);
    expect(res.body.documents).toEqual([expect.objectContaining({ label: "MBBS", mimeType: "application/pdf" })]);
    expect(JSON.stringify(res.body)).not.toContain("fileKey");
  });

  it("submit only from draft or rejected; clears rejection reason", async () => {
    for (const s of ["pending", "approved", "suspended"] as const) {
      const { h } = await setup(s);
      const res = await request(app).post("/api/doctor/me/submit").set(h);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("invalid_transition");
    }
    const { doctor, h } = await setup("rejected");
    await db.update(doctors).set({ rejectionReason: "blurry" }).where(eq(doctors.id, doctor.id));
    await fillAll(h);
    const res = await request(app).post("/api/doctor/me/submit").set(h);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "pending", rejectionReason: null });
  });

  describe("PUT profile", () => {
    it("rejects reportReviewFee > consultationFee, including against stored values", async () => {
      const { h } = await setup();
      const bad = await request(app).put("/api/doctor/me/profile").set(h).send({ consultationFee: 500, reportReviewFee: 600 });
      expect(bad.status).toBe(400);
      expect(bad.body.error.code).toBe("validation_error");
      await request(app).put("/api/doctor/me/profile").set(h).send({ consultationFee: 500, reportReviewFee: 400 });
      const merged = await request(app).put("/api/doctor/me/profile").set(h).send({ reportReviewFee: 501 });
      expect(merged.status).toBe(400);
      const merged2 = await request(app).put("/api/doctor/me/profile").set(h).send({ consultationFee: 300 });
      expect(merged2.status).toBe(400);
    });

    it("validates field formats and strictness", async () => {
      const { h } = await setup();
      const put = (b: object) => request(app).put("/api/doctor/me/profile").set(h).send(b);
      expect((await put({ bmdcRegNo: "a b" })).status).toBe(400);
      expect((await put({ bmdcRegNo: "ab" })).status).toBe(400);
      expect((await put({ experienceYears: 71 })).status).toBe(400);
      expect((await put({ experienceYears: -1 })).status).toBe(400);
      expect((await put({ consultationFee: 0 })).status).toBe(400);
      expect((await put({ consultationFee: 100001 })).status).toBe(400);
      expect((await put({ specialty: "x".repeat(121) })).status).toBe(400);
      expect((await put({ degrees: "x".repeat(501) })).status).toBe(400);
      expect((await put({ bio: "x".repeat(2001) })).status).toBe(400);
      expect((await put({ status: "approved" })).status).toBe(400);
      expect((await put({ bio: "hi", experienceYears: 0 })).status).toBe(200);
    });

    it("unknown departmentId -> 400 invalid_department", async () => {
      const { h } = await setup();
      const res = await request(app).put("/api/doctor/me/profile").set(h).send({ departmentId: "00000000-0000-0000-0000-000000000000" });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("invalid_department");
    });

    it("duplicate bmdcRegNo -> 409", async () => {
      const a = await setup();
      const b = await setup();
      expect((await request(app).put("/api/doctor/me/profile").set(a.h).send({ bmdcRegNo: "DUP-1" })).status).toBe(200);
      expect((await request(app).put("/api/doctor/me/profile").set(b.h).send({ bmdcRegNo: "DUP-1" })).status).toBe(409);
    });

    it("draft doctor's PUT updates directly and derives specialty from departmentId", async () => {
      const d = await dept("Neurology");
      const { h } = await setup("draft");
      const res = await request(app)
        .put("/api/doctor/me/profile")
        .set(h)
        .send({ departmentId: d.id, degrees: "MBBS, MD", bmdcRegNo: "D-101" });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        status: "draft",
        departmentId: d.id,
        departmentName: "Neurology",
        specialty: "Neurology",
        degrees: "MBBS, MD",
        bmdcRegNo: "D-101",
        pendingChanges: null,
      });
    });

    it("approved doctor: PUT stores pendingChanges, keeps live fields & search visibility, merges, checks fees, and supports withdraw", async () => {
      const d1 = await dept("Cardiology");
      const d2 = await dept("Neurology");
      const { doctor, h } = await setup("approved");
      await db
        .update(doctors)
        .set({
          departmentId: d1.id,
          specialty: "Cardiology",
          degrees: "MBBS",
          bmdcRegNo: "A-1",
          experienceYears: 5,
          consultationFee: 800,
          reportReviewFee: 300,
          changesReviewNote: "Previous note",
        })
        .where(eq(doctors.id, doctor.id));

      const put = (b: object) => request(app).put("/api/doctor/me/profile").set(h).send(b);

      // Empty diff clears nothing and keeps changesReviewNote intact
      const noop = await put({ degrees: "MBBS", consultationFee: 800 });
      expect(noop.status).toBe(200);
      expect(noop.body.pendingChanges).toBeNull();
      expect(noop.body.changesReviewNote).toBe("Previous note");

      // First PUT stores diff (including derived specialty), keeps live fields & approved status
      const first = await put({ departmentId: d2.id, consultationFee: 1200, bmdcRegNo: "A-2" });
      expect(first.status).toBe(200);
      expect(first.body).toMatchObject({
        status: "approved",
        departmentId: d1.id,
        departmentName: "Cardiology",
        specialty: "Cardiology",
        consultationFee: 800,
        bmdcRegNo: "A-1",
        changesReviewNote: null,
        pendingChangesAt: FIXED_NOW.toISOString(),
        pendingDepartmentName: "Neurology",
        pendingChanges: {
          departmentId: d2.id,
          specialty: "Neurology",
          consultationFee: 1200,
          bmdcRegNo: "A-2",
        },
      });

      // Doctor remains visible in public search with live values
      const search = await request(app).get("/api/doctors");
      expect(search.status).toBe(200);
      expect(search.body.items).toEqual([
        expect.objectContaining({
          id: doctor.id,
          specialty: "Cardiology",
          departmentName: "Cardiology",
          consultationFee: 800,
        }),
      ]);

      // Fee rule checked against merged pending values: 1000 <= 1200 succeeds even though live fee is 800
      const second = await put({ degrees: "MBBS, MD", reportReviewFee: 1000 });
      expect(second.status).toBe(200);
      expect(second.body.pendingChanges).toEqual({
        departmentId: d2.id,
        specialty: "Neurology",
        consultationFee: 1200,
        bmdcRegNo: "A-2",
        degrees: "MBBS, MD",
        reportReviewFee: 1000,
      });

      // Fee rule checked against merged values: 1201 > 1200 fails
      const badFee = await put({ reportReviewFee: 1201 });
      expect(badFee.status).toBe(400);
      expect(badFee.body.error.code).toBe("validation_error");

      // Withdraw clears pendingChanges and pendingChangesAt
      const del = await request(app).delete("/api/doctor/me/profile/pending-changes").set(h);
      expect(del.status).toBe(204);
      const after = await request(app).get("/api/doctor/me/profile").set(h);
      expect(after.status).toBe(200);
      expect(after.body.pendingChanges).toBeNull();
      expect(after.body.pendingChangesAt).toBeNull();
    });

    it("suspended doctor can edit but stays suspended", async () => {
      const { doctor, h } = await setup("suspended");
      await db.update(doctors).set({ degrees: "MBBS", bmdcRegNo: "A-1" }).where(eq(doctors.id, doctor.id));
      const res = await request(app).put("/api/doctor/me/profile").set(h).send({ degrees: "MD", bmdcRegNo: "A-9", bio: "x" });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: "suspended", degrees: "MD", bmdcRegNo: "A-9" });
    });
  });

  describe("PUT schedules", () => {
    const put = (h: Record<string, string>, b: unknown) => request(app).put("/api/doctor/me/schedules").set(h).send(b as object);

    it("replaces all rows and returns HH:MM times", async () => {
      const { h } = await setup();
      const first = await put(h, [sched, { ...sched, weekday: 3 }]);
      expect(first.status).toBe(200);
      expect(first.body).toEqual({ schedules: [sched, { ...sched, weekday: 3 }], upcomingSchedule: null });
      const second = await put(h, [{ ...sched, weekday: 5, startTime: "14:30", endTime: "18:00" }]);
      expect(second.body.schedules).toEqual([{ ...sched, weekday: 5, startTime: "14:30", endTime: "18:00" }]);
      expect((await request(app).get("/api/doctor/me/profile").set(h)).body.schedules).toHaveLength(1);
      expect((await put(h, [])).body).toEqual({ schedules: [], upcomingSchedule: null });
    });

    it("rejects invalid input and keeps old rows", async () => {
      const { h } = await setup();
      await put(h, [sched]);
      const bads: unknown[] = [
        [{ ...sched, startTime: "13:00", endTime: "13:00" }],
        [{ ...sched, startTime: "13:00", endTime: "09:00" }],
        [sched, sched],
        [{ ...sched, weekday: 7 }],
        [{ ...sched, startTime: "9:00" }],
        [{ ...sched, endTime: "24:00" }],
        [{ ...sched, maxPatients: 0 }],
        [{ ...sched, maxPatients: 201 }],
        [{ ...sched, avgMinutes: 0 }],
        [{ ...sched, avgMinutes: 121 }],
        [{ ...sched, extra: 1 }],
        Array.from({ length: 8 }, (_, i) => ({ ...sched, weekday: i % 7 })),
        { not: "array" },
      ];
      for (const b of bads) expect((await put(h, b)).status, JSON.stringify(b)).toBe(400);
      expect((await request(app).get("/api/doctor/me/profile").set(h)).body.schedules).toEqual([sched]);
    });
  });

  describe("documents", () => {
    const upload = (h: Record<string, string>, label: string | undefined, buf: Buffer, type: string, name = "c.pdf") => {
      let r = request(app).post("/api/doctor/me/documents").set(h);
      if (label !== undefined) r = r.field("label", label);
      return r.attach("file", buf, { filename: name, contentType: type });
    };

    it("201 stores file and returns id/label/mimeType only", async () => {
      const { doctor, h } = await setup();
      const res = await upload(h, " Degree ", PDF, "application/pdf");
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ id: expect.any(String), label: "Degree", mimeType: "application/pdf" });
      const [row] = await db.select().from(doctorDocuments);
      expect(row.fileKey.startsWith(`doctors/${doctor.id}/`)).toBe(true);
      expect(storage.files.has(row.fileKey)).toBe(true);
    });

    it("11 MB -> 413, .exe type -> 415, missing file -> 400, bad label -> 400", async () => {
      const { h } = await setup();
      const big = await upload(h, "x", Buffer.alloc(5 * 1024 * 1024, 1), "application/pdf");
      expect(big.status).toBe(413);
      expect(big.body.error.code).toBe("file_too_large");
      const exe = await upload(h, "x", Buffer.from("MZ"), "application/x-msdownload", "a.exe");
      expect(exe.status).toBe(415);
      expect(exe.body.error.code).toBe("unsupported_type");
      const none = await request(app).post("/api/doctor/me/documents").set(h).field("label", "x");
      expect(none.status).toBe(400);
      expect(none.body.error.code).toBe("file_required");
      expect((await upload(h, undefined, PDF, "application/pdf")).status).toBe(400);
      expect((await upload(h, "  ", PDF, "application/pdf")).status).toBe(400);
      expect((await upload(h, "x".repeat(121), PDF, "application/pdf")).status).toBe(400);
      expect(await db.select().from(doctorDocuments)).toHaveLength(0);
    });

    it("max 10 documents -> 409 too_many_documents", async () => {
      const { h } = await setup();
      for (let i = 0; i < 10; i++) expect((await upload(h, `d${i}`, PDF, "application/pdf")).status).toBe(201);
      const res = await upload(h, "extra", PDF, "application/pdf");
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("too_many_documents");
      expect(storage.files.size).toBeGreaterThanOrEqual(10);
    });

    it("DELETE removes object and row; another doctor's id -> 404", async () => {
      const a = await setup();
      const b = await setup();
      const created = await upload(a.h, "mine", PDF, "application/pdf");
      const [row] = await db.select().from(doctorDocuments).where(eq(doctorDocuments.id, created.body.id));
      expect((await request(app).delete(`/api/doctor/me/documents/${created.body.id}`).set(b.h)).status).toBe(404);
      expect(storage.files.has(row.fileKey)).toBe(true);
      expect((await request(app).delete(`/api/doctor/me/documents/${created.body.id}`).set(a.h)).status).toBe(204);
      expect(storage.files.has(row.fileKey)).toBe(false);
      expect(await db.select().from(doctorDocuments)).toHaveLength(0);
      expect((await request(app).delete(`/api/doctor/me/documents/${created.body.id}`).set(a.h)).status).toBe(404);
      expect((await request(app).delete("/api/doctor/me/documents/not-a-uuid").set(a.h)).status).toBe(404);
    });

    it("still removes the document row if storage.remove fails", async () => {
      const a = await setup();
      const created = await upload(a.h, "mine", PDF, "application/pdf");
      const bad = { ...storage, remove: async () => { throw new Error("storage down"); } };
      const app2 = createApp({ ...deps, storage: bad });
      expect((await request(app2).delete(`/api/doctor/me/documents/${created.body.id}`).set(a.h)).status).toBe(204);
      expect(await db.select().from(doctorDocuments)).toHaveLength(0);
    });
  });
});
