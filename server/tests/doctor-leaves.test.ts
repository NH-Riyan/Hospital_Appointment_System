import request from "supertest";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointments, auditLogs } from "../src/db/schema";
import { addDays, weekdayOf } from "../src/lib/time";
import { auth, FIXED_NOW, makeAdmin, makeDoctor, makePatient, resetDb, testDeps, type ScheduleInput } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
const TODAY = "2026-12-18";
const TOMORROW = "2026-12-19";

const allDays = (): ScheduleInput[] =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime: "18:00", endTime: "21:00", maxPatients: 5, avgMinutes: 10 }));

beforeEach(() => resetDb(db));

async function setup() {
  const { user, doctor } = await makeDoctor(db, { schedules: allDays() });
  return { doctor, h: auth(user.firebaseUid), dUser: user };
}

async function bookFor(doctorId: string, date: string) {
  const p = await makePatient(db);
  const r = await request(app)
    .post("/api/appointments")
    .set(auth(p.user.firebaseUid))
    .send({ doctorId, date, type: "consultation" });
  expect(r.status).toBe(201);
  return { ...p, apptId: r.body.id as string };
}

// An approved doctor's booking settings wait for admin review; approve them so the rules below apply.
async function approveIfPending(h: Record<string, string>) {
  const profile = await request(app).get("/api/doctor/me/profile").set(h);
  if (profile.body.pendingChanges) {
    const { user } = await makeAdmin(db);
    const ok = await request(app).post(`/api/admin/doctors/${profile.body.id}/changes/approve`).set(auth(user.firebaseUid));
    expect(ok.status).toBe(200);
  }
  return request(app).get("/api/doctor/me/profile").set(h);
}

async function setBookingDays(h: Record<string, string>, days: number) {
  expect((await request(app).put("/api/doctor/me/booking-days").set(h).send({ days })).status).toBe(200);
  return approveIfPending(h);
}

const addLeave = (h: Record<string, string>, body: Record<string, unknown>) =>
  request(app).post("/api/doctor/me/leaves").set(h).send(body);

// Default window is 7 dates (2026-12-18 .. 2026-12-24); the first plannable day off is 2026-12-25.
const PLANNED = addDays(TODAY, 7);

describe("doctor days off", () => {
  it("adds, lists and removes a planned day off after the booking window", async () => {
    const { h } = await setup();
    const r = await addLeave(h, { date: PLANNED, reason: "Conference" });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ id: expect.any(String), date: PLANNED, reason: "Conference", emergency: false, cancelled: 0 });
    const list = await request(app).get("/api/doctor/me/leaves").set(h);
    expect(list.body).toEqual([{ id: r.body.id, date: PLANNED, reason: "Conference", emergency: false }]);
    expect((await addLeave(h, { date: PLANNED })).body.error.code).toBe("leave_exists");
    expect((await request(app).delete(`/api/doctor/me/leaves/${r.body.id}`).set(h)).status).toBe(204);
    expect((await request(app).get("/api/doctor/me/leaves").set(h)).body).toEqual([]);
  });

  it("rejects past dates, dates too far ahead and unknown fields", async () => {
    const { h } = await setup();
    expect((await addLeave(h, { date: "2026-12-17" })).body.error.code).toBe("outside_window");
    expect((await addLeave(h, { date: addDays(TODAY, 181) })).body.error.code).toBe("outside_window");
    expect((await addLeave(h, { date: PLANNED, extra: 1 })).status).toBe(400);
    expect((await addLeave(h, { date: "25-12-2026" })).status).toBe(400);
  });

  it("refuses a planned day off inside the booking window", async () => {
    const { h } = await setup();
    const r = await addLeave(h, { date: addDays(TODAY, 6) });
    expect(r.status).toBe(422);
    expect(r.body.error).toMatchObject({
      code: "inside_booking_window",
      details: { bookingDays: 7, firstPlannedDate: PLANNED },
    });
  });

  it("follows the doctor's own booking window", async () => {
    const { h, doctor } = await setup();
    expect((await request(app).put("/api/doctor/me/booking-days").set(h).send({ days: 3 })).body).toEqual({ bookingDays: 7, pendingBookingDays: 3 });
    expect((await approveIfPending(h)).body.bookingDays).toBe(3);
    expect((await addLeave(h, { date: addDays(TODAY, 2) })).body.error.code).toBe("inside_booking_window");
    expect((await addLeave(h, { date: addDays(TODAY, 3) })).status).toBe(201);

    const pub = await request(app).get(`/api/doctors/${doctor.id}`);
    expect(pub.body.availability.map((d: { date: string }) => d.date)).toEqual([TODAY, TOMORROW, addDays(TODAY, 2)]);
    const p = await makePatient(db);
    const late = await request(app)
      .post("/api/appointments")
      .set(auth(p.user.firebaseUid))
      .send({ doctorId: doctor.id, date: addDays(TODAY, 4), type: "consultation" });
    expect(late.body.error.code).toBe("outside_window");
    const search = await request(app).get(`/api/doctors?availableOn=${addDays(TODAY, 4)}`);
    expect(search.body.items.map((d: { id: string }) => d.id)).not.toContain(doctor.id);
  });

  it("validates the booking window setting", async () => {
    const { h } = await setup();
    for (const days of [0, 8, 2.5, "3"]) {
      expect((await request(app).put("/api/doctor/me/booking-days").set(h).send({ days })).status).toBe(400);
    }
  });

  it("allows an emergency day off inside the window with a reason, cancels bookings after confirmation and audits it", async () => {
    const { h, doctor, dUser } = await setup();
    const a = await bookFor(doctor.id, TOMORROW);
    const other = await bookFor(doctor.id, addDays(TOMORROW, 1));

    expect((await addLeave(h, { date: TOMORROW, emergency: true })).body.error.code).toBe("reason_required");
    expect((await addLeave(h, { date: TOMORROW, emergency: true, reason: "ill" })).body.error.code).toBe("reason_required");

    const refused = await addLeave(h, { date: TOMORROW, emergency: true, reason: "Family emergency" });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatchObject({ code: "leave_has_bookings", details: { count: 1 } });

    const ok = await addLeave(h, { date: TOMORROW, emergency: true, reason: "Family emergency", cancelBookings: true });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ emergency: true, cancelled: 1 });
    const [row] = await db.select().from(appointments).where(eq(appointments.id, a.apptId));
    expect(row).toMatchObject({ status: "cancelled", cancelledByUserId: dUser.id });
    const [untouched] = await db.select().from(appointments).where(eq(appointments.id, other.apptId));
    expect(untouched.status).toBe("booked");

    const seen = await request(app).get(`/api/appointments/${a.apptId}`).set(auth(a.user.firebaseUid));
    expect(seen.body.cancelReason).toBe("The doctor had an emergency and cannot hold this session");

    const [log] = await db.select().from(auditLogs).where(eq(auditLogs.action, "doctor.emergency_leave"));
    expect(log).toMatchObject({ actorUserId: dUser.id, targetId: doctor.id, metadata: { date: TOMORROW, cancelled: 1 } });
  });

  it("does not audit a planned day off, even when emergency is sent", async () => {
    const { h } = await setup();
    const r = await addLeave(h, { date: PLANNED, emergency: true });
    expect(r.body.emergency).toBe(false);
    expect(await db.select().from(auditLogs)).toHaveLength(0);
  });

  it("treats a day patients already booked as an emergency, even after the window was shortened", async () => {
    const { h, doctor, dUser } = await setup();
    const a = await bookFor(doctor.id, addDays(TODAY, 5));
    await setBookingDays(h, 2);
    const day = addDays(TODAY, 5);

    const plain = await addLeave(h, { date: day });
    expect(plain.status).toBe(422);
    expect(plain.body.error).toMatchObject({ code: "bookings_need_emergency", details: { count: 1 } });
    expect((await addLeave(h, { date: day, emergency: true })).body.error.code).toBe("reason_required");
    expect((await addLeave(h, { date: day, emergency: true, reason: "Surgery abroad" })).body.error.code).toBe("leave_has_bookings");

    const ok = await addLeave(h, { date: day, emergency: true, reason: "Surgery abroad", cancelBookings: true });
    expect(ok.body).toMatchObject({ emergency: true, cancelled: 1 });
    const seen = await request(app).get(`/api/appointments/${a.apptId}`).set(auth(a.user.firebaseUid));
    expect(seen.body.cancelReason).toBe("The doctor had an emergency and cannot hold this session");
    const logs = await db.select().from(auditLogs).where(eq(auditLogs.action, "doctor.emergency_leave"));
    expect(logs).toMatchObject([{ actorUserId: dUser.id, targetId: doctor.id }]);
  });

  it("counts a booked-day emergency toward the limit", async () => {
    const { h, doctor } = await setup();
    await bookFor(doctor.id, addDays(TODAY, 5));
    await setBookingDays(h, 2);
    const e = { emergency: true, reason: "Family emergency", cancelBookings: true };
    expect((await addLeave(h, { date: TODAY, ...e })).status).toBe(201);
    expect((await addLeave(h, { date: TOMORROW, ...e })).status).toBe(201);
    expect((await addLeave(h, { date: addDays(TODAY, 5), ...e })).body.error.code).toBe("emergency_limit");
  });

  it("closes the day for booking, public availability and the available-on search", async () => {
    const { h, doctor } = await setup();
    expect((await addLeave(h, { date: TOMORROW, emergency: true, reason: "Hospital duty" })).status).toBe(201);
    const p = await makePatient(db);
    const r = await request(app)
      .post("/api/appointments")
      .set(auth(p.user.firebaseUid))
      .send({ doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("doctor_on_leave");

    const pub = await request(app).get(`/api/doctors/${doctor.id}`);
    const day = pub.body.availability.find((d: { date: string }) => d.date === TOMORROW);
    expect(day).toMatchObject({ working: false, onLeave: true, open: false });

    const search = await request(app).get(`/api/doctors?availableOn=${TOMORROW}`);
    expect(search.body.items.map((d: { id: string }) => d.id)).not.toContain(doctor.id);
  });

  it("shows the day off on the doctor's day view", async () => {
    const { h } = await setup();
    await addLeave(h, { date: PLANNED, reason: "Family event" });
    const day = await request(app).get(`/api/doctor/me/day?date=${PLANNED}`).set(h);
    expect(day.body.leave).toEqual({ id: expect.any(String), reason: "Family event" });
    expect((await request(app).get(`/api/doctor/me/day?date=${TODAY}`).set(h)).body.leave).toBeNull();
  });

  it("only deletes your own day off", async () => {
    const a = await setup();
    const b = await setup();
    const r = await addLeave(a.h, { date: PLANNED });
    expect((await request(app).delete(`/api/doctor/me/leaves/${r.body.id}`).set(b.h)).status).toBe(404);
    expect((await request(app).delete("/api/doctor/me/leaves/not-a-uuid").set(a.h)).status).toBe(404);
  });
});

describe("emergency day-off limit and the admin", () => {
  const emergency = (h: Record<string, string>, date: string) =>
    addLeave(h, { date, emergency: true, reason: "Family emergency" });

  it("allows two emergency days off in 30 days, then asks for the admin", async () => {
    const { h } = await setup();
    expect((await emergency(h, TODAY)).status).toBe(201);
    expect((await emergency(h, TOMORROW)).status).toBe(201);
    const third = await emergency(h, addDays(TODAY, 2));
    expect(third.status).toBe(409);
    expect(third.body.error).toMatchObject({ code: "emergency_limit", details: { limit: 2, days: 30 } });
    // Removing one does not give it back: the limit counts emergencies taken.
    const list = await request(app).get("/api/doctor/me/leaves").set(h);
    await request(app).delete(`/api/doctor/me/leaves/${list.body[0].id}`).set(h);
    expect((await emergency(h, addDays(TODAY, 2))).body.error.code).toBe("emergency_limit");
    // Planned days off after the window are not limited.
    expect((await addLeave(h, { date: PLANNED })).status).toBe(201);
  });

  it("counts only the last 30 days", async () => {
    const { h, doctor, dUser } = await setup();
    await db.insert(auditLogs).values(
      [40, 35].map((daysAgo) => ({
        actorUserId: dUser.id,
        actorEmail: dUser.email,
        actorRole: "doctor" as const,
        action: "doctor.emergency_leave",
        targetType: "doctor",
        targetId: doctor.id,
        summary: "old",
        createdAt: new Date(FIXED_NOW.getTime() - daysAgo * 86400000),
      })),
    );
    expect((await emergency(h, TOMORROW)).status).toBe(201);
  });

  it("lets the admin add a day off inside the window beyond the limit, with a reason", async () => {
    const { h, doctor, dUser } = await setup();
    const { user: admin } = await makeAdmin(db);
    const ah = auth(admin.firebaseUid);
    await emergency(h, TODAY);
    await emergency(h, TOMORROW);
    const a = await bookFor(doctor.id, addDays(TODAY, 2));
    const url = `/api/admin/doctors/${doctor.id}/leaves`;

    expect((await request(app).post(url).set(ah).send({ date: addDays(TODAY, 2) })).body.error.code).toBe("reason_required");
    expect((await request(app).post(url).set(ah).send({ date: addDays(TODAY, 2), emergency: true, reason: "x".repeat(6) })).status).toBe(400);
    const refused = await request(app).post(url).set(ah).send({ date: addDays(TODAY, 2), reason: "Doctor admitted to hospital" });
    expect(refused.body.error.code).toBe("leave_has_bookings");
    const ok = await request(app)
      .post(url)
      .set(ah)
      .send({ date: addDays(TODAY, 2), reason: "Doctor admitted to hospital", cancelBookings: true });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ emergency: true, cancelled: 1 });
    const [row] = await db.select().from(appointments).where(eq(appointments.id, a.apptId));
    expect(row).toMatchObject({ status: "cancelled", cancelledByUserId: admin.id });

    const list = await request(app).get(url).set(ah);
    expect(list.body).toHaveLength(3);
    const [log] = await db.select().from(auditLogs).where(eq(auditLogs.action, "doctor.leave_by_admin"));
    expect(log).toMatchObject({ actorUserId: admin.id, targetId: doctor.id });

    expect((await request(app).delete(`${url}/${ok.body.id}`).set(ah)).status).toBe(204);
    expect((await db.select().from(auditLogs).where(eq(auditLogs.action, "doctor.leave_removed_by_admin")))).toHaveLength(1);
    expect(dUser.id).toBeTruthy();
  });

  it("keeps the admin endpoints admin-only", async () => {
    const { h, doctor } = await setup();
    expect((await request(app).get(`/api/admin/doctors/${doctor.id}/leaves`).set(h)).status).toBe(403);
    const { user: admin } = await makeAdmin(db);
    expect((await request(app).get(`/api/admin/doctors/not-a-uuid/leaves`).set(auth(admin.firebaseUid))).status).toBe(404);
  });
});

describe("PUT /api/doctor/me/schedules never cancels a booked visit", () => {
  const put = async (h: Record<string, string>, body: unknown) => {
    const r = await request(app).put("/api/doctor/me/schedules").set(h).send(body as object);
    expect(r.status).toBe(200);
    return approveIfPending(h);
  };
  const later = (s: ScheduleInput) => ({ ...s, startTime: "19:00", endTime: "22:00" });

  it("applies at once when no booked date's session changes", async () => {
    const { h, doctor } = await setup();
    await bookFor(doctor.id, TOMORROW);
    const keepTomorrow = allDays().map((s) => (s.weekday === weekdayOf(TOMORROW) ? s : later(s)));
    const r = await put(h, keepTomorrow);
    expect(r.status).toBe(200);
    expect(r.body.upcomingSchedule).toBeNull();
    expect(r.body.schedules).toEqual(keepTomorrow);
  });

  it("defers a change that touches a booked day to the first date after the window", async () => {
    const { h, doctor } = await setup();
    const a = await bookFor(doctor.id, TOMORROW);
    const next = allDays().map(later);
    const r = await put(h, next);
    expect(r.status).toBe(200);
    expect(r.body.schedules).toEqual(allDays());
    expect(r.body.upcomingSchedule).toEqual({ effectiveFrom: PLANNED, schedules: next });

    const [row] = await db.select().from(appointments).where(eq(appointments.id, a.apptId));
    expect(row.status).toBe("booked");
    const seen = await request(app).get(`/api/appointments/${a.apptId}`).set(auth(a.user.firebaseUid));
    expect(seen.body.session.startTime).toBe("18:00");

    // Inside the window patients still book the old session; from the change date, the new one.
    const pub = await request(app).get(`/api/doctors/${doctor.id}`);
    expect(pub.body.availability.every((d: { startTime: string }) => d.startTime === "18:00")).toBe(true);
    expect(pub.body.upcomingSchedule.effectiveFrom).toBe(PLANNED);
    const profile = await request(app).get("/api/doctor/me/profile").set(h);
    expect(profile.body.upcomingSchedule.effectiveFrom).toBe(PLANNED);
  });

  it("removing a booked weekday is deferred too, and the old session keeps working", async () => {
    const { h, doctor } = await setup();
    await bookFor(doctor.id, TOMORROW);
    const dropped = allDays().filter((s) => s.weekday !== weekdayOf(TOMORROW));
    const r = await put(h, dropped);
    expect(r.body.upcomingSchedule.effectiveFrom).toBe(PLANNED);
    const p = await makePatient(db);
    const again = await request(app)
      .post("/api/appointments")
      .set(auth(p.user.firebaseUid))
      .send({ doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    expect(again.status).toBe(201);
  });

  it("starts after the last affected booking when that is later than the window", async () => {
    const { h, doctor } = await setup();
    await bookFor(doctor.id, addDays(TODAY, 6));
    await setBookingDays(h, 2);
    const r = await put(h, allDays().map(later));
    expect(r.body.upcomingSchedule.effectiveFrom).toBe(addDays(TODAY, 7));
  });

  it("the waiting change takes over on its date", async () => {
    const { h, doctor } = await setup();
    await bookFor(doctor.id, TOMORROW);
    await put(h, allDays().map(later));
    const lateDeps = testDeps({ now: () => new Date(FIXED_NOW.getTime() + 7 * 86400000) });
    const lateApp = createApp(lateDeps);
    const profile = await request(lateApp).get("/api/doctor/me/profile").set(h);
    expect(profile.body.upcomingSchedule).toBeNull();
    expect(profile.body.schedules[0].startTime).toBe("19:00");
    expect((await request(lateApp).get(`/api/doctors/${doctor.id}`)).body.availability[0].startTime).toBe("19:00");
  });

  it("withdraws a waiting change only while nobody booked under it", async () => {
    const { h, doctor } = await setup();
    await bookFor(doctor.id, TOMORROW);
    await put(h, allDays().map(later));
    expect((await request(app).delete("/api/doctor/me/schedules/upcoming").set(h)).status).toBe(204);
    expect((await request(app).delete("/api/doctor/me/schedules/upcoming").set(h)).status).toBe(404);

    await put(h, allDays().map(later));
    await setBookingDays(h, 7);
    // Window grows into the change date: a patient books under the new session.
    const lateDeps = testDeps({ now: () => new Date(FIXED_NOW.getTime() + 86400000) });
    const lateApp = createApp(lateDeps);
    const p = await makePatient(db);
    const b = await request(lateApp)
      .post("/api/appointments")
      .set(auth(p.user.firebaseUid))
      .send({ doctorId: doctor.id, date: PLANNED, type: "consultation" });
    expect(b.status).toBe(201);
    expect(b.body.estimatedTime).toBe("19:00");
    const del = await request(lateApp).delete("/api/doctor/me/schedules/upcoming").set(h);
    expect(del.body.error).toMatchObject({ code: "schedule_change_has_bookings", details: { dates: [PLANNED] } });
  });
});
