import { Router } from "express";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import { departments, doctorDocuments, doctorSchedules, doctors } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { uploadSingle } from "../../lib/upload";
import { parse } from "../../lib/validate";
import { buildDoctorProfile, scheduleDto } from "./profile";

const MAX_DOCUMENTS = 10;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const profileSchema = z
  .object({
    departmentId: z.string().uuid(),
    specialty: z.string().trim().min(1).max(120),
    degrees: z.string().trim().min(1).max(500),
    bmdcRegNo: z.string().regex(/^[A-Za-z0-9-]{3,20}$/),
    experienceYears: z.number().int().min(0).max(70),
    consultationFee: z.number().int().min(1).max(100000),
    reportReviewFee: z.number().int().min(1).max(100000),
    bio: z.string().trim().max(2000),
  })
  .partial()
  .strict();

const scheduleSchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    startTime: z.string().regex(HHMM),
    endTime: z.string().regex(HHMM),
    maxPatients: z.number().int().min(1).max(200),
    avgMinutes: z.number().int().min(1).max(120),
  })
  .strict()
  .refine((s) => s.endTime > s.startTime, { message: "endTime must be after startTime", path: ["endTime"] });

const schedulesSchema = z
  .array(scheduleSchema)
  .max(7)
  .refine((a) => new Set(a.map((s) => s.weekday)).size === a.length, "weekdays must be unique");

const labelSchema = z.string().trim().min(1).max(120);

export function doctorSelfRouter(deps: AppDeps): Router {
  const { db, storage } = deps;
  const router = Router();
  const guard = [authenticate(deps), requireRole("doctor")];

  async function ownDoctor(userId: string) {
    const [row] = await db.select().from(doctors).where(eq(doctors.userId, userId));
    if (!row) throw new HttpError(404, "not_found", "Doctor profile not found");
    return row;
  }

  const dto = (doctor: typeof doctors.$inferSelect) => buildDoctorProfile(db, doctor);

  router.get("/doctor/me/profile", ...guard, async (req, res) => {
    res.json(await dto(await ownDoctor(req.user!.id)));
  });

  router.put("/doctor/me/profile", ...guard, async (req, res) => {
    const body = parse(profileSchema, req.body);
    const current = await ownDoctor(req.user!.id);
    const patch: Partial<typeof doctors.$inferInsert> = Object.fromEntries(
      Object.entries(body).filter(([, v]) => v !== undefined),
    );
    if (Object.keys(patch).length === 0) return void res.json(await dto(current));

    if (patch.departmentId) {
      const [d] = await db.select({ id: departments.id }).from(departments).where(eq(departments.id, patch.departmentId));
      if (!d) throw new HttpError(400, "invalid_department", "Department does not exist");
    }
    const fee = patch.consultationFee ?? current.consultationFee;
    const reviewFee = patch.reportReviewFee ?? current.reportReviewFee;
    if (fee != null && reviewFee != null && reviewFee > fee) {
      throw new HttpError(400, "validation_error", "reportReviewFee cannot exceed consultationFee");
    }
    const identityChanged =
      (patch.degrees !== undefined && patch.degrees !== current.degrees) ||
      (patch.bmdcRegNo !== undefined && patch.bmdcRegNo !== current.bmdcRegNo);
    if (current.status === "approved" && identityChanged) {
      patch.status = "pending";
      patch.submittedAt = deps.now();
    }
    const [updated] = await db.update(doctors).set(patch).where(eq(doctors.id, current.id)).returning();
    res.json(await dto(updated));
  });

  router.put("/doctor/me/schedules", ...guard, async (req, res) => {
    const body = parse(schedulesSchema, req.body);
    const doctor = await ownDoctor(req.user!.id);
    const rows = await db.transaction(async (tx) => {
      await tx.delete(doctorSchedules).where(eq(doctorSchedules.doctorId, doctor.id));
      if (body.length === 0) return [];
      return tx.insert(doctorSchedules).values(body.map((s) => ({ ...s, doctorId: doctor.id }))).returning();
    });
    res.json(rows.sort((a, b) => a.weekday - b.weekday).map(scheduleDto));
  });

  router.post("/doctor/me/documents", ...guard, uploadSingle("file"), async (req, res) => {
    const label = parse(labelSchema, req.body?.label);
    const doctor = await ownDoctor(req.user!.id);
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(doctorDocuments)
      .where(eq(doctorDocuments.doctorId, doctor.id));
    if (n >= MAX_DOCUMENTS) throw new HttpError(409, "too_many_documents", `At most ${MAX_DOCUMENTS} documents are allowed`);
    const file = req.file!;
    const { key } = await storage.put(
      { buffer: file.buffer, mimeType: file.mimetype, originalName: file.originalname },
      `doctors/${doctor.id}`,
    );
    try {
      const [row] = await db
        .insert(doctorDocuments)
        .values({ doctorId: doctor.id, label, fileKey: key, mimeType: file.mimetype })
        .returning();
      res.status(201).json({ id: row.id, label: row.label, mimeType: row.mimeType });
    } catch (err) {
      await storage.remove(key).catch(() => undefined);
      throw err;
    }
  });

  router.delete("/doctor/me/documents/:id", ...guard, async (req, res) => {
    const id = String(req.params.id);
    const doctor = await ownDoctor(req.user!.id);
    const notFound = new HttpError(404, "not_found", "Document not found");
    if (!isUuid(id)) throw notFound;
    const [row] = await db.select().from(doctorDocuments).where(eq(doctorDocuments.id, id));
    if (!row || row.doctorId !== doctor.id) throw notFound;
    await storage.remove(row.fileKey);
    await db.delete(doctorDocuments).where(eq(doctorDocuments.id, row.id));
    res.status(204).end();
  });

  router.post("/doctor/me/submit", ...guard, async (req, res) => {
    const doctor = await ownDoctor(req.user!.id);
    if (doctor.status !== "draft" && doctor.status !== "rejected") {
      throw new HttpError(409, "invalid_transition", `Cannot submit a ${doctor.status} profile`);
    }
    const current = await dto(doctor);
    if (current.missing.length > 0) {
      throw new HttpError(422, "incomplete_profile", "Profile is incomplete", current.missing);
    }
    const [updated] = await db
      .update(doctors)
      .set({ status: "pending", rejectionReason: null, submittedAt: deps.now() })
      .where(eq(doctors.id, doctor.id))
      .returning();
    res.json(await dto(updated));
  });

  return router;
}
