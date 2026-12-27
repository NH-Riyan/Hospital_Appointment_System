import request from "supertest";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointmentRecords, appointments, departments, doctors, doctorSchedules, medicalRecords, patients, users } from "../src/db/schema";
import { auth, makeAdmin, makeDoctor, makePatient, pastConsultation, resetDb, testDeps, type ScheduleInput } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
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

const book = async (uid: string, doctorId: string, date: string, type = "consultation", extra: object = {}) => {
  const r = await request(app).post("/api/appointments").set(auth(uid)).send({ doctorId, date, type, ...extra });
  expect(r.status).toBe(201);
  return r.body.id as string;
};
const setStatus = (id: string, status: "completed" | "cancelled" | "no_show" | "checked_in" | "in_progress") =>
  db.update(appointments).set({ status }).where(eq(appointments.id, id));

describe("GET /api/appointments/mine", () => {
  it("splits tabs and orders them; default tab is upcoming", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    const uid = p.user.firebaseUid;
    const a1 = await book(uid, doctor.id, TOMORROW);
    const a2 = await book(uid, doctor.id, DAY3);
    const a3 = await book(uid, doctor.id, "2026-12-21");
    const a4 = await book(uid, doctor.id, "2026-12-22");
    const a5 = await book(uid, doctor.id, "2026-12-23");
    await setStatus(a2, "completed");
    await setStatus(a3, "no_show");
    await setStatus(a4, "cancelled");
    await setStatus(a5, "in_progress");
    // an old booked row in the past is not upcoming; it is listed under the past tab
    await db.update(appointments).set({ date: "2026-12-10" }).where(eq(appointments.id, a1));

    const ids = async (qs: string) => {
      const r = await request(app).get(`/api/appointments/mine${qs}`).set(auth(uid));
      expect(r.status).toBe(200);
      return r.body.map((x: { id: string }) => x.id);
    };
    expect(await ids("")).toEqual([a5]);
    expect(await ids("?tab=upcoming")).toEqual([a5]);
    expect(await ids("?tab=completed")).toEqual([a3, a2, a1]);
    expect(await ids("?tab=cancelled")).toEqual([a4]);
  });

  it("upcoming is ascending by date then serial; invalid tab -> 400", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    const other = await makePatient(db);
    const later = await book(p.user.firebaseUid, doctor.id, DAY3);
    await book(other.user.firebaseUid, doctor.id, TOMORROW);
    const sooner = await book(p.user.firebaseUid, doctor.id, TOMORROW);
    const r = await request(app).get("/api/appointments/mine").set(auth(p.user.firebaseUid));
    expect(r.body.map((x: { id: string }) => x.id)).toEqual([sooner, later]);
    const bad = await request(app).get("/api/appointments/mine?tab=nope").set(auth(p.user.firebaseUid));
    expect(bad.status).toBe(400);
  });

  it("returns the full DTO with records, scoped to the caller's account profiles", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    await db.update(doctors).set({ specialty: "Cardiology" }).where(eq(doctors.id, doctor.id));
    const p = await makePatient(db);
    const [child] = await db
      .insert(patients)
      .values({ accountUserId: p.user.id, relation: "child", fullName: "Kid" })
      .returning();
    const stranger = await makePatient(db);
    const [rec] = await db
      .insert(medicalRecords)
      .values({
        patientId: p.patient.id,
        category: "blood_test",
        title: "CBC",
        fileKey: "k/1",
        mimeType: "application/pdf",
        sizeBytes: 10,
        source: "patient",
        uploadedByUserId: p.user.id,
        relatedDoctorId: doctor.id,
      })
      .returning();
    await pastConsultation(db, { patientId: p.patient.id, doctorId: doctor.id, userId: p.user.id });
    const own = await book(p.user.firebaseUid, doctor.id, TOMORROW, "report_review", {
      notes: "hello",
      recordIds: [rec.id],
    });
    const forChild = await book(p.user.firebaseUid, doctor.id, DAY3, "consultation", { patientId: child.id });
    await book(stranger.user.firebaseUid, doctor.id, TOMORROW);

    const r = await request(app).get("/api/appointments/mine").set(auth(p.user.firebaseUid));
    expect(r.body).toHaveLength(2);
    expect(r.body.map((x: { id: string }) => x.id)).toEqual([own, forChild]);
    expect(r.body[0]).toEqual({
      id: own,
      date: TOMORROW,
      serialNo: 1,
      estimatedTime: "18:00",
      session: { startTime: "18:00", endTime: "21:00", avgMinutes: 10 },
      type: "report_review",
      status: "booked",
      fee: 300,
      notes: "hello",
      queue: { ahead: 0, nowServing: null, seen: 0, totalBooked: 2 },
      doctor: {
        id: doctor.id,
        name: dUser.name,
        specialty: "Cardiology",
        degrees: null,
        departmentName: null,
        photoUrl: null,
      },
      patient: { id: p.patient.id, fullName: p.patient.fullName, patientCode: p.patient.patientCode },
      records: [
        {
          id: rec.id,
          patientId: p.patient.id,
          category: "blood_test",
          title: "CBC",
          testDate: null,
          facility: null,
          mimeType: "application/pdf",
          sizeBytes: 10,
          source: "patient",
          relatedDoctorName: dUser.name,
          createdAt: expect.any(String),
        },
      ],
      prescription: null,
      review: null,
      cancelledAt: null,
      cancelReason: null,
      completedAt: null,
      checkedInAt: null,
      createdAt: expect.any(String),
    });
    expect(r.body[1].records).toEqual([]);
    expect(r.body[1].patient.id).toBe(child.id);
    expect(JSON.stringify(r.body)).not.toMatch(/https?:|fileKey|file_key/);
  });

  it("estimatedTime and session are null when the schedule row no longer exists", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    await book(p.user.firebaseUid, doctor.id, TOMORROW);
    await db.delete(doctorSchedules).where(eq(doctorSchedules.doctorId, doctor.id));
    const r = await request(app).get("/api/appointments/mine").set(auth(p.user.firebaseUid));
    expect(r.body[0].estimatedTime).toBeNull();
    expect(r.body[0].session).toBeNull();
  });

  it("enriches DTO with session, degrees, departmentName, queue (skipping cancelled), and null queue for non-booked", async () => {
    const [dept] = await db.insert(departments).values({ name: "Cardiology", slug: "cardiology" }).returning();
    const { doctor } = await makeDoctor(db, {
      schedules: allDays({ startTime: "17:30", endTime: "20:30", avgMinutes: 15 }),
    });
    await db
      .update(doctors)
      .set({ departmentId: dept.id, degrees: "MBBS, FCPS", specialty: "Interventional Cardiology" })
      .where(eq(doctors.id, doctor.id));

    const p1 = await makePatient(db);
    const p2 = await makePatient(db);
    const p3 = await makePatient(db);
    const p4 = await makePatient(db);

    const a1 = await book(p1.user.firebaseUid, doctor.id, TOMORROW); // serial 1 -> completed
    const a2 = await book(p2.user.firebaseUid, doctor.id, TOMORROW); // serial 2 -> cancelled
    const a3 = await book(p3.user.firebaseUid, doctor.id, TOMORROW); // serial 3 -> booked
    const a4 = await book(p4.user.firebaseUid, doctor.id, TOMORROW); // serial 4 -> booked

    await setStatus(a1, "completed");
    await setStatus(a2, "cancelled");

    const r3 = await request(app).get("/api/appointments/mine").set(auth(p3.user.firebaseUid));
    expect(r3.status).toBe(200);
    expect(r3.body[0].session).toEqual({ startTime: "17:30", endTime: "20:30", avgMinutes: 15 });
    expect(r3.body[0].doctor.degrees).toBe("MBBS, FCPS");
    expect(r3.body[0].doctor.departmentName).toBe("Cardiology");
    // serial 1 is already seen, serial 2 (cancelled) is ignored; total non-cancelled = serials 1, 3, 4
    expect(r3.body[0].queue).toEqual({ ahead: 0, nowServing: null, seen: 1, totalBooked: 3 });

    const r4 = await request(app).get("/api/appointments/mine").set(auth(p4.user.firebaseUid));
    expect(r4.status).toBe(200);
    // only serial 3 (still waiting) is ahead
    expect(r4.body[0].queue).toEqual({ ahead: 1, nowServing: null, seen: 1, totalBooked: 3 });

    const r1 = await request(app).get("/api/appointments/mine?tab=completed").set(auth(p1.user.firebaseUid));
    expect(r1.status).toBe(200);
    expect(r1.body[0].queue).toBeNull();

    const r2 = await request(app).get("/api/appointments/mine?tab=cancelled").set(auth(p2.user.firebaseUid));
    expect(r2.status).toBe(200);
    expect(r2.body[0].queue).toBeNull();
  });

  it("a suspended doctor's existing appointment is still listed for the patient", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    const id = await book(p.user.firebaseUid, doctor.id, TOMORROW);
    await db.update(doctors).set({ status: "suspended" }).where(eq(doctors.id, doctor.id));
    const r = await request(app).get("/api/appointments/mine").set(auth(p.user.firebaseUid));
    expect(r.status).toBe(200);
    expect(r.body.map((x: { id: string }) => x.id)).toEqual([id]);
    expect(r.body[0].doctor.id).toBe(doctor.id);
  });

  it("is patient-only and requires auth", async () => {
    const d = await makeDoctor(db);
    expect((await request(app).get("/api/appointments/mine")).status).toBe(401);
    expect((await request(app).get("/api/appointments/mine").set(auth(d.user.firebaseUid))).status).toBe(403);
  });
});

describe("GET /api/appointments/:id", () => {
  it("allows owner and the doctor; forbids admin and others; 404 for bad ids", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const other = await makeDoctor(db);
    const p = await makePatient(db);
    const stranger = await makePatient(db);
    const admin = await makeAdmin(db);
    const id = await book(p.user.firebaseUid, doctor.id, TOMORROW);
    const get = (uid: string, path = id) => request(app).get(`/api/appointments/${path}`).set(auth(uid));

    const ok = await get(p.user.firebaseUid);
    expect(ok.status).toBe(200);
    expect(ok.body.id).toBe(id);
    expect((await get(dUser.firebaseUid)).status).toBe(200);
    // Admins see appointment lists and counts, never the clinical detail of a visit.
    expect((await get(admin.user.firebaseUid)).status).toBe(403);
    const f1 = await get(stranger.user.firebaseUid);
    expect(f1.status).toBe(403);
    expect(f1.body.error.code).toBe("forbidden");
    expect((await get(other.user.firebaseUid)).status).toBe(403);
    const nf = await get(p.user.firebaseUid, "00000000-0000-4000-8000-000000000000");
    expect(nf.status).toBe(404);
    expect(nf.body.error.code).toBe("not_found");
    expect((await get(p.user.firebaseUid, "garbage")).status).toBe(404);
  });
});

describe("POST /api/appointments/:id/cancel", () => {
  it("cancels tomorrow's booking (200), sets cancelled_at, returns the DTO", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    const id = await book(p.user.firebaseUid, doctor.id, TOMORROW);
    const r = await request(app).post(`/api/appointments/${id}/cancel`).set(auth(p.user.firebaseUid));
    expect(r.status).toBe(200);
    expect(r.body.id).toBe(id);
    expect(r.body.status).toBe("cancelled");
    expect(r.body.cancelledAt).toBe(deps.now().toISOString());
    const [row] = await db.select().from(appointments).where(eq(appointments.id, id));
    expect(row.cancelledAt).not.toBeNull();
    expect(row.cancelledByUserId).toBe(p.user.id);
  });

  it("today before the session starts -> 200 (FIXED_NOW 12:00, session 18:00)", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    const today = await book(p.user.firebaseUid, doctor.id, TODAY);
    const r = await request(app).post(`/api/appointments/${today}/cancel`).set(auth(p.user.firebaseUid));
    expect(r.status).toBe(200);
    expect(r.body.status).toBe("cancelled");
  });

  it("today once the session has started, or a past date -> 409 cannot_cancel; cancelling twice -> 409", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays({ startTime: "08:00", endTime: "21:00" }) });
    const p = await makePatient(db);
    const today = await book(p.user.firebaseUid, doctor.id, TODAY);
    const r = await request(app).post(`/api/appointments/${today}/cancel`).set(auth(p.user.firebaseUid));
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("cannot_cancel");
    const [row] = await db.select().from(appointments).where(eq(appointments.id, today));
    expect(row.status).toBe("booked");
    const past = await book((await makePatient(db)).user.firebaseUid, doctor.id, TOMORROW);
    await db.update(appointments).set({ date: "2026-12-10" }).where(eq(appointments.id, past));
    const pastOwner = (await db.select({ uid: users.firebaseUid }).from(users)
      .innerJoin(patients, eq(patients.accountUserId, users.id))
      .innerJoin(appointments, eq(appointments.patientId, patients.id))
      .where(eq(appointments.id, past)))[0].uid;
    expect((await request(app).post(`/api/appointments/${past}/cancel`).set(auth(pastOwner))).status).toBe(409);
    const t = await book(p.user.firebaseUid, doctor.id, TOMORROW);
    await request(app).post(`/api/appointments/${t}/cancel`).set(auth(p.user.firebaseUid));
    const again = await request(app).post(`/api/appointments/${t}/cancel`).set(auth(p.user.firebaseUid));
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("cannot_cancel");
  });

  it("another patient, the doctor and admin -> 403; unknown -> 404", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    const stranger = await makePatient(db);
    const admin = await makeAdmin(db);
    const id = await book(p.user.firebaseUid, doctor.id, TOMORROW);
    const cancel = (uid: string, path = id) => request(app).post(`/api/appointments/${path}/cancel`).set(auth(uid));
    expect((await cancel(stranger.user.firebaseUid)).status).toBe(403);
    expect((await cancel(dUser.firebaseUid)).status).toBe(403);
    expect((await cancel(admin.user.firebaseUid)).status).toBe(403);
    expect((await cancel(p.user.firebaseUid, "00000000-0000-4000-8000-000000000000")).status).toBe(404);
    const [row] = await db.select().from(appointments).where(eq(appointments.id, id));
    expect(row.status).toBe("booked");
  });

  it("frees the slot for the same patient to rebook (cancelled serial not reused)", async () => {
    const { doctor } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    const id = await book(p.user.firebaseUid, doctor.id, TOMORROW);
    await request(app).post(`/api/appointments/${id}/cancel`).set(auth(p.user.firebaseUid));
    const again = await request(app)
      .post("/api/appointments")
      .set(auth(p.user.firebaseUid))
      .send({ doctorId: doctor.id, date: TOMORROW, type: "consultation" });
    expect(again.status).toBe(201);
    expect(again.body.serialNo).toBe(2);
  });
});

describe("GET /api/doctor/me/day", () => {
  it("returns stats and items ordered by serial", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const p1 = await makePatient(db);
    const p2 = await makePatient(db);
    const p3 = await makePatient(db);
    const a1 = await book(p1.user.firebaseUid, doctor.id, TOMORROW);
    const a2 = await book(p2.user.firebaseUid, doctor.id, TOMORROW);
    await pastConsultation(db, { patientId: p3.patient.id, doctorId: doctor.id, userId: p3.user.id });
    const a3 = await book(p3.user.firebaseUid, doctor.id, TOMORROW, "report_review");
    await setStatus(a1, "completed");
    await setStatus(a2, "cancelled");
    const r = await request(app).get(`/api/doctor/me/day?date=${TOMORROW}`).set(auth(dUser.firebaseUid));
    expect(r.status).toBe(200);
    expect(r.body.date).toBe(TOMORROW);
    expect(r.body.stats).toEqual({ total: 3, completed: 1, waiting: 1, reportReviews: 1, cancelled: 1, noShow: 0 });
    expect(r.body.items.map((x: { id: string }) => x.id)).toEqual([a1, a2, a3]);
    expect(r.body.items[0].patient.patientCode).toBe(p1.patient.patientCode);
  });

  it("defaults to Dhaka today, accepts any valid date, rejects bad dates, is doctor-only", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    const today = await book(p.user.firebaseUid, doctor.id, TODAY);
    await book(p.user.firebaseUid, doctor.id, TOMORROW);
    const r = await request(app).get("/api/doctor/me/day").set(auth(dUser.firebaseUid));
    expect(r.body.date).toBe(TODAY);
    expect(r.body.items.map((x: { id: string }) => x.id)).toEqual([today]);
    const past = await request(app).get("/api/doctor/me/day?date=2020-01-01").set(auth(dUser.firebaseUid));
    expect(past.status).toBe(200);
    expect(past.body.stats.total).toBe(0);
    expect((await request(app).get("/api/doctor/me/day?date=2026-02-30").set(auth(dUser.firebaseUid))).status).toBe(400);
    expect((await request(app).get("/api/doctor/me/day?date=abc").set(auth(dUser.firebaseUid))).status).toBe(400);
    expect((await request(app).get("/api/doctor/me/day").set(auth(p.user.firebaseUid))).status).toBe(403);
  });

  it("only shows this doctor's appointments", async () => {
    const a = await makeDoctor(db, { schedules: allDays() });
    const b = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    await book(p.user.firebaseUid, a.doctor.id, TOMORROW);
    const r = await request(app).get(`/api/doctor/me/day?date=${TOMORROW}`).set(auth(b.user.firebaseUid));
    expect(r.body.items).toEqual([]);
    expect(r.body.stats).toEqual({ total: 0, completed: 0, waiting: 0, reportReviews: 0, cancelled: 0, noShow: 0 });
  });
});

describe("POST /api/doctor/appointments/:id/complete", () => {
  it("completes, sets completed_at from deps.now, returns the DTO; twice -> 409", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    const id = await book(p.user.firebaseUid, doctor.id, TODAY);
    const r = await request(app).post(`/api/doctor/appointments/${id}/complete`).set(auth(dUser.firebaseUid));
    expect(r.status).toBe(200);
    expect(r.body.status).toBe("completed");
    expect(r.body.completedAt).toBe(deps.now().toISOString());
    const [row] = await db.select().from(appointments).where(eq(appointments.id, id));
    expect(row.completedAt?.toISOString()).toBe(deps.now().toISOString());
    const again = await request(app).post(`/api/doctor/appointments/${id}/complete`).set(auth(dUser.firebaseUid));
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("invalid_transition");
  });

  it("rejects completing a future-dated appointment with 409 appointment_in_future", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    const id = await book(p.user.firebaseUid, doctor.id, TOMORROW);
    const r = await request(app).post(`/api/doctor/appointments/${id}/complete`).set(auth(dUser.firebaseUid));
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("appointment_in_future");
    const [row] = await db.select().from(appointments).where(eq(appointments.id, id));
    expect(row.status).toBe("booked");
  });

  it("a cancelled appointment cannot be completed (409)", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    const id = await book(p.user.firebaseUid, doctor.id, TODAY);
    await setStatus(id, "cancelled");
    const r = await request(app).post(`/api/doctor/appointments/${id}/complete`).set(auth(dUser.firebaseUid));
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("invalid_transition");
  });

  it("doctor B completing doctor A's appointment -> 403; patient -> 403; unknown -> 404", async () => {
    const a = await makeDoctor(db, { schedules: allDays() });
    const b = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    const id = await book(p.user.firebaseUid, a.doctor.id, TODAY);
    const post = (uid: string, path = id) => request(app).post(`/api/doctor/appointments/${path}/complete`).set(auth(uid));
    expect((await post(b.user.firebaseUid)).status).toBe(403);
    expect((await post(p.user.firebaseUid)).status).toBe(403);
    expect((await post(a.user.firebaseUid, "00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await post(a.user.firebaseUid, "garbage")).status).toBe(404);
    const [row] = await db.select().from(appointments).where(eq(appointments.id, id));
    expect(row.status).toBe("booked");
  });
});

describe("POST /api/doctor/me/day/no-show", () => {
  const markDay = (uid: string, body: object) =>
    request(app).post("/api/doctor/me/day/no-show").set(auth(uid)).send(body);

  it("today before the session ends -> 409 session_not_over and nothing changes", async () => {
    // FIXED_NOW is 12:00 Dhaka; allDays() sessions end at 21:00.
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const id = await book((await makePatient(db)).user.firebaseUid, doctor.id, TODAY);
    const day = await request(app).get(`/api/doctor/me/day?date=${TODAY}`).set(auth(dUser.firebaseUid));
    expect(day.body.noShow).toEqual({ available: false, sessionEnd: "21:00", remaining: 1 });
    const r = await markDay(dUser.firebaseUid, { date: TODAY });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("session_not_over");
    expect(r.body.error.message).toContain("21:00");
    const [row] = await db.select().from(appointments).where(eq(appointments.id, id));
    expect(row.status).toBe("booked");
  });

  it("today after the session ended marks only still-booked visits of that doctor and day", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays({ startTime: "08:00", endTime: "11:00" }) });
    const other = await makeDoctor(db, { schedules: allDays({ startTime: "08:00", endTime: "11:00" }) });
    const ids = [] as string[];
    for (let i = 0; i < 4; i++) ids.push(await book((await makePatient(db)).user.firebaseUid, doctor.id, TOMORROW));
    await db.update(appointments).set({ date: TODAY }).where(eq(appointments.doctorId, doctor.id));
    await setStatus(ids[1], "completed");
    await setStatus(ids[2], "checked_in");
    const otherId = await book((await makePatient(db)).user.firebaseUid, other.doctor.id, TOMORROW);
    await db.update(appointments).set({ date: TODAY }).where(eq(appointments.id, otherId));

    const day = await request(app).get(`/api/doctor/me/day?date=${TODAY}`).set(auth(dUser.firebaseUid));
    expect(day.body.noShow).toEqual({ available: true, sessionEnd: "11:00", remaining: 2 });

    const r = await markDay(dUser.firebaseUid, { date: TODAY });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ date: TODAY, marked: 2 });
    const rows = await db.select().from(appointments);
    const status = (id: string) => rows.find((x) => x.id === id)!.status;
    expect([status(ids[0]), status(ids[1]), status(ids[2]), status(ids[3])]).toEqual(["no_show", "completed", "checked_in", "no_show"]);
    expect(status(otherId)).toBe("booked");

    expect((await markDay(dUser.firebaseUid, { date: TODAY })).body.marked).toBe(0);
  });

  it("a past date is always available; a future date never; a no-show can still be completed", async () => {
    const { doctor, user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const id = await book((await makePatient(db)).user.firebaseUid, doctor.id, TOMORROW);
    const future = await markDay(dUser.firebaseUid, { date: TOMORROW });
    expect(future.status).toBe(409);
    await db.update(appointments).set({ date: "2026-12-10" }).where(eq(appointments.id, id));
    const past = await markDay(dUser.firebaseUid, { date: "2026-12-10" });
    expect(past.body.marked).toBe(1);
    const done = await request(app).post(`/api/doctor/appointments/${id}/complete`).set(auth(dUser.firebaseUid));
    expect(done.status).toBe(200);
    expect(done.body.status).toBe("completed");
  });

  it("validation and roles: bad date or extra field -> 400; patient -> 403", async () => {
    const { user: dUser } = await makeDoctor(db, { schedules: allDays() });
    const p = await makePatient(db);
    expect((await markDay(dUser.firebaseUid, {})).status).toBe(400);
    expect((await markDay(dUser.firebaseUid, { date: "2026-02-30" })).status).toBe(400);
    expect((await markDay(dUser.firebaseUid, { date: TODAY, extra: 1 })).status).toBe(400);
    expect((await markDay(p.user.firebaseUid, { date: TODAY })).status).toBe(403);
  });
});
