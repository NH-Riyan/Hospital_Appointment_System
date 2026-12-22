import { requireRole } from "../../auth/middleware";
import { Router, type RequestHandler } from "express";
import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { labOrders, medicalRecords, patients } from "../../db/schema";
import { recordAudit } from "../../lib/audit";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { escapeLike } from "../../lib/like";
import { dhakaToday, isDateString } from "../../lib/time";
import { uploadSingle } from "../../lib/upload";
import { parse } from "../../lib/validate";
import { CATEGORIES, selectRecordDtos, toRecordDto } from "../records/dto";
import { deriveLabReportCategory, deriveLabReportTitle, LAB_REPORT_MAX_TITLE_LENGTH } from "../lab-orders/catalog";
import { orderDto } from "../lab-orders/routes";
import { notify } from "../notifications/notify";

const STATUSES = ["pending", "completed", "cancelled"] as const;
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export function adminLabRouter(deps: AppDeps, guard: RequestHandler[]): Router {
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
  }) => ({
    ...orderDto(r.order),
    completedAt: r.order.completedAt?.toISOString() ?? null,
    reportRecordId: r.reportRecordId ?? null,
    patient: r.patient,
  });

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
        completed: sql<number>`(count(*) filter (where ${labOrders.status} = 'completed'))::int`,
        cancelled: sql<number>`(count(*) filter (where ${labOrders.status} = 'cancelled'))::int`,
      })
      .from(labOrders);

    const rows = await db
      .select({
        order: labOrders,
        patient: { id: patients.id, fullName: patients.fullName, patientCode: patients.patientCode },
        reportRecordId: medicalRecords.id,
      })
      .from(labOrders)
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .leftJoin(medicalRecords, eq(medicalRecords.labOrderId, labOrders.id))
      .where(where)
      .orderBy(
        ...(status === "pending"
          ? [asc(labOrders.createdAt), asc(labOrders.id)]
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
      })
      .from(labOrders)
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .leftJoin(medicalRecords, eq(medicalRecords.labOrderId, labOrders.id))
      .where(eq(labOrders.id, id));
    if (!row) throw notFound;
    res.json(labOrderItemDto(row));
  });

  router.post("/admin/lab-orders/:id/report", ...guard, uploadSingle("file"), async (req, res) => {
    const notFound = new HttpError(404, "not_found", "Lab order not found");
    const id = String(req.params.id);
    if (!isUuid(id)) throw notFound;
    const body = parse(labReportFields, req.body ?? {});
    const [order] = await db
      .select({
        patientId: labOrders.patientId,
        tests: labOrders.tests,
        patientName: patients.fullName,
        patientCode: patients.patientCode,
        accountUserId: patients.accountUserId,
      })
      .from(labOrders)
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .where(eq(labOrders.id, id));
    if (!order) throw notFound;
    const userId = req.user!.id;
    const resolved: RecordInput = {
      category: body.category ?? deriveLabReportCategory(order.tests),
      title: body.title ?? deriveLabReportTitle(order.tests),
      testDate: body.testDate,
    };

    const recordId = await withUploadedFile(order.patientId, req.file!, (f) =>
      db.transaction(async (tx) => {
        // Conditional update: only one concurrent upload can move pending -> completed.
        const done = await tx
          .update(labOrders)
          .set({ status: "completed", completedAt: deps.now() })
          .where(and(eq(labOrders.id, id), eq(labOrders.status, "pending")))
          .returning({ id: labOrders.id });
        if (done.length === 0) throw new HttpError(409, "order_not_pending", "Lab order is not pending");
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

  // Clears an order the patient never came in for. Only pending orders can be cancelled.
  const cancelBody = z
    .object({ reason: z.preprocess(blankToUndefined, z.string().trim().max(200).optional()) })
    .strict();
  router.post("/admin/lab-orders/:id/cancel", ...guard, requireRole("admin"), async (req, res) => {
    const notFound = new HttpError(404, "not_found", "Lab order not found");
    const id = String(req.params.id);
    if (!isUuid(id)) throw notFound;
    const { reason } = parse(cancelBody, req.body ?? {});
    const [order] = await db
      .select({ patientName: patients.fullName, patientCode: patients.patientCode, accountUserId: patients.accountUserId })
      .from(labOrders)
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .where(eq(labOrders.id, id));
    if (!order) throw notFound;
    const [updated] = await db
      .update(labOrders)
      .set({ status: "cancelled" })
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
    const [row] = await db
      .select({
        order: labOrders,
        patient: { id: patients.id, fullName: patients.fullName, patientCode: patients.patientCode },
        reportRecordId: medicalRecords.id,
      })
      .from(labOrders)
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .leftJoin(medicalRecords, eq(medicalRecords.labOrderId, labOrders.id))
      .where(eq(labOrders.id, id));
    res.json(labOrderItemDto(row));
  });

  router.get("/admin/patients/lookup", ...guard, async (req, res) => {
    const { code } = parse(lookupQuery, req.query);
    const [p] = await db
      .select({ id: patients.id, patientCode: patients.patientCode, fullName: patients.fullName, dob: patients.dob })
      .from(patients)
      .where(eq(patients.patientCode, code));
    if (!p) throw new HttpError(404, "not_found", "Patient not found");
    res.json({ ...p, dob: p.dob ?? null });
  });

  router.post("/admin/records", ...guard, uploadSingle("file"), async (req, res) => {
    const body = parse(createRecordSchema, req.body ?? {});
    const [p] = await db
      .select({ id: patients.id, fullName: patients.fullName, patientCode: patients.patientCode })
      .from(patients)
      .where(eq(patients.id, body.patientId));
    if (!p) throw new HttpError(404, "patient_not_found", "Patient not found");
    const userId = req.user!.id;
    const recordId = await withUploadedFile(p.id, req.file!, async (f) => {
      const [rec] = await db
        .insert(medicalRecords)
        .values(recordValues(p.id, body, f, userId))
        .returning({ id: medicalRecords.id });
      return rec.id;
    });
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
