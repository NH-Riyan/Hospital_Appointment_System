import request from "supertest";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointments, prescriptions, type PrescriptionMedicine } from "../src/db/schema";
import { durationDays, medicineKey } from "../src/modules/medicines/service";
import { auth, makeDoctor, makePatient, pastConsultation, resetDb, testDeps } from "./helpers";

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

beforeEach(async () => {
  await resetDb(db);
});

const med = (name: string, duration: string | null, extra: Partial<PrescriptionMedicine> = {}): PrescriptionMedicine => ({
  name,
  dose: null,
  frequency: "1+0+1",
  duration,
  instructions: null,
  ...extra,
});

async function visitWith(
  p: { patientId: string; userId: string },
  doctorId: string,
  date: string,
  serialNo: number,
  medicines: PrescriptionMedicine[],
) {
  const id = await pastConsultation(db, { ...p, doctorId, date, serialNo });
  await db.insert(prescriptions).values({ appointmentId: id, medicines, tests: [] });
  return id;
}

describe("GET /api/medicines/mine", () => {
  it("groups by medicine across visits and doctors, current first, with every course", async () => {
    const a = await makeDoctor(db);
    const b = await makeDoctor(db);
    const pt = await makePatient(db);
    const p = { patientId: pt.patient.id, userId: pt.user.id };
    await visitWith(p, a.doctor.id, "2026-10-01", 1, [med("Napa", "5 days", { dose: "500 mg" }), med("Omeprazole", "1 month")]);
    await visitWith(p, b.doctor.id, "2026-12-15", 1, [med("napa ", "7 days", { dose: "665 mg" }), med("Losartan", "Continue")]);
    await visitWith(p, a.doctor.id, "2026-12-10", 2, [med("Cetirizine", null)]);

    const res = await request(app).get("/api/medicines/mine").set(auth(pt.user.firebaseUid));
    expect(res.status).toBe(200);
    expect(res.body.patient).toMatchObject({ id: pt.patient.id, relation: "self" });
    const byName = Object.fromEntries(res.body.medicines.map((m: { name: string }) => [m.name, m]));

    // Napa: prescribed twice; the latest course (Dec 15, 7 days) runs to Dec 21 -> current.
    expect(byName["napa"]).toMatchObject({
      status: "current",
      endsOn: "2026-12-21",
      timesPrescribed: 2,
      firstDate: "2026-10-01",
      lastDate: "2026-12-15",
      latest: { dose: "665 mg", doctor: { id: b.doctor.id } },
    });
    expect(byName["napa"].history.map((h: { date: string }) => h.date)).toEqual(["2026-12-15", "2026-10-01"]);
    expect(byName["Losartan"]).toMatchObject({ status: "current", endsOn: null });
    expect(byName["Omeprazole"]).toMatchObject({ status: "past", endsOn: "2026-10-30" });
    expect(byName["Cetirizine"]).toMatchObject({ status: "unknown" });
    expect(res.body.medicines.map((m: { status: string }) => m.status)).toEqual(["current", "current", "unknown", "past"]);
  });

  it("works for a family member, refuses other accounts' profiles, ignores cancelled visits", async () => {
    const d = await makeDoctor(db);
    const pt = await makePatient(db);
    const member = await request(app).post("/api/patients/family").set(auth(pt.user.firebaseUid)).send({ fullName: "Amena", relation: "mother" });
    expect(member.status).toBe(201);
    const mp = { patientId: member.body.id as string, userId: pt.user.id };
    await visitWith(mp, d.doctor.id, "2026-12-01", 1, [med("Metformin", "Continue")]);
    const cancelled = await visitWith(mp, d.doctor.id, "2026-12-05", 1, [med("Aspirin", "30 days")]);
    await db.update(appointments).set({ status: "cancelled" }).where(eq(appointments.id, cancelled));

    const res = await request(app).get(`/api/medicines/mine?patientId=${member.body.id}`).set(auth(pt.user.firebaseUid));
    expect(res.body.patient).toMatchObject({ name: "Amena", relation: "mother" });
    expect(res.body.medicines.map((m: { name: string }) => m.name)).toEqual(["Metformin"]);
    // The account holder's own list is separate and empty.
    expect((await request(app).get("/api/medicines/mine").set(auth(pt.user.firebaseUid))).body.medicines).toEqual([]);

    const other = await makePatient(db);
    expect((await request(app).get(`/api/medicines/mine?patientId=${member.body.id}`).set(auth(other.user.firebaseUid))).status).toBe(403);
    expect((await request(app).get("/api/medicines/mine?patientId=nope").set(auth(pt.user.firebaseUid))).status).toBe(400);
    expect((await request(app).get("/api/medicines/mine").set(auth(d.user.firebaseUid))).status).toBe(403);
  });
});

describe("medicine helpers", () => {
  it("reads durations in English and Bangla", () => {
    expect(durationDays("7 days")).toBe(7);
    expect(durationDays("2 weeks")).toBe(14);
    expect(durationDays("1 month")).toBe(30);
    expect(durationDays("৭ দিন")).toBe(7);
    expect(durationDays("২ সপ্তাহ")).toBe(14);
    expect(durationDays("Continue")).toBe("ongoing");
    expect(durationDays("চলবে")).toBe("ongoing");
    expect(durationDays("10")).toBe(10);
    expect(durationDays("as needed")).toBeNull();
    expect(durationDays(null)).toBeNull();
  });

  it("treats spelling variants of one name as the same medicine", () => {
    expect(medicineKey(" Napa  Extra. ")).toBe(medicineKey("napa extra"));
  });
});
