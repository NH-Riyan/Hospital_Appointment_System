import request from "supertest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { auditLogs, departments, doctorDocuments, doctors, labOrders, users } from "../src/db/schema";
import { auth, makeAdmin, makeDoctor, makePatient, payLabOrder, resetDb, testDeps } from "./helpers";

const deps = testDeps();
const { db } = deps;
const app = createApp(deps);
const sched = { weekday: 1, startTime: "09:00", endTime: "13:00", maxPatients: 20, avgMinutes: 10 };

beforeEach(() => resetDb(db));

async function makePendingDoctor(name = "Nusrat Jahan") {
  const { user, doctor } = await makeDoctor(db, { status: "pending", schedules: [sched] });
  await db.update(users).set({ name }).where(eq(users.id, user.id));
  const [dep] = await db
    .insert(departments)
    .values({ name: `Dept-${randomUUID()}`, slug: `dept-${randomUUID()}` })
    .returning();
  await db
    .update(doctors)
    .set({
      departmentId: dep.id,
      specialty: "Cardiology",
      degrees: "MBBS",
      bmdcRegNo: `A-${randomUUID().slice(0, 8)}`,
      experienceYears: 5,
    })
    .where(eq(doctors.id, doctor.id));
  await db.insert(doctorDocuments).values({ doctorId: doctor.id, label: "MBBS", fileKey: "k", mimeType: "application/pdf" });
  return { user, doctor };
}

async function makeStaff() {
  const uid = randomUUID();
  const [user] = await db
    .insert(users)
    .values({ firebaseUid: uid, email: `${uid}@test.local`, role: "staff", name: "Staff User" })
    .returning();
  return { user };
}

describe("admin audit log", () => {
  it("approving a doctor records one audit row with action, actor, summary, and non-empty ip", async () => {
    const { user: adminUser } = await makeAdmin(db);
    const { doctor } = await makePendingDoctor("Nusrat Jahan");

    const res = await request(app)
      .post(`/api/admin/doctors/${doctor.id}/approve`)
      .set(auth(adminUser.firebaseUid))
      .set("User-Agent", "AuditTestBrowser/1.0");
    expect(res.status).toBe(200);

    const rows = await db.select().from(auditLogs);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorUserId: adminUser.id,
      actorEmail: adminUser.email,
      actorRole: "admin",
      action: "doctor.approve",
      targetType: "doctor",
      targetId: doctor.id,
      userAgent: "AuditTestBrowser/1.0",
    });
    expect(rows[0].summary).toContain("Nusrat Jahan");
    expect(rows[0].ip).toBeTruthy();
    expect(rows[0].ip!.startsWith("::ffff:")).toBe(false);
  });

  it("rejecting a doctor stores the reason in metadata", async () => {
    const { user: adminUser } = await makeAdmin(db);
    const { doctor } = await makePendingDoctor("Tariq Hasan");

    const res = await request(app)
      .post(`/api/admin/doctors/${doctor.id}/reject`)
      .set(auth(adminUser.firebaseUid))
      .send({ reason: "Certificate scan is blurry" });
    expect(res.status).toBe(200);

    const rows = await db.select().from(auditLogs);
    expect(rows).toHaveLength(1);
    expect(rows[0].action).toBe("doctor.reject");
    expect(rows[0].summary).toContain("Tariq Hasan");
    expect(rows[0].metadata).toEqual({ reason: "Certificate scan is blurry" });
  });

  it("audits departments, user status toggles, and staff lab report submissions", async () => {
    const { user: adminUser } = await makeAdmin(db);
    const { user: staffUser } = await makeStaff();
    const { patient } = await makePatient(db);

    const depRes = await request(app)
      .post("/api/admin/departments")
      .set(auth(adminUser.firebaseUid))
      .send({ name: "Cardiology" });
    expect(depRes.status).toBe(201);

    await request(app)
      .patch(`/api/admin/departments/${depRes.body.id}`)
      .set(auth(adminUser.firebaseUid))
      .send({ name: "Heart Care" });

    await request(app)
      .patch(`/api/admin/users/${patient.accountUserId}`)
      .set(auth(adminUser.firebaseUid))
      .send({ isActive: false });

    const [order] = await db
      .insert(labOrders)
      .values({ patientId: patient.id, tests: [{ name: "Complete Blood Count (CBC)", price: 500 }] })
      .returning();
    expect((await payLabOrder(app, staffUser.firebaseUid, order.id, "card")).status).toBe(200);
    const repRes = await request(app)
      .post(`/api/admin/lab-orders/${order.id}/report`)
      .set(auth(staffUser.firebaseUid))
      .attach("file", Buffer.from("%PDF-1.4\n"), { filename: "cbc.pdf", contentType: "application/pdf" });
    expect(repRes.status).toBe(201);

    const rows = await db.select().from(auditLogs);
    expect(rows.map((r) => r.action)).toEqual([
      "department.create",
      "department.rename",
      "user.deactivate",
      "lab_order.payment",
      "lab_order.report",
    ]);
    expect(rows[3].actorRole).toBe("staff");
    expect(rows[3].metadata).toEqual({ amount: 500, method: "card" });
    expect(rows[4].actorRole).toBe("staff");
    expect(rows[4].metadata).toMatchObject({ category: "blood_test", title: "Complete Blood Count (CBC) report" });
    expect(rows[4].summary).toContain(patient.patientCode);
  });

  it("paginates and filters by action prefix and q", async () => {
    const { user: adminUser } = await makeAdmin(db);
    const h = auth(adminUser.firebaseUid);
    const d1 = await makePendingDoctor("Doctor One");
    const d2 = await makePendingDoctor("Doctor Two");

    await request(app).post(`/api/admin/doctors/${d1.doctor.id}/approve`).set(h);
    await request(app).post(`/api/admin/doctors/${d2.doctor.id}/reject`).set(h).send({ reason: "Missing signature" });
    await request(app).post("/api/admin/departments").set(h).send({ name: "Neurology" });

    const page1 = await request(app).get("/api/admin/audit-logs?page=1&limit=2").set(h);
    expect(page1.status).toBe(200);
    expect(page1.body.total).toBe(3);
    expect(page1.body.page).toBe(1);
    expect(page1.body.limit).toBe(2);
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.items[0].action).toBe("department.create");

    const page2 = await request(app).get("/api/admin/audit-logs?page=2&limit=2").set(h);
    expect(page2.body.items).toHaveLength(1);
    expect(page2.body.items[0].action).toBe("doctor.approve");

    const docOnly = await request(app).get("/api/admin/audit-logs?action=doctor.").set(h);
    expect(docOnly.status).toBe(200);
    expect(docOnly.body.total).toBe(2);
    expect(docOnly.body.items.every((i: { action: string }) => i.action.startsWith("doctor."))).toBe(true);

    const byQ = await request(app).get("/api/admin/audit-logs?q=Doctor%20Two").set(h);
    expect(byQ.body.total).toBe(1);
    expect(byQ.body.items[0].action).toBe("doctor.reject");

    const literalPct = await request(app).get("/api/admin/audit-logs?q=%25").set(h);
    expect(literalPct.body.total).toBe(0);

    const actionsRes = await request(app).get("/api/admin/audit-logs/actions").set(h);
    expect(actionsRes.status).toBe(200);
    expect(actionsRes.body).toEqual(["department.create", "doctor.approve", "doctor.reject"]);
  });

  it("rejects non-admin users (including staff) with 403 and anonymous with 401", async () => {
    const p = await makePatient(db);
    const d = await makeDoctor(db);
    const s = await makeStaff();
    for (const uid of [p.user.firebaseUid, d.user.firebaseUid, s.user.firebaseUid]) {
      expect((await request(app).get("/api/admin/audit-logs").set(auth(uid))).status).toBe(403);
      expect((await request(app).get("/api/admin/audit-logs/actions").set(auth(uid))).status).toBe(403);
    }
    expect((await request(app).get("/api/admin/audit-logs")).status).toBe(401);
  });

  it("does not fail the admin action if inserting the audit log throws", async () => {
    const { user: adminUser } = await makeAdmin(db);
    const { doctor } = await makePendingDoctor("Resilient Doctor");

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const insertSpy = vi.spyOn(db, "insert").mockImplementationOnce(() => {
      throw new Error("simulated audit failure");
    });

    try {
      const res = await request(app)
        .post(`/api/admin/doctors/${doctor.id}/approve`)
        .set(auth(adminUser.firebaseUid));
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("approved");
      expect(errSpy).toHaveBeenCalled();
    } finally {
      insertSpy.mockRestore();
      errSpy.mockRestore();
    }

    const rows = await db.select().from(auditLogs);
    expect(rows).toHaveLength(0);
  });
});
