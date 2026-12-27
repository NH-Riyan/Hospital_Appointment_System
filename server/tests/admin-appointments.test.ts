import request from "supertest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointments, patients, users } from "../src/db/schema";
import { auth, makeAdmin, makeDoctor, makePatient, resetDb, testDeps } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

beforeEach(() => resetDb(db));

async function makeStaff() {
  const uid = randomUUID();
  const [user] = await db
    .insert(users)
    .values({ firebaseUid: uid, email: `${uid}@test.local`, role: "staff", name: "Staff" })
    .returning();
  return { user };
}

async function seedAppt(opts: {
  doctorId: string;
  patientId: string;
  bookedByUserId: string;
  date: string;
  serialNo: number;
  status: "booked" | "completed" | "cancelled" | "no_show";
  fee?: number;
  createdAt?: Date;
  cancelledAt?: Date | null;
  cancelledByUserId?: string | null;
  completedAt?: Date | null;
}) {
  const [row] = await db
    .insert(appointments)
    .values({
      doctorId: opts.doctorId,
      patientId: opts.patientId,
      bookedByUserId: opts.bookedByUserId,
      date: opts.date,
      serialNo: opts.serialNo,
      type: "consultation",
      fee: opts.fee ?? 800,
      status: opts.status,
      createdAt: opts.createdAt ?? new Date("2026-12-18T06:00:00Z"),
      cancelledAt: opts.cancelledAt ?? null,
      cancelledByUserId: opts.cancelledByUserId ?? null,
      completedAt: opts.completedAt ?? null,
    })
    .returning();
  return row;
}

describe("admin appointments overview & history", () => {
  it("rejects non-admins with 403 and anonymous with 401", async () => {
    const p = await makePatient(db);
    const d = await makeDoctor(db);
    const s = await makeStaff();
    for (const uid of [p.user.firebaseUid, d.user.firebaseUid, s.user.firebaseUid]) {
      expect((await request(app).get("/api/admin/appointments/by-doctor").set(auth(uid))).status).toBe(403);
      expect((await request(app).get("/api/admin/appointments/overview").set(auth(uid))).status).toBe(403);
      expect((await request(app).get("/api/admin/appointments/history").set(auth(uid))).status).toBe(403);
    }
    expect((await request(app).get("/api/admin/appointments/by-doctor")).status).toBe(401);
    expect((await request(app).get("/api/admin/appointments/overview")).status).toBe(401);
    expect((await request(app).get("/api/admin/appointments/history")).status).toBe(401);
  });

  it("computes totals without fees, and fills zero days in byDay", async () => {
    const { user: adminUser } = await makeAdmin(db);
    const h = auth(adminUser.firebaseUid);

    const d1 = await makeDoctor(db);
    const d2 = await makeDoctor(db);
    await db.update(users).set({ name: "Dr. Alpha" }).where(eq(users.id, d1.user.id));
    await db.update(users).set({ name: "Dr. Beta" }).where(eq(users.id, d2.user.id));

    const p1 = await makePatient(db);
    const p2 = await makePatient(db);

    await seedAppt({ doctorId: d1.doctor.id, patientId: p1.patient.id, bookedByUserId: p1.user.id, date: "2026-12-16", serialNo: 1, status: "completed", fee: 800 });
    await seedAppt({ doctorId: d1.doctor.id, patientId: p2.patient.id, bookedByUserId: p2.user.id, date: "2026-12-16", serialNo: 2, status: "cancelled", fee: 800 });
    await seedAppt({ doctorId: d1.doctor.id, patientId: p1.patient.id, bookedByUserId: p1.user.id, date: "2026-12-18", serialNo: 1, status: "booked", fee: 800 });
    await seedAppt({ doctorId: d2.doctor.id, patientId: p1.patient.id, bookedByUserId: p1.user.id, date: "2026-12-18", serialNo: 1, status: "completed", fee: 1200 });
    await seedAppt({ doctorId: d2.doctor.id, patientId: p2.patient.id, bookedByUserId: p2.user.id, date: "2026-12-18", serialNo: 2, status: "no_show", fee: 1200 });

    const res = await request(app).get("/api/admin/appointments/overview?from=2026-12-16&to=2026-12-18").set(h);
    expect(res.status).toBe(200);
    expect(res.body.byDoctor).toBeUndefined();
    expect(res.body).toEqual({
      range: { from: "2026-12-16", to: "2026-12-18" },
      totals: { total: 5, booked: 1, completed: 2, cancelled: 1, noShow: 1 },
      byDay: [
        { date: "2026-12-16", total: 2, cancelled: 1 },
        { date: "2026-12-17", total: 0, cancelled: 0 },
        { date: "2026-12-18", total: 3, cancelled: 0 },
      ],
    });
  });

  it("rejects ranges over 92 days or reversed ranges with 400 invalid_range", async () => {
    const { user: adminUser } = await makeAdmin(db);
    const h = auth(adminUser.firebaseUid);

    const ok92 = await request(app).get("/api/admin/appointments/overview?from=2026-09-18&to=2026-12-18").set(h);
    expect(ok92.status).toBe(200);
    expect(ok92.body.byDay).toHaveLength(92);

    const over = await request(app).get("/api/admin/appointments/overview?from=2026-09-17&to=2026-12-18").set(h);
    expect(over.status).toBe(400);
    expect(over.body.error.code).toBe("invalid_range");

    const reversed = await request(app).get("/api/admin/appointments/overview?from=2026-12-19&to=2026-12-18").set(h);
    expect(reversed.status).toBe(400);
    expect(reversed.body.error.code).toBe("invalid_range");

    const histOver = await request(app).get("/api/admin/appointments/history?from=2026-09-17&to=2026-12-18").set(h);
    expect(histOver.status).toBe(400);
    expect(histOver.body.error.code).toBe("invalid_range");
  });

  it("history returns bookedBy and cancelledBy, orders newest createdAt first, and filters by status, doctorId, and q", async () => {
    const { user: adminUser } = await makeAdmin(db);
    const h = auth(adminUser.firebaseUid);
    const d1 = await makeDoctor(db);
    const d2 = await makeDoctor(db);
    const p1 = await makePatient(db);
    const p2 = await makePatient(db);
    await db.update(users).set({ name: "Ayesha Rahman" }).where(eq(users.id, p1.user.id));
    await db.update(patients).set({ fullName: "Ayesha Rahman" }).where(eq(patients.id, p1.patient.id));
    await db.update(users).set({ name: "Karim Uddin" }).where(eq(users.id, p2.user.id));
    await db.update(patients).set({ fullName: "Karim Uddin" }).where(eq(patients.id, p2.patient.id));

    const older = await seedAppt({
      doctorId: d1.doctor.id,
      patientId: p1.patient.id,
      bookedByUserId: p1.user.id,
      date: "2026-12-18",
      serialNo: 1,
      status: "cancelled",
      createdAt: new Date("2026-12-17T06:00:00Z"),
      cancelledAt: new Date("2026-12-17T08:00:00Z"),
      cancelledByUserId: p1.user.id,
    });
    const newer = await seedAppt({
      doctorId: d2.doctor.id,
      patientId: p2.patient.id,
      bookedByUserId: p2.user.id,
      date: "2026-12-18",
      serialNo: 1,
      status: "cancelled",
      createdAt: new Date("2026-12-18T06:00:00Z"),
      cancelledAt: new Date("2026-12-18T07:00:00Z"),
      cancelledByUserId: null,
    });
    await seedAppt({
      doctorId: d1.doctor.id,
      patientId: p2.patient.id,
      bookedByUserId: p2.user.id,
      date: "2026-12-18",
      serialNo: 2,
      status: "booked",
      createdAt: new Date("2026-12-18T05:00:00Z"),
    });

    const all = await request(app).get("/api/admin/appointments/history").set(h);
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(3);
    expect(all.body.items.map((i: { id: string }) => i.id)).toEqual([newer.id, all.body.items[1].id, older.id]);
    expect(all.body.items[0].cancelledBy).toBeNull();
    expect(all.body.items[0].bookedBy).toEqual({
      id: p2.user.id,
      name: "Karim Uddin",
      email: p2.user.email,
      role: "patient",
    });
    expect(all.body.items[2].cancelledBy).toEqual({
      id: p1.user.id,
      name: "Ayesha Rahman",
      email: p1.user.email,
      role: "patient",
    });

    const byStatus = await request(app).get("/api/admin/appointments/history?status=cancelled").set(h);
    expect(byStatus.body.total).toBe(2);

    const byDoctor = await request(app).get(`/api/admin/appointments/history?doctorId=${d1.doctor.id}`).set(h);
    expect(byDoctor.body.total).toBe(2);

    const byQ = await request(app).get(`/api/admin/appointments/history?q=${p1.patient.patientCode}`).set(h);
    expect(byQ.body.total).toBe(1);
    expect(byQ.body.items[0].id).toBe(older.id);

    const byName = await request(app).get("/api/admin/appointments/history?q=ayesha").set(h);
    expect(byName.body.total).toBe(1);
    expect(byName.body.items[0].id).toBe(older.id);
  });
});

describe("admin appointments by doctor & visit order", () => {
  const RANGE = "from=2026-12-16&to=2026-12-18";
  async function adminH() {
    const { user } = await makeAdmin(db);
    return auth(user.firebaseUid);
  }
  async function doctorsWithCounts(counts: number[]) {
    const p = await makePatient(db);
    const out = [];
    for (const [i, n] of counts.entries()) {
      const d = await makeDoctor(db);
      await db.update(users).set({ name: `Dr. D${i}` }).where(eq(users.id, d.user.id));
      for (let k = 1; k <= n; k++) {
        const pk = k === 1 ? p : await makePatient(db);
        await seedAppt({ doctorId: d.doctor.id, patientId: pk.patient.id, bookedByUserId: pk.user.id, date: "2026-12-17", serialNo: k, status: "booked" });
      }
      out.push(d);
    }
    return { p, docs: out };
  }

  it("by-doctor pages 5 doctors, ordered by count", async () => {
    const h = await adminH();
    await doctorsWithCounts([7, 6, 5, 4, 3, 2, 1]);
    const p1 = await request(app).get(`/api/admin/appointments/by-doctor?${RANGE}`).set(h);
    expect(p1.status).toBe(200);
    expect(p1.body).toMatchObject({ total: 7, page: 1, limit: 5, rangeTotal: 28 });
    expect(p1.body.items.map((i: { total: number }) => i.total)).toEqual([7, 6, 5, 4, 3]);
    expect(p1.body.items[0]).toMatchObject({ name: "Dr. D0", booked: 7, completed: 0, cancelled: 0, noShow: 0, specialty: null, photoUrl: null });
    expect(typeof p1.body.items[0].email).toBe("string");
    const p2 = await request(app).get(`/api/admin/appointments/by-doctor?${RANGE}&page=2`).set(h);
    expect(p2.body.items.map((i: { total: number }) => i.total)).toEqual([2, 1]);
    const p3 = await request(app).get(`/api/admin/appointments/by-doctor?${RANGE}&page=3`).set(h);
    expect(p3.body).toMatchObject({ items: [], total: 7 });
  });

  it("by-doctor searches name or email, literal %", async () => {
    const h = await adminH();
    const { docs } = await doctorsWithCounts([2, 1]);
    const byEmail = await request(app).get(`/api/admin/appointments/by-doctor?${RANGE}&q=${encodeURIComponent(docs[1].user.email.slice(0, 12))}`).set(h);
    expect(byEmail.body.items.map((i: { doctorId: string }) => i.doctorId)).toEqual([docs[1].doctor.id]);
    expect(byEmail.body.total).toBe(1);
    const byName = await request(app).get(`/api/admin/appointments/by-doctor?${RANGE}&q=dr.%20d0`).set(h);
    expect(byName.body.items.map((i: { doctorId: string }) => i.doctorId)).toEqual([docs[0].doctor.id]);
    const pct = await request(app).get(`/api/admin/appointments/by-doctor?${RANGE}&q=%25`).set(h);
    expect(pct.body).toMatchObject({ items: [], total: 0 });
  });

  it("by-doctor ignores appointments outside the range", async () => {
    const h = await adminH();
    const p = await makePatient(db);
    const d = await makeDoctor(db);
    await seedAppt({ doctorId: d.doctor.id, patientId: p.patient.id, bookedByUserId: p.user.id, date: "2026-12-20", serialNo: 1, status: "booked" });
    const res = await request(app).get(`/api/admin/appointments/by-doctor?${RANGE}`).set(h);
    expect(res.body).toMatchObject({ items: [], total: 0, rangeTotal: 0 });
  });

  it("history order=visit sorts by visit date then serial", async () => {
    const h = await adminH();
    const p = await makePatient(db);
    const d = await makeDoctor(db);
    await seedAppt({ doctorId: d.doctor.id, patientId: p.patient.id, bookedByUserId: p.user.id, date: "2026-12-17", serialNo: 2, status: "booked", createdAt: new Date("2026-12-10T01:00:00Z") });
    await seedAppt({ doctorId: d.doctor.id, patientId: p.patient.id, bookedByUserId: p.user.id, date: "2026-12-16", serialNo: 1, status: "booked", createdAt: new Date("2026-12-11T01:00:00Z") });
    const p2 = await makePatient(db);
    await seedAppt({ doctorId: d.doctor.id, patientId: p2.patient.id, bookedByUserId: p2.user.id, date: "2026-12-17", serialNo: 1, status: "booked", createdAt: new Date("2026-12-12T01:00:00Z") });
    const res = await request(app).get(`/api/admin/appointments/history?${RANGE}&doctorId=${d.doctor.id}&order=visit`).set(h);
    expect(res.status).toBe(200);
    expect(res.body.items.map((i: { date: string; serialNo: number }) => [i.date, i.serialNo])).toEqual([
      ["2026-12-16", 1],
      ["2026-12-17", 1],
      ["2026-12-17", 2],
    ]);
    expect((await request(app).get(`/api/admin/appointments/history?${RANGE}&order=bogus`).set(h)).status).toBe(400);
  });

  it("history items carry the cancel reason and never the fee", async () => {
    const h = await adminH();
    const p = await makePatient(db);
    const d = await makeDoctor(db);
    const row = await seedAppt({ doctorId: d.doctor.id, patientId: p.patient.id, bookedByUserId: p.user.id, date: "2026-12-17", serialNo: 1, status: "cancelled", cancelledAt: new Date("2026-12-16T05:00:00Z"), cancelledByUserId: p.user.id });
    await db.update(appointments).set({ cancelReason: "Travelling" }).where(eq(appointments.id, row.id));
    const res = await request(app).get(`/api/admin/appointments/history?${RANGE}`).set(h);
    expect(res.status).toBe(200);
    expect(res.body.items[0].cancelReason).toBe("Travelling");
    expect(res.body.items[0]).not.toHaveProperty("fee");
  });
});
