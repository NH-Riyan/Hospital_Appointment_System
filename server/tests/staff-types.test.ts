import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import type { AccountAdmin } from "../src/auth/verify";
import { doctorAssistants } from "../src/db/schema";
import { FIXED_NOW, auth, makeAdmin, makeDoctor, resetDb, testDeps } from "./helpers";

// Fake Firebase accounts: the created uid doubles as the test token's uid ("acct-<email local part>").
const disabled: Record<string, boolean> = {};
const accounts: AccountAdmin = {
  async createUser({ email }) {
    return { uid: `acct-${email.split("@")[0]}` };
  },
  async setDisabled(uid, value) {
    disabled[uid] = value;
  },
};

const deps = testDeps({ accounts });
const { db } = deps;
const app = createApp(deps);
const minutesAgo = (m: number) => new Date(FIXED_NOW.getTime() - m * 60_000);

beforeEach(async () => {
  for (const k of Object.keys(disabled)) delete disabled[k];
  await resetDb(db);
});

async function admin() {
  const { user } = await makeAdmin(db);
  return { user, h: auth(user.firebaseUid), fresh: auth(user.firebaseUid, minutesAgo(1)) };
}

describe("admin adds an assistant for a doctor", () => {
  it("creates the account, links it to the doctor and the assistant sees only that doctor", async () => {
    const { h } = await admin();
    const { doctor, user: docUser } = await makeDoctor(db);
    const res = await request(app)
      .post("/api/admin/staff")
      .set(h)
      .send({ type: "assistant", name: "Mitu", email: "mitu@clinic.test", doctorIds: [doctor.id] });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ role: "assistant", email: "mitu@clinic.test", doctors: [{ id: doctor.id }] });

    const me = await request(app).get("/api/me").set(auth("acct-mitu"));
    expect(me.body.role).toBe("assistant");
    expect(me.body.assistantFor.map((d: { id: string }) => d.id)).toEqual([doctor.id]);

    const docList = await request(app).get("/api/doctor/me/assistants").set(auth(docUser.firebaseUid));
    expect(docList.body).toEqual([expect.objectContaining({ email: "mitu@clinic.test", name: "Mitu", registered: true })]);

    // An assistant works on appointments only: no lab, no admin.
    expect((await request(app).get("/api/admin/lab-orders").set(auth("acct-mitu"))).status).toBe(403);
    expect((await request(app).get("/api/admin/staff").set(auth("acct-mitu"))).status).toBe(403);
  });

  it("needs a real doctor with room for another assistant", async () => {
    const { h } = await admin();
    const send = (body: object) => request(app).post("/api/admin/staff").set(h).send({ type: "assistant", name: "A", ...body });
    expect((await send({ email: "a@x.test" })).status).toBe(400);
    expect((await send({ email: "a@x.test", doctorIds: [] })).status).toBe(400);
    expect((await send({ email: "a@x.test", doctorIds: ["not-a-uuid"] })).body.error.code).toBe("doctor_not_found");
    const { doctor } = await makeDoctor(db);
    await db.insert(doctorAssistants).values(
      [1, 2, 3, 4, 5].map((i) => ({ doctorId: doctor.id, email: `full${i}@x.test` })),
    );
    expect((await send({ email: "a@x.test", doctorIds: [doctor.id] })).body.error.code).toBe("assistant_limit");
  });
});

describe("admin adds another admin", () => {
  it("needs a password re-check within the last 5 minutes", async () => {
    const { user } = await admin();
    const body = { type: "admin", name: "Second Admin", email: "boss2@hospital.test" };
    const noCheck = await request(app).post("/api/admin/staff").set(auth(user.firebaseUid)).send(body);
    expect(noCheck.status).toBe(403);
    expect(noCheck.body.error.code).toBe("reauth_required");
    const stale = await request(app).post("/api/admin/staff").set(auth(user.firebaseUid, minutesAgo(10))).send(body);
    expect(stale.body.error.code).toBe("reauth_required");

    const ok = await request(app).post("/api/admin/staff").set(auth(user.firebaseUid, minutesAgo(1))).send(body);
    expect(ok.status).toBe(201);
    expect(ok.body.role).toBe("admin");
    expect((await request(app).get("/api/admin/staff").set(auth("acct-boss2"))).status).toBe(200);
  });

  it("disabling an admin also needs the re-check, and nobody can disable their own account", async () => {
    const { user, h, fresh } = await admin();
    const { body: other } = await request(app)
      .post("/api/admin/staff")
      .set(fresh)
      .send({ type: "admin", name: "Other", email: "other@hospital.test" });

    expect((await request(app).patch(`/api/admin/staff/${other.id}`).set(h).send({ isActive: false })).body.error.code).toBe(
      "reauth_required",
    );
    const off = await request(app).patch(`/api/admin/staff/${other.id}`).set(fresh).send({ isActive: false });
    expect(off.body.isActive).toBe(false);
    expect(disabled["acct-other"]).toBe(true);

    const self = await request(app).patch(`/api/admin/staff/${user.id}`).set(fresh).send({ isActive: false });
    expect(self.status).toBe(400);
    expect(self.body.error.code).toBe("cannot_change_self");
  });
});

describe("the staff list", () => {
  it("lists lab staff, assistants and admins with their type", async () => {
    const { h, fresh } = await admin();
    const { doctor } = await makeDoctor(db);
    await request(app).post("/api/admin/staff").set(h).send({ name: "Rina", email: "rina@lab.test" });
    await request(app).post("/api/admin/staff").set(h).send({ type: "assistant", name: "Mitu", email: "mitu@x.test", doctorIds: [doctor.id] });
    await request(app).post("/api/admin/staff").set(fresh).send({ type: "admin", name: "Boss", email: "boss@x.test" });

    const list = await request(app).get("/api/admin/staff").set(h);
    const byEmail = Object.fromEntries(list.body.map((m: { email: string }) => [m.email, m]));
    expect(byEmail["rina@lab.test"].role).toBe("staff");
    expect(byEmail["mitu@x.test"]).toMatchObject({ role: "assistant", doctors: [{ id: doctor.id }] });
    expect(byEmail["boss@x.test"].role).toBe("admin");
    // The signed-in admin is listed too.
    expect(list.body.filter((m: { role: string }) => m.role === "admin")).toHaveLength(2);
  });
});

describe("an assistant works for at most 3 doctors", () => {
  it("admin picks 1 to 3 doctors; a 4th or a repeat is refused", async () => {
    const { h } = await admin();
    const docs = await Promise.all([1, 2, 3, 4].map(() => makeDoctor(db)));
    const ids = docs.map((d) => d.doctor.id);
    const send = (email: string, doctorIds: string[]) =>
      request(app).post("/api/admin/staff").set(h).send({ type: "assistant", name: "A", email, doctorIds });

    expect((await send("four@x.test", ids)).status).toBe(400);
    expect((await send("dup@x.test", [ids[0], ids[0]])).status).toBe(400);

    const ok = await send("three@x.test", ids.slice(0, 3));
    expect(ok.status).toBe(201);
    expect(ok.body.doctors.map((d: { id: string }) => d.id).sort()).toEqual(ids.slice(0, 3).sort());
    const me = await request(app).get("/api/me").set(auth("acct-three"));
    expect(me.body.assistantFor).toHaveLength(3);
  });

  it("a doctor cannot add an email that already assists 3 doctors", async () => {
    const { h } = await admin();
    const docs = await Promise.all([1, 2, 3, 4].map(() => makeDoctor(db)));
    await request(app)
      .post("/api/admin/staff")
      .set(h)
      .send({ type: "assistant", name: "Mitu", email: "mitu@x.test", doctorIds: docs.slice(0, 3).map((d) => d.doctor.id) });

    const fourth = await request(app)
      .post("/api/doctor/me/assistants")
      .set(auth(docs[3].user.firebaseUid))
      .send({ email: "mitu@x.test", name: "Mitu", phone: "01711112222" });
    expect(fourth.status).toBe(409);
    expect(fourth.body.error.code).toBe("assistant_doctor_limit");
  });
});
