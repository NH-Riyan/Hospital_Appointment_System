import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointments, prescriptions } from "../src/db/schema";
import { auth, makeDoctor, makePatient, resetDb, testDeps, type ScheduleInput } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

const allDays = (): ScheduleInput[] =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime: "18:00", endTime: "21:00", maxPatients: 9, avgMinutes: 10 }));

beforeEach(() => resetDb(db));

async function visitWithRx(withRx = true) {
  const d = await makeDoctor(db, { schedules: allDays() });
  const patient = await makePatient(db);
  const [appt] = await db
    .insert(appointments)
    .values({ patientId: patient.patient.id, doctorId: d.doctor.id, bookedByUserId: patient.user.id, date: "2026-12-10", serialNo: 1, type: "consultation", fee: 500, status: "completed" })
    .returning({ id: appointments.id });
  if (withRx) {
    await db.insert(prescriptions).values({ appointmentId: appt.id, diagnosis: "Check-up", medicines: [], tests: ["CBC", "Lipid Profile"], advice: null });
  }
  return { patient, h: auth(patient.user.firebaseUid), id: appt.id };
}

const order = (h: Record<string, string>, body: object) => request(app).post("/api/lab-orders").set(h).send(body);

describe("lab tests ordered from a prescription", () => {
  it("links the order to the visit and its patient", async () => {
    const { patient, h, id } = await visitWithRx();
    const res = await order(h, { appointmentId: id, testCodes: ["cbc", "lipid-profile"] });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ patientId: patient.patient.id, appointmentId: id, total: 1300, status: "pending" });
    const mine = await request(app).get("/api/lab-orders/mine").set(h);
    expect(mine.body[0]).toMatchObject({ appointmentId: id });
  });

  it("allows one live order per visit, and a new one after cancelling", async () => {
    const { h, id } = await visitWithRx();
    const first = await order(h, { appointmentId: id, testCodes: ["cbc"] });
    const again = await order(h, { appointmentId: id, testCodes: ["cbc"] });
    expect(again.status).toBe(409);
    expect(again.body.error).toMatchObject({ code: "already_ordered", details: { orderId: first.body.id } });
    expect((await request(app).post(`/api/lab-orders/${first.body.id}/cancel`).set(h)).status).toBe(200);
    expect((await order(h, { appointmentId: id, testCodes: ["cbc"] })).status).toBe(201);
  });

  it("refuses visits without a prescription, other accounts' visits, and a mismatched patient", async () => {
    const noRx = await visitWithRx(false);
    const r1 = await order(noRx.h, { appointmentId: noRx.id, testCodes: ["cbc"] });
    expect(r1.status).toBe(409);
    expect(r1.body.error.code).toBe("no_prescription");

    const { h, id } = await visitWithRx();
    expect((await order(noRx.h, { appointmentId: id, testCodes: ["cbc"] })).status).toBe(404);
    const mismatch = await order(h, { appointmentId: id, patientId: noRx.patient.patient.id, testCodes: ["cbc"] });
    expect(mismatch.status).toBe(400);
    expect((await order(h, { appointmentId: "not-a-uuid", testCodes: ["cbc"] })).status).toBe(400);
  });

  it("orders without a visit still work as before", async () => {
    const { h } = await visitWithRx();
    const res = await order(h, { testCodes: ["ecg"] });
    expect(res.status).toBe(201);
    expect(res.body.appointmentId).toBeNull();
  });
});
