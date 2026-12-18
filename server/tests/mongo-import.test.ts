import { beforeEach, describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import { importLegacy } from "../scripts/mongo-import";
import type { LegacyData } from "../scripts/mongo-transform";
import { appointments, doctors, doctorSchedules, labOrders, medicalRecords, patients, siteReviews, users } from "../src/db/schema";
import { getTestDb, resetDb } from "./helpers";

const db = getTestDb();
const TODAY = "2026-12-18";

const resolveUid = async (email: string) => (email.startsWith("ghost") ? null : `uid:${email}`);

function fixture(): LegacyData {
  return {
    users: [
      { _id: "u1", name: "Pat One", email: "Pat1@Example.com ", phone: "01711111111", photoURL: "https://p/1.png", role: "patient" },
      { _id: "u2", name: "Pat Two", email: "pat2@example.com", phone: "01722222222" },
      { _id: "u3", name: "Ghost", email: "ghost@example.com" },
      { _id: "u4", name: "Doc Both", email: "docone@example.com" },
    ],
    doctors: [
      { _id: "d1", name: "Dr One", email: "DocOne@example.com", specialty: "Cardiology", fee: "800", workingDays: "sat-thu", visitingHours: "5pm - 9pm", experience: "5" },
      { _id: "d2", fullName: "Dr Two", email: "doctwo@example.com", fee: 500, workingDays: "sun,tue", visitingHours: "later" },
    ],
    appointments: [
      // d1 on the future date: bookedAt order is b (earlier) then a
      { _id: "a1", patientEmail: "pat1@example.com", doctorId: "d1", appointmentDate: new Date("2026-12-20T00:00:00Z"), bookedAt: new Date("2026-12-18T09:00:00Z"), fee: "800", appointmentType: "Report review", note: "see report", reportLink: "https://old/r.pdf", visited: false },
      { _id: "a2", patientEmail: "pat2@example.com", doctorId: "d1", appointmentDate: new Date("2026-12-20T00:00:00Z"), bookedAt: new Date("2026-12-18T08:00:00Z"), fee: 800, appointmentType: "Consultation", visited: false },
      // past, visited
      { _id: "a3", patientEmail: "pat1@example.com", doctorId: "d1", appointmentDate: new Date("2026-12-10T00:00:00Z"), bookedAt: new Date("2026-12-09T08:00:00Z"), fee: "800", visited: true },
      // past, not visited
      { _id: "a4", patientEmail: "pat2@example.com", doctorId: "d2", appointmentDate: new Date("2026-12-11T00:00:00Z"), bookedAt: new Date("2026-12-09T08:00:00Z"), fee: "oops", visited: false },
      // duplicate of a3 (same patient/doctor/date) booked EARLIER but not visited: the visited a3 must be kept
      { _id: "a3b", patientEmail: "pat1@example.com", doctorId: "d1", appointmentDate: new Date("2026-12-09T18:00:00Z"), bookedAt: new Date("2026-12-08T08:00:00Z"), fee: "800", visited: false },
      // non-midnight UTC date: 2026-12-19T18:00Z is 2026-12-20 in Dhaka
      { _id: "a6", patientEmail: "pat2@example.com", doctorId: "d2", appointmentDate: "2026-12-19T18:00:00Z", bookedAt: new Date("2026-12-09T09:00:00Z"), fee: 500, visited: false },
      // doctor booking as a patient
      { _id: "a7", patientEmail: "docone@example.com", doctorId: "d2", appointmentDate: new Date("2026-12-22T00:00:00Z"), bookedAt: new Date("2026-12-09T09:00:00Z"), fee: 500 },
      // unknown patient
      { _id: "a5", patientEmail: "nobody@example.com", doctorId: "d1", appointmentDate: new Date("2026-12-21T00:00:00Z"), bookedAt: new Date("2026-12-09T08:00:00Z"), fee: 800 },
    ],
    reviews: [{ _id: "r1", email: "pat1@example.com", name: "Pat One", review: "Great service", rating: 5 }],
    tests: [
      { _id: "t1", name: "Pat One", email: "pat1@example.com", phone: "0171", tests: [{ name: "Complete Blood Count (CBC)", price: 500 }, { name: "Odd test", price: 100 }], status: "completed", bookedAt: new Date("2026-12-01T00:00:00Z"), completedAt: new Date("2026-12-03T00:00:00Z"), reportPdf: "https://old/lab.pdf" },
      { _id: "t2", name: "Pat Two", email: "pat2@example.com", tests: [{ name: "ECG", price: 400 }], status: "pending", bookedAt: new Date("2026-12-02T00:00:00Z") },
      { _id: "t3", name: "Pat Two", email: "pat2@example.com", tests: [{ name: "Lipid Profile", price: 800 }], status: "cancelled", bookedAt: new Date("2026-12-04T00:00:00Z") },
    ],
  };
}

beforeEach(async () => {
  await resetDb(db);
});


describe("importLegacy", () => {
  it("imports everything into the new schema", async () => {
    const s = await importLegacy(db, fixture(), resolveUid, { dryRun: false, today: TODAY });

    const allUsers = await db.select().from(users).orderBy(asc(users.email));
    expect(allUsers.map((u) => [u.email, u.role])).toEqual([
      ["doctwo@example.com", "doctor"],
      ["docone@example.com", "doctor"],
      ["pat1@example.com", "patient"],
      ["pat2@example.com", "patient"],
    ].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
    expect(allUsers.find((u) => u.email === "pat1@example.com")).toMatchObject({ firebaseUid: "uid:pat1@example.com", name: "Pat One", phone: "01711111111" });

    const pats = await db.select().from(patients);
    expect(pats).toHaveLength(2);
    expect(pats.every((p) => p.relation === "self")).toBe(true);

    const docs = await db.select().from(doctors);
    expect(docs).toHaveLength(2);
    expect(docs.every((d) => d.status === "pending")).toBe(true);
    const scheds = await db.select().from(doctorSchedules);
    expect(scheds).toHaveLength(6); // d1 only; d2 hours unparseable
    expect(s.problems.join("\n")).toMatch(/visitingHours/);

    // appointments: a5 skipped (unknown patient)
    const appts = await db.select().from(appointments);
    expect(appts).toHaveLength(5);
    const byNote = (n: string) => appts.find((a) => a.notes?.includes(n))!;
    const a1 = byNote("see report");
    expect(a1.notes).toContain("Legacy report link: https://old/r.pdf");
    expect(a1.type).toBe("report_review");
    expect(a1.status).toBe("booked");
    expect(a1.date).toBe("2026-12-20");

    const d1 = docs.find((d) => d.consultationFee === 800)!;
    const d1Future = appts.filter((a) => a.doctorId === d1.id && a.date === "2026-12-20");
    const a2 = d1Future.find((a) => a.id !== a1.id)!;
    expect(a2.serialNo).toBe(1); // booked earlier
    expect(a1.serialNo).toBe(2);
    expect(appts.filter((a) => a.status === "completed")).toHaveLength(1);
    const noShow = appts.filter((a) => a.status === "no_show");
    expect(noShow).toHaveLength(1);
    expect(noShow[0].fee).toBe(0);
    expect(noShow[0].serialNo).toBe(1);

    // lab: only the order with a report
    const orders = await db.select().from(labOrders);
    expect(orders).toHaveLength(3);
    const done = orders.find((o) => o.status === "completed")!;
    expect(orders.filter((o) => o.status === "pending")).toHaveLength(1);
    expect(orders.find((o) => o.status === "pending")!.completedAt).toBeNull();
    expect(orders.filter((o) => o.status === "cancelled")).toHaveLength(1);
    expect(done.tests).toEqual([
      { code: "cbc", name: "Complete Blood Count (CBC)", price: 500 },
      { code: "legacy", name: "Odd test", price: 100 },
    ]);
    const recs = await db.select().from(medicalRecords);
    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({ fileKey: "legacy:https://old/lab.pdf", source: "hospital", labOrderId: done.id, mimeType: "application/pdf" });

    expect(await db.select().from(siteReviews)).toHaveLength(1);

    // summary
    expect(s.counts).toMatchObject({ users: 4, patients: 2, doctors: 2, schedules: 6, appointments: 5, labOrders: 3, records: 1, reviews: 1 });
    expect(s.skipped.join("\n")).toMatch(/ghost@example.com/);
    expect(s.problems.join("\n")).toMatch(/docone@example.com.*(both|doctor)/i);
    expect(s.problems.join("\n")).toMatch(/nobody@example.com/);
    expect(s.problems.join("\n")).toMatch(/fee/);
    expect(s.dryRun).toBe(false);

    // visited duplicate kept (completed), the earlier unvisited one reported with the kept id
    expect(appts.filter((a) => a.date === "2026-12-10")).toHaveLength(1);
    expect(appts.find((a) => a.date === "2026-12-10")!.status).toBe("completed");
    expect(s.problems.join("\n")).toMatch(/appointment a3b: duplicate.*kept a3/);
    // non-midnight date maps to the Dhaka date
    expect(appts.some((a) => a.date === "2026-12-20" && a.status === "booked" && a.fee === 500)).toBe(true);
    expect(s.stats).toMatchObject({
      appointmentsNonMidnightUtcDate: 2,
      appointmentsNoShow: 1,
      skippedDoctorAsPatient: 1,
      labOrdersPending: 1,
      labOrdersCompleted: 1,
      labOrdersCancelled: 1,
    });
  });

  it("dry run runs the real inserts then leaves every table empty", async () => {
    const s = await importLegacy(db, fixture(), resolveUid, { dryRun: true, today: TODAY });
    expect(s.counts.appointments).toBe(5);
    expect(s.dryRun).toBe(true);
    for (const t of [users, patients, doctors, doctorSchedules, appointments, labOrders, medicalRecords, siteReviews]) {
      expect(await db.select().from(t)).toHaveLength(0);
    }
  });

  it("skips and reports a row with an unusable date", async () => {
    const data = fixture();
    data.appointments[0].appointmentDate = "not a date";
    await expect(importLegacy(db, data, resolveUid, { dryRun: false, today: TODAY })).resolves.toBeDefined();
    expect(await db.select().from(appointments)).toHaveLength(4);
  });
});
