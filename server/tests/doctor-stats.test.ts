import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointments, doctorReviews, prescriptions } from "../src/db/schema";
import { monthRange, shiftMonth } from "../src/modules/doctor-self/stats";
import { auth, makeDoctor, makePatient, resetDb, testDeps, type ScheduleInput } from "./helpers";

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

const allDays = (): ScheduleInput[] =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime: "18:00", endTime: "21:00", maxPatients: 9, avgMinutes: 10 }));

beforeEach(() => resetDb(db));

type Status = (typeof appointments.$inferInsert)["status"];

async function setup() {
  const d = await makeDoctor(db, { schedules: allDays() });
  let serial = 0;
  const visit = async (
    patient: Awaited<ReturnType<typeof makePatient>>,
    date: string,
    status: Status,
    type: "consultation" | "report_review" = "consultation",
    fee = 500,
  ) =>
    (
      await db
        .insert(appointments)
        .values({ patientId: patient.patient.id, doctorId: d.doctor.id, bookedByUserId: patient.user.id, date, serialNo: ++serial, type, fee, status })
        .returning({ id: appointments.id })
    )[0].id;
  return { d, h: auth(d.user.firebaseUid), visit };
}

const stats = (h: Record<string, string>, month?: string) =>
  request(app).get("/api/doctor/me/stats").query(month ? { month } : {}).set(h);

describe("doctor stats", () => {
  it("counts the month's visits, fees, patients, prescriptions and ratings", async () => {
    const { d, h, visit } = await setup();
    const a = await makePatient(db);
    const b = await makePatient(db);
    const c = await makePatient(db);

    // a: first seen in November, back in December -> returning
    await visit(a, "2026-11-20", "completed");
    const a2 = await visit(a, "2026-12-02", "completed");
    // b: new this month, two visits (one report review)
    const b1 = await visit(b, "2026-12-03", "completed");
    await visit(b, "2026-12-10", "completed", "report_review", 300);
    await visit(c, "2026-12-05", "no_show");
    await visit(c, "2026-12-06", "cancelled");
    await visit(c, "2026-12-15", "booked"); // past, never marked
    await visit(c, "2026-12-18", "checked_in"); // today, waiting
    await visit(c, "2026-12-28", "booked"); // future
    await visit(a, "2027-01-04", "booked"); // next month: not counted

    await db.insert(prescriptions).values([
      { appointmentId: a2, medicines: [], tests: [] },
      { appointmentId: b1, medicines: [], tests: [] },
    ]);
    await db.insert(doctorReviews).values([
      { appointmentId: a2, doctorId: d.doctor.id, rating: 5, createdAt: new Date("2026-12-03T06:00:00Z") },
      { appointmentId: b1, doctorId: d.doctor.id, rating: 4, createdAt: new Date("2026-11-30T20:00:00Z") }, // 1 Dec in Dhaka
    ]);

    const res = await stats(h);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      month: "2026-12",
      from: "2026-12-01",
      to: "2026-12-31",
      visits: { completed: 3, noShow: 1, cancelled: 1, upcoming: 2, notMarked: 1 },
      noShowRate: 25,
      fees: { total: 1300, consultation: { count: 2, amount: 1000 }, reportReview: { count: 1, amount: 300 } },
      patients: { seen: 2, new: 1, returning: 1 },
      prescriptionsWritten: 2,
      rating: { average: 4.5, count: 2, newThisMonth: 2 },
    });
    expect(res.body.days).toHaveLength(31);
    expect(res.body.days[2]).toEqual({ date: "2026-12-03", completed: 1, noShow: 0, cancelled: 0, open: 0 });
    expect(res.body.days[17]).toEqual({ date: "2026-12-18", completed: 0, noShow: 0, cancelled: 0, open: 1 });
    expect(res.body.ahead[0]).toMatchObject({ date: "2026-12-18", working: true, booked: 1, capacity: 9 });
    expect(res.body.trend).toHaveLength(6);
    expect(res.body.trend[0].month).toBe("2026-07");
    expect(res.body.trend[4]).toEqual({ month: "2026-11", completed: 1, noShow: 0, cancelled: 0, fees: 500 });
    expect(res.body.trend[5]).toEqual({ month: "2026-12", completed: 3, noShow: 1, cancelled: 1, fees: 1300 });
  });

  it("shows an earlier month and refuses future or malformed months", async () => {
    const { h, visit } = await setup();
    await visit(await makePatient(db), "2026-11-20", "completed");
    const nov = await stats(h, "2026-11");
    expect(nov.body).toMatchObject({ month: "2026-11", to: "2026-11-30", visits: { completed: 1 }, patients: { seen: 1, new: 1 } });
    expect(nov.body.days).toHaveLength(30);
    expect((await stats(h, "2027-01")).status).toBe(400);
    expect((await stats(h, "2026-13")).status).toBe(400);
    expect((await stats(h, "12-2026")).status).toBe(400);
  });

  it("is empty but well-formed for a quiet month, and only for doctors", async () => {
    const { h } = await setup();
    const res = await stats(h);
    expect(res.body).toMatchObject({ noShowRate: null, fees: { total: 0 }, patients: { seen: 0, new: 0, returning: 0 }, rating: { average: null, count: 0 } });
    const p = await makePatient(db);
    expect((await stats(auth(p.user.firebaseUid))).status).toBe(403);
  });

  it("monthRange handles February and leap years", () => {
    expect(monthRange("2027-02")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(shiftMonth("2026-03", -5)).toBe("2025-10");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });
});
