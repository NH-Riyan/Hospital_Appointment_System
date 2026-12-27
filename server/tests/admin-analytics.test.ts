import request from "supertest";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointments, labOrders, users } from "../src/db/schema";
import { auth, makeAdmin, makeDoctor, makePatient, resetDb, testDeps } from "./helpers";

// FIXED_NOW is 2026-12-18 12:00 in Dhaka.
const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

beforeEach(() => resetDb(db));

async function appt(doctorId: string, date: string, status: "booked" | "completed" | "cancelled" | "no_show") {
  // A fresh patient per appointment: one active booking per patient, doctor and date.
  const p = await makePatient(db);
  await db.insert(appointments).values({
    doctorId,
    patientId: p.patient.id,
    bookedByUserId: p.user.id,
    date,
    serialNo: Math.floor(Math.random() * 100000) + 1,
    type: "consultation",
    fee: 500,
    status,
  });
}

async function lab(patientId: string, createdAt: string, status: "pending" | "paid" | "completed" | "cancelled") {
  await db.insert(labOrders).values({
    patientId,
    tests: [{ name: "CBC", price: 500 }],
    status,
    createdAt: new Date(createdAt),
  });
}

describe("GET /api/admin/analytics", () => {
  it("is admin only", async () => {
    const p = await makePatient(db);
    const uid = randomUUID();
    await db.insert(users).values({ firebaseUid: uid, email: `${uid}@t.local`, role: "staff", name: "S" });
    expect((await request(app).get("/api/admin/analytics")).status).toBe(401);
    expect((await request(app).get("/api/admin/analytics").set(auth(p.user.firebaseUid))).status).toBe(403);
    expect((await request(app).get("/api/admin/analytics").set(auth(uid))).status).toBe(403);
  });

  it("daily buckets are zero-filled and count appointments and lab orders by status", async () => {
    const { user } = await makeAdmin(db);
    const d = await makeDoctor(db);
    const p = await makePatient(db);
    await appt(d.doctor.id, "2026-12-18", "completed");
    await appt(d.doctor.id, "2026-12-18", "cancelled");
    await appt(d.doctor.id, "2026-12-18", "booked");
    await appt(d.doctor.id, "2026-12-16", "no_show");
    await appt(d.doctor.id, "2026-12-10", "completed"); // outside the last 7 days
    // 2026-12-17 20:00 UTC is 2026-12-18 02:00 in Dhaka.
    await lab(p.patient.id, "2026-12-17T20:00:00Z", "completed");
    await lab(p.patient.id, "2026-12-18T05:00:00Z", "pending");
    await lab(p.patient.id, "2026-12-15T05:00:00Z", "cancelled");

    const res = await request(app).get("/api/admin/analytics?range=7d").set(auth(user.firebaseUid));
    expect(res.status).toBe(200);
    expect(res.body.range).toEqual({ from: "2026-12-12", to: "2026-12-18", granularity: "day" });
    expect(res.body.buckets).toHaveLength(7);
    expect(res.body.buckets[0].key).toBe("2026-12-12");
    const last = res.body.buckets[6];
    expect(last).toEqual({
      key: "2026-12-18",
      appointments: { total: 3, completed: 1, upcoming: 1, cancelled: 1, noShow: 0 },
      lab: { total: 2, completed: 1, inProgress: 1, cancelled: 0 },
    });
    expect(res.body.buckets[4].appointments.noShow).toBe(1);
    expect(res.body.buckets[3].lab.cancelled).toBe(1);
    expect(res.body.buckets[1].appointments.total).toBe(0);
    expect(res.body.totals.appointments).toEqual({ total: 4, completed: 1, upcoming: 1, cancelled: 1, noShow: 1 });
    expect(res.body.totals.lab).toEqual({ total: 3, completed: 1, inProgress: 1, cancelled: 1 });
    // The 7 days before: 2026-12-05 .. 2026-12-11.
    expect(res.body.previous.appointments.total).toBe(1);
    expect(res.body.previous.lab.total).toBe(0);
  });

  it("monthly buckets cover the last 12 months", async () => {
    const { user } = await makeAdmin(db);
    const d = await makeDoctor(db);
    const p = await makePatient(db);
    await appt(d.doctor.id, "2026-01-05", "completed");
    await appt(d.doctor.id, "2026-12-01", "cancelled");
    await appt(d.doctor.id, "2025-12-31", "completed"); // before the window
    await lab(p.patient.id, "2026-06-10T05:00:00Z", "paid");

    const res = await request(app).get("/api/admin/analytics?range=12m").set(auth(user.firebaseUid));
    expect(res.status).toBe(200);
    expect(res.body.range).toEqual({ from: "2026-01-01", to: "2026-12-18", granularity: "month" });
    expect(res.body.buckets.map((b: { key: string }) => b.key)).toEqual([
      "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06",
      "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12",
    ]);
    expect(res.body.buckets[0].appointments.completed).toBe(1);
    expect(res.body.buckets[11].appointments.cancelled).toBe(1);
    expect(res.body.buckets[5].lab.inProgress).toBe(1);
    expect(res.body.totals.appointments.total).toBe(2);
    expect(res.body.previous.appointments.total).toBe(1);
  });

  it("rejects an unknown range", async () => {
    const { user } = await makeAdmin(db);
    const res = await request(app).get("/api/admin/analytics?range=5y").set(auth(user.firebaseUid));
    expect(res.status).toBe(400);
  });
});
