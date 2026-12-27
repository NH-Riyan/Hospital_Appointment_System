import request from "supertest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { auditLogs, labTests, users } from "../src/db/schema";
import { auth, fakeStorage, makeAdmin, makeDoctor, makePatient, payLabOrder, resetDb, testDeps } from "./helpers";

const storage = fakeStorage();
const deps = testDeps({ storage });
const { db } = deps;
const app = createApp(deps);
const PDF = Buffer.from("%PDF-1.4 test");

beforeEach(async () => {
  await resetDb(db);
  storage.files.clear();
});

async function makeStaff() {
  const uid = randomUUID();
  await db.insert(users).values({ firebaseUid: uid, email: `${uid}@test.local`, role: "staff", name: "Staff" });
  return uid;
}
async function adminUid() {
  return (await makeAdmin(db)).user.firebaseUid;
}

const list = (uid: string) => request(app).get("/api/admin/lab-tests").set(auth(uid));
const create = (uid: string, body: object) => request(app).post("/api/admin/lab-tests").set(auth(uid)).send(body);
const patch = (uid: string, code: string, body: object) =>
  request(app).patch(`/api/admin/lab-tests/${code}`).set(auth(uid)).send(body);
const del = (uid: string, code: string) => request(app).delete(`/api/admin/lab-tests/${code}`).set(auth(uid));
const actions = async () => (await db.select().from(auditLogs)).map((r) => r.action).sort();

describe("lab test management", () => {
  it("admin can list (with isActive/everOrdered, by name) and create", async () => {
    const ad = await adminUid();
    const res = await list(ad);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(14);
    expect(res.body[0]).toMatchObject({ isActive: true, everOrdered: false });
    const names = res.body.map((t: { name: string }) => t.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    const c = await create(ad, { name: "  Dengue NS1  ", price: 900, category: "blood_test" });
    expect(c.status).toBe(201);
    expect(c.body).toEqual({ code: "dengue-ns1", name: "Dengue NS1", price: 900, category: "blood_test", isActive: true, everOrdered: false });
  });

  it("patients and doctors get 403, anonymous 401", async () => {
    const p = await makePatient(db);
    const d = await makeDoctor(db);
    for (const uid of [p.user.firebaseUid, d.user.firebaseUid]) {
      expect((await list(uid)).status).toBe(403);
      expect((await create(uid, { name: "Abc", price: 10, category: "other" })).status).toBe(403);
      expect((await patch(uid, "cbc", { isActive: false })).status).toBe(403);
      expect((await del(uid, "cbc")).status).toBe(403);
    }
    expect((await request(app).get("/api/admin/lab-tests")).status).toBe(401);
  });

  it("validates create input and suffixes colliding codes", async () => {
    const ad = await adminUid();
    expect((await create(ad, { name: "A", price: 10, category: "other" })).status).toBe(400);
    expect((await create(ad, { name: "Valid", price: 0, category: "other" })).status).toBe(400);
    expect((await create(ad, { name: "Valid", price: 100001, category: "other" })).status).toBe(400);
    expect((await create(ad, { name: "Valid", price: 10.5, category: "other" })).status).toBe(400);
    expect((await create(ad, { name: "Valid", price: 10, category: "bogus" })).status).toBe(400);
    expect((await create(ad, { name: "Valid", price: 10, category: "other", extra: 1 })).status).toBe(400);
    // "C B C" slugs to "c-b-c"; "CBC!" slugs to "cbc" which is taken by the seed -> "cbc-2"
    const a = await create(ad, { name: "CBC!", price: 10, category: "other" });
    expect(a.body.code).toBe("cbc-2");
    const b = await create(ad, { name: "CBC?", price: 10, category: "other" });
    expect(b.body.code).toBe("cbc-3");
  });

  it("rejects a duplicate name case-insensitively on create and patch", async () => {
    const ad = await adminUid();
    const r = await create(ad, { name: "lipid PROFILE", price: 10, category: "other" });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("duplicate_test");
    const p = await patch(ad, "cbc", { name: "ecg" });
    expect(p.status).toBe(409);
    expect(p.body.error.code).toBe("duplicate_test");
    // renaming to its own name in another case is fine
    expect((await patch(ad, "ecg", { name: "Ecg" })).body.name).toBe("Ecg");
  });

  it("lab staff cannot list, add, change or delete lab tests; nothing is written", async () => {
    const s = await makeStaff();
    expect((await list(s)).status).toBe(403);
    expect((await create(s, { name: "Dengue NS1", price: 900, category: "blood_test" })).status).toBe(403);
    expect((await patch(s, "cbc", { name: "X Ray" })).status).toBe(403);
    expect((await patch(s, "cbc", { isActive: false })).status).toBe(403);
    expect((await patch(s, "cbc", { price: 900 })).status).toBe(403);
    expect((await del(s, "cbc")).status).toBe(403);
    expect(await db.select().from(labTests).where(eq(labTests.code, "dengue-ns1"))).toHaveLength(0);
    const [row] = await db.select().from(labTests).where(eq(labTests.code, "cbc"));
    expect(row).toMatchObject({ price: 500, name: "Complete Blood Count (CBC)" });
    expect(await actions()).toEqual([]);
  });

  it("admin can rename, recategorise, toggle and change price", async () => {
    const ad = await adminUid();
    const r = await patch(ad, "cbc", { name: "CBC Full", category: "other" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ code: "cbc", name: "CBC Full", category: "other", price: 500 });
    const p = await patch(ad, "cbc", { price: 900 });
    expect(p.status).toBe(200);
    expect(p.body.price).toBe(900);
    expect((await patch(ad, "cbc", {})).status).toBe(400);
    expect((await patch(ad, "cbc", { code: "zzz" })).status).toBe(400);
    expect((await patch(ad, "cbc", { category: "bogus" })).status).toBe(400);
    expect((await patch(ad, "cbc", { price: 0 })).status).toBe(400);
    const nf = await patch(ad, "nope", { isActive: false });
    expect(nf.status).toBe(404);
    expect(nf.body.error.code).toBe("not_found");
  });

  it("a disabled test disappears from GET /lab-tests and ordering, then returns when enabled", async () => {
    const s = await adminUid();
    const pt = await makePatient(db);
    expect((await patch(s, "cbc", { isActive: false })).body.isActive).toBe(false);
    const pub = await request(app).get("/api/lab-tests");
    expect(pub.body.map((t: { code: string }) => t.code)).not.toContain("cbc");
    const o = await request(app).post("/api/lab-orders").set(auth(pt.user.firebaseUid)).send({ testCodes: ["cbc"] });
    expect(o.status).toBe(400);
    expect(o.body.error.code).toBe("unknown_test");
    await patch(s, "cbc", { isActive: true });
    expect((await request(app).get("/api/lab-tests")).body.map((t: { code: string }) => t.code)).toContain("cbc");
  });

  it("old orders stay readable and reports still derive category after the test is disabled", async () => {
    const ad = await adminUid();
    const pt = await makePatient(db);
    const o = await request(app).post("/api/lab-orders").set(auth(pt.user.firebaseUid)).send({ testCodes: ["cbc"] });
    expect(o.status).toBe(201);
    expect((await patch(ad, "cbc", { isActive: false })).status).toBe(200);
    const mine = await request(app).get("/api/lab-orders/mine").set(auth(pt.user.firebaseUid));
    expect(mine.status).toBe(200);
    expect(mine.body[0].tests.map((t: { code: string }) => t.code)).toEqual(["cbc"]);
    const st = await makeStaff();
    expect((await payLabOrder(app, st, o.body.id)).status).toBe(200);
    const rep = await request(app)
      .post(`/api/admin/lab-orders/${o.body.id}/report`)
      .set(auth(st))
      .field("title", "CBC")
      .attach("file", PDF, { filename: "r.pdf", contentType: "application/pdf" });
    expect(rep.status).toBe(201);
    expect(rep.body.category).toBe("blood_test");
  });

  it("deletes a never-ordered test, refuses an ordered one, 404 for unknown", async () => {
    const ad = await adminUid();
    const pt = await makePatient(db);
    await create(ad, { name: "Temp Test", price: 100, category: "other" });
    expect((await del(ad, "temp-test")).status).toBe(204);
    expect(await db.select().from(labTests).where(eq(labTests.code, "temp-test"))).toHaveLength(0);
    await request(app).post("/api/lab-orders").set(auth(pt.user.firebaseUid)).send({ testCodes: ["ecg"] });
    const r = await del(ad, "ecg");
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("test_in_use");
    expect((await list(ad)).body.find((t: { code: string }) => t.code === "ecg").everOrdered).toBe(true);
    expect((await del(ad, "nope")).status).toBe(404);
  });

  it("writes audit rows with the right actions and change metadata", async () => {
    const ad = await adminUid();
    await create(ad, { name: "Temp Test", price: 100, category: "other" });
    await patch(ad, "temp-test", { isActive: false });
    await patch(ad, "temp-test", { isActive: true });
    await patch(ad, "temp-test", { price: 150, name: "Temp Test", category: "xray" });
    await del(ad, "temp-test");
    expect(await actions()).toEqual(["lab_test.create", "lab_test.delete", "lab_test.disable", "lab_test.enable", "lab_test.update"]);
    const [upd] = await db.select().from(auditLogs).where(eq(auditLogs.action, "lab_test.update"));
    expect(upd.targetType).toBe("lab_test");
    expect(upd.targetId).toBe("temp-test");
    expect(upd.metadata).toEqual({ changes: { price: { from: 100, to: 150 }, category: { from: "other", to: "xray" } } });
  });
});
