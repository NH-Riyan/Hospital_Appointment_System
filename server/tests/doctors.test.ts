import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { createApp } from "../src/app";
import { appointments, departments, doctors, users } from "../src/db/schema";
import { getAvailability } from "../src/modules/doctors/availability";
import { FIXED_NOW, auth, makeDoctor, makePatient, resetDb, testDeps } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

// Dhaka Fri 2026-12-18 (weekday 5); window 12-18 .. 12-24
const FRI = 5;
const sched = (
  weekday: number,
  extra: Partial<{ startTime: string; endTime: string; maxPatients: number; avgMinutes: number }> = {},
) => ({
  weekday,
  startTime: "09:00",
  endTime: "17:00",
  maxPatients: 10,
  avgMinutes: 10,
  ...extra,
});

async function setProfile(doctorId: string, v: Partial<typeof doctors.$inferInsert>) {
  await db.update(doctors).set(v).where(eq(doctors.id, doctorId));
}

async function book(doctorId: string, date: string, n: number, status: "booked" | "cancelled" = "booked") {
  const [{ maxSerial }] = await db
    .select({ maxSerial: sql<number>`coalesce(max(${appointments.serialNo}), 0)`.mapWith(Number) })
    .from(appointments)
    .where(and(eq(appointments.doctorId, doctorId), eq(appointments.date, date)));
  for (let i = 0; i < n; i++) {
    const { user, patient } = await makePatient(db);
    await db.insert(appointments).values({
      patientId: patient.id,
      doctorId,
      bookedByUserId: user.id,
      date,
      serialNo: maxSerial + i + 1,
      type: "consultation",
      fee: 800,
      status,
    });
  }
}

describe("public doctors", () => {
  beforeEach(() => resetDb(db));

  it("lists only approved doctors; others 404 on detail", async () => {
    const ok = await makeDoctor(db);
    const hidden = [
      await makeDoctor(db, { status: "pending" }),
      await makeDoctor(db, { status: "draft" }),
      await makeDoctor(db, { status: "suspended" }),
    ];
    const res = await request(app).get("/api/doctors");
    expect(res.status).toBe(200);
    expect(res.body.items.map((d: { id: string }) => d.id)).toEqual([ok.doctor.id]);
    expect(res.body).toMatchObject({ total: 1, page: 1, pageSize: 12 });
    for (const h of hidden) {
      const r = await request(app).get(`/api/doctors/${h.doctor.id}`);
      expect(r.status).toBe(404);
      expect(r.body.error.code).toBe("doctor_not_found");
    }
    expect((await request(app).get("/api/doctors/not-a-uuid")).status).toBe(404);
    const unknown = await request(app).get("/api/doctors/00000000-0000-4000-8000-000000000000");
    expect(unknown.body.error.code).toBe("doctor_not_found");
  });

  it("excludes deactivated doctors (users.isActive=false) from search and 404s on detail", async () => {
    const active = await makeDoctor(db, { schedules: [sched(6)] });
    const inactive = await makeDoctor(db, { schedules: [sched(6)] });
    await db.update(users).set({ isActive: false }).where(eq(users.id, inactive.user.id));
    const list = await request(app).get("/api/doctors");
    expect(list.status).toBe(200);
    expect(list.body.items.map((d: { id: string }) => d.id)).toEqual([active.doctor.id]);
    const avail = await request(app).get("/api/doctors").query({ availableOn: "2026-12-19" });
    expect(avail.status).toBe(200);
    expect(avail.body.items.map((d: { id: string }) => d.id)).toEqual([active.doctor.id]);
    const detail = await request(app).get(`/api/doctors/${inactive.doctor.id}`);
    expect(detail.status).toBe(404);
    expect(detail.body.error.code).toBe("doctor_not_found");
  });

  it("card has the documented fields", async () => {
    const [dept] = await db.insert(departments).values({ name: "Heart", slug: "heart" }).returning();
    const { doctor, user } = await makeDoctor(db, { fee: 900, reviewFee: 400 });
    await setProfile(doctor.id, { departmentId: dept.id, specialty: "Cardiology", degrees: "MBBS", experienceYears: 7 });
    const res = await request(app).get("/api/doctors");
    expect(res.body.items[0]).toEqual({
      id: doctor.id,
      name: user.name,
      photoUrl: null,
      specialty: "Cardiology",
      departmentName: "Heart",
      degrees: "MBBS",
      experienceYears: 7,
      consultationFee: 900,
      reportReviewFee: 400,
      ratingAverage: null,
      ratingCount: 0,
      underReview: false,
    });
  });

  it("q matches specialty case-insensitively, name and degrees", async () => {
    const a = await makeDoctor(db);
    const b = await makeDoctor(db);
    await setProfile(a.doctor.id, { specialty: "Cardiology" });
    await setProfile(b.doctor.id, { degrees: "FCPS Neurology" });
    const ids = async (q: string) =>
      (await request(app).get("/api/doctors").query({ q })).body.items.map((d: { id: string }) => d.id);
    expect(await ids("card")).toEqual([a.doctor.id]);
    expect(await ids("neuro")).toEqual([b.doctor.id]);
    expect(await ids(a.user.name.toUpperCase())).toEqual([a.doctor.id]);
  });

  it("escapes LIKE wildcards in q", async () => {
    await makeDoctor(db);
    await makeDoctor(db);
    for (const q of ["%", "_", "\\"]) {
      const res = await request(app).get("/api/doctors").query({ q });
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(0);
    }
    const d = await makeDoctor(db);
    await setProfile(d.doctor.id, { specialty: "100%_pure" });
    const res = await request(app).get("/api/doctors").query({ q: "100%_pure" });
    expect(res.body.items.map((x: { id: string }) => x.id)).toEqual([d.doctor.id]);
  });

  it("sorts by fee_asc, fee_desc and experience_desc, filters maxFee and minExperience", async () => {
    const d1000 = await makeDoctor(db, { fee: 1000, reviewFee: 100 });
    const d500 = await makeDoctor(db, { fee: 500, reviewFee: 100 });
    const d800 = await makeDoctor(db, { fee: 800, reviewFee: 100 });
    await setProfile(d1000.doctor.id, { experienceYears: 20 });
    await setProfile(d500.doctor.id, { experienceYears: 2 });
    await setProfile(d800.doctor.id, { experienceYears: 10 });
    const fees = async (query: Record<string, string>) =>
      (await request(app).get("/api/doctors").query(query)).body.items.map(
        (d: { consultationFee: number }) => d.consultationFee,
      );
    expect(await fees({ sort: "fee_asc" })).toEqual([500, 800, 1000]);
    expect(await fees({ sort: "fee_desc" })).toEqual([1000, 800, 500]);
    expect(await fees({ sort: "experience_desc" })).toEqual([1000, 800, 500]);
    expect(await fees({ maxFee: "800", sort: "fee_asc" })).toEqual([500, 800]);
    expect(await fees({ minExperience: "10", sort: "fee_asc" })).toEqual([800, 1000]);
  });

  it("filters by departmentId", async () => {
    const [dept] = await db.insert(departments).values({ name: "Heart", slug: "heart" }).returning();
    const a = await makeDoctor(db);
    await makeDoctor(db);
    await setProfile(a.doctor.id, { departmentId: dept.id });
    const res = await request(app).get("/api/doctors").query({ departmentId: dept.id });
    expect(res.body.items.map((d: { id: string }) => d.id)).toEqual([a.doctor.id]);
  });

  it("paginates with a stable total", async () => {
    for (let i = 0; i < 5; i++) await makeDoctor(db);
    const p1 = await request(app).get("/api/doctors").query({ pageSize: 2, page: 1 });
    const p2 = await request(app).get("/api/doctors").query({ pageSize: 2, page: 2 });
    const p3 = await request(app).get("/api/doctors").query({ pageSize: 2, page: 3 });
    expect(p1.body).toMatchObject({ total: 5, page: 1, pageSize: 2 });
    expect([p1, p2, p3].map((r) => r.body.items.length)).toEqual([2, 2, 1]);
    const all = [p1, p2, p3].flatMap((r) => r.body.items.map((d: { id: string }) => d.id));
    expect(new Set(all).size).toBe(5);
  });

  it("rejects bad query params with 400", async () => {
    for (const q of [
      { pageSize: "51" },
      { pageSize: "0" },
      { page: "0" },
      { maxFee: "-1" },
      { sort: "bogus" },
      { departmentId: "nope" },
      { availableOn: "2026-02-30" },
      { availableOn: "2026-12-25" },
      { availableOn: "2026-12-17" },
    ]) {
      const res = await request(app).get("/api/doctors").query(q);
      expect(res.status, JSON.stringify(q)).toBe(400);
    }
    expect((await request(app).get("/api/doctors").query({ foo: "bar" })).status).toBe(200);
  });

  describe("availableOn", () => {
    it("excludes a doctor with no schedule that weekday", async () => {
      const works = await makeDoctor(db, { schedules: [sched(FRI + 1)] });
      await makeDoctor(db, { schedules: [sched(FRI)] });
      const res = await request(app).get("/api/doctors").query({ availableOn: "2026-12-19" });
      expect(res.body.items.map((d: { id: string }) => d.id)).toEqual([works.doctor.id]);
      expect(res.body.total).toBe(1);
    });

    it("excludes a full doctor but ignores cancelled bookings", async () => {
      const full = await makeDoctor(db, { schedules: [sched(6, { maxPatients: 2 })] });
      const notFull = await makeDoctor(db, { schedules: [sched(6, { maxPatients: 2 })] });
      await book(full.doctor.id, "2026-12-19", 2);
      await book(notFull.doctor.id, "2026-12-19", 1);
      await book(notFull.doctor.id, "2026-12-19", 3, "cancelled");
      const res = await request(app).get("/api/doctors").query({ availableOn: "2026-12-19" });
      expect(res.body.items.map((d: { id: string }) => d.id)).toEqual([notFull.doctor.id]);
      const av = await getAvailability(db, full.doctor.id, FIXED_NOW);
      expect(av[1]).toMatchObject({ date: "2026-12-19", booked: 2, remaining: 0, open: false });
    });

    it("today after end time is excluded; before end time is included", async () => {
      const d = await makeDoctor(db, { schedules: [sched(FRI, { endTime: "11:30" })] });
      const closed = await request(app).get("/api/doctors").query({ availableOn: "2026-12-18" });
      expect(closed.body.total).toBe(0);
      const e = await makeDoctor(db, { schedules: [sched(FRI, { endTime: "12:30" })] });
      const open = await request(app).get("/api/doctors").query({ availableOn: "2026-12-18" });
      expect(open.body.items.map((x: { id: string }) => x.id)).toEqual([e.doctor.id]);
      expect(d.doctor.id).not.toBe(e.doctor.id);
    });
  });

  describe("detail", () => {
    it("returns card, bio, sorted schedules and 7 availability days from Dhaka today", async () => {
      const { doctor } = await makeDoctor(db, { schedules: [sched(6), sched(FRI)] });
      await setProfile(doctor.id, { bio: "Hello" });
      const res = await request(app).get(`/api/doctors/${doctor.id}`);
      expect(res.status).toBe(200);
      expect(res.body.bio).toBe("Hello");
      expect(res.body.schedules.map((s: { weekday: number }) => s.weekday)).toEqual([5, 6]);
      expect(res.body.schedules[0]).toEqual({
        weekday: 5,
        startTime: "09:00",
        endTime: "17:00",
        maxPatients: 10,
        avgMinutes: 10,
      });
      expect(res.body.availability).toHaveLength(7);
      expect(res.body.availability[0].date).toBe("2026-12-18");
      expect(res.body.availability[6].date).toBe("2026-12-24");
    });

    it("availability: working days, non-working days, counts exclude cancelled", async () => {
      const { doctor } = await makeDoctor(db, { schedules: [sched(FRI, { maxPatients: 5 })] });
      await book(doctor.id, "2026-12-18", 2);
      await book(doctor.id, "2026-12-18", 1, "cancelled");
      const av = await getAvailability(db, doctor.id, FIXED_NOW);
      expect(av[0]).toEqual({
        date: "2026-12-18",
        working: true,
        startTime: "09:00",
        endTime: "17:00",
        capacity: 5,
        booked: 2,
        remaining: 3,
        open: true,
        full: false,
        nextSerial: 4,
        avgMinutes: 10,
        // Two active bookings ahead; the cancelled serial adds no time.
        estimatedTime: "09:20",
      });
      expect(av[1]).toEqual({ date: "2026-12-19", working: false, capacity: 0, booked: 0, remaining: 0, open: false });
      expect(av[6]).toMatchObject({ working: false });
    });

    it("with no bookings, nextSerial is 1 and estimatedTime equals startTime on GET /api/doctors/:id", async () => {
      const { doctor } = await makeDoctor(db, { schedules: [sched(FRI, { startTime: "10:15", avgMinutes: 15 })] });
      const res = await request(app).get(`/api/doctors/${doctor.id}`);
      expect(res.status).toBe(200);
      expect(res.body.availability[0]).toMatchObject({
        date: "2026-12-18",
        working: true,
        nextSerial: 1,
        avgMinutes: 15,
        estimatedTime: "10:15",
      });
    });

    it("after 2 bookings and 1 cancel, nextSerial is 3 but only the active booking adds time", async () => {
      const { doctor } = await makeDoctor(db, { schedules: [sched(6, { startTime: "09:00", endTime: "12:00", avgMinutes: 15 })] });
      const p1 = await makePatient(db);
      const p2 = await makePatient(db);
      const b1 = await request(app)
        .post("/api/appointments")
        .set(auth(p1.user.firebaseUid))
        .send({ doctorId: doctor.id, date: "2026-12-19", type: "consultation" });
      expect(b1.status).toBe(201);
      const b2 = await request(app)
        .post("/api/appointments")
        .set(auth(p2.user.firebaseUid))
        .send({ doctorId: doctor.id, date: "2026-12-19", type: "consultation" });
      expect(b2.status).toBe(201);
      const cancel = await request(app)
        .post(`/api/appointments/${b1.body.id}/cancel`)
        .set(auth(p1.user.firebaseUid));
      expect(cancel.status).toBe(200);

      const res = await request(app).get(`/api/doctors/${doctor.id}`);
      expect(res.status).toBe(200);
      expect(res.body.availability[1]).toMatchObject({
        date: "2026-12-19",
        booked: 1,
        nextSerial: 3,
        avgMinutes: 15,
        estimatedTime: "09:15",
      });
    });

    it("a patient who rebooks after cancelling keeps a new serial but gets the first slot when nobody is ahead", async () => {
      const { doctor } = await makeDoctor(db, { schedules: [sched(6, { startTime: "09:00", endTime: "12:00", avgMinutes: 10 })] });
      const p = await makePatient(db);
      const h = auth(p.user.firebaseUid);
      const bookIt = () =>
        request(app).post("/api/appointments").set(h).send({ doctorId: doctor.id, date: "2026-12-19", type: "consultation" });
      for (let i = 0; i < 2; i++) {
        const b = await bookIt();
        expect(b.status).toBe(201);
        expect((await request(app).post(`/api/appointments/${b.body.id}/cancel`).set(h)).status).toBe(200);
      }
      const third = await bookIt();
      expect(third.status).toBe(201);
      expect(third.body).toMatchObject({ serialNo: 3, estimatedTime: "09:00" });
      const dto = await request(app).get(`/api/appointments/${third.body.id}`).set(h);
      expect(dto.body).toMatchObject({ serialNo: 3, estimatedTime: "09:00", queue: { ahead: 0 } });

      // A later patient waits behind the one active booking only.
      const q = await makePatient(db);
      const fourth = await request(app)
        .post("/api/appointments")
        .set(auth(q.user.firebaseUid))
        .send({ doctorId: doctor.id, date: "2026-12-19", type: "consultation" });
      expect(fourth.body).toMatchObject({ serialNo: 4, estimatedTime: "09:10" });
    });

    it("estimatedTime is null when expected time falls at or after endTime", async () => {
      const { doctor } = await makeDoctor(db, {
        schedules: [sched(FRI, { startTime: "09:00", endTime: "09:30", maxPatients: 5, avgMinutes: 15 })],
      });
      await book(doctor.id, "2026-12-18", 2); // nextSerial = 3 -> 09:00 + 2*15 = 09:30 == endTime
      const av = await getAvailability(db, doctor.id, FIXED_NOW);
      expect(av[0]).toMatchObject({
        nextSerial: 3,
        avgMinutes: 15,
        estimatedTime: null,
      });
    });

    it("today after end time is not open; later days are", async () => {
      const { doctor } = await makeDoctor(db, { schedules: [sched(FRI, { endTime: "11:59" }), sched(6)] });
      const av = await getAvailability(db, doctor.id, FIXED_NOW);
      expect(av[0]).toMatchObject({ working: true, remaining: 10, open: false });
      expect(av[1].open).toBe(true);
      const atEnd = await getAvailability(db, doctor.id, new Date("2026-12-18T05:59:00Z"));
      expect(atEnd[0].open).toBe(false); // 11:59 >= 11:59
      const before = await getAvailability(db, doctor.id, new Date("2026-12-18T05:58:00Z"));
      expect(before[0].open).toBe(true);
    });

    it("uses the Dhaka date near midnight UTC", async () => {
      const { doctor } = await makeDoctor(db, { schedules: [sched(6)] });
      const av = await getAvailability(db, doctor.id, new Date("2026-12-18T18:30:00Z")); // Dhaka Sat 00:30
      expect(av[0]).toMatchObject({ date: "2026-12-19", working: true, open: true });
    });
  });
});
