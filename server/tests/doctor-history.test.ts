import request from "supertest";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointments, users } from "../src/db/schema";
import { auth, makeDoctor, makePatient, resetDb, testDeps, type ScheduleInput } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
const PAST_OLDER = "2026-12-10";
const PAST_RECENT = "2026-12-15";
const TODAY = "2026-12-18";
const TOMORROW = "2026-12-19";
const DAY3 = "2026-12-20";

const allDays = (over: Partial<ScheduleInput> = {}): ScheduleInput[] =>
  Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    startTime: "18:00",
    endTime: "21:00",
    maxPatients: 10,
    avgMinutes: 10,
    ...over,
  }));

beforeEach(() => resetDb(db));

const book = async (uid: string, doctorId: string, date: string, type = "consultation") => {
  const r = await request(app).post("/api/appointments").set(auth(uid)).send({ doctorId, date, type });
  expect(r.status).toBe(201);
  return r.body.id as string;
};

const setStatus = (id: string, status: "booked" | "checked_in" | "in_progress" | "completed" | "cancelled" | "no_show") =>
  db.update(appointments).set({ status }).where(eq(appointments.id, id));

describe("GET /api/doctor/me/history", () => {
  it("excludes future and today active visits, includes past visits and terminal statuses, ordered by date desc then serialNo asc", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const p1 = await makePatient(db);
    const p2 = await makePatient(db);
    const p3 = await makePatient(db);

    // Past date with two serials (serial 1 and serial 2)
    const past1 = await book(p1.user.firebaseUid, doctor.id, TOMORROW);
    const past2 = await book(p2.user.firebaseUid, doctor.id, TOMORROW);
    await db.update(appointments).set({ date: PAST_OLDER }).where(eq(appointments.id, past1));
    await db.update(appointments).set({ date: PAST_OLDER }).where(eq(appointments.id, past2));
    await setStatus(past1, "completed");
    // past2 intentionally remains "booked" (past date < today should still appear)

    // More recent past date
    const recent = await book(p3.user.firebaseUid, doctor.id, DAY3);
    await db.update(appointments).set({ date: PAST_RECENT }).where(eq(appointments.id, recent));
    await setStatus(recent, "no_show");

    // Today's visits: completed appears, active booked/checked_in/in_progress do not
    const todayDone = await book(p1.user.firebaseUid, doctor.id, TODAY);
    await setStatus(todayDone, "completed");
    const todayBooked = await book(p2.user.firebaseUid, doctor.id, TODAY);
    const todayCheckedIn = await book(p3.user.firebaseUid, doctor.id, TODAY);
    await setStatus(todayCheckedIn, "checked_in");

    // Future booked visit: never included; future cancelled visit: included
    const futureBooked = await book(p1.user.firebaseUid, doctor.id, TOMORROW);
    const futureCancelled = await book(p2.user.firebaseUid, doctor.id, TOMORROW);
    await setStatus(futureCancelled, "cancelled");

    const r = await request(app).get("/api/doctor/me/history").set(auth(dUser.firebaseUid));
    expect(r.status).toBe(200);

    const ids = r.body.items.map((x: { id: string }) => x.id);
    expect(ids).toEqual([futureCancelled, todayDone, recent, past1, past2]);
    expect(ids).not.toContain(futureBooked);
    expect(ids).not.toContain(todayBooked);
    expect(ids).not.toContain(todayCheckedIn);

    // DTO shape check on first item
    expect(r.body.items[0]).toMatchObject({
      id: futureCancelled,
      date: TOMORROW,
      serialNo: 2,
      status: "cancelled",
      patient: {
        id: p2.patient.id,
        fullName: p2.patient.fullName,
        patientCode: p2.patient.patientCode,
      },
      doctor: { id: doctor.id },
    });
  });

  it("filters by status and keeps summary counts ignoring status and pagination", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const p1 = await makePatient(db);
    const p2 = await makePatient(db);
    const p3 = await makePatient(db);

    const c1 = await book(p1.user.firebaseUid, doctor.id, TODAY);
    const c2 = await book(p2.user.firebaseUid, doctor.id, TODAY);
    const ns = await book(p3.user.firebaseUid, doctor.id, TODAY);
    const ca = await book(p1.user.firebaseUid, doctor.id, TOMORROW);
    await setStatus(c1, "completed");
    await setStatus(c2, "completed");
    await setStatus(ns, "no_show");
    await setStatus(ca, "cancelled");

    const completedRes = await request(app)
      .get("/api/doctor/me/history?status=completed&limit=1&page=1")
      .set(auth(dUser.firebaseUid));
    expect(completedRes.status).toBe(200);
    expect(completedRes.body.items).toHaveLength(1);
    expect(completedRes.body.items[0].id).toBe(c1);
    expect(completedRes.body.total).toBe(2);
    expect(completedRes.body.summary).toEqual({
      total: 4,
      completed: 2,
      noShow: 1,
      cancelled: 1,
      notMarked: 0,
    });

    const noShowRes = await request(app)
      .get("/api/doctor/me/history?status=no_show")
      .set(auth(dUser.firebaseUid));
    expect(noShowRes.status).toBe(200);
    expect(noShowRes.body.items.map((x: { id: string }) => x.id)).toEqual([ns]);
    expect(noShowRes.body.total).toBe(1);
    expect(noShowRes.body.summary).toEqual({
      total: 4,
      completed: 2,
      noShow: 1,
      cancelled: 1,
      notMarked: 0,
    });

    const cancelledRes = await request(app)
      .get("/api/doctor/me/history?status=cancelled")
      .set(auth(dUser.firebaseUid));
    expect(cancelledRes.status).toBe(200);
    expect(cancelledRes.body.items.map((x: { id: string }) => x.id)).toEqual([ca]);
    expect(cancelledRes.body.total).toBe(1);

    const badStatus = await request(app)
      .get("/api/doctor/me/history?status=booked")
      .set(auth(dUser.firebaseUid));
    expect(badStatus.status).toBe(400);
  });

  it("counts and filters past visits the doctor never closed as not_marked", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const p1 = await makePatient(db);
    const p2 = await makePatient(db);
    const open = await book(p1.user.firebaseUid, doctor.id, TOMORROW);
    const done = await book(p2.user.firebaseUid, doctor.id, TOMORROW);
    await db.update(appointments).set({ date: "2026-12-10" }).where(eq(appointments.id, open));
    await db.update(appointments).set({ date: "2026-12-10" }).where(eq(appointments.id, done));
    await setStatus(done, "completed");

    const res = await request(app).get("/api/doctor/me/history?status=not_marked").set(auth(dUser.firebaseUid));
    expect(res.status).toBe(200);
    expect(res.body.items.map((x: { id: string }) => x.id)).toEqual([open]);
    expect(res.body.summary).toMatchObject({ total: 2, completed: 1, notMarked: 1 });
  });

  it("filters by q on patient code and patient name, escaping LIKE wildcards", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const p1 = await makePatient(db);
    const p2 = await makePatient(db);

    const a1 = await book(p1.user.firebaseUid, doctor.id, TODAY);
    const a2 = await book(p2.user.firebaseUid, doctor.id, TODAY);
    await setStatus(a1, "completed");
    await setStatus(a2, "cancelled");

    const codeRes = await request(app)
      .get(`/api/doctor/me/history?q=${encodeURIComponent(p2.patient.patientCode)}`)
      .set(auth(dUser.firebaseUid));
    expect(codeRes.status).toBe(200);
    expect(codeRes.body.items.map((x: { id: string }) => x.id)).toEqual([a2]);
    expect(codeRes.body.total).toBe(1);
    expect(codeRes.body.summary).toEqual({
      total: 1,
      completed: 0,
      noShow: 0,
      cancelled: 1,
      notMarked: 0,
    });

    // Wildcard "%" should be escaped rather than matching all patients
    const wildcardRes = await request(app)
      .get(`/api/doctor/me/history?q=${encodeURIComponent("%%")}`)
      .set(auth(dUser.firebaseUid));
    expect(wildcardRes.status).toBe(200);
    expect(wildcardRes.body.items).toEqual([]);
    expect(wildcardRes.body.summary.total).toBe(0);

    // q shorter than 2 characters is rejected
    const shortQ = await request(app).get("/api/doctor/me/history?q=P").set(auth(dUser.firebaseUid));
    expect(shortQ.status).toBe(400);
  });

  it("paginates items and returns accurate totals", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const p1 = await makePatient(db);
    const p2 = await makePatient(db);
    const p3 = await makePatient(db);

    const a1 = await book(p1.user.firebaseUid, doctor.id, TODAY);
    const a2 = await book(p2.user.firebaseUid, doctor.id, TODAY);
    const a3 = await book(p3.user.firebaseUid, doctor.id, TODAY);
    await setStatus(a1, "completed");
    await setStatus(a2, "completed");
    await setStatus(a3, "no_show");

    const page1 = await request(app)
      .get("/api/doctor/me/history?page=1&limit=2")
      .set(auth(dUser.firebaseUid));
    expect(page1.status).toBe(200);
    expect(page1.body.page).toBe(1);
    expect(page1.body.limit).toBe(2);
    expect(page1.body.total).toBe(3);
    expect(page1.body.items.map((x: { id: string }) => x.id)).toEqual([a1, a2]);

    const page2 = await request(app)
      .get("/api/doctor/me/history?page=2&limit=2")
      .set(auth(dUser.firebaseUid));
    expect(page2.status).toBe(200);
    expect(page2.body.page).toBe(2);
    expect(page2.body.limit).toBe(2);
    expect(page2.body.total).toBe(3);
    expect(page2.body.items.map((x: { id: string }) => x.id)).toEqual([a3]);
    expect(page2.body.summary).toEqual({
      total: 3,
      completed: 2,
      noShow: 1,
      cancelled: 0,
      notMarked: 0,
    });

    const page3 = await request(app)
      .get("/api/doctor/me/history?page=3&limit=2")
      .set(auth(dUser.firebaseUid));
    expect(page3.status).toBe(200);
    expect(page3.body.items).toEqual([]);
    expect(page3.body.total).toBe(3);
  });

  it("filters by date range and rejects from > to with 400 invalid_range", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);

    const oldId = await book(p.user.firebaseUid, doctor.id, TOMORROW);
    await db.update(appointments).set({ date: PAST_OLDER }).where(eq(appointments.id, oldId));
    await setStatus(oldId, "completed");

    const midId = await book(p.user.firebaseUid, doctor.id, DAY3);
    await db.update(appointments).set({ date: PAST_RECENT }).where(eq(appointments.id, midId));
    await setStatus(midId, "completed");

    const todayId = await book(p.user.firebaseUid, doctor.id, TODAY);
    await setStatus(todayId, "cancelled");

    const ranged = await request(app)
      .get(`/api/doctor/me/history?from=${PAST_RECENT}&to=${TODAY}`)
      .set(auth(dUser.firebaseUid));
    expect(ranged.status).toBe(200);
    expect(ranged.body.items.map((x: { id: string }) => x.id)).toEqual([todayId, midId]);
    expect(ranged.body.summary).toEqual({
      total: 2,
      completed: 1,
      noShow: 0,
      cancelled: 1,
      notMarked: 0,
    });

    const badRange = await request(app)
      .get(`/api/doctor/me/history?from=${TODAY}&to=${PAST_OLDER}`)
      .set(auth(dUser.firebaseUid));
    expect(badRange.status).toBe(400);
    expect(badRange.body.error.code).toBe("invalid_range");
  });

  it("never returns another doctor's visits", async () => {
    const docA = await makeDoctor(db, { schedules: allDays() });
    const docB = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);

    const visitA = await book(p.user.firebaseUid, docA.doctor.id, TODAY);
    await setStatus(visitA, "completed");

    const r = await request(app).get("/api/doctor/me/history").set(auth(docB.user.firebaseUid));
    expect(r.status).toBe(200);
    expect(r.body.items).toEqual([]);
    expect(r.body.total).toBe(0);
    expect(r.body.summary).toEqual({ total: 0, completed: 0, noShow: 0, cancelled: 0, notMarked: 0 });
  });

  it("returns 401 unauthenticated, 403 for a patient, and 404 when doctor profile is missing", async () => {
    const p = await makePatient(db);
    expect((await request(app).get("/api/doctor/me/history")).status).toBe(401);
    expect((await request(app).get("/api/doctor/me/history").set(auth(p.user.firebaseUid))).status).toBe(403);

    const orphanUid = "doc-without-profile";
    await db
      .insert(users)
      .values({ firebaseUid: orphanUid, email: `${orphanUid}@test.local`, role: "doctor", name: "Dr Orphan" });
    const missing = await request(app).get("/api/doctor/me/history").set(auth(orphanUid));
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("not_found");
  });
});
