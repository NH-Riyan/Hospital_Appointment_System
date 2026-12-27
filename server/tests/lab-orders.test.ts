import request from "supertest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { auditLogs, labOrders, labTests, medicalRecords, notifications, patients, users } from "../src/db/schema";
import { LAB_TEST_SEED } from "../src/modules/lab-orders/catalog";
import { CATEGORIES } from "../src/modules/records/dto";
import { auth, fakeStorage, makeAdmin, makePatient, payLabOrder, resetDb, testDeps } from "./helpers";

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
  const [user] = await db
    .insert(users)
    .values({ firebaseUid: uid, email: `${uid}@test.local`, role: "staff", name: "Staff" })
    .returning();
  return { user, uid };
}

async function admin() {
  const { user } = await makeAdmin(db);
  return { user, uid: user.firebaseUid };
}

async function patientSetup() {
  const p = await makePatient(db);
  return { ...p, uid: p.user.firebaseUid };
}

const order = (uid: string, body: object) => request(app).post("/api/lab-orders").set(auth(uid)).send(body);

// Pays first (errors from paying are ignored: wrong id, wrong role, already paid) so report tests exercise the upload.
async function rawReport(uid: string, id: string, fields: Record<string, string> = {}, file: Buffer | null = PDF) {
  await payLabOrder(app, uid, id);
  let r = request(app).post(`/api/admin/lab-orders/${id}/report`).set(auth(uid));
  for (const [k, v] of Object.entries(fields)) r = r.field(k, v);
  if (file) r = r.attach("file", file, { filename: "r.pdf", contentType: "application/pdf" });
  return r;
}

async function report(uid: string, id: string, fields: Record<string, string> = {}, file: Buffer | null = PDF) {
  return rawReport(uid, id, { category: "blood_test", title: "Lab report", ...fields }, file);
}

describe("lab catalog", () => {
  it("has unique codes, positive integer prices, and valid categories", () => {
    const codes = LAB_TEST_SEED.map((t) => t.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const t of LAB_TEST_SEED) {
      expect(t.code).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(Number.isInteger(t.price) && t.price > 0).toBe(true);
      expect(CATEGORIES).toContain(t.category);
    }
  });

  it("GET /api/lab-tests is public and includes category", async () => {
    const res = await request(app).get("/api/lab-tests");
    expect(res.status).toBe(200);
    const expected = [...LAB_TEST_SEED]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ code, name, price, category }) => ({ code, name, price, category }));
    expect(res.body).toEqual(expected);
    expect(res.body.find((t: { code: string }) => t.code === "lipid-profile")?.category).toBe("blood_test");
    expect(res.body.find((t: { code: string }) => t.code === "xray-chest-pa")?.category).toBe("xray");
    expect(res.body.find((t: { code: string }) => t.code === "ecg")?.category).toBe("other");
  });
});

describe("db-backed lab catalog", () => {
  it("omits disabled tests from the list and rejects ordering them", async () => {
    await db.update(labTests).set({ isActive: false }).where(eq(labTests.code, "cbc"));
    const list = await request(app).get("/api/lab-tests");
    expect(list.status).toBe(200);
    expect(list.body.map((t: { code: string }) => t.code)).not.toContain("cbc");
    expect(list.body).toHaveLength(LAB_TEST_SEED.length - 1);
    const { uid } = await patientSetup();
    const res = await order(uid, { testCodes: ["cbc"] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("unknown_test");
  });

  it("marks ordered tests as ever_ordered", async () => {
    const { uid } = await patientSetup();
    expect((await order(uid, { testCodes: ["cbc", "ecg"] })).status).toBe(201);
    const rows = await db.select({ code: labTests.code, everOrdered: labTests.everOrdered }).from(labTests);
    const flagged = rows.filter((r) => r.everOrdered).map((r) => r.code).sort();
    expect(flagged).toEqual(["cbc", "ecg"]);
  });
});

describe("POST /api/lab-orders", () => {
  it("creates an order with a price snapshot and total", async () => {
    const { uid, patient } = await patientSetup();
    const res = await order(uid, { testCodes: ["cbc", "lipid-profile", "cbc"] });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ patientId: patient.id, status: "pending", total: 1300 });
    expect(res.body.tests).toEqual([
      { code: "cbc", name: "Complete Blood Count (CBC)", price: 500 },
      { code: "lipid-profile", name: "Lipid Profile", price: 800 },
    ]);
    expect(typeof res.body.createdAt).toBe("string");
  });

  it("rejects unknown codes with details", async () => {
    const { uid } = await patientSetup();
    const res = await order(uid, { testCodes: ["cbc", "nope"] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("unknown_test");
    expect(JSON.stringify(res.body.error.details)).toContain("nope");
  });

  it("rejects empty and more than 10 codes", async () => {
    const { uid } = await patientSetup();
    expect((await order(uid, { testCodes: [] })).status).toBe(400);
    expect((await order(uid, {})).status).toBe(400);
    const eleven = LAB_TEST_SEED.slice(0, 11).map((t) => t.code);
    expect((await order(uid, { testCodes: eleven })).status).toBe(400);
  });

  it("403 for another account's patientId, ok for own dependent", async () => {
    const a = await patientSetup();
    const b = await patientSetup();
    expect((await order(a.uid, { testCodes: ["ecg"], patientId: b.patient.id })).status).toBe(403);
    const [dep] = await db
      .insert(patients)
      .values({ accountUserId: a.user.id, relation: "child", fullName: "Kid" })
      .returning();
    const ok = await order(a.uid, { testCodes: ["ecg"], patientId: dep.id });
    expect(ok.status).toBe(201);
    expect(ok.body.patientId).toBe(dep.id);
  });

  it("requires auth and patient role", async () => {
    expect((await request(app).post("/api/lab-orders").send({ testCodes: ["cbc"] })).status).toBe(401);
    const { uid } = await admin();
    expect((await order(uid, { testCodes: ["cbc"] })).status).toBe(403);
  });
});

describe("GET /api/lab-orders/mine", () => {
  it("lists own orders newest first with null reportRecordId, only own", async () => {
    const a = await patientSetup();
    const b = await patientSetup();
    const first = await order(a.uid, { testCodes: ["cbc"] });
    const second = await order(a.uid, { testCodes: ["ecg", "crp"] });
    await order(b.uid, { testCodes: ["cbc"] });
    const res = await request(app).get("/api/lab-orders/mine").set(auth(a.uid));
    expect(res.status).toBe(200);
    expect(res.body.map((o: { id: string }) => o.id)).toEqual([second.body.id, first.body.id]);
    expect(res.body[0]).toMatchObject({ total: 950, status: "pending", completedAt: null, reportRecordId: null });
  });
});

describe("lab staff report upload", () => {
  it("completes the order and the record shows in the patient library as hospital", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const o = await order(a.uid, { testCodes: ["cbc", "lft"] });
    const res = await report(ad.uid, o.body.id, { title: "CBC + LFT", testDate: "2026-12-17" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ patientId: a.patient.id, source: "hospital", title: "CBC + LFT", testDate: "2026-12-17" });
    expect(JSON.stringify(res.body)).not.toContain("fileKey");

    const [row] = await db.select().from(labOrders).where(eq(labOrders.id, o.body.id));
    expect(row.status).toBe("completed");
    expect(row.completedAt).not.toBeNull();
    const [rec] = await db.select().from(medicalRecords).where(eq(medicalRecords.id, res.body.id));
    expect(rec.labOrderId).toBe(o.body.id);
    expect(rec.uploadedByUserId).toBe(ad.user.id);
    expect(rec.fileKey.startsWith(`records/${a.patient.id}/`)).toBe(true);

    const mine = await request(app).get("/api/records/mine").set(auth(a.uid));
    expect(mine.body.map((r: { id: string; source: string }) => [r.id, r.source])).toEqual([[res.body.id, "hospital"]]);
    const orders = await request(app).get("/api/lab-orders/mine").set(auth(a.uid));
    expect(orders.body[0]).toMatchObject({ status: "completed", reportRecordId: res.body.id });
    expect(orders.body[0].completedAt).not.toBeNull();
  });

  it("staff can upload too", async () => {
    const a = await patientSetup();
    const s = await makeStaff();
    const o = await order(a.uid, { testCodes: ["ecg"] });
    expect((await report(s.uid, o.body.id)).status).toBe(201);
  });

  it("second upload on the same order is 409 and leaves no extra file or record", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const o = await order(a.uid, { testCodes: ["cbc"] });
    expect((await report(ad.uid, o.body.id)).status).toBe(201);
    const again = await report(ad.uid, o.body.id);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("order_not_pending");
    expect(storage.files.size).toBe(1);
    expect(await db.select().from(medicalRecords)).toHaveLength(1);
  });

  it("concurrent uploads: exactly one wins", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const o = await order(a.uid, { testCodes: ["cbc"] });
    const [r1, r2] = await Promise.all([report(ad.uid, o.body.id), report(ad.uid, o.body.id)]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
    expect(storage.files.size).toBe(1);
    expect(await db.select().from(medicalRecords)).toHaveLength(1);
  });

  it("cancelled order is 409 and file is removed", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const o = await order(a.uid, { testCodes: ["cbc"] });
    await db.update(labOrders).set({ status: "cancelled" }).where(eq(labOrders.id, o.body.id));
    const res = await report(ad.uid, o.body.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("order_not_pending");
    expect(storage.files.size).toBe(0);
  });

  it("a completed or cancelled order is refused before the file is stored", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const realPut = storage.put;
    let puts = 0;
    storage.put = async (...args) => {
      puts += 1;
      return realPut(...args);
    };
    try {
      for (const status of ["completed", "cancelled"] as const) {
        const o = await order(a.uid, { testCodes: ["cbc"] });
        await db.update(labOrders).set({ status }).where(eq(labOrders.id, o.body.id));
        const res = await report(ad.uid, o.body.id);
        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe("order_not_pending");
      }
      expect(puts).toBe(0);
    } finally {
      storage.put = realPut;
    }
  });

  it("order detail carries the report category derived from every lab test, disabled ones included", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const o = await order(a.uid, { testCodes: ["cbc"] });
    await db.update(labTests).set({ isActive: false }).where(eq(labTests.code, "cbc"));
    const res = await request(app).get(`/api/admin/lab-orders/${o.body.id}`).set(auth(ad.uid));
    expect(res.status).toBe(200);
    expect(res.body.derivedCategory).toBe("blood_test");
  });

  it("404 for malformed or unknown order id", async () => {
    const ad = await makeStaff();
    expect((await report(ad.uid, "nope")).status).toBe(404);
    expect((await report(ad.uid, randomUUID())).status).toBe(404);
    expect(storage.files.size).toBe(0);
  });

  it("validates fields and file", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const o = await order(a.uid, { testCodes: ["cbc"] });
    expect((await report(ad.uid, o.body.id, { category: "bogus" })).status).toBe(400);
    expect((await report(ad.uid, o.body.id, { title: "x".repeat(121) })).status).toBe(400);
    expect((await report(ad.uid, o.body.id, { testDate: "2026-12-19" })).status).toBe(400);
    expect((await report(ad.uid, o.body.id, {}, null)).status).toBe(400);
    const [row] = await db.select().from(labOrders).where(eq(labOrders.id, o.body.id));
    expect(row.status).toBe("paid");
    expect(storage.files.size).toBe(0);
  });

  it("derives category blood_test when all tests are blood tests", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const o = await order(a.uid, { testCodes: ["lipid-profile", "kft"] });
    const res = await rawReport(ad.uid, o.body.id);
    expect(res.status).toBe(201);
    expect(res.body.category).toBe("blood_test");
  });

  it("keeps the category when a test is renamed after the order was placed", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const o = await order(a.uid, { testCodes: ["lipid-profile", "kft"] });
    await db.update(labTests).set({ name: "Lipid panel" }).where(eq(labTests.code, "lipid-profile"));
    const res = await rawReport(ad.uid, o.body.id);
    expect(res.status).toBe(201);
    expect(res.body.category).toBe("blood_test");
  });

  it("derives category other for mixed categories (blood + xray) or unknown test names", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const mixed = await order(a.uid, { testCodes: ["cbc", "xray-chest-pa"] });
    const resMixed = await rawReport(ad.uid, mixed.body.id);
    expect(resMixed.status).toBe(201);
    expect(resMixed.body.category).toBe("other");

    const [customOrder] = await db
      .insert(labOrders)
      .values({ patientId: a.patient.id, tests: [{ name: "Unknown Panel", price: 500 }] })
      .returning();
    const resUnknown = await rawReport(ad.uid, customOrder.id);
    expect(resUnknown.status).toBe(201);
    expect(resUnknown.body.category).toBe("other");
  });

  it("lets an explicit category override the derived category", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const o = await order(a.uid, { testCodes: ["cbc", "lipid-profile"] });
    const res = await rawReport(ad.uid, o.body.id, { category: "other" });
    expect(res.status).toBe(201);
    expect(res.body.category).toBe("other");
  });

  it("defaults title to joined test names + ' report' (truncated to 120 chars) and keeps explicit title", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const o1 = await order(a.uid, { testCodes: ["lipid-profile", "kft"] });
    const r1 = await rawReport(ad.uid, o1.body.id);
    expect(r1.status).toBe(201);
    expect(r1.body.title).toBe("Lipid Profile + Kidney Function Test (KFT) report");

    const o2 = await order(a.uid, { testCodes: ["lipid-profile", "kft"] });
    const r2 = await rawReport(ad.uid, o2.body.id, { title: "   " });
    expect(r2.status).toBe(201);
    expect(r2.body.title).toBe("Lipid Profile + Kidney Function Test (KFT) report");

    const o3 = await order(a.uid, {
      testCodes: ["cbc", "lipid-profile", "lft", "kft", "thyroid-profile", "ultrasound-abdomen"],
    });
    const r3 = await rawReport(ad.uid, o3.body.id);
    expect(r3.status).toBe(201);
    expect(r3.body.title.length).toBeLessThanOrEqual(120);
    expect(r3.body.title.startsWith("Complete Blood Count (CBC) + Lipid Profile")).toBe(true);

    const o4 = await order(a.uid, { testCodes: ["cbc"] });
    const r4 = await rawReport(ad.uid, o4.body.id, { title: "Fasting CBC panel" });
    expect(r4.status).toBe(201);
    expect(r4.body.title).toBe("Fasting CBC panel");
  });

  it("a failed transaction removes the uploaded file and keeps the order paid", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const o = await order(a.uid, { testCodes: ["cbc"] });
    const failing = new Proxy(db, {
      get(t, p) {
        if (p === "transaction") return async () => { throw new Error("boom"); };
        const v = (t as never)[p];
        return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(t) : v;
      },
    });
    expect((await payLabOrder(app, ad.uid, o.body.id)).status).toBe(200);
    const failApp = createApp({ ...deps, db: failing });
    const res = await request(failApp)
      .post(`/api/admin/lab-orders/${o.body.id}/report`)
      .set(auth(ad.uid))
      .field("category", "blood_test")
      .field("title", "x")
      .attach("file", PDF, { filename: "r.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(500);
    expect(storage.files.size).toBe(0);
    const [row] = await db.select().from(labOrders).where(eq(labOrders.id, o.body.id));
    expect(row.status).toBe("paid");
  });

  it("patient is forbidden on every admin lab route", async () => {
    const a = await patientSetup();
    const id = randomUUID();
    expect((await report(a.uid, id)).status).toBe(403);
    expect((await request(app).get("/api/admin/lab-orders").set(auth(a.uid))).status).toBe(403);
    expect((await request(app).get("/api/admin/patients/lookup?code=P-000001").set(auth(a.uid))).status).toBe(403);
    expect((await request(app).post("/api/admin/records").set(auth(a.uid)).field("patientId", a.patient.id)).status).toBe(403);
  });

  it("admin sees lab orders but cannot take payment, upload, cancel, look up a patient or upload directly", async () => {
    const a = await patientSetup();
    const ad = await admin();
    const s = await makeStaff();
    const o = await order(a.uid, { testCodes: ["cbc"] });
    const id = o.body.id as string;
    expect((await request(app).get("/api/admin/lab-orders").set(auth(ad.uid))).status).toBe(200);
    expect((await request(app).get(`/api/admin/lab-orders/${id}`).set(auth(ad.uid))).status).toBe(200);
    expect((await payLabOrder(app, ad.uid, id)).status).toBe(403);
    expect((await request(app).post(`/api/admin/lab-orders/${id}/cancel`).set(auth(ad.uid)).send({})).status).toBe(403);
    expect((await payLabOrder(app, s.uid, id)).status).toBe(200);
    const up = await request(app)
      .post(`/api/admin/lab-orders/${id}/report`)
      .set(auth(ad.uid))
      .attach("file", PDF, { filename: "r.pdf", contentType: "application/pdf" });
    expect(up.status).toBe(403);
    expect((await request(app).get(`/api/admin/patients/lookup?code=${a.patient.patientCode}`).set(auth(ad.uid))).status).toBe(403);
    expect((await request(app).post("/api/admin/records").set(auth(ad.uid)).field("patientId", a.patient.id)).status).toBe(403);
    const [row] = await db.select().from(labOrders).where(eq(labOrders.id, id));
    expect(row.status).toBe("paid");
    expect(storage.files.size).toBe(0);
  });
});

describe("GET /api/admin/lab-orders", () => {
  it("lists with patient info, filters by status, orders by status rule", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const o1 = await order(a.uid, { testCodes: ["cbc"] });
    const o2 = await order(a.uid, { testCodes: ["ecg"] });
    await report(ad.uid, o1.body.id);

    const all = await request(app).get("/api/admin/lab-orders").set(auth(ad.uid));
    expect(all.status).toBe(200);
    expect(all.body).toMatchObject({
      total: 2,
      page: 1,
      limit: 20,
      counts: { pending: 1, paid: 0, completed: 1, cancelled: 0 },
    });
    expect(all.body.items.map((o: { id: string }) => o.id)).toEqual([o2.body.id, o1.body.id]);
    expect(all.body.items[0].patient).toEqual({ id: a.patient.id, fullName: a.patient.fullName, patientCode: a.patient.patientCode });

    const pending = await request(app).get("/api/admin/lab-orders?status=pending").set(auth(ad.uid));
    expect(pending.body.items.map((o: { id: string }) => o.id)).toEqual([o2.body.id]);
    expect(pending.body.total).toBe(1);
    expect(pending.body.counts).toEqual({ pending: 1, paid: 0, completed: 1, cancelled: 0 });
    const done = await request(app).get("/api/admin/lab-orders?status=completed").set(auth(ad.uid));
    expect(done.body.items.map((o: { id: string }) => o.id)).toEqual([o1.body.id]);
    expect(done.body.counts).toEqual({ pending: 1, paid: 0, completed: 1, cancelled: 0 });

    const o3 = await order(a.uid, { testCodes: ["crp"] });
    const pend2 = await request(app).get("/api/admin/lab-orders?status=pending").set(auth(ad.uid));
    expect(pend2.body.items.map((o: { id: string }) => o.id)).toEqual([o2.body.id, o3.body.id]);
  });

  it("paginates with totals, filters by q (escaped), and keeps counts unaffected", async () => {
    const a = await patientSetup();
    const b = await patientSetup();
    await db.update(patients).set({ fullName: "Ayesha Rahman" }).where(eq(patients.id, a.patient.id));
    await db.update(patients).set({ fullName: "100%_Patient" }).where(eq(patients.id, b.patient.id));
    const ad = await makeStaff();

    const o1 = await order(a.uid, { testCodes: ["cbc"] });
    const o2 = await order(b.uid, { testCodes: ["ecg"] });
    const o3 = await order(a.uid, { testCodes: ["crp"] });
    const o4 = await order(b.uid, { testCodes: ["lft"] });
    await report(ad.uid, o1.body.id);
    await db.update(labOrders).set({ status: "cancelled" }).where(eq(labOrders.id, o4.body.id));

    const expectedCounts = { pending: 2, paid: 0, completed: 1, cancelled: 1 };

    const p1 = await request(app).get("/api/admin/lab-orders?page=1&limit=2").set(auth(ad.uid));
    expect(p1.status).toBe(200);
    expect(p1.body).toMatchObject({ total: 4, page: 1, limit: 2, counts: expectedCounts });
    expect(p1.body.items).toHaveLength(2);

    const p2 = await request(app).get("/api/admin/lab-orders?page=2&limit=2").set(auth(ad.uid));
    expect(p2.body).toMatchObject({ total: 4, page: 2, limit: 2, counts: expectedCounts });
    expect(p2.body.items).toHaveLength(2);

    const byName = await request(app).get("/api/admin/lab-orders?q=ayesha").set(auth(ad.uid));
    expect(byName.status).toBe(200);
    expect(byName.body.total).toBe(2);
    expect(byName.body.items.map((o: { id: string }) => o.id)).toEqual([o3.body.id, o1.body.id]);
    expect(byName.body.counts).toEqual(expectedCounts);

    const byCode = await request(app).get(`/api/admin/lab-orders?q=${b.patient.patientCode}`).set(auth(ad.uid));
    expect(byCode.body.total).toBe(2);
    expect(byCode.body.items.map((o: { id: string }) => o.id)).toEqual([o4.body.id, o2.body.id]);

    const literalPct = await request(app).get(`/api/admin/lab-orders?q=${encodeURIComponent("%_")}`).set(auth(ad.uid));
    expect(literalPct.body.total).toBe(2);
    expect(literalPct.body.items.map((o: { id: string }) => o.id)).toEqual([o4.body.id, o2.body.id]);
    expect(literalPct.body.counts).toEqual(expectedCounts);

    expect((await request(app).get("/api/admin/lab-orders?page=0").set(auth(ad.uid))).status).toBe(400);
    expect((await request(app).get("/api/admin/lab-orders?limit=101").set(auth(ad.uid))).status).toBe(400);
  });

  it("lists completed orders newest report first, whatever the order date", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const older = await order(a.uid, { testCodes: ["cbc"] });
    const newer = await order(a.uid, { testCodes: ["crp"] });
    await report(ad.uid, older.body.id);
    await report(ad.uid, newer.body.id);
    // The older order's report was uploaded last.
    await db.update(labOrders).set({ completedAt: new Date("2026-12-20T10:00:00Z") }).where(eq(labOrders.id, newer.body.id));
    await db.update(labOrders).set({ completedAt: new Date("2026-12-21T10:00:00Z") }).where(eq(labOrders.id, older.body.id));
    const done = await request(app).get("/api/admin/lab-orders?status=completed").set(auth(ad.uid));
    expect(done.body.items.map((o: { id: string }) => o.id)).toEqual([older.body.id, newer.body.id]);
  });

  it("GET /api/admin/lab-orders/:id returns a single order in item shape", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const s = await makeStaff();
    const o = await order(a.uid, { testCodes: ["cbc"] });

    const pendingRes = await request(app).get(`/api/admin/lab-orders/${o.body.id}`).set(auth(s.uid));
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.body).toMatchObject({
      id: o.body.id,
      status: "pending",
      completedAt: null,
      reportRecordId: null,
      patient: { id: a.patient.id, fullName: a.patient.fullName, patientCode: a.patient.patientCode },
    });

    const rep = await report(ad.uid, o.body.id);
    const doneRes = await request(app).get(`/api/admin/lab-orders/${o.body.id}`).set(auth(ad.uid));
    expect(doneRes.status).toBe(200);
    expect(doneRes.body).toMatchObject({
      id: o.body.id,
      status: "completed",
      reportRecordId: rep.body.id,
    });
    expect(doneRes.body.completedAt).toBeTruthy();

    expect((await request(app).get(`/api/admin/lab-orders/${randomUUID()}`).set(auth(ad.uid))).status).toBe(404);
    expect((await request(app).get("/api/admin/lab-orders/not-a-uuid").set(auth(ad.uid))).status).toBe(404);
    expect((await request(app).get(`/api/admin/lab-orders/${o.body.id}`).set(auth(a.uid))).status).toBe(403);
    expect((await request(app).get(`/api/admin/lab-orders/${o.body.id}`)).status).toBe(401);
  });

  it("400 for an invalid status; staff allowed", async () => {
    const s = await makeStaff();
    expect((await request(app).get("/api/admin/lab-orders?status=bogus").set(auth(s.uid))).status).toBe(400);
    expect((await request(app).get("/api/admin/lab-orders").set(auth(s.uid))).status).toBe(200);
  });
});

describe("POST /api/admin/lab-orders/:id/cancel", () => {
  const cancel = (uid: string, id: string, body: Record<string, unknown> = {}) =>
    request(app).post(`/api/admin/lab-orders/${id}/cancel`).set(auth(uid)).send(body);

  it("cancels a pending order, records an audit entry, and refuses a second cancel or a report", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const o = await order(a.uid, { testCodes: ["cbc"] });

    const r = await cancel(ad.uid, o.body.id, { reason: "Patient did not come" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: o.body.id, status: "cancelled", reportRecordId: null });

    const [log] = await db.select().from(auditLogs).where(eq(auditLogs.targetId, o.body.id));
    expect(log).toMatchObject({ action: "lab_order.cancel", targetType: "lab_order", actorUserId: ad.user.id });
    expect(log.metadata).toEqual({ reason: "Patient did not come" });

    const again = await cancel(ad.uid, o.body.id);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("order_not_pending");
    expect((await report(ad.uid, o.body.id)).status).toBe(409);
  });

  it("will not cancel a completed order", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const o = await order(a.uid, { testCodes: ["ecg"] });
    await report(ad.uid, o.body.id);
    const r = await cancel(ad.uid, o.body.id);
    expect(r.status).toBe(409);
    const [row] = await db.select().from(labOrders).where(eq(labOrders.id, o.body.id));
    expect(row.status).toBe("completed");
  });

  it("404 unknown or malformed id; 400 unknown field or long reason; staff only (admin and patient 403)", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const s = await admin();
    expect((await cancel(ad.uid, randomUUID())).status).toBe(404);
    expect((await cancel(ad.uid, "not-a-uuid")).status).toBe(404);
    const o = await order(a.uid, { testCodes: ["cbc"] });
    expect((await cancel(ad.uid, o.body.id, { extra: 1 })).status).toBe(400);
    expect((await cancel(ad.uid, o.body.id, { reason: "x".repeat(201) })).status).toBe(400);
    expect((await cancel(a.uid, o.body.id)).status).toBe(403);
    expect((await cancel(s.uid, o.body.id)).status).toBe(403);
    expect((await cancel(ad.uid, o.body.id)).status).toBe(200);
  });
});

describe("GET /api/admin/patients/lookup", () => {
  it("finds by code", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    await db.update(patients).set({ dob: "1990-05-06" }).where(eq(patients.id, a.patient.id));
    const res = await request(app).get(`/api/admin/patients/lookup?code=${a.patient.patientCode}`).set(auth(ad.uid));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: a.patient.id, patientCode: a.patient.patientCode, fullName: a.patient.fullName, dob: "1990-05-06" });
  });

  it("dob null; unknown 404; malformed or missing code 400", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const ok = await request(app).get(`/api/admin/patients/lookup?code=${a.patient.patientCode}`).set(auth(ad.uid));
    expect(ok.body.dob).toBeNull();
    expect((await request(app).get("/api/admin/patients/lookup?code=P-999999").set(auth(ad.uid))).status).toBe(404);
    expect((await request(app).get("/api/admin/patients/lookup?code=abc").set(auth(ad.uid))).status).toBe(400);
    expect((await request(app).get("/api/admin/patients/lookup").set(auth(ad.uid))).status).toBe(400);
  });
});

describe("POST /api/admin/records", () => {
  const create = (uid: string, fields: Record<string, string>, file: Buffer | null = PDF) => {
    let r = request(app).post("/api/admin/records").set(auth(uid));
    for (const [k, v] of Object.entries(fields)) r = r.field(k, v);
    if (file) r = r.attach("file", file, { filename: "x.pdf", contentType: "application/pdf" });
    return r;
  };

  it("creates a hospital record for the patient (lab staff)", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const s = await makeStaff();
    const res = await create(ad.uid, { patientId: a.patient.id, category: "xray", title: "Chest X-ray" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ patientId: a.patient.id, source: "hospital", category: "xray" });
    const [rec] = await db.select().from(medicalRecords).where(eq(medicalRecords.id, res.body.id));
    expect(rec.uploadedByUserId).toBe(ad.user.id);
    expect(rec.labOrderId).toBeNull();
    expect((await create(s.uid, { patientId: a.patient.id, category: "mri", title: "MRI" })).status).toBe(201);
    const mine = await request(app).get("/api/records/mine").set(auth(a.uid));
    expect(mine.body).toHaveLength(2);
  });

  it("notifies the account holder that a new hospital report arrived", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const res = await create(ad.uid, { patientId: a.patient.id, category: "xray", title: "Chest X-ray" });
    expect(res.status).toBe(201);
    const rows = await db.select().from(notifications).where(eq(notifications.userId, a.user.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: "lab_report_ready",
      title: `New report for ${a.patient.fullName} from the hospital`,
      body: "Chest X-ray",
      link: "/dashboard/records",
    });
  });

  it("404 patient_not_found, 400 for bad patientId/fields", async () => {
    const ad = await makeStaff();
    const res = await create(ad.uid, { patientId: randomUUID(), category: "xray", title: "t" });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("patient_not_found");
    expect(storage.files.size).toBe(0);
    expect((await create(ad.uid, { patientId: "nope", category: "xray", title: "t" })).status).toBe(400);
    const a = await patientSetup();
    expect((await create(ad.uid, { patientId: a.patient.id, category: "bad", title: "t" })).status).toBe(400);
  });
});

describe("POST /api/lab-orders/:id/cancel", () => {
  it("owner cancels a pending order and gets status cancelled", async () => {
    const a = await patientSetup();
    const o = await order(a.uid, { testCodes: ["cbc"] });
    const res = await request(app).post(`/api/lab-orders/${o.body.id}/cancel`).set(auth(a.uid));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: o.body.id, status: "cancelled" });

    const [row] = await db.select().from(labOrders).where(eq(labOrders.id, o.body.id));
    expect(row.status).toBe("cancelled");
  });

  it("second cancel returns 409 invalid_transition", async () => {
    const a = await patientSetup();
    const o = await order(a.uid, { testCodes: ["cbc"] });
    expect((await request(app).post(`/api/lab-orders/${o.body.id}/cancel`).set(auth(a.uid))).status).toBe(200);
    const second = await request(app).post(`/api/lab-orders/${o.body.id}/cancel`).set(auth(a.uid));
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("invalid_transition");
  });

  it("cancelling a completed order returns 409 invalid_transition", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const o = await order(a.uid, { testCodes: ["cbc"] });
    expect((await report(ad.uid, o.body.id)).status).toBe(201);
    const res = await request(app).post(`/api/lab-orders/${o.body.id}/cancel`).set(auth(a.uid));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("invalid_transition");
  });

  it("another patient or invalid/unknown id returns 404", async () => {
    const a = await patientSetup();
    const b = await patientSetup();
    const o = await order(a.uid, { testCodes: ["cbc"] });
    expect((await request(app).post(`/api/lab-orders/${o.body.id}/cancel`).set(auth(b.uid))).status).toBe(404);
    expect((await request(app).post(`/api/lab-orders/${randomUUID()}/cancel`).set(auth(a.uid))).status).toBe(404);
    expect((await request(app).post("/api/lab-orders/not-a-uuid/cancel").set(auth(a.uid))).status).toBe(404);
  });

  it("requires patient auth: 401 without token, 403 for admin/staff", async () => {
    const a = await patientSetup();
    const ad = await makeStaff();
    const s = await makeStaff();
    const o = await order(a.uid, { testCodes: ["cbc"] });
    expect((await request(app).post(`/api/lab-orders/${o.body.id}/cancel`)).status).toBe(401);
    expect((await request(app).post(`/api/lab-orders/${o.body.id}/cancel`).set(auth(ad.uid))).status).toBe(403);
    expect((await request(app).post(`/api/lab-orders/${o.body.id}/cancel`).set(auth(s.uid))).status).toBe(403);
  });
});
