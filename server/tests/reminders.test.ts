import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { appointments, prescriptions } from "../src/db/schema";
import { time12 } from "../src/modules/notifications/reminders";
import { auditDoctorName } from "../src/lib/audit";
import { FIXED_NOW, auth, makeDoctor, makePatient, resetDb, testDeps, type ScheduleInput } from "./helpers";

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
let clock = FIXED_NOW;
const deps = testDeps({ now: () => clock });
const { db } = deps;
const app = createApp(deps);

const allDays = (): ScheduleInput[] =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime: "18:00", endTime: "21:00", maxPatients: 9, avgMinutes: 10 }));
const LONG_AGO = new Date("2026-12-10T00:00:00Z");

beforeEach(async () => {
  clock = FIXED_NOW;
  await resetDb(db);
});

async function setup() {
  const d = await makeDoctor(db, { schedules: allDays() });
  const patient = await makePatient(db);
  const visit = (date: string, serialNo: number, extra: Partial<typeof appointments.$inferInsert> = {}) =>
    db
      .insert(appointments)
      .values({
        patientId: patient.patient.id,
        doctorId: d.doctor.id,
        bookedByUserId: patient.user.id,
        date,
        serialNo,
        type: "consultation",
        fee: 500,
        status: "booked",
        createdAt: LONG_AGO,
        ...extra,
      })
      .returning({ id: appointments.id })
      .then((r) => r[0].id);
  return { d, patient, h: auth(patient.user.firebaseUid), visit };
}

const list = (h: Record<string, string>) => request(app).get("/api/notifications").set(h);
const reminders = async (h: Record<string, string>) =>
  (await list(h)).body.items.filter((n: { kind: string }) => n.kind === "visit_reminder" || n.kind === "follow_up_due");

describe("reminders", () => {
  it("reminds about visits today and tomorrow once, with serial and time, not later ones", async () => {
    const { d, patient, h, visit } = await setup();
    const today = await visit("2026-12-18", 1);
    const tomorrow = await visit("2026-12-19", 2);
    await visit("2026-12-21", 1);
    await visit("2026-12-19", 1, { status: "cancelled" });

    const first = await reminders(h);
    expect(first).toHaveLength(2);
    expect(first).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: `${patient.patient.fullName}'s visit is today`,
          body: `Serial #1 with ${auditDoctorName(d.user.name)}, around 6:00 PM.`,
          link: `/appointment-details/${today}`,
          read: false,
        }),
        expect.objectContaining({
          title: `${patient.patient.fullName}'s visit is tomorrow`,
          // The cancelled serial #1 on that day adds no time.
          body: `Serial #2 with ${auditDoctorName(d.user.name)}, around 6:00 PM.`,
          link: `/appointment-details/${tomorrow}`,
        }),
      ]),
    );
    expect(await reminders(h)).toHaveLength(2);
    expect((await list(h)).body.unreadCount).toBe(2);
  });

  it("waits a while after a fresh booking", async () => {
    const { h, visit } = await setup();
    await visit("2026-12-19", 1, { createdAt: new Date(FIXED_NOW.getTime() - 60 * 60_000) });
    expect(await reminders(h)).toHaveLength(0);
    clock = new Date(FIXED_NOW.getTime() + 6 * 3600_000);
    expect(await reminders(h)).toHaveLength(1);
  });

  it("reminds to book a follow-up that is near, until a later visit is booked", async () => {
    const { d, h, visit } = await setup();
    const past = await visit("2026-12-10", 1, { status: "completed" });
    await db.insert(prescriptions).values({ appointmentId: past, medicines: [], tests: [], followUpDate: "2026-12-21" });

    const [r] = await reminders(h);
    expect(r).toMatchObject({
      kind: "follow_up_due",
      body: expect.stringMatching(/asked to see you again on Monday,? 21 December\.$/),
      link: `/makeappointment/${d.doctor.id}?date=2026-12-21`,
    });

    // Another patient account sees nothing of it.
    const other = await makePatient(db);
    expect(await reminders(auth(other.user.firebaseUid))).toHaveLength(0);
  });

  it("skips follow-ups that are far off or already booked", async () => {
    const { h, visit } = await setup();
    const far = await visit("2026-12-10", 1, { status: "completed" });
    await db.insert(prescriptions).values({ appointmentId: far, medicines: [], tests: [], followUpDate: "2026-12-30" });
    const near = await visit("2026-12-11", 1, { status: "completed" });
    await db.insert(prescriptions).values({ appointmentId: near, medicines: [], tests: [], followUpDate: "2026-12-20" });
    await visit("2026-12-24", 1);
    expect(await reminders(h)).toHaveLength(0);
  });

  it("is only for patient accounts", async () => {
    const { d, visit } = await setup();
    await visit("2026-12-18", 1);
    expect((await list(auth(d.user.firebaseUid))).body.items).toHaveLength(0);
  });

  it("time12", () => {
    expect(time12("00:05")).toBe("12:05 AM");
    expect(time12("12:00")).toBe("12:00 PM");
    expect(time12("18:30")).toBe("6:30 PM");
  });
});
