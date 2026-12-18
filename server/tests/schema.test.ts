import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { appointments, users } from "../src/db/schema";
import { makeDoctor, makePatient, resetDb, testDeps } from "./helpers";

const { db } = testDeps();

async function pgCode(p: Promise<unknown>) {
  try {
    await p;
  } catch (e: any) {
    return e?.code ?? e?.cause?.code;
  }
  return undefined;
}

function appt(patientId: string, doctorId: string, userId: string, serialNo: number, date = "2026-12-19") {
  return { patientId, doctorId, bookedByUserId: userId, date, serialNo, type: "consultation" as const, fee: 800 };
}

describe("schema", () => {
  beforeEach(() => resetDb(db));

  it("rejects duplicate user emails with 23505", async () => {
    const row = { firebaseUid: "a", email: "same@test.local", role: "patient" as const, name: "A" };
    await db.insert(users).values(row);
    expect(await pgCode(db.insert(users).values({ ...row, firebaseUid: "b" }))).toBe("23505");
  });

  it("rejects duplicate (doctor, date, serial_no)", async () => {
    const { user, patient } = await makePatient(db);
    const { doctor } = await makeDoctor(db);
    await db.insert(appointments).values(appt(patient.id, doctor.id, user.id, 1));
    const { patient: p2 } = await makePatient(db);
    expect(await pgCode(db.insert(appointments).values(appt(p2.id, doctor.id, user.id, 1)))).toBe("23505");
  });

  it("allows rebooking the same patient/doctor/date only after cancel", async () => {
    const { user, patient } = await makePatient(db);
    const { doctor } = await makeDoctor(db);
    const [first] = await db.insert(appointments).values(appt(patient.id, doctor.id, user.id, 1)).returning();
    expect(await pgCode(db.insert(appointments).values(appt(patient.id, doctor.id, user.id, 2)))).toBe("23505");
    await db.update(appointments).set({ status: "cancelled" }).where(eq(appointments.id, first.id));
    await db.insert(appointments).values(appt(patient.id, doctor.id, user.id, 2));
  });

  it("assigns sequential patient codes starting at P-000001", async () => {
    const a = await makePatient(db);
    const b = await makePatient(db);
    expect(a.patient.patientCode).toBe("P-000001");
    expect(b.patient.patientCode).toBe("P-000002");
  });
});
