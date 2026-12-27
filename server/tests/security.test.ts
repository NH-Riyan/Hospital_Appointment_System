import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp, parseOrigins } from "../src/app";
import { uploadLimiter } from "../src/lib/rateLimit";
import { auth, fakeStorage, makeDoctor, makePatient, makeStaff, resetDb, testDeps } from "./helpers";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const PDF = Buffer.from("%PDF-1.4 test");

describe("security headers (helmet)", () => {
  const app = createApp(testDeps());

  it("sets x-content-type-options: nosniff and omits x-powered-by on GET /api/health", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("marks API responses as not cacheable", async () => {
    const res = await request(app).get("/api/health");
    expect(res.headers["cache-control"]).toBe("no-store");
  });
});

describe("rate limiting", () => {
  const storage = fakeStorage();
  const db = testDeps().db;

  beforeEach(async () => {
    await resetDb(db);
    storage.files.clear();
  });

  it("apiLimiter returns 429 rate_limited after the limit and skips GET /api/health", async () => {
    const limitedApp = createApp(testDeps({ db, storage, rateLimit: true, rateLimits: { api: 2 } }));

    for (let i = 0; i < 4; i++) {
      const h = await request(limitedApp).get("/api/health");
      expect(h.status).toBe(200);
    }

    const r1 = await request(limitedApp).get("/api/departments");
    expect(r1.status).toBe(200);
    expect(r1.headers["ratelimit"]).toBeDefined();
    expect(r1.headers["ratelimit-policy"]).toBeDefined();
    expect(r1.headers["x-ratelimit-limit"]).toBeUndefined();

    const r2 = await request(limitedApp).get("/api/departments");
    expect(r2.status).toBe(200);

    const r3 = await request(limitedApp).get("/api/departments");
    expect(r3.status).toBe(429);
    expect(r3.body).toEqual({
      error: {
        code: "rate_limited",
        message: "Too many requests. Please wait a moment and try again.",
      },
    });
  });

  it("registerLimiter returns 429 rate_limited after the limit on POST /api/auth/register", async () => {
    const limitedApp = createApp(testDeps({ db, storage, rateLimit: true, rateLimits: { api: 100, register: 2 } }));

    const r1 = await request(limitedApp).post("/api/auth/register").set(auth("reg-1")).send({ role: "patient", name: "One" });
    expect(r1.status).toBe(201);

    const r2 = await request(limitedApp).post("/api/auth/register").set(auth("reg-2")).send({ role: "patient", name: "Two" });
    expect(r2.status).toBe(201);

    const r3 = await request(limitedApp).post("/api/auth/register").set(auth("reg-3")).send({ role: "patient", name: "Three" });
    expect(r3.status).toBe(429);
    expect(r3.body).toEqual({
      error: {
        code: "rate_limited",
        message: "Too many requests. Please wait a moment and try again.",
      },
    });
  });

  it("uploadLimiter enforces the limit per signed-in user id across upload routes", async () => {
    const limitedApp = createApp(testDeps({ db, storage, rateLimit: true, rateLimits: { api: 100, upload: 2 } }));
    const p1 = await makePatient(db);
    const p2 = await makePatient(db);
    const doc = await makeDoctor(db, { status: "draft" });
    const adm = await makeStaff(db);

    const uploadRecord = (uid: string) =>
      request(limitedApp)
        .post("/api/records")
        .set(auth(uid))
        .field("category", "blood_test")
        .field("title", "CBC")
        .attach("file", PDF, { filename: "cbc.pdf", contentType: "application/pdf" });

    expect((await uploadRecord(p1.user.firebaseUid)).status).toBe(201);
    expect((await uploadRecord(p1.user.firebaseUid)).status).toBe(201);
    const blocked = await uploadRecord(p1.user.firebaseUid);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("rate_limited");

    // Different signed-in user on the same IP still has their own quota.
    expect((await uploadRecord(p2.user.firebaseUid)).status).toBe(201);

    // Doctor documents upload route is also protected by uploadLimiter.
    const uploadDoc = () =>
      request(limitedApp)
        .post("/api/doctor/me/documents")
        .set(auth(doc.user.firebaseUid))
        .field("label", "MBBS")
        .attach("file", PDF, { filename: "deg.pdf", contentType: "application/pdf" });
    expect((await uploadDoc()).status).toBe(201);
    expect((await uploadDoc()).status).toBe(201);
    expect((await uploadDoc()).status).toBe(429);

    // Lab staff direct records upload route is also protected by uploadLimiter.
    const uploadAdminRec = () =>
      request(limitedApp)
        .post("/api/admin/records")
        .set(auth(adm.user.firebaseUid))
        .field("patientId", p1.patient.id)
        .field("category", "xray")
        .field("title", "Chest")
        .attach("file", PDF, { filename: "xray.pdf", contentType: "application/pdf" });
    expect((await uploadAdminRec()).status).toBe(201);
    expect((await uploadAdminRec()).status).toBe(201);
    expect((await uploadAdminRec()).status).toBe(429);
  });

  it("uploadLimiter falls back to IP when unauthenticated", async () => {
    const mini = express();
    mini.locals.rateLimit = true;
    mini.post("/up", uploadLimiter(1), (_req, res) => res.json({ ok: true }));

    expect((await request(mini).post("/up")).status).toBe(200);
    const second = await request(mini).post("/up");
    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe("rate_limited");
  });
});

describe("upload content check (magic bytes)", () => {
  const storage = fakeStorage();
  const deps = testDeps({ storage });
  const { db } = deps;
  const app = createApp(deps);

  beforeEach(async () => {
    await resetDb(db);
    storage.files.clear();
  });

  it("rejects a .pdf upload containing PNG bytes with 415 file_content_mismatch", async () => {
    const p = await makePatient(db);
    const res = await request(app)
      .post("/api/records")
      .set(auth(p.user.firebaseUid))
      .field("category", "blood_test")
      .field("title", "Fake PDF")
      .attach("file", PNG, { filename: "fake.pdf", contentType: "application/pdf" });

    expect(res.status).toBe(415);
    expect(res.body).toEqual({
      error: {
        code: "file_content_mismatch",
        message: "The file content does not match its type. Upload a real PDF, JPEG or PNG.",
      },
    });
    expect(storage.files.size).toBe(0);
  });

  it("accepts a real PNG signature with image/png and a real JPEG signature with image/jpeg", async () => {
    const p = await makePatient(db);
    const pngRes = await request(app)
      .post("/api/records")
      .set(auth(p.user.firebaseUid))
      .field("category", "xray")
      .field("title", "Scan PNG")
      .attach("file", PNG, { filename: "scan.png", contentType: "image/png" });
    expect(pngRes.status).toBe(201);
    expect(pngRes.body.mimeType).toBe("image/png");

    const jpgRes = await request(app)
      .post("/api/records")
      .set(auth(p.user.firebaseUid))
      .field("category", "xray")
      .field("title", "Scan JPG")
      .attach("file", JPEG, { filename: "scan.jpg", contentType: "image/jpeg" });
    expect(jpgRes.status).toBe(201);
    expect(jpgRes.body.mimeType).toBe("image/jpeg");
  });
});

describe("parseOrigins", () => {
  it("keeps a single origin as a string and drops a trailing slash", () => {
    expect(parseOrigins("https://medicare.example/")).toBe("https://medicare.example");
  });

  it("splits a comma-separated list", () => {
    expect(parseOrigins("https://a.example, https://b.example ,")).toEqual([
      "https://a.example",
      "https://b.example",
    ]);
  });
});
