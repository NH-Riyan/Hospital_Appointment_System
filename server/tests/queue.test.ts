import request from "supertest";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointments } from "../src/db/schema";
import { auth, makeDoctor, makePatient, resetDb, testDeps, type ScheduleInput } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
const TODAY = "2026-12-18";
const TOMORROW = "2026-12-19";

const allDays = (): ScheduleInput[] =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime: "18:00", endTime: "21:00", maxPatients: 9, avgMinutes: 10 }));

beforeEach(() => resetDb(db));

async function setup(n: number, date = TODAY) {
  const { user, doctor } = await makeDoctor(db, { schedules: allDays() });
  const patients = [];
  for (let i = 0; i < n; i++) {
    const p = await makePatient(db);
    const r = await request(app)
      .post("/api/appointments")
      .set(auth(p.user.firebaseUid))
      .send({ doctorId: doctor.id, date, type: "consultation" });
    expect(r.status).toBe(201);
    patients.push({ ...p, id: r.body.id as string });
  }
  return { h: auth(user.firebaseUid), doctor, patients };
}

const start = (h: Record<string, string>, id: string) => request(app).post(`/api/doctor/appointments/${id}/start`).set(h);
const complete = (h: Record<string, string>, id: string) =>
  request(app).post(`/api/doctor/appointments/${id}/complete`).set(h);
const mine = async (p: { user: { firebaseUid: string } }) =>
  (await request(app).get("/api/appointments/mine").set(auth(p.user.firebaseUid))).body[0];

describe("calling patients in", () => {
  it("moves the queue as the doctor calls in and finishes visits", async () => {
    const { h, patients } = await setup(4);
    const [p1, p2, p3, p4] = patients;
    expect((await mine(p4)).queue).toEqual({ ahead: 3, nowServing: null, seen: 0, totalBooked: 4 });

    const s1 = await start(h, p1.id);
    expect(s1.status).toBe(200);
    expect(s1.body.status).toBe("in_progress");
    expect((await mine(p1)).queue).toMatchObject({ ahead: 0, nowServing: 1 });
    expect((await mine(p4)).queue).toEqual({ ahead: 3, nowServing: 1, seen: 0, totalBooked: 4 });

    expect((await complete(h, p1.id)).status).toBe(200);
    expect((await mine(p4)).queue).toEqual({ ahead: 2, nowServing: null, seen: 1, totalBooked: 4 });

    // Serial 2 is late: the doctor calls serial 3 first; serial 2 still counts as waiting ahead of 4.
    await start(h, p3.id);
    expect((await mine(p4)).queue).toEqual({ ahead: 2, nowServing: 3, seen: 1, totalBooked: 4 });
    expect((await mine(p2)).queue).toMatchObject({ ahead: 0, nowServing: 3 });
  });

  it("allows one patient with the doctor at a time", async () => {
    const { h, patients } = await setup(2);
    await start(h, patients[0].id);
    const second = await start(h, patients[1].id);
    expect(second.status).toBe(409);
    expect(second.body.error).toMatchObject({ code: "visit_in_progress", details: { serialNo: 1 } });
    // Starting the same patient again is harmless.
    expect((await start(h, patients[0].id)).status).toBe(200);
  });

  it("puts a patient called in by mistake back in the queue", async () => {
    const { h, patients } = await setup(2);
    await start(h, patients[0].id);
    const back = await request(app).post(`/api/doctor/appointments/${patients[0].id}/return`).set(h);
    expect(back.status).toBe(200);
    expect(back.body.status).toBe("booked");
    expect((await start(h, patients[1].id)).status).toBe(200);
    expect((await request(app).post(`/api/doctor/appointments/${patients[0].id}/return`).set(h)).body.error.code).toBe(
      "invalid_transition",
    );
  });

  it("calls in a late patient that was marked no-show, but not cancelled or finished visits", async () => {
    const { h, patients } = await setup(3);
    await db.update(appointments).set({ status: "no_show" }).where(eq(appointments.id, patients[0].id));
    await db.update(appointments).set({ status: "cancelled" }).where(eq(appointments.id, patients[1].id));
    await db.update(appointments).set({ status: "completed" }).where(eq(appointments.id, patients[2].id));
    expect((await start(h, patients[0].id)).status).toBe(200);
    expect((await start(h, patients[1].id)).body.error.code).toBe("visit_in_progress");
    await request(app).post(`/api/doctor/appointments/${patients[0].id}/return`).set(h);
    expect((await start(h, patients[1].id)).body.error.code).toBe("invalid_transition");
    expect((await start(h, patients[2].id)).body.error.code).toBe("invalid_transition");
  });

  it("only today's own patients can be called in", async () => {
    const tomorrow = await setup(1, TOMORROW);
    expect((await start(tomorrow.h, tomorrow.patients[0].id)).body.error.code).toBe("not_today");
    const today = await setup(1);
    expect((await start(tomorrow.h, today.patients[0].id)).status).toBe(403);
    expect((await start(today.h, "not-a-uuid")).status).toBe(404);
    const p = today.patients[0];
    expect((await request(app).post(`/api/doctor/appointments/${p.id}/start`).set(auth(p.user.firebaseUid))).status).toBe(403);
  });

  it("a visit with the doctor cannot be cancelled by the patient", async () => {
    const { h, patients } = await setup(1);
    await start(h, patients[0].id);
    const r = await request(app)
      .post(`/api/appointments/${patients[0].id}/cancel`)
      .set(auth(patients[0].user.firebaseUid));
    expect(r.status).toBe(409);
  });

  it("skips an absent patient so the others move up, and calls them in when they arrive", async () => {
    const { h, patients } = await setup(4);
    const [p1, p2, p3, p4] = patients;
    const skip = (id: string) => request(app).post(`/api/doctor/appointments/${id}/skip`).set(h);
    await start(h, p1.id);
    await complete(h, p1.id);
    expect((await mine(p4)).queue).toMatchObject({ ahead: 2, nowServing: null });

    const s2 = await skip(p2.id);
    expect(s2.status).toBe(200);
    expect(s2.body.status).toBe("no_show");
    await start(h, p3.id);
    expect((await mine(p4)).queue).toEqual({ ahead: 1, nowServing: 3, seen: 1, totalBooked: 4 });
    await complete(h, p3.id);
    expect((await mine(p4)).queue).toMatchObject({ ahead: 0, nowServing: null });

    // Serial 2 arrives late.
    expect((await start(h, p2.id)).body.status).toBe("in_progress");
    expect((await mine(p4)).queue).toMatchObject({ ahead: 1, nowServing: 2 });
  });

  it("skips a called-in patient who did not come, and refuses finished or other days' visits", async () => {
    const { h, patients } = await setup(2);
    const skip = (id: string) => request(app).post(`/api/doctor/appointments/${id}/skip`).set(h);
    await start(h, patients[0].id);
    expect((await skip(patients[0].id)).status).toBe(200);
    expect((await start(h, patients[1].id)).status).toBe(200);
    await complete(h, patients[1].id);
    expect((await skip(patients[1].id)).body.error.code).toBe("invalid_transition");
    const t = await setup(1, TOMORROW);
    expect((await request(app).post(`/api/doctor/appointments/${t.patients[0].id}/skip`).set(t.h)).body.error.code).toBe("not_today");
    expect((await request(app).post(`/api/doctor/appointments/${t.patients[0].id}/skip`).set(h)).status).toBe(403);
  });
});
