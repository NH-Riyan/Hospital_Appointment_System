import request from "supertest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { auditLogs, labOrders, notifications, users } from "../src/db/schema";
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
  await db.insert(users).values({ firebaseUid: uid, email: `${uid}@test.local`, role: "staff", name: "Lab Clerk" });
  return uid;
}

async function setup() {
  const patient = await makePatient(db);
  const pUid = patient.user.firebaseUid;
  const { user } = await makeAdmin(db);
  const staff = await makeStaff();
  // cbc + ecg: total from the catalog snapshot
  const o = await request(app).post("/api/lab-orders").set(auth(pUid)).send({ testCodes: ["cbc", "ecg"] });
  expect(o.status).toBe(201);
  return { pUid, adminUid: user.firebaseUid, staff, id: o.body.id as string, total: o.body.total as number, patient };
}

const report = (uid: string, id: string) =>
  request(app)
    .post(`/api/admin/lab-orders/${id}/report`)
    .set(auth(uid))
    .field("category", "blood_test")
    .field("title", "Report")
    .attach("file", PDF, { filename: "r.pdf", contentType: "application/pdf" });
const cancel = (uid: string, id: string, body: object = {}) =>
  request(app).post(`/api/admin/lab-orders/${id}/cancel`).set(auth(uid)).send(body);

describe("lab order payment", () => {
  it("staff takes payment: paid with amount, method, paidBy and an audit entry", async () => {
    const s = await setup();
    const res = await payLabOrder(app, s.staff, s.id, "bkash");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: s.id,
      status: "paid",
      paidAmount: s.total,
      paymentMethod: "bkash",
      paidBy: { name: "Lab Clerk" },
    });
    expect(typeof res.body.paidAt).toBe("string");
    const [row] = await db.select().from(labOrders).where(eq(labOrders.id, s.id));
    expect(row.paidAmount).toBe(s.total);

    const [log] = await db.select().from(auditLogs).where(eq(auditLogs.action, "lab_order.payment"));
    expect(log).toMatchObject({ targetType: "lab_order", targetId: s.id, actorRole: "staff" });
    expect(log.metadata).toEqual({ amount: s.total, method: "bkash" });
    expect(log.summary).toContain(s.patient.patient.patientCode);

    const detail = await request(app).get(`/api/admin/lab-orders/${s.id}`).set(auth(s.adminUid));
    expect(detail.body).toMatchObject({ status: "paid", paidAmount: s.total, paidBy: { name: "Lab Clerk" } });
    const mine = await request(app).get("/api/lab-orders/mine").set(auth(s.pUid));
    expect(mine.body[0]).toMatchObject({ status: "paid", paymentMethod: "bkash", paidAmount: s.total });
    const list = await request(app).get("/api/admin/lab-orders?status=paid").set(auth(s.adminUid));
    expect(list.body.items.map((i: { id: string }) => i.id)).toEqual([s.id]);
    expect(list.body.counts).toMatchObject({ pending: 0, paid: 1 });
  });

  it("admin cannot take payment; unpaid orders show null payment fields", async () => {
    const s = await setup();
    const before = await request(app).get(`/api/admin/lab-orders/${s.id}`).set(auth(s.adminUid));
    expect(before.body).toMatchObject({ paidAt: null, paidAmount: null, paymentMethod: null, paidBy: null });
    expect((await payLabOrder(app, s.adminUid, s.id)).status).toBe(403);
    const [row] = await db.select().from(labOrders).where(eq(labOrders.id, s.id));
    expect(row.status).toBe("pending");
  });

  it("paying twice returns 409 not_payable; bad body returns 400", async () => {
    const s = await setup();
    expect((await payLabOrder(app, s.staff, s.id)).status).toBe(200);
    const again = await payLabOrder(app, s.staff, s.id);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("not_payable");
    const s2 = await setup();
    const bad = await request(app).post(`/api/admin/lab-orders/${s2.id}/payment`).set(auth(s2.staff)).send({ method: "gold" });
    expect(bad.status).toBe(400);
    const extra = await request(app)
      .post(`/api/admin/lab-orders/${s2.id}/payment`)
      .set(auth(s2.staff))
      .send({ method: "cash", amount: 1 });
    expect(extra.status).toBe(400);
    expect((await payLabOrder(app, s2.staff, randomUUID())).status).toBe(404);
  });

  it("doctors and patients cannot take payment", async () => {
    const s = await setup();
    const doc = await makeDoctor(db);
    expect((await payLabOrder(app, doc.user.firebaseUid, s.id)).status).toBe(403);
    expect((await payLabOrder(app, s.pUid, s.id)).status).toBe(403);
    const [row] = await db.select().from(labOrders).where(eq(labOrders.id, s.id));
    expect(row.status).toBe("pending");
  });

  it("a report needs payment first, then completes the order", async () => {
    const s = await setup();
    const early = await report(s.staff, s.id);
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("payment_required");
    expect(storage.files.size).toBe(0);
    await payLabOrder(app, s.staff, s.id);
    const ok = await report(s.staff, s.id);
    expect(ok.status).toBe(201);
    const [row] = await db.select().from(labOrders).where(eq(labOrders.id, s.id));
    expect(row.status).toBe("completed");
    expect(row.paidAmount).toBe(s.total);
  });

  it("patient can cancel a pending order but not a paid one", async () => {
    const s = await setup();
    await payLabOrder(app, s.staff, s.id);
    const res = await request(app).post(`/api/lab-orders/${s.id}/cancel`).set(auth(s.pUid));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("already_paid");
    expect(res.body.error.message).toBe("This order is already paid and cannot be cancelled");
    const [row] = await db.select().from(labOrders).where(eq(labOrders.id, s.id));
    expect(row.status).toBe("paid");
  });

  it("nobody can cancel or refund a paid order", async () => {
    const s = await setup();
    await payLabOrder(app, s.staff, s.id);
    for (const body of [undefined, { reason: "Patient left, refunded" }]) {
      const res = await cancel(s.staff, s.id, body);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("order_paid");
    }
    expect((await cancel(s.adminUid, s.id, { reason: "Patient left" })).status).toBe(403);
    const [row] = await db.select().from(labOrders).where(eq(labOrders.id, s.id));
    expect(row).toMatchObject({ status: "paid", cancelReason: null, paidAmount: s.total });
    expect(await db.select().from(auditLogs).where(eq(auditLogs.action, "lab_order.cancel"))).toHaveLength(0);
    expect(await db.select().from(notifications).where(eq(notifications.kind, "lab_order_cancelled"))).toHaveLength(0);
  });

  it("lab staff cancelling a pending order still needs no reason", async () => {
    const s = await setup();
    const ok = await cancel(s.staff, s.id);
    expect(ok.status).toBe(200);
    expect(ok.body.cancelReason).toBeNull();
    expect((await payLabOrder(app, s.staff, s.id)).status).toBe(409);
  });
});
