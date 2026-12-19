import { Router } from "express";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import { patients, users } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { dhakaToday, isDateString } from "../../lib/time";
import { parse } from "../../lib/validate";

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;

function toDto(p: typeof patients.$inferSelect) {
  return {
    id: p.id,
    patientCode: p.patientCode,
    fullName: p.fullName,
    dob: p.dob ?? null,
    gender: p.gender ?? null,
    bloodGroup: p.bloodGroup ?? null,
    phone: p.phone ?? null,
    emergencyContactName: p.emergencyContactName ?? null,
    emergencyContactPhone: p.emergencyContactPhone ?? null,
    medicalHistory: p.medicalHistory ?? null,
    allergies: p.allergies ?? null,
    address: p.address ?? null,
  };
}

export function patientsRouter(deps: AppDeps): Router {
  const { db } = deps;
  const router = Router();
  const guard = [authenticate(deps), requireRole("patient")];

  const updateSchema = z
    .object({
      fullName: z.string().trim().min(1).max(120),
      dob: z
        .string()
        .refine(isDateString, "dob must be a valid YYYY-MM-DD date")
        .refine((s) => s <= dhakaToday(deps.now()), "dob cannot be in the future")
        .nullable(),
      gender: z.enum(["male", "female", "other"]).nullable(),
      bloodGroup: z.enum(BLOOD_GROUPS).nullable(),
      phone: z.string().trim().max(20).nullable(),
      emergencyContactName: z.string().trim().max(120).nullable(),
      emergencyContactPhone: z.string().trim().max(20).nullable(),
      medicalHistory: z.string().trim().max(2000).nullable(),
      allergies: z.string().trim().max(2000).nullable(),
      address: z.string().trim().max(300).nullable(),
    })
    .partial()
    .strict();

  async function selfProfile(userId: string) {
    const [row] = await db
      .select()
      .from(patients)
      .where(and(eq(patients.accountUserId, userId), eq(patients.relation, "self")));
    if (!row) throw new HttpError(404, "not_found", "Patient profile not found");
    return row;
  }

  router.get("/patients/me", ...guard, async (req, res) => {
    res.json(toDto(await selfProfile(req.user!.id)));
  });

  router.put("/patients/me", ...guard, async (req, res) => {
    const body = parse(updateSchema, req.body);
    const current = await selfProfile(req.user!.id);
    const patch = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined));
    if (Object.keys(patch).length === 0) return void res.json(toDto(current));
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx.update(patients).set(patch).where(eq(patients.id, current.id)).returning();
      if (body.fullName !== undefined && body.fullName !== current.fullName) {
        await tx.update(users).set({ name: body.fullName }).where(eq(users.id, req.user!.id));
      }
      return row;
    });
    res.json(toDto(updated));
  });

  return router;
}
