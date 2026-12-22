import request from "supertest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointmentRecords, appointments, doctors, medicalRecords, users } from "../src/db/schema";
import { addDays, weekdayOf } from "../src/lib/time";
import { auth, makeDoctor, makePatient, pastConsultation, resetDb, testDeps, type ScheduleInput } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
const TODAY = "2026-12-18";
const TOMORROW = "2026-12-19";

const allDays = (over: Partial<ScheduleInput> = {}): ScheduleInput[] =>
  Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    startTime: "18:00",
    endTime: "21:00",
    maxPatients: 5,
    avgMinutes: 10,
    ...over,
  }));

beforeEach(() => resetDb(db));

const book = (uid: string, body: Record<string, unknown>) =>
  request(app).post("/api/appointments").set(auth(uid)).send(body);

describe("POST /api/appointments", () => {
  it("assigns serials 1 then 2, with estimated time and result shape", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const a = await makePatient(db);
    const b = await makePatient(db);
    const r1 = await book(a.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    const r2 = await book(b.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    expect(r1.status).toBe(201);
    expect(r1.body).toEqual({
      id: expect.any(String),
      serialNo: 1,
      date: TOMORROW,
      estimatedTime: "18:00",
      fee: 800,
      type: "consultation",
      doctorName: dUser.name,
    });
    expect(r2.body.serialNo).toBe(2);
    expect(r2.body.estimatedTime).toBe("18:10");
  });

  it("fee follows the type", async () => {
    const { doctor } = await makeDoctor(db, { fee: 800, reviewFee: 300, schedules: allDays() });
    const a = await makePatient(db);
    const b = await makePatient(db);
    await pastConsultation(db, { patientId: a.patient.id, doctorId: doctor.id, userId: a.user.id });
    const r1 = await book(a.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "report_review" });
    const r2 = await book(b.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    expect(r1.body.fee).toBe(300);
    expect(r2.body.fee).toBe(800);
    const [row] = await db.select().from(appointments).where(eq(appointments.id, r1.body.id));
    expect(row.fee).toBe(300);
  });

  it("concurrency: 8 patients, capacity 5 -> exactly 5 succeed with serials 1..5 and 3 get doctor_full", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays({ maxPatients: 5 }) });
    const patients = await Promise.all(Array.from({ length: 8 }, () => makePatient(db)));
    const results = await Promise.all(
      patients.map((p) => book(p.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation" })),
    );
    const ok = results.filter((r) => r.status === 201);
    const full = results.filter((r) => r.status === 409);
    expect(ok).toHaveLength(5);
    expect(full).toHaveLength(3);
    expect(ok.map((r) => r.body.serialNo).sort()).toEqual([1, 2, 3, 4, 5]);
    for (const r of full) expect(r.body.error.code).toBe("doctor_full");
    const rows = await db.select().from(appointments).where(eq(appointments.doctorId, doctor.id));
    expect(rows).toHaveLength(5);
  });

  it("does not reuse a cancelled serial", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const ps = await Promise.all([makePatient(db), makePatient(db), makePatient(db)]);
    await book(ps[0].user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    const second = await book(ps[1].user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    expect(second.body.serialNo).toBe(2);
    await db.update(appointments).set({ status: "cancelled", cancelledAt: new Date() }).where(eq(appointments.id, second.body.id));
    const third = await book(ps[2].user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    expect(third.status).toBe(201);
    expect(third.body.serialNo).toBe(3);
  });

  it("cancelled bookings do not count toward capacity", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays({ maxPatients: 1 }) });
    const a = await makePatient(db);
    const b = await makePatient(db);
    const first = await book(a.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    await db.update(appointments).set({ status: "cancelled" }).where(eq(appointments.id, first.body.id));
    const second = await book(b.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    expect(second.status).toBe(201);
    expect(second.body.serialNo).toBe(2);
  });

  it("a patient already booked on a now-full day hears already_booked, not doctor_full", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays({ maxPatients: 1 }) });
    const a = await makePatient(db);
    expect((await book(a.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation" })).status).toBe(201);
    const again = await book(a.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("already_booked");
  });

  it("same patient, same doctor, same date twice -> 409 already_booked", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const a = await makePatient(db);
    const body = { doctorId: doctor.id, date: TOMORROW, type: "consultation" };
    expect((await book(a.user.firebaseUid, body)).status).toBe(201);
    const again = await book(a.user.firebaseUid, body);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("already_booked");
    const rows = await db.select().from(appointments).where(eq(appointments.doctorId, doctor.id));
    expect(rows).toHaveLength(1);
  });

  it("window: today+7 and yesterday -> 422 outside_window; today+6 accepted", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const a = await makePatient(db);
    const uid = a.user.firebaseUid;
    for (const date of [addDays(TODAY, 7), addDays(TODAY, -1)]) {
      const r = await book(uid, { doctorId: doctor.id, date, type: "consultation" });
      expect(r.status).toBe(422);
      expect(r.body.error.code).toBe("outside_window");
    }
    const ok = await book(uid, { doctorId: doctor.id, date: addDays(TODAY, 6), type: "consultation" });
    expect(ok.status).toBe(201);
  });

  it("non-working weekday -> 422 not_working_day", async () => {
    const off = weekdayOf(TOMORROW);
    const { doctor } = await makeDoctor(db, { schedules: allDays().filter((s) => s.weekday !== off) });
    const a = await makePatient(db);
    const r = await book(a.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("not_working_day");
  });

  it("00:30 Dhaka on the 19th (18:30Z on the 18th): 2026-12-19 is today and accepted", async () => {
    const lateDeps = testDeps({ now: () => new Date("2026-12-18T18:30:00Z") });
    const lateApp = createApp(lateDeps);
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const a = await makePatient(db);
    const r = await request(lateApp)
      .post("/api/appointments")
      .set(auth(a.user.firebaseUid))
      .send({ doctorId: doctor.id, date: "2026-12-19", type: "consultation" });
    expect(r.status).toBe(201);
    const old = await request(lateApp)
      .post("/api/appointments")
      .set(auth(a.user.firebaseUid))
      .send({ doctorId: doctor.id, date: "2026-12-18", type: "consultation" });
    expect(old.status).toBe(422);
    expect(old.body.error.code).toBe("outside_window");
  });

  it("today after the end time -> 422 closed_for_today", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays({ startTime: "09:00", endTime: "11:00" }) });
    const a = await makePatient(db);
    const r = await book(a.user.firebaseUid, { doctorId: doctor.id, date: TODAY, type: "consultation" });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("closed_for_today");
  });

  it("today before the end time is accepted", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays({ startTime: "09:00", endTime: "13:00" }) });
    const a = await makePatient(db);
    const r = await book(a.user.firebaseUid, { doctorId: doctor.id, date: TODAY, type: "consultation" });
    expect(r.status).toBe(201);
  });

  it("pending doctor, unknown doctor, malformed doctorId -> 404 doctor_not_found", async () => {
    const { doctor } = await makeDoctor(db, { status: "pending", schedules: allDays() });
    const a = await makePatient(db);
    const uid = a.user.firebaseUid;
    for (const doctorId of [doctor.id, randomUUID(), "not-a-uuid"]) {
      const r = await book(uid, { doctorId, date: TOMORROW, type: "consultation" });
      expect(r.status).toBe(404);
      expect(r.body.error.code).toBe("doctor_not_found");
    }
  });

  it("doctor without a fee for the visit type -> 409 fee_not_set and nothing is booked", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    await db.update(doctors).set({ reportReviewFee: null }).where(eq(doctors.id, doctor.id));
    const a = await makePatient(db);
    await pastConsultation(db, { patientId: a.patient.id, doctorId: doctor.id, userId: a.user.id });
    const r = await book(a.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "report_review" });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("fee_not_set");
    // Only the earlier consultation exists.
    expect(await db.select().from(appointments)).toHaveLength(1);
  });

  it("deactivated doctor (users.isActive=false) -> 404 doctor_not_found", async () => {
    const { doctor, user } = await makeDoctor(db, { schedules: allDays() });
    await db.update(users).set({ isActive: false }).where(eq(users.id, user.id));
    const a = await makePatient(db);
    const r = await book(a.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe("doctor_not_found");
  });

  it("doctor suspended after booking: new booking -> 404, existing appointment stays booked", async () => {
    // The patient's GET /api/appointments/mine listing assertion belongs to Task 12's tests.
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const a = await makePatient(db);
    const b = await makePatient(db);
    const first = await book(a.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    expect(first.status).toBe(201);
    await db.update(doctors).set({ status: "suspended" }).where(eq(doctors.id, doctor.id));
    const r = await book(b.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    expect(r.status).toBe(404);
    const [row] = await db.select().from(appointments).where(eq(appointments.id, first.body.id));
    expect(row.status).toBe("booked");
  });

  it("books for a family profile; rejects someone else's patientId with 403", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const a = await makePatient(db);
    const other = await makePatient(db);
    const r = await book(a.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation", patientId: other.patient.id });
    expect(r.status).toBe(403);
    const mine = await book(a.user.firebaseUid, { doctorId: doctor.id, date: TOMORROW, type: "consultation", patientId: a.patient.id });
    expect(mine.status).toBe(201);
  });

  it("attaches own records; someone else's record -> 403 record_not_owned and nothing is booked", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const a = await makePatient(db);
    const other = await makePatient(db);
    const mkRecord = async (p: typeof a) => {
      const [rec] = await db
        .insert(medicalRecords)
        .values({
          patientId: p.patient.id,
          category: "blood_test",
          title: "CBC",
          fileKey: "k",
          mimeType: "application/pdf",
          sizeBytes: 1,
          source: "patient",
          uploadedByUserId: p.user.id,
        })
        .returning();
      return rec;
    };
    const mine = await mkRecord(a);
    const theirs = await mkRecord(other);

    const bad = await book(a.user.firebaseUid, {
      doctorId: doctor.id,
      date: TOMORROW,
      type: "consultation",
      recordIds: [mine.id, theirs.id],
    });
    expect(bad.status).toBe(403);
    expect(bad.body.error.code).toBe("record_not_owned");
    expect(await db.select().from(appointments)).toHaveLength(0);

    const ok = await book(a.user.firebaseUid, {
      doctorId: doctor.id,
      date: TOMORROW,
      type: "consultation",
      recordIds: [mine.id, mine.id],
      notes: "  headache  ",
    });
    expect(ok.status).toBe(201);
    const links = await db.select().from(appointmentRecords).where(eq(appointmentRecords.appointmentId, ok.body.id));
    expect(links.map((l) => l.recordId)).toEqual([mine.id]);
    const [row] = await db.select().from(appointments).where(eq(appointments.id, ok.body.id));
    expect(row.notes).toBe("headache");
    expect(row.bookedByUserId).toBe(a.user.id);
  });

  it("validation: bad date, bad type, notes too long, too many records, unknown field -> 400; non-patient -> 403; no token -> 401", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const a = await makePatient(db);
    const uid = a.user.firebaseUid;
    const base = { doctorId: doctor.id, date: TOMORROW, type: "consultation" };
    for (const body of [
      { ...base, date: "2026-02-30" },
      { ...base, date: "tomorrow" },
      { ...base, type: "surgery" },
      { ...base, notes: "x".repeat(1001) },
      { ...base, recordIds: Array.from({ length: 11 }, () => randomUUID()) },
      { ...base, recordIds: ["nope"] },
      { ...base, patientId: "nope" },
      { ...base, fee: 1 },
    ]) {
      const r = await book(uid, body);
      expect(r.status).toBe(400);
    }
    expect((await book(dUser.firebaseUid, base)).status).toBe(403);
    expect((await request(app).post("/api/appointments").send(base)).status).toBe(401);
  });
});
