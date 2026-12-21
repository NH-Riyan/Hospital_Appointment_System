import request from "supertest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointments, doctorSchedules, patients, users } from "../src/db/schema";
import { weekdayOf } from "../src/lib/time";
import { auth, makeAdmin, makeDoctor, makePatient, resetDb, testDeps } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);
const TODAY = "2026-12-18";

beforeEach(() => resetDb(db));

const admin = async () => {
  const { user } = await makeAdmin(db);
  return { user, uid: user.firebaseUid };
};

async function book(
  doctorId: string,
  patientId: string,
  bookedBy: string,
  serialNo: number,
  status: "booked" | "completed" | "cancelled" | "no_show" = "booked",
  date = TODAY,
) {
  const [a] = await db
    .insert(appointments)
    .values({ doctorId, patientId, bookedByUserId: bookedBy, date, serialNo, type: "consultation", fee: 800, status })
    .returning();
  return a;
}

describe("admin guard", () => {
  it("rejects non-admins and anonymous", async () => {
    const p = await makePatient(db);
    const d = await makeDoctor(db);
    for (const uid of [p.user.firebaseUid, d.user.firebaseUid]) {
      expect((await request(app).get("/api/admin/stats").set(auth(uid))).status).toBe(403);
      expect((await request(app).get("/api/admin/users?q=ab").set(auth(uid))).status).toBe(403);
      expect((await request(app).get(`/api/admin/appointments?date=${TODAY}`).set(auth(uid))).status).toBe(403);
    }
    expect((await request(app).get("/api/admin/stats")).status).toBe(401);
  });
});

describe("GET /api/admin/stats", () => {
  it("counts doctors, patient accounts and today's appointments", async () => {
    const a = await admin();
    const d1 = await makeDoctor(db, { status: "approved" });
    await makeDoctor(db, { status: "approved" });
    await makeDoctor(db, { status: "pending" });
    const p1 = await makePatient(db);
    const p2 = await makePatient(db);
    const p3 = await makePatient(db);
    await book(d1.doctor.id, p1.patient.id, p1.user.id, 1, "booked");
    await book(d1.doctor.id, p2.patient.id, p2.user.id, 2, "completed");
    await book(d1.doctor.id, p3.patient.id, p3.user.id, 3, "no_show");
    await book(d1.doctor.id, p1.patient.id, p1.user.id, 4, "cancelled");
    await book(d1.doctor.id, p1.patient.id, p1.user.id, 1, "booked", "2026-12-19");

    const res = await request(app).get("/api/admin/stats").set(auth(a.uid));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      doctors: { total: 3, approved: 2, pending: 1 },
      patients: { total: 3 },
      today: { date: TODAY, doctorsAvailable: 0, appointments: 3, completed: 1, cancelled: 1, noShow: 1 },
    });
  });

  it("returns zeros on an empty database", async () => {
    const a = await admin();
    const res = await request(app).get("/api/admin/stats").set(auth(a.uid));
    expect(res.body).toEqual({
      doctors: { total: 0, approved: 0, pending: 0 },
      patients: { total: 0 },
      today: { date: TODAY, doctorsAvailable: 0, appointments: 0, completed: 0, cancelled: 0, noShow: 0 },
    });
  });
});

describe("GET /api/admin/stats doctorsAvailable", () => {
  it("counts approved doctors scheduled on today's weekday only", async () => {
    const a = await admin();
    const wd = weekdayOf(TODAY);
    const on = await makeDoctor(db, { status: "approved" });
    const off = await makeDoctor(db, { status: "approved" });
    const pending = await makeDoctor(db, { status: "pending" });
    const row = (doctorId: string, weekday: number) => ({ doctorId, weekday, startTime: "17:00", endTime: "20:00", maxPatients: 20 });
    await db.insert(doctorSchedules).values([row(on.doctor.id, wd), row(off.doctor.id, (wd + 1) % 7), row(pending.doctor.id, wd)]);
    const res = await request(app).get("/api/admin/stats").set(auth(a.uid));
    expect(res.body.today.doctorsAvailable).toBe(1);
  });
});

describe("GET /api/admin/users", () => {
  it("finds by patient code with patientCode", async () => {
    const a = await admin();
    const p = await makePatient(db);
    await makePatient(db);
    const res = await request(app).get(`/api/admin/users?q=${p.patient.patientCode}`).set(auth(a.uid));
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { id: p.user.id, email: p.user.email, name: p.user.name, role: "patient", patientCode: p.patient.patientCode, isActive: true },
    ]);
  });

  it("finds the account holder by a family member's patient code or name", async () => {
    const a = await admin();
    const p = await makePatient(db);
    const [child] = await db
      .insert(patients)
      .values({ accountUserId: p.user.id, relation: "child", fullName: "Nabila Quorra" })
      .returning();
    const byCode = await request(app).get(`/api/admin/users?q=${child.patientCode}`).set(auth(a.uid));
    expect(byCode.status).toBe(200);
    expect(byCode.body.map((u: { id: string; patientCode?: string }) => [u.id, u.patientCode])).toEqual([
      [p.user.id, p.patient.patientCode],
    ]);
    const byName = await request(app).get("/api/admin/users?q=quorra").set(auth(a.uid));
    expect(byName.body.map((u: { id: string }) => u.id)).toEqual([p.user.id]);
  });

  it("finds by email and name case-insensitively, includes doctorStatus, omits inapplicable keys", async () => {
    const a = await admin();
    const d = await makeDoctor(db, { status: "pending" });
    await db.update(users).set({ name: "Zed Quill" }).where(eq(users.id, d.user.id));
    const byName = await request(app).get("/api/admin/users?q=zed%20QUILL").set(auth(a.uid));
    expect(byName.body).toEqual([
      { id: d.user.id, email: d.user.email, name: "Zed Quill", role: "doctor", doctorStatus: "pending", isActive: true },
    ]);
    const byEmail = await request(app).get(`/api/admin/users?q=${d.user.email.toUpperCase()}`).set(auth(a.uid));
    expect(byEmail.body.map((u: { id: string }) => u.id)).toEqual([d.user.id]);
    expect("patientCode" in byEmail.body[0]).toBe(false);
  });

  it("rejects short q, treats wildcards literally, caps at 20 ordered by name", async () => {
    const a = await admin();
    expect((await request(app).get("/api/admin/users?q=a").set(auth(a.uid))).status).toBe(400);
    expect((await request(app).get("/api/admin/users?q=%20a%20").set(auth(a.uid))).status).toBe(400);
    expect((await request(app).get("/api/admin/users").set(auth(a.uid))).status).toBe(400);
    for (let i = 0; i < 22; i++) {
      await db.insert(users).values({ firebaseUid: randomUUID(), email: `bulk${i}@x.test`, role: "patient", name: `Bulk ${String(i).padStart(2, "0")}` });
    }
    const res = await request(app).get("/api/admin/users?q=bulk").set(auth(a.uid));
    expect(res.body).toHaveLength(20);
    expect(res.body[0].name).toBe("Bulk 00");
    expect(res.body[19].name).toBe("Bulk 19");
    expect((await request(app).get("/api/admin/users?q=%25%25").set(auth(a.uid))).body).toEqual([]);
  });
});

describe("PATCH /api/admin/users/:id", () => {
  it("deactivates a user, who then gets 403 account_disabled on /api/me, and can be reactivated", async () => {
    const a = await admin();
    const p = await makePatient(db);
    const res = await request(app).patch(`/api/admin/users/${p.user.id}`).set(auth(a.uid)).send({ isActive: false });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: p.user.id, role: "patient", patientCode: p.patient.patientCode, isActive: false });
    const me = await request(app).get("/api/me").set(auth(p.user.firebaseUid));
    expect(me.status).toBe(403);
    expect(me.body.error.code).toBe("account_disabled");
    const back = await request(app).patch(`/api/admin/users/${p.user.id}`).set(auth(a.uid)).send({ isActive: true });
    expect(back.body.isActive).toBe(true);
    expect((await request(app).get("/api/me").set(auth(p.user.firebaseUid))).status).toBe(200);
  });

  it("refuses self-deactivation with 409 but allows self-activation no-op", async () => {
    const a = await admin();
    const res = await request(app).patch(`/api/admin/users/${a.user.id}`).set(auth(a.uid)).send({ isActive: false });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("cannot_deactivate_self");
    const ok = await request(app).patch(`/api/admin/users/${a.user.id}`).set(auth(a.uid)).send({ isActive: true });
    expect(ok.status).toBe(200);
  });

  it("404 for malformed/unknown id, 400 for bad or extra body", async () => {
    const a = await admin();
    const p = await makePatient(db);
    for (const id of ["nope", randomUUID()]) {
      expect((await request(app).patch(`/api/admin/users/${id}`).set(auth(a.uid)).send({ isActive: false })).status).toBe(404);
    }
    for (const body of [{}, { isActive: "no" }, { isActive: false, role: "admin" }]) {
      expect((await request(app).patch(`/api/admin/users/${p.user.id}`).set(auth(a.uid)).send(body)).status).toBe(400);
    }
    const [row] = await db.select().from(users).where(eq(users.id, p.user.id));
    expect(row.role).toBe("patient");
  });
});

describe("GET /api/admin/appointments", () => {
  it("lists the date's appointments grouped by doctor name then serial", async () => {
    const a = await admin();
    const d1 = await makeDoctor(db);
    const d2 = await makeDoctor(db);
    await db.update(users).set({ name: "Dr B" }).where(eq(users.id, d1.user.id));
    await db.update(users).set({ name: "Dr A" }).where(eq(users.id, d2.user.id));
    const p1 = await makePatient(db);
    const p2 = await makePatient(db);
    await book(d1.doctor.id, p1.patient.id, p1.user.id, 2);
    await book(d1.doctor.id, p2.patient.id, p2.user.id, 1);
    await book(d2.doctor.id, p1.patient.id, p1.user.id, 1);
    await book(d2.doctor.id, p1.patient.id, p1.user.id, 1, "booked", "2026-12-19");
    const res = await request(app).get(`/api/admin/appointments?date=${TODAY}`).set(auth(a.uid));
    expect(res.status).toBe(200);
    expect(res.body.map((x: { doctor: { name: string }; serialNo: number }) => `${x.doctor.name}#${x.serialNo}`)).toEqual([
      "Dr A#1",
      "Dr B#1",
      "Dr B#2",
    ]);
    expect(res.body[0]).toHaveProperty("patient.patientCode");
  });

  it("requires a valid date", async () => {
    const a = await admin();
    for (const q of ["", "?date=", "?date=2026-13-40", "?date=tomorrow"]) {
      expect((await request(app).get(`/api/admin/appointments${q}`).set(auth(a.uid))).status).toBe(400);
    }
  });
});
