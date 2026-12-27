import request from "supertest";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { auditLogs, doctorAssistants, patients, users } from "../src/db/schema";
import { AccountExistsError, type AccountAdmin } from "../src/auth/verify";
import { auth, makeAdmin, makeDoctor, makePatient, resetDb, testDeps, type ScheduleInput } from "./helpers";

// Fake Firebase accounts: the uid is the email's local part, so auth("asst1") signs in as asst1@test.local.
const created: string[] = [];
let failNextCreate: Error | null = null;
const accounts: AccountAdmin = {
  async createUser({ email }) {
    if (failNextCreate) {
      const err = failNextCreate;
      failNextCreate = null;
      throw err;
    }
    created.push(email);
    return { uid: email.split("@")[0] };
  },
  async setDisabled() {},
};

// FIXED_NOW = Fri 2026-12-18 12:00 Dhaka
const deps = testDeps({ accounts });
const { db } = deps;
const app = createApp(deps);
const TODAY = "2026-12-18";

const allDays = (): ScheduleInput[] =>
  Array.from({ length: 7 }, (_, weekday) => ({ weekday, startTime: "18:00", endTime: "21:00", maxPatients: 9, avgMinutes: 10 }));

beforeEach(async () => {
  await resetDb(db);
  created.length = 0;
  failNextCreate = null;
});

/** A doctor with an assistant (uid "asst1", email asst1@test.local); adding the email makes the account. */
async function setup() {
  const d = await makeDoctor(db, { schedules: allDays() });
  const dh = auth(d.user.firebaseUid);
  const add = await request(app).post("/api/doctor/me/assistants").set(dh).send({ email: "ASST1@test.local ", name: "Rahim Uddin", phone: "01711112222" });
  expect(add.status).toBe(201);
  expect(add.body.accountCreated).toBe(true);
  const me = await request(app).get("/api/me").set(auth("asst1"));
  expect(me.status).toBe(200);
  expect(me.body).toMatchObject({ role: "assistant", name: "Rahim Uddin" });
  expect(me.body.assistantFor).toEqual([expect.objectContaining({ id: d.doctor.id })]);
  return { d, dh, ah: auth("asst1"), inviteId: add.body.id as string };
}

async function book(doctorId: string, date = TODAY, phone = "01711112222") {
  const p = await makePatient(db);
  await db.update(patients).set({ dob: "1950-03-01", gender: "female", phone }).where(eq(patients.id, p.patient.id));
  await db.update(users).set({ phone: "01899998888" }).where(eq(users.id, p.user.id));
  const r = await request(app).post("/api/appointments").set(auth(p.user.firebaseUid)).send({ doctorId, date, type: "consultation" });
  expect(r.status).toBe(201);
  return { p, id: r.body.id as string };
}

describe("doctor manages assistants", () => {
  it("adds, lists and removes; removing ends access at once", async () => {
    const { d, dh, ah, inviteId } = await setup();
    const list = await request(app).get("/api/doctor/me/assistants").set(dh);
    expect(list.body).toEqual([expect.objectContaining({ id: inviteId, email: "asst1@test.local", name: "Rahim Uddin", phone: "01711112222", registered: true })]);

    expect((await request(app).get(`/api/assistant/doctors/${d.doctor.id}/day`).set(ah)).status).toBe(200);
    expect((await request(app).delete(`/api/doctor/me/assistants/${inviteId}`).set(dh)).status).toBe(204);
    expect((await request(app).get(`/api/assistant/doctors/${d.doctor.id}/day`).set(ah)).status).toBe(404);
    expect((await request(app).get("/api/assistant/doctors").set(ah)).body).toEqual([]);

    const audit = await db.select({ action: auditLogs.action }).from(auditLogs);
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(["assistant.add", "assistant.remove"]));
  });

  it("refuses duplicates, emails of other accounts, the limit and bad input", async () => {
    const d = await makeDoctor(db);
    const dh = auth(d.user.firebaseUid);
    const patient = await makePatient(db);
    const post = (email: unknown) =>
      request(app).post("/api/doctor/me/assistants").set(dh).send({ email, name: "Test Assistant", phone: "01711112222" });
    expect((await post("a@x.test")).status).toBe(201);
    expect((await post("A@x.test")).body.error.code).toBe("already_added");
    expect((await post(patient.user.email)).body.error.code).toBe("email_in_use");
    expect((await post(d.user.email)).body.error.code).toBe("email_in_use");
    expect((await post("not-an-email")).status).toBe(400);
    for (const n of [2, 3, 4, 5]) expect((await post(`a${n}@x.test`)).status).toBe(201);
    expect((await post("a6@x.test")).body.error.code).toBe("assistant_limit");

    const other = await makeDoctor(db);
    const [mine] = (await request(app).get("/api/doctor/me/assistants").set(dh)).body;
    expect((await request(app).delete(`/api/doctor/me/assistants/${mine.id}`).set(auth(other.user.firebaseUid))).status).toBe(404);
    // Patients cannot manage assistants.
    expect((await request(app).get("/api/doctor/me/assistants").set(auth(patient.user.firebaseUid))).status).toBe(403);
  });

  it("requires name and phone, and stores them", async () => {
    const d = await makeDoctor(db);
    const dh = auth(d.user.firebaseUid);
    const post = (body: object) => request(app).post("/api/doctor/me/assistants").set(dh).send(body);
    expect((await post({ email: "n@x.test" })).status).toBe(400);
    expect((await post({ email: "n@x.test", name: "Nur Alam" })).status).toBe(400);
    expect((await post({ email: "n@x.test", phone: "01711112222" })).status).toBe(400);
    expect((await post({ email: "n@x.test", name: "N", phone: "01711112222" })).status).toBe(400);
    for (const phone of ["abc", "0171111222", "017111122223", "+8801711112222", "02711112222"]) {
      const bad = await post({ email: "n@x.test", name: "Nur Alam", phone });
      expect(bad.status).toBe(400);
      expect(JSON.stringify(bad.body)).toContain("11-digit mobile number that starts with 01");
    }
    const ok = await post({ email: "n@x.test", name: "  Nur Alam ", phone: " 01711-112 222 " });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ email: "n@x.test", name: "Nur Alam", phone: "01711112222", registered: true });
    const [row] = await db.select().from(doctorAssistants).where(eq(doctorAssistants.email, "n@x.test"));
    expect(row).toMatchObject({ name: "Nur Alam", phone: "01711112222" });
    const [audit] = await db.select().from(auditLogs).where(eq(auditLogs.action, "assistant.add"));
    expect(audit.metadata).toMatchObject({ email: "n@x.test", name: "Nur Alam", phone: "01711112222" });
  });

  it("list falls back to the account name for old rows without a name", async () => {
    const d = await makeDoctor(db);
    await db.insert(doctorAssistants).values({ doctorId: d.doctor.id, email: "old@x.test" });
    await db.insert(users).values({ firebaseUid: "old1", email: "old@x.test", role: "assistant", name: "Old Account" });
    await db.insert(doctorAssistants).values({ doctorId: d.doctor.id, email: "bare@x.test" });
    const list = (await request(app).get("/api/doctor/me/assistants").set(auth(d.user.firebaseUid))).body;
    expect(list).toEqual([
      expect.objectContaining({ email: "old@x.test", name: "Old Account", phone: null, registered: true }),
      expect.objectContaining({ email: "bare@x.test", name: null, phone: null, registered: false }),
    ]);
  });

  it("nobody signs up as an assistant; the account comes from being added", async () => {
    const res = await request(app).post("/api/auth/register").set(auth("stranger")).send({ role: "assistant", name: "X" });
    expect(res.status).toBe(400);
  });

  it("adding an email that already has an assistant account only links it", async () => {
    const { ah } = await setup();
    const other = await makeDoctor(db);
    const add = await request(app)
      .post("/api/doctor/me/assistants")
      .set(auth(other.user.firebaseUid))
      .send({ email: "asst1@test.local", name: "Rahim Uddin", phone: "01711112222" });
    expect(add.status).toBe(201);
    expect(add.body.accountCreated).toBe(false);
    expect(created).toEqual(["asst1@test.local"]);
    expect((await request(app).get("/api/assistant/doctors").set(ah)).body).toHaveLength(2);
  });

  it("when the account cannot be made, nothing is left linked", async () => {
    const d = await makeDoctor(db);
    const dh = auth(d.user.firebaseUid);
    failNextCreate = new AccountExistsError("email exists");
    const res = await request(app).post("/api/doctor/me/assistants").set(dh).send({ email: "x@x.test", name: "Xavier Roy", phone: "01711112222" });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("email_in_use");
    expect(await db.select().from(doctorAssistants)).toHaveLength(0);
    expect(await db.select().from(users).where(eq(users.email, "x@x.test"))).toHaveLength(0);
  });

  it("without account support on the server a new email is refused and nothing is linked", async () => {
    const bare = createApp(testDeps());
    const d = await makeDoctor(db);
    const res = await request(bare)
      .post("/api/doctor/me/assistants")
      .set(auth(d.user.firebaseUid))
      .send({ email: "y@x.test", name: "Yasin Ali", phone: "01711112222" });
    expect(res.status).toBe(503);
    expect(await db.select().from(doctorAssistants)).toHaveLength(0);
  });
});

describe("assistant works the doctor's list", () => {
  it("sees only lean patient details for the day, no notes, records or prescriptions", async () => {
    const { d, ah } = await setup();
    await book(d.doctor.id);
    const res = await request(app).get(`/api/assistant/doctors/${d.doctor.id}/day`).set(ah);
    expect(res.status).toBe(200);
    expect(res.body.date).toBe(TODAY);
    expect(res.body.stats).toMatchObject({ total: 1, waiting: 1, checkedIn: 0, nowServing: null });
    const [item] = res.body.items;
    expect(item).toMatchObject({ serialNo: 1, status: "booked", checkedInAt: null });
    expect(item.patient).toMatchObject({ dob: "1950-03-01", age: 76, gender: "female", phones: ["01711112222", "01899998888"] });
    expect(item).not.toHaveProperty("notes");
    expect(item).not.toHaveProperty("records");
    expect(item).not.toHaveProperty("prescription");
    expect(item.patient).not.toHaveProperty("allergies");
  });

  it("checks in, undoes, calls in, returns and skips, with audit entries", async () => {
    const { d, ah } = await setup();
    const { id } = await book(d.doctor.id);
    const act = (path: string) => request(app).post(`/api/assistant/appointments/${id}/${path}`).set(ah);

    const ci = await act("check-in");
    expect(ci.status).toBe(200);
    expect(ci.body.status).toBe("checked_in");
    expect(ci.body.checkedInAt).toBe(deps.now().toISOString());
    expect((await act("check-in")).body.error.code).toBe("invalid_transition");
    expect((await act("undo-check-in")).body.status).toBe("booked");
    await act("check-in");
    expect((await act("start")).body.status).toBe("in_progress");
    expect((await act("return")).body.status).toBe("booked");
    expect((await act("skip")).body.status).toBe("no_show");
    // A skipped patient who turns up late can be checked in.
    expect((await act("check-in")).body.status).toBe("checked_in");

    // The doctor's own list shows the arrival time too.
    const day = await request(app).get("/api/doctor/me/day").set(auth(d.user.firebaseUid));
    expect(day.body.items[0].checkedInAt).toBe(deps.now().toISOString());

    const audit = await db.select({ action: auditLogs.action, role: auditLogs.actorRole }).from(auditLogs).where(eq(auditLogs.targetId, id));
    expect(audit.map((a) => a.action)).toContain("appointment.check_in");
    expect(audit.every((a) => a.role === "assistant")).toBe(true);
  });

  it("can't call in a second patient, act on other days or other doctors' visits", async () => {
    const { d, ah } = await setup();
    const a = await book(d.doctor.id);
    const b = await book(d.doctor.id);
    const later = await book(d.doctor.id, "2026-12-19");
    expect((await request(app).post(`/api/assistant/appointments/${a.id}/start`).set(ah)).status).toBe(200);
    const busy = await request(app).post(`/api/assistant/appointments/${b.id}/start`).set(ah);
    expect(busy.body.error.code).toBe("visit_in_progress");
    expect((await request(app).post(`/api/assistant/appointments/${later.id}/check-in`).set(ah)).body.error.code).toBe("not_today");
    // Another day's list is readable.
    const tomorrow = await request(app).get(`/api/assistant/doctors/${d.doctor.id}/day?date=2026-12-19`).set(ah);
    expect(tomorrow.body.items).toHaveLength(1);

    const other = await makeDoctor(db, { schedules: allDays() });
    const theirs = await book(other.doctor.id);
    expect((await request(app).get(`/api/assistant/doctors/${other.doctor.id}/day`).set(ah)).status).toBe(404);
    expect((await request(app).post(`/api/assistant/appointments/${theirs.id}/check-in`).set(ah)).status).toBe(404);
  });

  it("is kept out of everything else", async () => {
    const { d, ah } = await setup();
    const { id } = await book(d.doctor.id);
    expect((await request(app).get(`/api/appointments/${id}`).set(ah)).status).toBe(403);
    expect((await request(app).post(`/api/appointments/${id}/cancel`).set(ah).send({})).status).toBe(403);
    expect((await request(app).get("/api/doctor/me/day").set(ah)).status).toBe(403);
    expect((await request(app).get("/api/doctor/me/profile").set(ah)).status).toBe(403);
    expect((await request(app).get(`/api/doctor/appointments/${id}/patient-health`).set(ah)).status).toBe(403);
    expect((await request(app).get("/api/records/mine").set(ah)).status).toBe(403);
  });

  it("the doctor can check patients in too", async () => {
    const d = await makeDoctor(db, { schedules: allDays() });
    const { id } = await book(d.doctor.id);
    const res = await request(app).post(`/api/doctor/appointments/${id}/check-in`).set(auth(d.user.firebaseUid));
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("checked_in");
  });
});

describe("admin sees a doctor's assistants", () => {
  it("lists them with name and phone; 404 for unknown doctor; admin only", async () => {
    const d = await makeDoctor(db);
    const other = await makeDoctor(db);
    const dh = auth(d.user.firebaseUid);
    await request(app).post("/api/doctor/me/assistants").set(dh).send({ email: "a@x.test", name: "Anis Khan", phone: "01711112222" });
    await db.insert(doctorAssistants).values({ doctorId: d.doctor.id, email: "old@x.test" });
    await db.insert(users).values({ firebaseUid: "old2", email: "old@x.test", role: "assistant", name: "Old Account" });
    const admin = await makeAdmin(db);
    const ah = auth(admin.user.firebaseUid);

    const res = await request(app).get(`/api/admin/doctors/${d.doctor.id}/assistants`).set(ah);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      expect.objectContaining({ email: "a@x.test", name: "Anis Khan", phone: "01711112222", registered: true }),
      expect.objectContaining({ email: "old@x.test", name: "Old Account", phone: null, registered: true }),
    ]);
    expect((await request(app).get(`/api/admin/doctors/${other.doctor.id}/assistants`).set(ah)).body).toEqual([]);
    const missing = await request(app).get("/api/admin/doctors/00000000-0000-4000-8000-000000000000/assistants").set(ah);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("not_found");

    const [staff] = await db.insert(users).values({ firebaseUid: "staff9", email: "staff9@test.local", role: "staff", name: "Staff" }).returning();
    const patient = await makePatient(db);
    for (const uid of [staff.firebaseUid, d.user.firebaseUid, patient.user.firebaseUid]) {
      expect((await request(app).get(`/api/admin/doctors/${d.doctor.id}/assistants`).set(auth(uid))).status).toBe(403);
    }
  });
});
