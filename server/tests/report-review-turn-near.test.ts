import { eq } from "drizzle-orm";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointments } from "../src/db/schema";
import { auditDoctorName } from "../src/lib/audit";
import { FIXED_NOW, auth, makeDoctor, makePatient, pastConsultation, resetDb, testDeps, type ScheduleInput } from "./helpers";

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
const deps = testDeps();
const { db } = deps;
const app = createApp(deps);
const TODAY = "2026-12-18";
const TOMORROW = "2026-12-19";
const LONG_AGO = new Date("2026-12-10T00:00:00Z");

const allDays = (): ScheduleInput[] =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime: "18:00", endTime: "21:00", maxPatients: 20, avgMinutes: 10 }));

beforeEach(async () => {
  await resetDb(db);
});

const book = (uid: string, doctorId: string, type: "consultation" | "report_review", date = TOMORROW) =>
  request(app).post("/api/appointments").set(auth(uid)).send({ doctorId, date, type });

describe("report review rule", () => {
  it("needs a completed consultation with the same doctor in the 14 days before", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const other = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);

    // Nothing yet, or only a visit with another doctor: refused.
    let r = await book(p.user.firebaseUid, doctor.id, "report_review");
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("report_review_not_eligible");
    await pastConsultation(db, { patientId: p.patient.id, doctorId: other.doctor.id, userId: p.user.id });
    r = await book(p.user.firebaseUid, doctor.id, "report_review");
    expect(r.body.error.code).toBe("report_review_not_eligible");

    // A consultation 15 days before the booking date is too old; 14 days is fine.
    await pastConsultation(db, { patientId: p.patient.id, doctorId: doctor.id, userId: p.user.id, date: "2026-12-04" });
    r = await book(p.user.firebaseUid, doctor.id, "report_review");
    expect(r.body.error.code).toBe("report_review_not_eligible");
    await pastConsultation(db, { patientId: p.patient.id, doctorId: doctor.id, userId: p.user.id, date: "2026-12-05" });
    r = await book(p.user.firebaseUid, doctor.id, "report_review");
    expect(r.status).toBe(201);
    expect(r.body.type).toBe("report_review");
  });

  it("does not count no-shows, cancelled visits or earlier report reviews", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    const base = { patientId: p.patient.id, doctorId: doctor.id, bookedByUserId: p.user.id, fee: 500 };
    await db.insert(appointments).values([
      { ...base, date: "2026-12-14", serialNo: 1, type: "consultation", status: "no_show" },
      { ...base, date: "2026-12-15", serialNo: 1, type: "consultation", status: "cancelled" },
      { ...base, date: "2026-12-16", serialNo: 1, type: "report_review", status: "completed" },
    ]);
    const r = await book(p.user.firebaseUid, doctor.id, "report_review");
    expect(r.body.error.code).toBe("report_review_not_eligible");
    // A consultation is still bookable.
    expect((await book(p.user.firebaseUid, doctor.id, "consultation")).status).toBe(201);
  });

  it("tells the patient whether and until when a report review is open", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    const basis = (uid: string, query = `doctorId=${doctor.id}`) =>
      request(app).get(`/api/appointments/report-review-basis?${query}`).set(auth(uid));

    expect((await basis(p.user.firebaseUid)).body).toEqual({ visit: null, validUntil: null });
    const id = await pastConsultation(db, { patientId: p.patient.id, doctorId: doctor.id, userId: p.user.id });
    expect((await basis(p.user.firebaseUid)).body).toEqual({ visit: { id, date: "2026-12-16" }, validUntil: "2026-12-30" });

    // Someone else's patient profile, a doctor, or a bad id: refused.
    const stranger = await makePatient(db);
    expect((await basis(stranger.user.firebaseUid, `doctorId=${doctor.id}&patientId=${p.patient.id}`)).status).toBe(403);
    const d = await makeDoctor(db);
    expect((await basis(d.user.firebaseUid)).status).toBe(403);
    expect((await basis(p.user.firebaseUid, "doctorId=nope")).status).toBe(400);
  });
});

describe("your turn is near", () => {
  async function today() {
    const d = await makeDoctor(db, { schedules: allDays() });
    const me = await makePatient(db);
    const others = await Promise.all([1, 2, 3, 4, 5].map(() => makePatient(db)));
    const put = (serialNo: number, status: (typeof appointments.$inferInsert)["status"], who = others[serialNo - 1]) =>
      db
        .insert(appointments)
        .values({
          patientId: who.patient.id,
          doctorId: d.doctor.id,
          bookedByUserId: who.user.id,
          date: TODAY,
          serialNo,
          type: "consultation",
          fee: 500,
          status,
          createdAt: LONG_AGO,
        })
        .returning({ id: appointments.id })
        .then((r) => r[0].id);
    const set = (id: string, status: (typeof appointments.$inferInsert)["status"]) =>
      db.update(appointments).set({ status }).where(eq(appointments.id, id));
    return { d, me, put, set, h: auth(me.user.firebaseUid) };
  }
  const turnNear = async (h: Record<string, string>) =>
    (await request(app).get("/api/notifications").set(h)).body.items.filter((n: { kind: string }) => n.kind === "turn_near");

  it("waits until the doctor starts, then tells once when three or fewer are ahead", async () => {
    const { d, me, put, set, h } = await today();
    const s1 = await put(1, "booked");
    const s2 = await put(2, "booked");
    await put(3, "booked");
    await put(4, "booked");
    await put(5, "booked");
    const mine = await put(6, "booked", me);

    // Session not started: nothing yet.
    expect(await turnNear(h)).toHaveLength(0);

    // 1 with the doctor: 2-5 wait ahead (4), still nothing.
    await set(s1, "in_progress");
    expect(await turnNear(h)).toHaveLength(0);

    // 1 done, 2 with the doctor: 3-5 wait ahead (3) -> one notice, and only one.
    await set(s1, "completed");
    await set(s2, "in_progress");
    const [n] = await turnNear(h);
    expect(n).toMatchObject({
      title: `${me.patient.fullName}'s turn is near`,
      body: `3 patients are waiting ahead of serial #6 with ${auditDoctorName(d.user.name)}. Now serving #2.`,
      link: `/appointment-details/${mine}`,
    });
    expect(await turnNear(h)).toHaveLength(1);

    // Moving further along does not send a second one.
    await set(s2, "completed");
    expect(await turnNear(h)).toHaveLength(1);
  });

  it("says 'next' when nobody is ahead", async () => {
    const { d, me, put, h } = await today();
    await put(1, "in_progress");
    const mine = await put(2, "booked", me);
    const [n] = await turnNear(h);
    expect(n).toMatchObject({
      title: `${me.patient.fullName} is next`,
      body: `Serial #2 with ${auditDoctorName(d.user.name)} is next. Now serving #1. Please be at the chamber.`,
      link: `/appointment-details/${mine}`,
    });
  });

  it("is only for today's open visits", async () => {
    const { me, put, set, h } = await today();
    await put(1, "in_progress");
    const mine = await put(2, "booked", me);
    await set(mine, "cancelled");
    expect(await turnNear(h)).toHaveLength(0);
  });
});
