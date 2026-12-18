import { Router } from "express";
import { and, desc, eq, inArray, notExists, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import { appointmentRecords, appointments, medicalRecords, patients } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { dhakaToday, isDateString } from "../../lib/time";
import { uploadSingle } from "../../lib/upload";
import { parse } from "../../lib/validate";
import { canReadRecord } from "./access";
import { CATEGORIES, selectRecordDtos, toRecordDto } from "./dto";

const URL_TTL_SECONDS = 300;

const blankToUndefined = (v: unknown) => (v === "" ? undefined : v);

const mineQuerySchema = z.object({
  category: z.enum(CATEGORIES).optional(),
  patientId: z.string().uuid().optional(),
});

export function recordsRouter(deps: AppDeps): Router {
  const { db, storage } = deps;
  const router = Router();
  const patientOnly = [authenticate(deps), requireRole("patient")];
  const anyReader = [authenticate(deps), requireRole("patient", "doctor", "admin", "staff")];

  const uploadSchema = z.object({
    category: z.enum(CATEGORIES),
    title: z.string().trim().min(1).max(120),
    testDate: z.preprocess(
      blankToUndefined,
      z
        .string()
        .refine(isDateString, "testDate must be YYYY-MM-DD")
        .refine((d) => d <= dhakaToday(deps.now()), "testDate cannot be in the future")
        .optional(),
    ),
    facility: z.preprocess(blankToUndefined, z.string().trim().max(120).optional()),
    patientId: z.preprocess(blankToUndefined, z.string().uuid().optional()),
  });

  const select = () => selectRecordDtos(db);

  async function ownedPatientIds(userId: string): Promise<string[]> {
    const rows = await db.select({ id: patients.id }).from(patients).where(eq(patients.accountUserId, userId));
    return rows.map((r) => r.id);
  }

  router.post("/records", ...patientOnly, uploadSingle("file"), async (req, res) => {
    const user = req.user!;
    const body = parse(uploadSchema, req.body ?? {});
    const owned = await ownedPatientIds(user.id);
    let patientId = body.patientId;
    if (patientId === undefined) {
      const [self] = await db
        .select({ id: patients.id })
        .from(patients)
        .where(and(eq(patients.accountUserId, user.id), eq(patients.relation, "self")));
      if (!self) throw new HttpError(404, "not_found", "Patient profile not found");
      patientId = self.id;
    } else if (!owned.includes(patientId)) {
      throw new HttpError(403, "forbidden", "That patient profile is not yours");
    }

    const file = req.file!;
    const { key } = await storage.put(
      { buffer: file.buffer, mimeType: file.mimetype, originalName: file.originalname },
      `records/${patientId}`,
    );
    let id: string;
    try {
      const [row] = await db
        .insert(medicalRecords)
        .values({
          patientId,
          category: body.category,
          title: body.title,
          testDate: body.testDate ?? null,
          facility: body.facility || null,
          fileKey: key,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          source: "patient",
          uploadedByUserId: user.id,
        })
        .returning({ id: medicalRecords.id });
      id = row.id;
    } catch (err) {
      await storage.remove(key).catch((e: unknown) => console.error("records: failed to remove orphaned file", key, e));
      throw err;
    }
    const [dto] = await select().where(eq(medicalRecords.id, id));
    res.status(201).json(toRecordDto(dto));
  });

  router.get("/records/mine", ...patientOnly, async (req, res) => {
    const q = parse(mineQuerySchema, req.query);
    const owned = await ownedPatientIds(req.user!.id);
    if (q.patientId && !owned.includes(q.patientId)) throw new HttpError(403, "forbidden", "That patient profile is not yours");
    if (owned.length === 0) return void res.json([]);
    const rows = await select()
      .where(
        and(
          q.patientId ? eq(medicalRecords.patientId, q.patientId) : inArray(medicalRecords.patientId, owned),
          q.category ? eq(medicalRecords.category, q.category) : undefined,
        ),
      )
      .orderBy(desc(medicalRecords.createdAt), desc(medicalRecords.id));
    res.json(rows.map(toRecordDto));
  });

  router.get("/records/:id/url", ...anyReader, async (req, res) => {
    const id = String(req.params.id);
    const notFound = new HttpError(404, "not_found", "Record not found");
    if (!isUuid(id)) throw notFound;
    const [row] = await db.select({ fileKey: medicalRecords.fileKey }).from(medicalRecords).where(eq(medicalRecords.id, id));
    if (!row) throw notFound;
    if (!(await canReadRecord(db, req.user!, id))) throw new HttpError(403, "forbidden", "You cannot read this record");
    res.json({ url: storage.signedUrl(row.fileKey, URL_TTL_SECONDS), expiresIn: URL_TTL_SECONDS });
  });

  router.delete("/records/:id", ...patientOnly, async (req, res) => {
    const id = String(req.params.id);
    const notFound = new HttpError(404, "not_found", "Record not found");
    if (!isUuid(id)) throw notFound;
    const [row] = await db.select().from(medicalRecords).where(eq(medicalRecords.id, id));
    if (!row) throw notFound;
    const [owner] = await db
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, row.patientId), eq(patients.accountUserId, req.user!.id)));
    if (!owner) throw new HttpError(403, "forbidden", "Not your record");
    if (row.source !== "patient") throw new HttpError(403, "forbidden", "Hospital records cannot be deleted");

    // Atomic: delete only if no non-cancelled appointment references it.
    const deleted = await db
      .delete(medicalRecords)
      .where(
        and(
          eq(medicalRecords.id, id),
          notExists(
            db
              .select({ one: sql`1` })
              .from(appointmentRecords)
              .innerJoin(appointments, eq(appointments.id, appointmentRecords.appointmentId))
              .where(and(eq(appointmentRecords.recordId, id), sql`${appointments.status} <> 'cancelled'`)),
          ),
        ),
      )
      .returning({ id: medicalRecords.id });
    if (deleted.length === 0) throw new HttpError(409, "record_in_use", "Record is attached to an appointment");
    await storage.remove(row.fileKey).catch((e: unknown) => console.error("records: failed to remove file", row.fileKey, e));
    res.status(204).end();
  });

  return router;
}
