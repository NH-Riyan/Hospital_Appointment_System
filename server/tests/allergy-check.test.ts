import request from "supertest";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { patients } from "../src/db/schema";
import type { JsonChat } from "../src/lib/ai";
import { auth, makeDoctor, makePatient, resetDb, testDeps, type ScheduleInput } from "./helpers";

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
let answer: () => Promise<unknown> = async () => ({ warnings: [] });
let calls: { system: string; user: string }[] = [];
const fakeChat: JsonChat = async (system, user) => {
  calls.push({ system, user });
  return answer();
};

const deps = testDeps({ aiChat: fakeChat });
const { db } = deps;
const app = createApp(deps);
const noAiApp = createApp(testDeps({ aiChat: null }));

const allDays = (): ScheduleInput[] =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime: "18:00", endTime: "21:00", maxPatients: 9, avgMinutes: 10 }));

beforeEach(async () => {
  answer = async () => ({ warnings: [] });
  calls = [];
  await resetDb(db);
});

async function setup(notes: { allergies?: string | null; medicalHistory?: string | null } = { allergies: "Penicillin" }) {
  const d = await makeDoctor(db, { schedules: allDays() });
  const patient = await makePatient(db);
  await db.update(patients).set({ ...notes, phone: "01700000000" }).where(eq(patients.id, patient.patient.id));
  const r = await request(app)
    .post("/api/appointments")
    .set(auth(patient.user.firebaseUid))
    .send({ doctorId: d.doctor.id, date: "2026-12-18", type: "consultation" });
  expect(r.status).toBe(201);
  return { d, patient, id: r.body.id as string, h: auth(d.user.firebaseUid) };
}

const check = (a: typeof app, h: Record<string, string>, id: string, medicines: object[]) =>
  request(a).post(`/api/doctor/appointments/${id}/allergy-check`).set(h).send({ medicines });

describe("AI allergy check", () => {
  it("returns the AI's warnings for medicines on the list, highest risk first", async () => {
    const { id, h } = await setup({ allergies: "Penicillin", medicalHistory: "Asthma" });
    answer = async () => ({
      warnings: [
        { medicine: "propranolol", concern: "Asthma", risk: "medium", reason: "Non-selective beta-blocker." },
        { medicine: "Moxacil", concern: "Penicillin allergy", risk: "high", reason: "Amoxicillin is a penicillin." },
        { medicine: "Invented", concern: "x", risk: "high", reason: "Not on the list." },
        { medicine: "Moxacil", concern: "penicillin allergy", risk: "high", reason: "Duplicate." },
      ],
    });
    const res = await check(app, h, id, [{ name: "Moxacil", dose: "500 mg" }, { name: "Propranolol" }, { name: "Napa" }]);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "checked",
      warnings: [
        { medicine: "Moxacil", concern: "Penicillin allergy", risk: "high", reason: "Amoxicillin is a penicillin." },
        { medicine: "Propranolol", concern: "Asthma", risk: "medium", reason: "Non-selective beta-blocker." },
      ],
    });
  });

  it("sends only what the check needs: no name, code or phone", async () => {
    const { patient, id, h } = await setup();
    await check(app, h, id, [{ name: "Napa" }]);
    expect(calls).toHaveLength(1);
    const sent = JSON.parse(calls[0].user);
    expect(sent).toEqual({
      patient: { age: null, gender: null, allergies: "Penicillin", medicalHistory: null },
      medicines: [{ name: "Napa" }],
    });
    expect(calls[0].user).not.toContain(patient.patient.fullName);
    expect(calls[0].user).not.toContain("01700000000");
  });

  it("skips the AI when the patient wrote no allergies or history", async () => {
    const { id, h } = await setup({ allergies: "  ", medicalHistory: null });
    const res = await check(app, h, id, [{ name: "Napa" }]);
    expect(res.body).toEqual({ status: "no_health_info" });
    expect(calls).toHaveLength(0);
  });

  it("answers unavailable when the AI fails, gives a bad shape, or is not configured", async () => {
    const { id, h } = await setup();
    answer = async () => {
      throw new Error("down");
    };
    expect((await check(app, h, id, [{ name: "Napa" }])).body).toEqual({ status: "unavailable" });
    answer = async () => ({ warnings: [{ medicine: "Napa", risk: "deadly" }] });
    expect((await check(app, h, id, [{ name: "Napa" }])).body).toEqual({ status: "unavailable" });
    expect((await check(noAiApp, h, id, [{ name: "Napa" }])).body).toEqual({ status: "unavailable" });
  });

  it("validates the list and is only for the visit's own doctor", async () => {
    const { patient, id, h } = await setup();
    expect((await check(app, h, id, [])).status).toBe(400);
    expect((await check(app, h, id, [{ name: "" }])).status).toBe(400);
    expect((await check(app, h, id, Array.from({ length: 21 }, () => ({ name: "Napa" })))).status).toBe(400);
    const other = await makeDoctor(db, { schedules: allDays() });
    expect((await check(app, auth(other.user.firebaseUid), id, [{ name: "Napa" }])).status).toBe(403);
    expect((await check(app, auth(patient.user.firebaseUid), id, [{ name: "Napa" }])).status).toBe(403);
    expect(calls).toHaveLength(0);
  });
});
