import { requireRole } from "../../auth/middleware";
import { Router, type RequestHandler } from "express";
import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { labOrders, medicalRecords, patients, users } from "../../db/schema";
import { recordAudit } from "../../lib/audit";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { escapeLike } from "../../lib/like";
import { dhakaToday, isDateString } from "../../lib/time";
import { uploadSingle } from "../../lib/upload";
import { parse } from "../../lib/validate";
import { CATEGORIES, selectRecordDtos, toRecordDto } from "../records/dto";
import { allLabTests, deriveLabReportCategory, deriveLabReportTitle, LAB_REPORT_MAX_TITLE_LENGTH } from "../lab-orders/catalog";
import { orderDto } from "../lab-orders/routes";
import { notify } from "../notifications/notify";

const STATUSES = ["pending", "paid", "completed", "cancelled"] as const;
const PAYMENT_METHODS = ["cash", "card", "bkash"] as const;
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export function adminLabRouter(deps: AppDeps, guard: RequestHandler[]): Router {
  // Admins only watch lab orders; payments, reports and cancellations are lab staff work.
  const staffOnly = requireRole("staff");
  const { db, storage } = deps;
  const router = Router();

  const testDateField = z.preprocess(
    blankToUndefined,
    z
      .string()
      .refine(isDateString, "testDate must be YYYY-MM-DD")
      .refine((d) => d <= dhakaToday(deps.now()), "testDate cannot be in the future")
      .optional(),
  );
  const recordFields = z.object({
    category: z.enum(CATEGORIES),
    title: z.string().trim().min(1).max(LAB_REPORT_MAX_TITLE_LENGTH),
    testDate: testDateField,
  });
  const labReportFields = z.object({
    category: z.preprocess(blankToUndefined, z.enum(CATEGORIES).optional()),
    title: z.preprocess(blankToUndefined, z.string().trim().min(1).max(LAB_REPORT_MAX_TITLE_LENGTH).optional()),
    testDate: testDateField,
  });
  const createRecordSchema = recordFields.extend({ patientId: z.string().uuid() });
  const listQuery = z.object({
    status: z.preprocess(blankToUndefined, z.enum(STATUSES).optional()),
    q: z.preprocess(blankToUndefined, z.string().trim().min(1).max(100).optional()),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  });
  const lookupQuery = z.object({ code: z.string().regex(/^P-\d{6}$/, "code must look like P-000123") });

  type RecordInput = z.infer<typeof recordFields>;

  /** Uploads the file before running `persist`; removes it (logged) if persist throws. */
  async function withUploadedFile<T>(
    patientId: string,
    file: Express.Multer.File,
    persist: (file: { key: string; mimeType: string; sizeBytes: number }) => Promise<T>,
  ): Promise<T> {
    const { key } = await storage.put(
      { buffer: file.buffer, mimeType: file.mimetype, originalName: file.originalname },
      `records/${patientId}`,
    );
    try {
      return await persist({ key, mimeType: file.mimetype, sizeBytes: file.size });
    } catch (err) {
      await storage.remove(key).catch((e: unknown) => console.error("lab: failed to remove orphaned file", key, e));
      throw err;
    }
  }

  const recordValues = (
    patientId: string,
    body: RecordInput,
    f: { key: string; mimeType: string; sizeBytes: number },
    uploadedByUserId: string,
  ) => ({
    patientId,
    category: body.category,
    title: body.title,
    testDate: body.testDate ?? null,
    fileKey: f.key,
    mimeType: f.mimeType,
    sizeBytes: f.sizeBytes,
    source: "hospital" as const,
    uploadedByUserId,
  });

  async function recordDto(id: string) {
    const [dto] = await selectRecordDtos(db).where(eq(medicalRecords.id, id));
    return toRecordDto(dto);
  }

  const labOrderItemDto = (r: {
    order: typeof labOrders.$inferSelect;
    patient: { id: string; fullName: string; patientCode: string };
    reportRecordId: string | null;
    paidByName: string | null;
  }) => ({
    ...orderDto(r.order, r.paidByName),
    completedAt: r.order.completedAt?.toISOString() ?? null,
    reportRecordId: r.reportRecordId ?? null,
    patient: r.patient,
  });

  async function loadItem(id: string) {
    const [row] = await db
      .select({
        order: labOrders,
        patient: { id: patients.id, fullName: patients.fullName, patientCode: patients.patientCode },
        reportRecordId: medicalRecords.id,
        paidByName: users.name,
      })
      .from(labOrders)
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .leftJoin(medicalRecords, eq(medicalRecords.labOrderId, labOrders.id))
      .leftJoin(users, eq(users.id, labOrders.paidBy))
      .where(eq(labOrders.id, id));
    return row;
  }

  router.get("/admin/lab-orders", ...guard, async (req, res) => {
    const { status, q, page, limit } = parse(listQuery, req.query);
    const conditions: SQL[] = [];
    if (status) conditions.push(eq(labOrders.status, status));
    if (q) {
      const pat = `%${escapeLike(q)}%`;
      conditions.push(or(ilike(patients.fullName, pat), ilike(patients.patientCode, pat))!);
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(labOrders)
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .where(where);

    const [counts] = await db
      .select({
        pending: sql<number>`(count(*) filter (where ${labOrders.status} = 'pending'))::int`,
        paid: sql<number>`(count(*) filter (where ${labOrders.status} = 'paid'))::int`,
        completed: sql<number>`(count(*) filter (where ${labOrders.status} = 'completed'))::int`,
        cancelled: sql<number>`(count(*) filter (where ${labOrders.status} = 'cancelled'))::int`,
      })
      .from(labOrders);

    const rows = await db
      .select({
        order: labOrders,
        patient: { id: patients.id, fullName: patients.fullName, patientCode: patients.patientCode },
        reportRecordId: medicalRecords.id,
        paidByName: users.name,
      })
      .from(labOrders)
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .leftJoin(medicalRecords, eq(medicalRecords.labOrderId, labOrders.id))
      .leftJoin(users, eq(users.id, labOrders.paidBy))
      .where(where)
      .orderBy(
        // Queues run oldest first; report history shows the newest report first.
        ...(status === "pending" || status === "paid"
          ? [asc(labOrders.createdAt), asc(labOrders.id)]
          : status === "completed"
            ? [sql`${labOrders.completedAt} desc nulls last`, desc(labOrders.id)]
            : [desc(labOrders.createdAt), desc(labOrders.id)]),
      )
      .limit(limit)
      .offset((page - 1) * limit);

    res.json({
      items: rows.map(labOrderItemDto),
      total,
      page,
      limit,
      counts,
    });
  });

  router.get("/admin/lab-orders/:id", ...guard, async (req, res) => {
    const notFound = new HttpError(404, "not_found", "Lab order not found");
    const id = String(req.params.id);
    if (!isUuid(id)) throw notFound;
    const [row] = await db
      .select({
        order: labOrders,
        patient: { id: patients.id, fullName: patients.fullName, patientCode: patients.patientCode },
        reportRecordId: medicalRecords.id,
        paidByName: users.name,
      })
      .from(labOrders)
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .leftJoin(medicalRecords, eq(medicalRecords.labOrderId, labOrders.id))
      .leftJoin(users, eq(users.id, labOrders.paidBy))
      .where(eq(labOrders.id, id));
    if (!row) throw notFound;
    // Derived from every test, disabled ones included, exactly as the report upload derives it.
    const derivedCategory = deriveLabReportCategory(row.order.tests, await allLabTests(db));
    res.json({ ...labOrderItemDto(row), derivedCategory });
  });

  const paymentBody = z.object({ method: z.enum(PAYMENT_METHODS) }).strict();
  router.post("/admin/lab-orders/:id/payment", ...guard, staffOnly, async (req, res) => {
    const notFound = new HttpError(404, "not_found", "Lab order not found");
    const id = String(req.params.id);
    if (!isUuid(id)) throw notFound;
    const { method } = parse(paymentBody, req.body ?? {});
    const [order] = await db
      .select({ tests: labOrders.tests, patientName: patients.fullName, patientCode: patients.patientCode })
      .from(labOrders)
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .where(eq(labOrders.id, id));
    if (!order) throw notFound;
    const amount = order.tests.reduce((sum, t) => sum + t.price, 0);
    // Conditional update: two clerks clicking at once cannot both take payment.
    const [paid] = await db
      .update(labOrders)
      .set({ status: "paid", paidAt: deps.now(), paidAmount: amount, paymentMethod: method, paidBy: req.user!.id })
      .where(and(eq(labOrders.id, id), eq(labOrders.status, "pending")))
      .returning({ id: labOrders.id });
    if (!paid) throw new HttpError(409, "not_payable", "Only pending lab orders can be paid");
    await recordAudit(db, req, {
      action: "lab_order.payment",
      targetType: "lab_order",
      targetId: id,
      summary: `Took payment of ${amount} Taka (${method}) for lab order of ${order.patientName} (${order.patientCode})`,
      metadata: { amount, method },
    });
    res.json(labOrderItemDto((await loadItem(id))!));
  });

  router.post("/admin/lab-orders/:id/report", ...guard, staffOnly, uploadSingle("file"), async (req, res) => {
    const notFound = new HttpError(404, "not_found", "Lab order not found");
    const id = String(req.params.id);
    if (!isUuid(id)) throw notFound;
    const body = parse(labReportFields, req.body ?? {});
    const [order] = await db
      .select({
        patientId: labOrders.patientId,
        tests: labOrders.tests,
        status: labOrders.status,
        patientName: patients.fullName,
        patientCode: patients.patientCode,
        accountUserId: patients.accountUserId,
      })
      .from(labOrders)
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .where(eq(labOrders.id, id));
    if (!order) throw notFound;
    if (order.status === "pending") {
      throw new HttpError(409, "payment_required", "Take the payment before submitting the report");
    }
    // Refuse a completed or cancelled order before anything is stored.
    if (order.status !== "paid") {
      throw new HttpError(409, "order_not_pending", "Lab order is not awaiting a report");
    }
    const userId = req.user!.id;
    const resolved: RecordInput = {
      category: body.category ?? deriveLabReportCategory(order.tests, await allLabTests(db)),
      title: body.title ?? deriveLabReportTitle(order.tests),
      testDate: body.testDate,
    };

    const recordId = await withUploadedFile(order.patientId, req.file!, (f) =>
      db.transaction(async (tx) => {
        // Conditional update: only one concurrent upload can move paid -> completed.
        const done = await tx
          .update(labOrders)
          .set({ status: "completed", completedAt: deps.now() })
          .where(and(eq(labOrders.id, id), eq(labOrders.status, "paid")))
          .returning({ id: labOrders.id });
        if (done.length === 0) throw new HttpError(409, "order_not_pending", "Lab order is not awaiting a report");
        const [rec] = await tx
          .insert(medicalRecords)
          .values({ ...recordValues(order.patientId, resolved, f, userId), labOrderId: id })
          .returning({ id: medicalRecords.id });
        await notify(tx, [
          {
            userId: order.accountUserId,
            kind: "lab_report_ready",
            title: `${order.patientName}'s lab report is ready`,
            body: resolved.title,
            link: "/dashboard/records",
          },
        ]);
        return rec.id;
      }),
    );
    await recordAudit(db, req, {
      action: "lab_order.report",
      targetType: "lab_order",
      targetId: id,
      summary: `Submitted lab report for ${order.patientName} (${order.patientCode})`,
      metadata: { recordId, category: resolved.category, title: resolved.title },
    });
    res.status(201).json(await recordDto(recordId));
  });

  // Clears an order the patient never came in for. Paid orders are final and cannot be cancelled.
  const cancelBody = z
    .object({ reason: z.preprocess(blankToUndefined, z.string().trim().max(200).optional()) })
    .strict();
  router.post("/admin/lab-orders/:id/cancel", ...guard, staffOnly, async (req, res) => {
    const notFound = new HttpError(404, "not_found", "Lab order not found");
    const id = String(req.params.id);
    if (!isUuid(id)) throw notFound;
    const { reason: rawReason } = parse(cancelBody, req.body ?? {});
    const [order] = await db
      .select({
        status: labOrders.status,
        patientName: patients.fullName,
        patientCode: patients.patientCode,
        accountUserId: patients.accountUserId,
      })
      .from(labOrders)
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .where(eq(labOrders.id, id));
    if (!order) throw notFound;
    // Once paid, an order is final: no cancelling and no refunds.
    if (order.status === "paid") {
      throw new HttpError(409, "order_paid", "This order is already paid and cannot be cancelled or refunded");
    }
    if (order.status !== "pending") {
      throw new HttpError(409, "order_not_pending", "Only pending lab orders can be cancelled");
    }
    const reason = rawReason;
    const [updated] = await db
      .update(labOrders)
      .set({ status: "cancelled", cancelReason: reason ?? null })
      .where(and(eq(labOrders.id, id), eq(labOrders.status, "pending")))
      .returning({ id: labOrders.id });
    if (!updated) throw new HttpError(409, "order_not_pending", "Only pending lab orders can be cancelled");
    await notify(db, [
      {
        userId: order.accountUserId,
        kind: "lab_order_cancelled",
        title: `${order.patientName}'s lab order was cancelled by the hospital`,
        body: reason ?? null,
        link: "/user-reports",
      },
    ]);
    await recordAudit(db, req, {
      action: "lab_order.cancel",
      targetType: "lab_order",
      targetId: id,
      summary: `Cancelled lab order for ${order.patientName} (${order.patientCode})`,
      metadata: reason ? { reason } : null,
    });
    res.json(labOrderItemDto((await loadItem(id))!));
  });

  router.get("/admin/patients/lookup", ...guard, staffOnly, async (req, res) => {
    const { code } = parse(lookupQuery, req.query);
    const [p] = await db
      .select({ id: patients.id, patientCode: patients.patientCode, fullName: patients.fullName, dob: patients.dob })
      .from(patients)
      .where(eq(patients.patientCode, code));
    if (!p) throw new HttpError(404, "not_found", "Patient not found");
    res.json({ ...p, dob: p.dob ?? null });
  });

  router.post("/admin/records", ...guard, staffOnly, uploadSingle("file"), async (req, res) => {
    const body = parse(createRecordSchema, req.body ?? {});
    const [p] = await db
      .select({
        id: patients.id,
        fullName: patients.fullName,
        patientCode: patients.patientCode,
        accountUserId: patients.accountUserId,
      })
      .from(patients)
      .where(eq(patients.id, body.patientId));
    if (!p) throw new HttpError(404, "patient_not_found", "Patient not found");
    const userId = req.user!.id;
    const recordId = await withUploadedFile(p.id, req.file!, (f) =>
      db.transaction(async (tx) => {
        const [rec] = await tx
          .insert(medicalRecords)
          .values(recordValues(p.id, body, f, userId))
          .returning({ id: medicalRecords.id });
        // The account holder hears about it, also when the record is a family member's.
        await notify(tx, [
          {
            userId: p.accountUserId,
            kind: "lab_report_ready",
            title: `New report for ${p.fullName} from the hospital`,
            body: body.title,
            link: "/dashboard/records",
          },
        ]);
        return rec.id;
      }),
    );
    await recordAudit(db, req, {
      action: "record.upload",
      targetType: "record",
      targetId: recordId,
      summary: `Uploaded record "${body.title}" for ${p.fullName} (${p.patientCode})`,
      metadata: { patientId: p.id, category: body.category, title: body.title },
    });
    res.status(201).json(await recordDto(recordId));
  });

  return router;
}
