import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { auth, fakeStorage, makeDoctor, makeStaff, makePatient, payLabOrder, resetDb, testDeps, type ScheduleInput } from "./helpers";

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
const TOMORROW = "2026-12-19";
const TODAY = "2026-12-18";

const storage = fakeStorage();
const deps = testDeps({ storage });
const { db } = deps;
const app = createApp(deps);
const PDF = Buffer.from("%PDF-1.4 test");

const allDays = (): ScheduleInput[] =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime: "18:00", endTime: "21:00", maxPatients: 9, avgMinutes: 10 }));

beforeEach(async () => {
  await resetDb(db);
  storage.files.clear();
});

const list = (uid: string) => request(app).get("/api/notifications").set(auth(uid));

async function booked(date: string) {
  const { user, doctor } = await makeDoctor(db, { schedules: allDays() });
  const patient = await makePatient(db);
  const r = await request(app)
    .post("/api/appointments")
    .set(auth(patient.user.firebaseUid))
    .send({ doctorId: doctor.id, date, type: "consultation" });
  expect(r.status).toBe(201);
  return { h: auth(user.firebaseUid), doctorUser: user, patient, id: r.body.id as string };
}

describe("notifications", () => {
  it("tells the patient when a doctor's emergency day off cancels their visit", async () => {
    const { h, patient, id } = await booked(TOMORROW);
    const res = await request(app)
      .post("/api/doctor/me/leaves")
      .set(h)
      .send({ date: TOMORROW, emergency: true, reason: "Family emergency", cancelBookings: true });
    expect(res.status).toBe(201);

    const n = await list(patient.user.firebaseUid);
    expect(n.status).toBe(200);
    expect(n.body.unreadCount).toBe(1);
    expect(n.body.items[0]).toMatchObject({
      kind: "appointment_cancelled",
      read: false,
      link: `/appointment-details/${id}`,
    });
    expect(n.body.items[0].title).toMatch(/Saturday,? 19 December/);
    expect(n.body.items[0].body).toContain("emergency");
  });

  it("tells the patient once when a prescription is first added, not on corrections", async () => {
    const { h, patient, id } = await booked(TODAY);
    await request(app).post(`/api/doctor/appointments/${id}/start`).set(h);
    const put = (body: object) => request(app).put(`/api/doctor/appointments/${id}/prescription`).set(h).send(body);
    expect((await put({ diagnosis: "Flu" })).status).toBe(200);
    expect((await put({ diagnosis: "Influenza" })).status).toBe(200);

    const n = await list(patient.user.firebaseUid);
    expect(n.body.items).toHaveLength(1);
    expect(n.body.items[0]).toMatchObject({ kind: "prescription_added", link: `/appointment-details/${id}#prescription` });
  });

  it("tells the patient when a lab report is uploaded or a lab order is cancelled", async () => {
    const patient = await makePatient(db);
    const { user: admin } = await makeStaff(db);
    const order = () =>
      request(app).post("/api/lab-orders").set(auth(patient.user.firebaseUid)).send({ testCodes: ["cbc"] });
    const a = await order();
    const b = await order();
    expect((await payLabOrder(app, admin.firebaseUid, a.body.id)).status).toBe(200);
    const up = await request(app)
      .post(`/api/admin/lab-orders/${a.body.id}/report`)
      .set(auth(admin.firebaseUid))
      .attach("file", PDF, { filename: "r.pdf", contentType: "application/pdf" });
    expect(up.status).toBe(201);
    expect(
      (await request(app).post(`/api/admin/lab-orders/${b.body.id}/cancel`).set(auth(admin.firebaseUid)).send({ reason: "Not collected" }))
        .status,
    ).toBe(200);

    const n = await list(patient.user.firebaseUid);
    expect(n.body.items.map((i: { kind: string }) => i.kind).sort()).toEqual(["lab_order_cancelled", "lab_report_ready"]);
    const cancelled = n.body.items.find((i: { kind: string }) => i.kind === "lab_order_cancelled");
    expect(cancelled.body).toBe("Not collected");
  });

  it("marks one or all as read, only for their owner", async () => {
    const { h, patient } = await booked(TOMORROW);
    await request(app).post("/api/doctor/me/leaves").set(h).send({ date: TOMORROW, emergency: true, reason: "Family emergency", cancelBookings: true });
    const uid = patient.user.firebaseUid;
    const [item] = (await list(uid)).body.items;

    const stranger = await makePatient(db);
    expect((await request(app).post(`/api/notifications/${item.id}/read`).set(auth(stranger.user.firebaseUid))).status).toBe(404);
    expect((await list(stranger.user.firebaseUid)).body).toEqual({ unreadCount: 0, items: [] });

    expect((await request(app).post(`/api/notifications/${item.id}/read`).set(auth(uid))).status).toBe(204);
    let n = await list(uid);
    expect(n.body.unreadCount).toBe(0);
    expect(n.body.items[0].read).toBe(true);

    expect((await request(app).post("/api/notifications/read-all").set(auth(uid))).status).toBe(204);
    expect((await request(app).post("/api/notifications/not-a-uuid/read").set(auth(uid))).status).toBe(404);
    n = await list(uid);
    expect(n.body.unreadCount).toBe(0);
  });

  it("needs a signed-in user", async () => {
    expect((await request(app).get("/api/notifications")).status).toBe(401);
  });
});
