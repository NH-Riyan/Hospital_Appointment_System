import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { AccountExistsError, type AccountAdmin } from "../src/auth/verify";
import { auth, makeAdmin, makePatient, resetDb, testDeps } from "./helpers";

// Fake Firebase accounts: the created uid doubles as the test token's uid ("staff-<email local part>").
const taken = new Set<string>();
const disabled: Record<string, boolean> = {};
const accounts: AccountAdmin = {
  async createUser({ email }) {
    if (taken.has(email)) throw new AccountExistsError("exists");
    taken.add(email);
    return { uid: `staff-${email.split("@")[0]}` };
  },
  async setDisabled(uid, value) {
    disabled[uid] = value;
  },
};

const deps = testDeps({ accounts });
const { db } = deps;
const app = createApp(deps);
const noAccountsApp = createApp(testDeps({ accounts: null }));

beforeEach(async () => {
  taken.clear();
  for (const k of Object.keys(disabled)) delete disabled[k];
  await resetDb(db);
});

async function adminH() {
  const { user } = await makeAdmin(db);
  return auth(user.firebaseUid);
}

describe("admin manages staff", () => {
  it("creates a staff account without self sign-up and lists it", async () => {
    const h = await adminH();
    const res = await request(app).post("/api/admin/staff").set(h).send({ name: "Lab Rina", email: " Rina@Lab.test " });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "Lab Rina", email: "rina@lab.test", isActive: true });
    expect(res.body).not.toHaveProperty("firebaseUid");

    const list = await request(app).get("/api/admin/staff").set(h);
    // The list also holds the admins; the lab staff are the "staff" rows.
    expect(list.body.filter((m: { role: string }) => m.role === "staff")).toEqual([
      expect.objectContaining({ id: res.body.id, email: "rina@lab.test" }),
    ]);

    // The staff member signs in with the new account (the fake token's email is <uid>@test.local,
    // the server matches by firebase uid) and is a staff user.
    const me = await request(app).get("/api/me").set(auth("staff-rina"));
    expect(me.body.role).toBe("staff");
  });

  it("refuses an email that already has an account, here or in Firebase", async () => {
    const h = await adminH();
    const p = await makePatient(db);
    expect((await request(app).post("/api/admin/staff").set(h).send({ name: "X", email: p.user.email })).body.error.code).toBe("email_in_use");
    taken.add("old@lab.test");
    expect((await request(app).post("/api/admin/staff").set(h).send({ name: "X", email: "old@lab.test" })).body.error.code).toBe("email_in_use");
    expect((await request(app).post("/api/admin/staff").set(h).send({ name: "", email: "a@b.test" })).status).toBe(400);
    expect((await request(noAccountsApp).post("/api/admin/staff").set(h).send({ name: "X", email: "n@lab.test" })).status).toBe(503);
  });

  it("disabling blocks the staff member at once and in Firebase; enabling restores", async () => {
    const h = await adminH();
    const { body } = await request(app).post("/api/admin/staff").set(h).send({ name: "Rina", email: "rina@lab.test" });
    const sh = auth("staff-rina");
    expect((await request(app).get("/api/admin/lab-orders").set(sh)).status).toBe(200);

    const off = await request(app).patch(`/api/admin/staff/${body.id}`).set(h).send({ isActive: false });
    expect(off.body.isActive).toBe(false);
    expect(disabled["staff-rina"]).toBe(true);
    const blocked = await request(app).get("/api/admin/lab-orders").set(sh);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("account_disabled");

    await request(app).patch(`/api/admin/staff/${body.id}`).set(h).send({ isActive: true });
    expect(disabled["staff-rina"]).toBe(false);
    expect((await request(app).get("/api/admin/lab-orders").set(sh)).status).toBe(200);

    // Only staff rows can be toggled here.
    const p = await makePatient(db);
    expect((await request(app).patch(`/api/admin/staff/${p.user.id}`).set(h).send({ isActive: false })).status).toBe(404);
  });
});

describe("staff can only work on lab reports", () => {
  it("reaches lab orders and patient lookup, nothing else of the admin", async () => {
    const h = await adminH();
    await request(app).post("/api/admin/staff").set(h).send({ name: "Rina", email: "rina@lab.test" });
    const sh = auth("staff-rina");
    expect((await request(app).get("/api/admin/lab-orders").set(sh)).status).toBe(200);
    expect((await request(app).get("/api/admin/patients/lookup?code=P-999999").set(sh)).status).toBe(404);
    for (const path of ["/api/admin/staff", "/api/admin/stats", "/api/admin/users", "/api/admin/doctors", "/api/admin/audit-logs", "/api/admin/appointments/overview"]) {
      expect((await request(app).get(path).set(sh)).status, path).toBe(403);
    }
    expect((await request(app).post("/api/admin/staff").set(sh).send({ name: "Y", email: "y@lab.test" })).status).toBe(403);
  });
});
