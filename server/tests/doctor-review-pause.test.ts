import request from "supertest";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { doctors } from "../src/db/schema";
import { auth, makeAdmin, makeDoctor, makePatient, resetDb, testDeps, type ScheduleInput } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
const TOMORROW = "2026-12-19";

const allDays = (startTime = "18:00"): ScheduleInput[] =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime, endTime: "21:00", maxPatients: 5, avgMinutes: 10 }));

beforeEach(() => resetDb(db));

async function adminH() {
  const { user } = await makeAdmin(db);
  return auth(user.firebaseUid);
}

const book = (h: Record<string, string>, doctorId: string) =>
  request(app).post("/api/appointments").set(h).send({ doctorId, date: TOMORROW, type: "consultation" });

describe("approved doctors' booking settings wait for admin review", () => {
  it("pauses booking while a change waits, and resumes once it is approved", async () => {
    const { user, doctor } = await makeDoctor(db, { schedules: allDays() });
    const h = auth(user.firebaseUid);
    const p = await makePatient(db);
    const ph = auth(p.user.firebaseUid);

    const put = await request(app).put("/api/doctor/me/booking-days").set(h).send({ days: 3 });
    expect(put.body).toEqual({ bookingDays: 7, pendingBookingDays: 3 });

    // Patients still find the card, marked under review, but cannot book or join the waitlist.
    const list = await request(app).get("/api/doctors");
    expect(list.body.items[0]).toMatchObject({ id: doctor.id, underReview: true });
    expect((await request(app).get(`/api/doctors?availableOn=${TOMORROW}`)).body.items).toEqual([]);
    const detail = await request(app).get(`/api/doctors/${doctor.id}`);
    expect(detail.body.availability.every((d: { open: boolean }) => !d.open)).toBe(true);
    const b = await book(ph, doctor.id);
    expect(b.status).toBe(422);
    expect(b.body.error.code).toBe("doctor_under_review");
    const w = await request(app).post("/api/waitlist").set(ph).send({ doctorId: doctor.id, date: TOMORROW });
    expect(w.body.error.code).toBe("doctor_under_review");

    const ok = await request(app).post(`/api/admin/doctors/${doctor.id}/changes/approve`).set(await adminH());
    expect(ok.status).toBe(200);
    const [row] = await db.select().from(doctors).where(eq(doctors.id, doctor.id));
    expect(row).toMatchObject({ bookingDays: 3, pendingChanges: null });
    expect((await request(app).get("/api/doctors")).body.items[0].underReview).toBe(false);
    expect((await book(ph, doctor.id)).status).toBe(201);
  });

  it("puts new weekly hours up for review and applies them on approval", async () => {
    const { user, doctor } = await makeDoctor(db, { schedules: allDays() });
    const h = auth(user.firebaseUid);
    const r = await request(app).put("/api/doctor/me/schedules").set(h).send(allDays("19:00"));
    expect(r.status).toBe(200);
    expect(r.body.schedules[0].startTime).toBe("18:00");
    expect(r.body.pendingChanges.schedules[0].startTime).toBe("19:00");

    const admin = await adminH();
    const reqs = await request(app).get("/api/admin/doctors/change-requests").set(admin);
    expect(reqs.body[0].current.schedules[0].startTime).toBe("18:00");
    expect(reqs.body[0].pending.schedules[0].startTime).toBe("19:00");

    await request(app).post(`/api/admin/doctors/${doctor.id}/changes/approve`).set(admin);
    const after = await request(app).get("/api/doctor/me/profile").set(h);
    expect(after.body.schedules[0].startTime).toBe("19:00");
    expect(after.body.pendingChanges).toBeNull();
  });

  it("sending back the settings patients already see clears the waiting change", async () => {
    const { user } = await makeDoctor(db, { schedules: allDays() });
    const h = auth(user.firebaseUid);
    await request(app).put("/api/doctor/me/booking-days").set(h).send({ days: 3 });
    const back = await request(app).put("/api/doctor/me/booking-days").set(h).send({ days: 7 });
    expect(back.body).toEqual({ bookingDays: 7, pendingBookingDays: null });
    await request(app).put("/api/doctor/me/schedules").set(h).send(allDays());
    expect((await request(app).get("/api/doctor/me/profile").set(h)).body.pendingChanges).toBeNull();
  });

  it("a profile edit keeps the waiting schedule", async () => {
    const { user } = await makeDoctor(db, { schedules: allDays() });
    const h = auth(user.firebaseUid);
    await request(app).put("/api/doctor/me/schedules").set(h).send(allDays("19:00"));
    const prof = await request(app).put("/api/doctor/me/profile").set(h).send({ bio: "New bio" });
    expect(prof.status).toBe(200);
    expect(prof.body.pendingChanges).toMatchObject({ bio: "New bio", schedules: expect.any(Array) });
  });

  it("doctors not yet approved change their settings at once", async () => {
    const { user } = await makeDoctor(db, { status: "draft", schedules: allDays() });
    const h = auth(user.firebaseUid);
    expect((await request(app).put("/api/doctor/me/booking-days").set(h).send({ days: 3 })).body).toEqual({
      bookingDays: 3,
      pendingBookingDays: null,
    });
    const r = await request(app).put("/api/doctor/me/schedules").set(h).send(allDays("19:00"));
    expect(r.body.schedules[0].startTime).toBe("19:00");
  });
});
