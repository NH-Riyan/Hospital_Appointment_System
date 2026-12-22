import request from "supertest";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { notifications, waitlistEntries } from "../src/db/schema";
import { auth, FIXED_NOW, makeDoctor, makePatient, resetDb, testDeps } from "./helpers";

// A movable clock, so offers can be expired by moving time on.
let clock = FIXED_NOW;
const deps = testDeps({ now: () => clock });
const { db } = deps;
const app = createApp(deps);

const DAY = "2026-12-20";
const allDays = (maxPatients = 2) =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: "18:00", endTime: "21:00", maxPatients, avgMinutes: 10 }));

beforeEach(async () => {
  clock = FIXED_NOW;
  await resetDb(db);
});

const book = (uid: string, body: Record<string, unknown>) =>
  request(app).post("/api/appointments").set(auth(uid)).send({ type: "consultation", ...body });
const join = (uid: string, body: Record<string, unknown>) => request(app).post("/api/waitlist").set(auth(uid)).send(body);
const mine = (uid: string) => request(app).get("/api/waitlist/mine").set(auth(uid));
const cancel = (uid: string, id: string) => request(app).post(`/api/appointments/${id}/cancel`).set(auth(uid));

/** A doctor with two seats a day, both taken on DAY. */
async function fullDay() {
  const { doctor } = await makeDoctor(db, { schedules: allDays(2) });
  const a = await makePatient(db);
  const b = await makePatient(db);
  const ra = await book(a.user.firebaseUid, { doctorId: doctor.id, date: DAY });
  const rb = await book(b.user.firebaseUid, { doctorId: doctor.id, date: DAY });
  expect([ra.status, rb.status]).toEqual([201, 201]);
  return { doctor, a, b, apptA: ra.body.id as string };
}

describe("joining the waitlist", () => {
  it("joins a full day and reports the place in line", async () => {
    const { doctor } = await fullDay();
    const c = await makePatient(db);
    const d = await makePatient(db);
    const rc = await join(c.user.firebaseUid, { doctorId: doctor.id, date: DAY });
    expect(rc.status).toBe(201);
    expect(rc.body).toMatchObject({ status: "waiting", date: DAY, position: 1, offerExpiresAt: null });
    expect(rc.body.patient.id).toBe(c.patient.id);
    expect(rc.body.doctor.id).toBe(doctor.id);
    const rd = await join(d.user.firebaseUid, { doctorId: doctor.id, date: DAY });
    expect(rd.body.position).toBe(2);
    expect((await join(c.user.firebaseUid, { doctorId: doctor.id, date: DAY })).body.error.code).toBe("already_waiting");
  });

  it("refuses days that are open, off, outside the window, or already booked", async () => {
    const { doctor, a } = await fullDay();
    const c = await makePatient(db);
    const open = await join(c.user.firebaseUid, { doctorId: doctor.id, date: "2026-12-21" });
    expect([open.status, open.body.error?.code]).toEqual([409, "day_not_full"]);
    const far = await join(c.user.firebaseUid, { doctorId: doctor.id, date: "2027-03-01" });
    expect(far.body.error.code).toBe("outside_window");
    const booked = await join(a.user.firebaseUid, { doctorId: doctor.id, date: DAY });
    expect(booked.body.error.code).toBe("already_booked");
    const bad = await join(c.user.firebaseUid, { doctorId: "nope", date: DAY });
    expect(bad.status).toBe(400);
    // Someone else's family member.
    const other = await makePatient(db);
    const theirs = await join(c.user.firebaseUid, { doctorId: doctor.id, date: DAY, patientId: other.patient.id });
    expect(theirs.status).toBe(403);
  });
});

describe("offers", () => {
  it("a cancellation offers the seat to the first in line, holds it, and lets only them book it", async () => {
    const { doctor, a, apptA } = await fullDay();
    const c = await makePatient(db);
    const d = await makePatient(db);
    await join(c.user.firebaseUid, { doctorId: doctor.id, date: DAY });
    await join(d.user.firebaseUid, { doctorId: doctor.id, date: DAY });

    expect((await cancel(a.user.firebaseUid, apptA)).status).toBe(200);

    const cList = (await mine(c.user.firebaseUid)).body;
    expect(cList).toHaveLength(1);
    expect(cList[0]).toMatchObject({ status: "offered", position: null });
    expect(new Date(cList[0].offerExpiresAt).getTime()).toBe(FIXED_NOW.getTime() + 30 * 60_000);
    expect((await mine(d.user.firebaseUid)).body[0]).toMatchObject({ status: "waiting", position: 1 });

    const sent = await db.select().from(notifications).where(eq(notifications.userId, c.user.id));
    expect(sent.map((n) => n.kind)).toEqual(["waitlist_offer"]);
    expect(sent[0].link).toBe(`/makeappointment/${doctor.id}?date=${DAY}&patient=${c.patient.id}`);

    // The held seat shows as taken to others.
    const e = await makePatient(db);
    expect((await book(e.user.firebaseUid, { doctorId: doctor.id, date: DAY })).body.error.code).toBe("doctor_full");
    const avail = await request(app).get(`/api/doctors/${doctor.id}`);
    const day = avail.body.availability.find((x: { date: string }) => x.date === DAY);
    expect(day).toMatchObject({ open: false, full: true, remaining: 0 });

    // The offered patient books it, and the entry closes.
    const rc = await book(c.user.firebaseUid, { doctorId: doctor.id, date: DAY });
    expect(rc.status).toBe(201);
    const [entry] = await db.select().from(waitlistEntries).where(eq(waitlistEntries.patientId, c.patient.id));
    expect(entry).toMatchObject({ status: "booked", appointmentId: rc.body.id });
    expect((await mine(c.user.firebaseUid)).body).toEqual([]);
  });

  it("an unused offer expires after 30 minutes and moves to the next person", async () => {
    const { doctor, a, apptA } = await fullDay();
    const c = await makePatient(db);
    const d = await makePatient(db);
    await join(c.user.firebaseUid, { doctorId: doctor.id, date: DAY });
    await join(d.user.firebaseUid, { doctorId: doctor.id, date: DAY });
    await cancel(a.user.firebaseUid, apptA);

    clock = new Date(FIXED_NOW.getTime() + 31 * 60_000);
    // The next person's bell poll moves the line on.
    await request(app).get("/api/notifications").set(auth(d.user.firebaseUid));

    const [cEntry] = await db.select().from(waitlistEntries).where(eq(waitlistEntries.patientId, c.patient.id));
    expect(cEntry.status).toBe("expired");
    expect((await mine(d.user.firebaseUid)).body[0].status).toBe("offered");
    // The expired patient can no longer take the seat.
    expect((await book(c.user.firebaseUid, { doctorId: doctor.id, date: DAY })).body.error.code).toBe("doctor_full");
  });

  it("leaving an offer passes it on; leaving twice is refused; others cannot leave it", async () => {
    const { doctor, a, apptA } = await fullDay();
    const c = await makePatient(db);
    const d = await makePatient(db);
    await join(c.user.firebaseUid, { doctorId: doctor.id, date: DAY });
    await join(d.user.firebaseUid, { doctorId: doctor.id, date: DAY });
    await cancel(a.user.firebaseUid, apptA);
    const cId = (await mine(c.user.firebaseUid)).body[0].id;

    expect((await request(app).delete(`/api/waitlist/${cId}`).set(auth(d.user.firebaseUid))).status).toBe(404);
    expect((await request(app).delete(`/api/waitlist/${cId}`).set(auth(c.user.firebaseUid))).status).toBe(204);
    expect((await request(app).delete(`/api/waitlist/${cId}`).set(auth(c.user.firebaseUid))).body.error.code).toBe("not_waiting");
    expect((await mine(d.user.firebaseUid)).body[0].status).toBe("offered");
  });

  it("a day off closes the day's waitlist", async () => {
    const { doctor, user } = await makeDoctor(db, { schedules: allDays(1) });
    const a = await makePatient(db);
    const c = await makePatient(db);
    await book(a.user.firebaseUid, { doctorId: doctor.id, date: DAY });
    await join(c.user.firebaseUid, { doctorId: doctor.id, date: DAY });
    const r = await request(app).post("/api/doctor/me/leaves").set(auth(user.firebaseUid)).send({ date: DAY, reason: "Conference", emergency: true, cancelBookings: true });
    expect(r.body.error?.code ?? r.status).toBe(201);
    const rows = await db
      .select()
      .from(waitlistEntries)
      .where(and(eq(waitlistEntries.patientId, c.patient.id), eq(waitlistEntries.doctorId, doctor.id)));
    expect(rows[0].status).toBe("cancelled");
    expect((await mine(c.user.firebaseUid)).body).toEqual([]);
  });
});
