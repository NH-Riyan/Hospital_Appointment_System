import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { eq } from "drizzle-orm";
import { auditLogs, departments, doctors } from "../src/db/schema";
import { slugify } from "../src/modules/departments/slug";
import { DEPARTMENT_NAMES, seedDepartments } from "../src/modules/departments/seed";
import { auth, makeAdmin, makeDoctor, makePatient, resetDb, testDeps } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);

describe("slugify", () => {
  it("derives slugs", () => {
    expect(slugify("ENT")).toBe("ent");
    expect(slugify("Gynecology & Obstetrics")).toBe("gynecology-and-obstetrics");
    expect(slugify("  General   Surgery ")).toBe("general-surgery");
    expect(slugify("--Foo__Bar!!")).toBe("foo-bar");
  });
});

describe("departments", () => {
  beforeEach(() => resetDb(db));

  async function admin() {
    const { user } = await makeAdmin(db);
    return auth(user.firebaseUid);
  }

  it("lists publicly without a token, sorted by name", async () => {
    await db.insert(departments).values([
      { name: "Neurology", slug: "neurology" },
      { name: "Cardiology", slug: "cardiology" },
    ]);
    const res = await request(app).get("/api/departments");
    expect(res.status).toBe(200);
    expect(res.body.map((d: any) => d.name)).toEqual(["Cardiology", "Neurology"]);
    expect(Object.keys(res.body[0]).sort()).toEqual(["id", "name", "slug"]);
  });

  it("admin creates with a derived slug", async () => {
    const h = await admin();
    const res = await request(app).post("/api/admin/departments").set(h).send({ name: "ENT" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: "ENT", slug: "ent" });
    const amp = await request(app).post("/api/admin/departments").set(h).send({ name: " Gynecology & Obstetrics " });
    expect(amp.body).toMatchObject({ name: "Gynecology & Obstetrics", slug: "gynecology-and-obstetrics" });
  });

  it("duplicate name or slug returns 409", async () => {
    const h = await admin();
    await request(app).post("/api/admin/departments").set(h).send({ name: "ENT" });
    const dup = await request(app).post("/api/admin/departments").set(h).send({ name: "ENT" });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("conflict");
    const sameSlug = await request(app).post("/api/admin/departments").set(h).send({ name: "Ent" });
    expect(sameSlug.status).toBe(409);
  });

  it("validates the name (2..80 chars, trimmed)", async () => {
    const h = await admin();
    for (const name of ["", " a ", "x".repeat(81), 5, undefined]) {
      expect((await request(app).post("/api/admin/departments").set(h).send({ name })).status).toBe(400);
    }
    expect((await request(app).post("/api/admin/departments").set(h).send({ name: "x".repeat(80) })).status).toBe(201);
  });

  it("a patient or anonymous caller cannot create or patch", async () => {
    await makePatient(db, "pat1");
    const res = await request(app).post("/api/admin/departments").set(auth("pat1")).send({ name: "ENT" });
    expect(res.status).toBe(403);
    expect((await request(app).post("/api/admin/departments").send({ name: "ENT" })).status).toBe(401);
    const [d] = await db.insert(departments).values({ name: "ENT", slug: "ent" }).returning();
    expect((await request(app).patch(`/api/admin/departments/${d.id}`).set(auth("pat1")).send({ name: "X1" })).status).toBe(403);
  });

  it("PATCH renames and re-derives the slug", async () => {
    const h = await admin();
    const created = await request(app).post("/api/admin/departments").set(h).send({ name: "ENT" });
    const res = await request(app).patch(`/api/admin/departments/${created.body.id}`).set(h).send({ name: "Ear Nose & Throat" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: created.body.id, name: "Ear Nose & Throat", slug: "ear-nose-and-throat" });
  });

  it("PATCH duplicate returns 409, missing id returns 404, bad id/name 400", async () => {
    const h = await admin();
    await request(app).post("/api/admin/departments").set(h).send({ name: "ENT" });
    const b = await request(app).post("/api/admin/departments").set(h).send({ name: "Oncology" });
    const dup = await request(app).patch(`/api/admin/departments/${b.body.id}`).set(h).send({ name: "ENT" });
    expect(dup.status).toBe(409);
    const missing = await request(app)
      .patch("/api/admin/departments/00000000-0000-0000-0000-000000000000")
      .set(h)
      .send({ name: "Whatever" });
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("not_found");
    expect((await request(app).patch("/api/admin/departments/not-a-uuid").set(h).send({ name: "Whatever" })).status).toBe(404);
    expect((await request(app).patch(`/api/admin/departments/${b.body.id}`).set(h).send({ name: "" })).status).toBe(400);
  });
});

describe("seedDepartments", () => {
  beforeEach(() => resetDb(db));

  it("has the 16 departments, inserts 16 then 0", async () => {
    expect(DEPARTMENT_NAMES).toHaveLength(16);
    expect(await seedDepartments(db)).toBe(16);
    expect(await seedDepartments(db)).toBe(0);
    const res = await request(app).get("/api/departments");
    expect(res.body).toHaveLength(16);
    expect(res.body.find((d: any) => d.name === "ENT").slug).toBe("ent");
    expect(res.body.find((d: any) => d.name === "Gynecology & Obstetrics").slug).toBe("gynecology-and-obstetrics");
  });
});

describe("DELETE /api/admin/departments/:id", () => {
  beforeEach(() => resetDb(db));

  async function admin() {
    const { user } = await makeAdmin(db);
    return auth(user.firebaseUid);
  }
  async function dept(name: string) {
    const [row] = await db.insert(departments).values({ name, slug: slugify(name) }).returning();
    return row;
  }

  it("removes an unused department and records an audit entry", async () => {
    const h = await admin();
    const d = await dept("Sleep Medicine");
    const res = await request(app).delete(`/api/admin/departments/${d.id}`).set(h);
    expect(res.status).toBe(204);
    expect(await db.select().from(departments).where(eq(departments.id, d.id))).toHaveLength(0);
    const [log] = await db.select().from(auditLogs).where(eq(auditLogs.action, "department.delete"));
    expect(log).toMatchObject({ targetType: "department", targetId: d.id });
  });

  it("refuses while a doctor belongs to it or has it in pending profile changes", async () => {
    const h = await admin();
    const d = await dept("Sleep Medicine");
    const doc = await makeDoctor(db);
    await db.update(doctors).set({ departmentId: d.id }).where(eq(doctors.id, doc.doctor.id));
    const inUse = await request(app).delete(`/api/admin/departments/${d.id}`).set(h);
    expect(inUse.status).toBe(409);
    expect(inUse.body.error.code).toBe("department_in_use");
    expect(inUse.body.error.message).toContain("1 doctor");

    await db.update(doctors).set({ departmentId: null, pendingChanges: { departmentId: d.id } }).where(eq(doctors.id, doc.doctor.id));
    expect((await request(app).delete(`/api/admin/departments/${d.id}`).set(h)).status).toBe(409);
    expect(await db.select().from(departments).where(eq(departments.id, d.id))).toHaveLength(1);
  });

  it("404 for unknown or malformed ids; non-admins 403", async () => {
    const h = await admin();
    expect((await request(app).delete("/api/admin/departments/not-a-uuid").set(h)).status).toBe(404);
    expect((await request(app).delete("/api/admin/departments/00000000-0000-4000-8000-000000000000").set(h)).status).toBe(404);
    const p = await makePatient(db);
    const d = await dept("Sleep Medicine");
    expect((await request(app).delete(`/api/admin/departments/${d.id}`).set(auth(p.user.firebaseUid))).status).toBe(403);
  });
});
