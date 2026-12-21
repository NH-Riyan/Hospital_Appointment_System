import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointments, prescriptions } from "../src/db/schema";
import { FIXED_NOW, auth, makeDoctor, makePatient, resetDb, testDeps, type ScheduleInput } from "./helpers";

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
const TODAY = "2026-12-18";
const TOMORROW = "2026-12-19";

let clock = FIXED_NOW;
const deps = testDeps({ now: () => clock });
const { db } = deps;
const app = createApp(deps);

const allDays = (): ScheduleInput[] =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime: "18:00", endTime: "21:00", maxPatients: 9, avgMinutes: 10 }));

beforeEach(async () => {
  clock = FIXED_NOW;
  await resetDb(db);
});

async function setup(date = TODAY) {
  const { user, doctor } = await makeDoctor(db, { schedules: allDays() });
  const patient = await makePatient(db);
  const r = await request(app)
    .post("/api/appointments")
    .set(auth(patient.user.firebaseUid))
    .send({ doctorId: doctor.id, date, type: "consultation" });
  expect(r.status).toBe(201);
  return { h: auth(user.firebaseUid), doctor, patient, id: r.body.id as string };
}

const write = (h: Record<string, string>, id: string, body: object) =>
  request(app).put(`/api/doctor/appointments/${id}/prescription`).set(h).send(body);
const start = (h: Record<string, string>, id: string) => request(app).post(`/api/doctor/appointments/${id}/start`).set(h);
const complete = (h: Record<string, string>, id: string) =>
  request(app).post(`/api/doctor/appointments/${id}/complete`).set(h);

const FULL = {
  diagnosis: "  Acute pharyngitis ",
  medicines: [
    { name: "Paracetamol", dose: "500 mg", frequency: "1+1+1", duration: "5 days", instructions: "After meal" },
    { name: "Azithromycin", frequency: "1+0+0", dose: "", duration: null },
  ],
  tests: ["CBC"],
  advice: "Warm saline gargle",
  followUpDate: "2026-12-25",
};

describe("prescriptions", () => {
  it("lets the doctor write one while the patient is in, and the patient reads it on the visit", async () => {
    const { h, patient, id } = await setup();
    await start(h, id);
    const res = await write(h, id, FULL);
    expect(res.status).toBe(200);
    expect(res.body.prescription).toMatchObject({
      diagnosis: "Acute pharyngitis",
      medicines: [
        { name: "Paracetamol", dose: "500 mg", frequency: "1+1+1", duration: "5 days", instructions: "After meal" },
        { name: "Azithromycin", dose: null, frequency: "1+0+0", duration: null, instructions: null },
      ],
      tests: ["CBC"],
      advice: "Warm saline gargle",
      followUpDate: "2026-12-25",
    });

    const seen = await request(app).get(`/api/appointments/${id}`).set(auth(patient.user.firebaseUid));
    expect(seen.status).toBe(200);
    expect(seen.body.prescription.diagnosis).toBe("Acute pharyngitis");
    const mine = await request(app).get("/api/appointments/mine").set(auth(patient.user.firebaseUid));
    expect(mine.body[0].prescription.medicines).toHaveLength(2);
  });

  it("replaces the prescription on a second save", async () => {
    const { h, id } = await setup();
    await start(h, id);
    await write(h, id, FULL);
    const res = await write(h, id, { diagnosis: "Common cold" });
    expect(res.status).toBe(200);
    expect(res.body.prescription).toMatchObject({ diagnosis: "Common cold", medicines: [], tests: [], advice: null, followUpDate: null });
  });

  it("is null until written", async () => {
    const { patient, id } = await setup();
    const seen = await request(app).get(`/api/appointments/${id}`).set(auth(patient.user.firebaseUid));
    expect(seen.body.prescription).toBeNull();
  });

  it("refuses a visit the doctor has not called in", async () => {
    const { h, id } = await setup();
    const res = await write(h, id, FULL);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: "visit_not_started", details: { status: "booked" } });
  });

  it("allows corrections for 24 hours after the visit, then locks", async () => {
    const { h, id } = await setup();
    await start(h, id);
    await complete(h, id);
    expect((await write(h, id, FULL)).status).toBe(200);

    clock = new Date(FIXED_NOW.getTime() + 23 * 3600_000);
    expect((await write(h, id, { diagnosis: "Corrected" })).status).toBe(200);

    clock = new Date(FIXED_NOW.getTime() + 25 * 3600_000);
    const late = await write(h, id, { diagnosis: "Too late" });
    expect(late.status).toBe(409);
    expect(late.body.error).toMatchObject({ code: "prescription_locked", details: { hours: 24 } });
  });

  it("rejects an empty prescription and a bad follow-up date", async () => {
    const { h, id } = await setup();
    await start(h, id);
    const empty = await write(h, id, { diagnosis: "  ", medicines: [], tests: [] });
    expect(empty.status).toBe(422);
    expect(empty.body.error.code).toBe("empty_prescription");

    for (const followUpDate of [TODAY, "2027-12-19"]) {
      const bad = await write(h, id, { diagnosis: "Flu", followUpDate });
      expect(bad.status).toBe(422);
      expect(bad.body.error.code).toBe("invalid_follow_up");
    }
    expect((await write(h, id, { diagnosis: "Flu", followUpDate: TOMORROW })).status).toBe(200);
  });

  it("validates medicine rows and unknown fields", async () => {
    const { h, id } = await setup();
    await start(h, id);
    expect((await write(h, id, { medicines: [{ name: "Napa", frequency: "" }] })).status).toBe(400);
    expect((await write(h, id, { medicines: [{ name: "", frequency: "1+0+1" }] })).status).toBe(400);
    expect((await write(h, id, { diagnosis: "Flu", extra: 1 })).status).toBe(400);
    const many = Array.from({ length: 21 }, () => ({ name: "Napa", frequency: "1+0+1" }));
    expect((await write(h, id, { medicines: many })).status).toBe(400);
  });

  it("only the visit's doctor can write it; other patients cannot read it", async () => {
    const { h, id } = await setup();
    await start(h, id);
    await write(h, id, FULL);
    const other = await makeDoctor(db, { schedules: allDays() });
    expect((await write(auth(other.user.firebaseUid), id, FULL)).status).toBe(403);
    const stranger = await makePatient(db);
    expect((await request(app).get(`/api/appointments/${id}`).set(auth(stranger.user.firebaseUid))).status).toBe(403);
    expect((await write(h, "not-a-uuid", FULL)).status).toBe(404);
  });
});

describe("previous visits", () => {
  it("lists the patient's earlier completed visits with this doctor, newest first, with prescriptions", async () => {
    const { h, doctor, patient, id } = await setup();
    const other = await makeDoctor(db, { schedules: allDays() });
    const past = (date: string, serialNo: number, status: "completed" | "cancelled" | "no_show", doctorId = doctor.id) =>
      db
        .insert(appointments)
        .values({ patientId: patient.patient.id, doctorId, bookedByUserId: patient.user.id, date, serialNo, type: "consultation", fee: 500, status })
        .returning({ id: appointments.id });
    const [old] = await past("2026-11-01", 1, "completed");
    const [recent] = await past("2026-12-10", 2, "completed");
    await past("2026-12-12", 1, "cancelled");
    await past("2026-12-13", 1, "no_show");
    await past("2026-12-14", 1, "completed", other.doctor.id);
    await db.insert(prescriptions).values({ appointmentId: recent.id, diagnosis: "Eczema", medicines: [], tests: [], advice: null });

    const res = await request(app).get(`/api/doctor/appointments/${id}/previous-visits`).set(h);
    expect(res.status).toBe(200);
    expect(res.body.items.map((v: { id: string }) => v.id)).toEqual([recent.id, old.id]);
    expect(res.body.items[0].prescription.diagnosis).toBe("Eczema");
    expect(res.body.items[1].prescription).toBeNull();

    // Viewed from the older visit, the newer one is not "previous".
    const fromOld = await request(app).get(`/api/doctor/appointments/${old.id}/previous-visits`).set(h);
    expect(fromOld.body.items).toEqual([]);
  });

  it("is only for the visit's own doctor", async () => {
    const { id } = await setup();
    const other = await makeDoctor(db, { schedules: allDays() });
    expect((await request(app).get(`/api/doctor/appointments/${id}/previous-visits`).set(auth(other.user.firebaseUid))).status).toBe(403);
  });
});
