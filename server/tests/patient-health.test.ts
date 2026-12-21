import request from "supertest";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { patients } from "../src/db/schema";
import { ageOn } from "../src/lib/time";
import { auth, makeDoctor, makePatient, resetDb, testDeps, type ScheduleInput } from "./helpers";

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

const allDays = (): ScheduleInput[] =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime: "18:00", endTime: "21:00", maxPatients: 9, avgMinutes: 10 }));

beforeEach(() => resetDb(db));

async function setup() {
  const d = await makeDoctor(db, { schedules: allDays() });
  const patient = await makePatient(db);
  const r = await request(app)
    .post("/api/appointments")
    .set(auth(patient.user.firebaseUid))
    .send({ doctorId: d.doctor.id, date: "2026-12-18", type: "consultation" });
  expect(r.status).toBe(201);
  return { d, patient, id: r.body.id as string };
}

const health = (uid: string, id: string) =>
  request(app).get(`/api/doctor/appointments/${id}/patient-health`).set(auth(uid));

describe("patient health for the doctor", () => {
  it("returns the patient's own notes, with age from date of birth", async () => {
    const { d, patient, id } = await setup();
    await db
      .update(patients)
      .set({ dob: "1990-12-19", gender: "female", bloodGroup: "B+", allergies: "  Penicillin, sulfa ", medicalHistory: "Asthma" })
      .where(eq(patients.id, patient.patient.id));
    const res = await health(d.user.firebaseUid, id);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ age: 35, gender: "female", bloodGroup: "B+", allergies: "Penicillin, sulfa", medicalHistory: "Asthma" });
  });

  it("returns nulls when the patient added nothing, blank text included", async () => {
    const { d, patient, id } = await setup();
    await db.update(patients).set({ allergies: "   " }).where(eq(patients.id, patient.patient.id));
    expect((await health(d.user.firebaseUid, id)).body).toEqual({
      age: null, gender: null, bloodGroup: null, allergies: null, medicalHistory: null,
    });
  });

  it("is only for the visit's own doctor", async () => {
    const { patient, id } = await setup();
    const other = await makeDoctor(db, { schedules: allDays() });
    expect((await health(other.user.firebaseUid, id)).status).toBe(403);
    expect((await health(patient.user.firebaseUid, id)).status).toBe(403);
    expect((await health(other.user.firebaseUid, "not-a-uuid")).status).toBe(404);
  });

  it("ageOn counts whole years", () => {
    expect(ageOn("2000-02-29", "2026-02-28")).toBe(25);
    expect(ageOn("2000-02-29", "2026-03-01")).toBe(26);
    expect(ageOn("2026-12-18", "2026-12-18")).toBe(0);
  });
});
