import { Router } from "express";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import { appointments, labOrders, medicalRecords, patients, relationEnum, users } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { nullableBdPhone } from "../../lib/phone";
import { dhakaToday, isDateString } from "../../lib/time";
import { parse } from "../../lib/validate";

// https only: it is rendered as <img src>.
const photoUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .url()
  .refine((u) => u.startsWith("https://"), "photoUrl must be an https URL");

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
/** Family members one account can hold, besides the account holder. */
export const FAMILY_LIMIT = 10;
const FAMILY_RELATIONS = ["father", "mother", "child", "spouse", "sibling", "other"] as const satisfies readonly (typeof relationEnum.enumValues)[number][];

function toDto(p: typeof patients.$inferSelect) {
  return {
    id: p.id,
    patientCode: p.patientCode,
    relation: p.relation,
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
    // Members only; the account holder's photo is the account photo (users.photo_url).
    ...(p.relation === "self" ? {} : { photoUrl: p.photoUrl ?? null }),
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
      phone: nullableBdPhone,
      emergencyContactName: z.string().trim().max(120).nullable(),
      emergencyContactPhone: nullableBdPhone,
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

  const memberSchema = updateSchema
    .extend({ relation: z.enum(FAMILY_RELATIONS), photoUrl: photoUrlSchema.nullable() })
    .partial();
  const createMemberSchema = memberSchema.required({ fullName: true, relation: true });

  /** A family member of this account (never the account holder's own profile). */
  async function ownMember(userId: string, id: string) {
    const notFound = new HttpError(404, "not_found", "Family member not found");
    if (!isUuid(id)) throw notFound;
    const [row] = await db
      .select()
      .from(patients)
      .where(and(eq(patients.id, id), eq(patients.accountUserId, userId), ne(patients.relation, "self")));
    if (!row) throw notFound;
    return row;
  }

  // The account holder first, then family members in the order they were added.
  router.get("/patients/family", ...guard, async (req, res) => {
    const rows = await db
      .select()
      .from(patients)
      .where(eq(patients.accountUserId, req.user!.id))
      .orderBy(sql`${patients.relation} = 'self' desc`, asc(patients.createdAt));
    const [account] = await db.select({ photoUrl: users.photoUrl }).from(users).where(eq(users.id, req.user!.id));
    // The account holder's photo is the account photo.
    res.json(rows.map((r) => (r.relation === "self" ? { ...toDto(r), photoUrl: account?.photoUrl ?? null } : toDto(r))));
  });

  router.post("/patients/family", ...guard, async (req, res) => {
    const body = parse(createMemberSchema, req.body ?? {});
    const created = await db.transaction(async (tx) => {
      // Locks the account row so two adds at once cannot pass the limit together.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, req.user!.id)).for("update");
      const [{ n }] = await tx
        .select({ n: sql<number>`count(*)`.mapWith(Number) })
        .from(patients)
        .where(and(eq(patients.accountUserId, req.user!.id), ne(patients.relation, "self")));
      if (n >= FAMILY_LIMIT) {
        throw new HttpError(409, "family_limit", `An account can hold up to ${FAMILY_LIMIT} family members`);
      }
      const [row] = await tx
        .insert(patients)
        .values({ ...body, accountUserId: req.user!.id })
        .returning();
      return row;
    });
    res.status(201).json(toDto(created));
  });

  router.put("/patients/family/:id", ...guard, async (req, res) => {
    const current = await ownMember(req.user!.id, String(req.params.id));
    const body = parse(memberSchema, req.body ?? {});
    const patch = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined));
    if (Object.keys(patch).length === 0) return void res.json(toDto(current));
    const [row] = await db.update(patients).set(patch).where(eq(patients.id, current.id)).returning();
    res.json(toDto(row));
  });

  // Only a member with no visits, records or lab orders can be removed, so no history is lost.
  router.delete("/patients/family/:id", ...guard, async (req, res) => {
    const member = await ownMember(req.user!.id, String(req.params.id));
    const used = async (table: typeof appointments | typeof medicalRecords | typeof labOrders) =>
      (await db.select({ id: table.id }).from(table).where(eq(table.patientId, member.id)).limit(1)).length > 0;
    if ((await used(appointments)) || (await used(medicalRecords)) || (await used(labOrders))) {
      throw new HttpError(409, "member_has_history", "This family member has visits, records or lab orders and cannot be removed");
    }
    await db.delete(patients).where(eq(patients.id, member.id));
    res.status(204).end();
  });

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
