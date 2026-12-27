import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { config } from "../src/config";
import { eq } from "drizzle-orm";
import { createApp } from "../src/app";
import { authenticate, requireRole } from "../src/auth/middleware";
import { doctors, patients, users } from "../src/db/schema";
import { promoteToAdmin } from "../src/modules/users/admin-bootstrap";
import { errorHandler } from "../src/lib/errors";
import { auth, makeAdmin, makePatient, resetDb, testDeps } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

describe("auth", () => {
  beforeEach(() => resetDb(db));

  it("returns 401 with no header", async () => {
    const res = await request(app).get("/api/me");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("unauthenticated");
  });

  it("returns 401 for a bad bearer token", async () => {
    const res = await request(app).get("/api/me").set("Authorization", "Bearer garbage");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("unauthenticated");
  });

  it("keeps the health route public", async () => {
    expect((await request(app).get("/api/health")).status).toBe(200);
  });

  it("returns 404 not_registered for a valid token without registration", async () => {
    const res = await request(app).get("/api/me").set(auth("u1"));
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("not_registered");
  });

  it("registers a patient with a self patient row and P-000001", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .set(auth("u1"))
      .send({ role: "patient", name: "Rahim", phone: "01700-000 000" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      role: "patient",
      name: "Rahim",
      email: "u1@test.local",
      photoUrl: null,
      patientCode: "P-000001",
    });
    expect(res.body.patientId).toEqual(expect.any(String));
    expect(res.body).not.toHaveProperty("doctorId");
    const rows = await db.select().from(patients).where(eq(patients.id, res.body.patientId));
    expect(rows[0]).toMatchObject({ relation: "self", fullName: "Rahim", accountUserId: res.body.id, phone: "01700000000" });

    const me = await request(app).get("/api/me").set(auth("u1"));
    expect(me.status).toBe(200);
    expect(me.body).toEqual(res.body);
  });

  it("PATCH /me sets and clears the profile photo (https only, strict body)", async () => {
    await request(app).post("/api/auth/register").set(auth("u1")).send({ role: "patient", name: "Rahim" });
    const set = await request(app).patch("/api/me").set(auth("u1")).send({ photoUrl: "https://i.ibb.co/abc/me.png" });
    expect(set.status).toBe(200);
    expect(set.body).toMatchObject({ photoUrl: "https://i.ibb.co/abc/me.png", patientCode: "P-000001" });
    expect((await request(app).get("/api/me").set(auth("u1"))).body.photoUrl).toBe("https://i.ibb.co/abc/me.png");
    for (const bad of [{ photoUrl: "http://x.test/a.png" }, { photoUrl: "javascript:alert(1)" }, { photoUrl: "not a url" }, {}, { photoUrl: "https://x.test/a.png", name: "x" }]) {
      expect((await request(app).patch("/api/me").set(auth("u1")).send(bad)).status).toBe(400);
    }
    const cleared = await request(app).patch("/api/me").set(auth("u1")).send({ photoUrl: null });
    expect(cleared.body.photoUrl).toBeNull();
    expect((await request(app).patch("/api/me").send({ photoUrl: null })).status).toBe(401);
    expect((await request(app).patch("/api/me").set(auth("nobody")).send({ photoUrl: null })).status).toBe(404);
  });

  it("lets unverified emails through when verification is not required", async () => {
    const res = await request(app).post("/api/auth/register").set(auth("unverified2")).send({ role: "patient", name: "Karim" });
    expect(res.status).toBe(201);
  });

  it("rejects unverified emails with 403 email_not_verified on register and /me", async () => {
    config.REQUIRE_EMAIL_VERIFICATION = true;
    onTestFinished(() => {
      config.REQUIRE_EMAIL_VERIFICATION = false;
    });
    const reg = await request(app).post("/api/auth/register").set(auth("unverified1")).send({ role: "patient", name: "Rahim" });
    expect(reg.status).toBe(403);
    expect(reg.body.error.code).toBe("email_not_verified");
    expect((await request(app).get("/api/me").set(auth("unverified1"))).body.error.code).toBe("email_not_verified");
    expect((await request(app).get("/api/patients/me").set(auth("unverified1"))).status).toBe(403);
  });

  it("returns 409 on a second register with the same token", async () => {
    await request(app).post("/api/auth/register").set(auth("u1")).send({ role: "patient", name: "A" });
    const res = await request(app).post("/api/auth/register").set(auth("u1")).send({ role: "patient", name: "A" });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("already_registered");
  });

  it("registers a doctor with draft status and no patient row", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .set(auth("d1"))
      .send({ role: "doctor", name: "Dr Who", photoUrl: "https://img.test/a.png" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ role: "doctor", doctorStatus: "draft", photoUrl: "https://img.test/a.png" });
    expect(res.body.doctorId).toEqual(expect.any(String));
    expect(res.body).not.toHaveProperty("patientId");
    expect(await db.select().from(doctors)).toHaveLength(1);
    expect(await db.select().from(patients)).toHaveLength(0);
  });

  it("rejects role admin (and invalid bodies) with 400", async () => {
    for (const body of [
      { role: "admin", name: "X" },
      { role: "patient" },
      { role: "patient", name: "" },
      { role: "patient", name: "x".repeat(121) },
      { role: "patient", name: "X", phone: "1".repeat(21) },
      { role: "patient", name: "X", phone: "0170000000" },
      { role: "patient", name: "X", phone: "+8801700000000" },
      { role: "patient", name: "X", phone: "02700000000" },
      { role: "patient", name: "X", photoUrl: "not a url" },
      { role: "patient", name: "X", photoUrl: "http://img.test/a.png" },
      { role: "patient", name: "X", photoUrl: "javascript:alert(1)" },
      { role: "patient", name: "X", photoUrl: `https://img.test/${"a".repeat(1000)}` },
    ]) {
      const res = await request(app).post("/api/auth/register").set(auth("u1")).send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("validation_error");
    }
    expect(await db.select().from(users)).toHaveLength(0);

    const trimmed = await request(app)
      .post("/api/auth/register")
      .set(auth("u-trim"))
      .send({ role: "patient", name: "Trimmed", photoUrl: "  https://img.test/a.png  " });
    expect(trimmed.status).toBe(201);
    expect(trimmed.body.photoUrl).toBe("https://img.test/a.png");
  });

  it("takes the email from the token and ignores a body email", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .set(auth("u1"))
      .send({ role: "patient", name: "A", email: "x@y.z" });
    expect(res.status).toBe(201);
    expect(res.body.email).toBe("u1@test.local");
    const [row] = await db.select().from(users);
    expect(row.email).toBe("u1@test.local");
  });

  it("returns 409 when the token email is already used by another account", async () => {
    await makePatient(db, "same");
    const verifyToken = async () => ({ uid: "other-uid", email: "same@test.local", emailVerified: true });
    const res = await request(createApp({ ...deps, verifyToken }))
      .post("/api/auth/register")
      .set("Authorization", "Bearer x")
      .send({ role: "patient", name: "A" });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("already_registered");
  });

  it("returns 401 when the verifier rejects (e.g. token without email)", async () => {
    const verifyToken = async () => {
      throw new Error("no email");
    };
    const res = await request(createApp({ ...deps, verifyToken })).get("/api/me").set("Authorization", "Bearer x");
    expect(res.status).toBe(401);
  });

  it("returns 403 account_disabled for inactive users", async () => {
    const { user } = await makePatient(db, "u9");
    await db.update(users).set({ isActive: false }).where(eq(users.id, user.id));
    const res = await request(app).get("/api/me").set(auth("u9"));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("account_disabled");
  });

  it("requireRole gives 404 without a user, 403 on mismatch, passes on match", async () => {
    const mini = express();
    mini.get("/admin", authenticate(deps), requireRole("admin"), (_req, res) => {
      res.json({ ok: true });
    });
    mini.use(errorHandler);
    const unreg = await request(mini).get("/admin").set(auth("nobody"));
    expect(unreg.status).toBe(404);
    expect(unreg.body.error.code).toBe("not_registered");
    const { user: p } = await makePatient(db, "pp");
    const forbidden = await request(mini).get("/admin").set(auth("pp"));
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe("forbidden");
    const { user: a } = await makeAdmin(db);
    const ok = await request(mini).get("/admin").set(auth(a.firebaseUid));
    expect(ok.status).toBe(200);
    expect(p.role).toBe("patient");
  });
});

describe("promoteToAdmin", () => {
  beforeEach(() => resetDb(db));
  const verified = async () => true;

  it("promotes an existing verified user", async () => {
    const { user } = await makePatient(db, "boss");
    expect(await promoteToAdmin(db, user.email, verified)).toBe("promoted");
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row.role).toBe("admin");
  });

  it("matches the email regardless of case and spaces", async () => {
    const { user } = await makePatient(db, "boss");
    expect(await promoteToAdmin(db, `  ${user.email.toUpperCase()} `, verified)).toBe("promoted");
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row.role).toBe("admin");
  });

  it("refuses an account whose email is not verified", async () => {
    const { user } = await makePatient(db, "boss");
    let askedFor = "";
    const unverified = async (uid: string) => ((askedFor = uid), false);
    expect(await promoteToAdmin(db, user.email, unverified)).toBe("unverified");
    expect(askedFor).toBe(user.firebaseUid);
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row.role).toBe("patient");
  });

  it("reports not_found when the user does not exist", async () => {
    expect(await promoteToAdmin(db, "nobody@test.local", verified)).toBe("not_found");
  });
});
