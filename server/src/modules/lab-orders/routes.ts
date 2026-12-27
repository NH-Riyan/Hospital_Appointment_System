import { Router } from "express";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import { appointments, labOrders, labTests, medicalRecords, patients, prescriptions, users } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { parse } from "../../lib/validate";
import { activeLabTests } from "./catalog";

const MAX_TESTS = 10;

const createSchema = z.object({
  testCodes: z.array(z.string().min(1).max(64)).min(1).max(MAX_TESTS),
  patientId: z.string().uuid().optional(),
  // Ordering the tests from a visit's prescription: links the order to that visit.
  appointmentId: z.string().uuid().optional(),
});

type OrderRow = typeof labOrders.$inferSelect;

export function orderDto(
  o: Pick<OrderRow, "id" | "patientId" | "tests" | "status" | "createdAt"> &
    Partial<Pick<OrderRow, "appointmentId" | "paidAt" | "paidAmount" | "paymentMethod" | "cancelReason">>,
  paidByName: string | null = null,
) {
  return {
    id: o.id,
    patientId: o.patientId,
    appointmentId: o.appointmentId ?? null,
    tests: o.tests,
    total: o.tests.reduce((sum, t) => sum + t.price, 0),
    status: o.status,
    createdAt: o.createdAt.toISOString(),
    paidAt: o.paidAt?.toISOString() ?? null,
    paidAmount: o.paidAmount ?? null,
    paymentMethod: o.paymentMethod ?? null,
    paidBy: o.paidAt && paidByName ? { name: paidByName } : null,
    cancelReason: o.cancelReason ?? null,
  };
}

export function labOrdersRouter(deps: AppDeps): Router {
  const { db } = deps;
  const router = Router();
  const patientOnly = [authenticate(deps), requireRole("patient")];

  router.get("/lab-tests", async (_req, res) => {
    res.json(await activeLabTests(db));
  });

  router.post("/lab-orders", ...patientOnly, async (req, res) => {
    const user = req.user!;
    const body = parse(createSchema, req.body ?? {});
    const codes = [...new Set(body.testCodes)];
    const byCode = new Map((await activeLabTests(db)).map((t) => [t.code, t]));
    const unknown = codes.filter((c) => !byCode.has(c));
    if (unknown.length > 0) throw new HttpError(400, "unknown_test", "Unknown test code(s)", { unknown });
    const tests = codes.map((c) => {
      const { code, name, price } = byCode.get(c)!;
      return { code, name, price };
    });

    let patientId = body.patientId;
    if (body.appointmentId !== undefined) {
      const [visit] = await db
        .select({ patientId: appointments.patientId, status: appointments.status, hasRx: prescriptions.appointmentId })
        .from(appointments)
        .innerJoin(patients, eq(patients.id, appointments.patientId))
        .leftJoin(prescriptions, eq(prescriptions.appointmentId, appointments.id))
        .where(and(eq(appointments.id, body.appointmentId), eq(patients.accountUserId, user.id)));
      if (!visit) throw new HttpError(404, "not_found", "Appointment not found");
      if (!visit.hasRx) throw new HttpError(409, "no_prescription", "This visit has no prescription to order tests from");
      if (patientId !== undefined && patientId !== visit.patientId) {
        throw new HttpError(400, "patient_mismatch", "The tests are for the patient of that visit");
      }
      patientId = visit.patientId;
    }
    if (patientId === undefined) {
      const [self] = await db
        .select({ id: patients.id })
        .from(patients)
        .where(and(eq(patients.accountUserId, user.id), eq(patients.relation, "self")));
      if (!self) throw new HttpError(404, "not_found", "Patient profile not found");
      patientId = self.id;
    } else {
      const [owned] = await db
        .select({ id: patients.id })
        .from(patients)
        .where(and(eq(patients.id, patientId), eq(patients.accountUserId, user.id)));
      if (!owned) throw new HttpError(403, "forbidden", "That patient profile is not yours");
    }

    const appointmentId = body.appointmentId ?? null;
    const row = await db.transaction(async (tx) => {
      if (appointmentId) {
        // One live order per visit: lock the visit so two quick clicks can't both order.
        await tx.execute(sql`select 1 from ${appointments} where ${appointments.id} = ${appointmentId} for update`);
        const [live] = await tx
          .select({ id: labOrders.id })
          .from(labOrders)
          .where(and(eq(labOrders.appointmentId, appointmentId), ne(labOrders.status, "cancelled")));
        if (live) {
          throw new HttpError(409, "already_ordered", "Tests from this visit are already ordered", { orderId: live.id });
        }
      }
      const [inserted] = await tx.insert(labOrders).values({ patientId, appointmentId, tests }).returning();
      await tx
        .update(labTests)
        .set({ everOrdered: true })
        .where(inArray(labTests.code, tests.map((t) => t.code)));
      return inserted;
    });
    res.status(201).json(orderDto(row));
  });

  router.get("/lab-orders/mine", ...patientOnly, async (req, res) => {
    const rows = await db
      .select({ order: labOrders, reportRecordId: medicalRecords.id, paidByName: users.name })
      .from(labOrders)
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .leftJoin(medicalRecords, eq(medicalRecords.labOrderId, labOrders.id))
      .leftJoin(users, eq(users.id, labOrders.paidBy))
      .where(eq(patients.accountUserId, req.user!.id))
      .orderBy(desc(labOrders.createdAt), desc(labOrders.id));
    res.json(
      rows.map((r) => ({
        ...orderDto(r.order, r.paidByName),
        completedAt: r.order.completedAt?.toISOString() ?? null,
        reportRecordId: r.reportRecordId ?? null,
      })),
    );
  });

  router.post("/lab-orders/:id/cancel", ...patientOnly, async (req, res) => {
    const id = String(req.params.id);
    if (!isUuid(id)) throw new HttpError(404, "not_found", "Lab order not found");

    const [existing] = await db
      .select({ id: labOrders.id })
      .from(labOrders)
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .where(and(eq(labOrders.id, id), eq(patients.accountUserId, req.user!.id)));
    if (!existing) throw new HttpError(404, "not_found", "Lab order not found");

    const [updated] = await db
      .update(labOrders)
      .set({ status: "cancelled" })
      .where(and(eq(labOrders.id, id), eq(labOrders.status, "pending")))
      .returning();
    if (!updated) {
      const [cur] = await db.select({ status: labOrders.status }).from(labOrders).where(eq(labOrders.id, id));
      if (cur?.status === "paid") {
        throw new HttpError(409, "already_paid", "This order is already paid and cannot be cancelled");
      }
      throw new HttpError(409, "invalid_transition", "Only pending lab orders can be cancelled");
    }

    res.json({
      ...orderDto(updated),
      completedAt: updated.completedAt?.toISOString() ?? null,
    });
  });

  return router;
}
