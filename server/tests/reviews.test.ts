import request from "supertest";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointments, auditLogs } from "../src/db/schema";
import { auth, makeAdmin, makeDoctor, makePatient, resetDb, testDeps, type ScheduleInput } from "./helpers";

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
const TODAY = "2026-12-18";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

const allDays = (): ScheduleInput[] =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime: "18:00", endTime: "21:00", maxPatients: 9, avgMinutes: 10 }));

beforeEach(() => resetDb(db));

async function completedVisit(doctorSetup?: Awaited<ReturnType<typeof makeDoctor>>) {
  const d = doctorSetup ?? (await makeDoctor(db, { schedules: allDays() }));
  const patient = await makePatient(db);
  const r = await request(app)
    .post("/api/appointments")
    .set(auth(patient.user.firebaseUid))
    .send({ doctorId: d.doctor.id, date: TODAY, type: "consultation" });
  expect(r.status).toBe(201);
  const dh = auth(d.user.firebaseUid);
  await request(app).post(`/api/doctor/appointments/${r.body.id}/start`).set(dh);
  await request(app).post(`/api/doctor/appointments/${r.body.id}/complete`).set(dh);
  return { d, patient, pu: auth(patient.user.firebaseUid), id: r.body.id as string };
}

const review = (h: Record<string, string>, id: string, body: object) =>
  request(app).put(`/api/appointments/${id}/review`).set(h).send(body);

describe("doctor reviews", () => {
  it("lets the patient rate a completed visit, edit it, and shows it on the doctor", async () => {
    const { d, pu, id } = await completedVisit();
    const res = await review(pu, id, { rating: 4, comment: "  Listened carefully " });
    expect(res.status).toBe(200);
    expect(res.body.review).toMatchObject({ rating: 4, comment: "Listened carefully", removed: false });

    expect((await review(pu, id, { rating: 5 })).body.review).toMatchObject({ rating: 5, comment: null });

    const second = await completedVisit(d);
    await review(second.pu, second.id, { rating: 2, comment: "Long wait" });

    const doc = await request(app).get(`/api/doctors/${d.doctor.id}`);
    expect(doc.body).toMatchObject({ ratingAverage: 3.5, ratingCount: 2 });
    const list = await request(app).get(`/api/doctors/${d.doctor.id}/reviews`);
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(2);
    expect(list.body.items).toContainEqual({ rating: 2, comment: "Long wait", createdAt: expect.any(String) });
    expect(JSON.stringify(list.body)).not.toContain(second.patient.patient.fullName);
  });

  it("sorts search results by rating, unrated last", async () => {
    const a = await completedVisit();
    const b = await completedVisit();
    await makeDoctor(db, { schedules: allDays() });
    await review(a.pu, a.id, { rating: 3 });
    await review(b.pu, b.id, { rating: 5 });
    const res = await request(app).get("/api/doctors?sort=rating_desc");
    expect(res.body.items.map((i: { ratingAverage: number | null }) => i.ratingAverage)).toEqual([5, 3, null]);
    expect(res.body.items[2].ratingCount).toBe(0);
  });

  it("refuses visits that are not completed, not theirs, or too old, and bad ratings", async () => {
    const d = await makeDoctor(db, { schedules: allDays() });
    const patient = await makePatient(db);
    const pu = auth(patient.user.firebaseUid);
    const booked = await request(app).post("/api/appointments").set(pu).send({ doctorId: d.doctor.id, date: TODAY, type: "consultation" });
    const notDone = await review(pu, booked.body.id, { rating: 5 });
    expect(notDone.status).toBe(409);
    expect(notDone.body.error.code).toBe("visit_not_completed");

    const done = await completedVisit(d);
    const stranger = await makePatient(db);
    expect((await review(auth(stranger.user.firebaseUid), done.id, { rating: 5 })).status).toBe(403);
    for (const rating of [0, 6, 4.5]) expect((await review(done.pu, done.id, { rating })).status).toBe(400);
    expect((await review(done.pu, done.id, { rating: 5, comment: "x".repeat(501) })).status).toBe(400);

    const [old] = await db
      .insert(appointments)
      .values({ patientId: patient.patient.id, doctorId: d.doctor.id, bookedByUserId: patient.user.id, date: "2026-10-01", serialNo: 1, type: "consultation", fee: 500, status: "completed" })
      .returning({ id: appointments.id });
    const late = await review(pu, old.id, { rating: 5 });
    expect(late.status).toBe(409);
    expect(late.body.error).toMatchObject({ code: "review_window_closed", details: { days: 60 } });
  });

  it("lets the patient delete their review", async () => {
    const { d, pu, id } = await completedVisit();
    await review(pu, id, { rating: 1 });
    expect((await request(app).delete(`/api/appointments/${id}/review`).set(pu)).status).toBe(204);
    expect((await request(app).get(`/api/doctors/${d.doctor.id}`)).body).toMatchObject({ ratingAverage: null, ratingCount: 0 });
    expect((await request(app).delete(`/api/appointments/${id}/review`).set(pu)).status).toBe(404);
  });

  it("lets an admin remove a review: hidden, uneditable, audited", async () => {
    const { d, pu, id, patient } = await completedVisit();
    await review(pu, id, { rating: 1, comment: "Rude words" });
    const { user: admin } = await makeAdmin(db);
    const ah = auth(admin.firebaseUid);

    const all = await request(app).get(`/api/admin/doctors/${d.doctor.id}/reviews`).set(ah);
    expect(all.body[0]).toMatchObject({ appointmentId: id, rating: 1, removed: false, patient: { fullName: patient.patient.fullName } });

    const rm = await request(app).post(`/api/admin/doctors/${d.doctor.id}/reviews/${id}/remove`).set(ah).send({ reason: "Abusive" });
    expect(rm.status).toBe(204);
    expect((await request(app).get(`/api/doctors/${d.doctor.id}/reviews`)).body.total).toBe(0);
    expect((await request(app).get(`/api/doctors/${d.doctor.id}`)).body.ratingCount).toBe(0);

    const edit = await review(pu, id, { rating: 5 });
    expect(edit.status).toBe(409);
    expect(edit.body.error.code).toBe("review_removed");
    const mine = await request(app).get(`/api/appointments/${id}`).set(pu);
    expect(mine.body.review).toMatchObject({ removed: true });

    expect((await request(app).post(`/api/admin/doctors/${d.doctor.id}/reviews/${id}/remove`).set(ah).send({})).status).toBe(404);
    const [log] = await db.select().from(auditLogs).where(eq(auditLogs.action, "doctor.review_removed"));
    expect(log.metadata).toMatchObject({ appointmentId: id, rating: 1, reason: "Abusive" });

    expect((await request(app).get(`/api/admin/doctors/${d.doctor.id}/reviews`).set(pu)).status).toBe(403);
  });
});
