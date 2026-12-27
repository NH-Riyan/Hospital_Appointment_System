import { Router, type Request, type RequestHandler } from "express";
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { AccountExistsError } from "../../auth/verify";
import { doctorAssistants, doctors, users } from "../../db/schema";
import { recordAudit } from "../../lib/audit";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { parse } from "../../lib/validate";
import { MAX_ASSISTANTS, MAX_DOCTORS_PER_ASSISTANT } from "../assistants/service";

/** The accounts the admin makes: lab staff ("staff"), a doctor's assistant, or another admin. */
const STAFF_ROLES = ["staff", "assistant", "admin"] as const;
type StaffRole = (typeof STAFF_ROLES)[number];
const ROLE_LABEL: Record<StaffRole, string> = { staff: "lab staff", assistant: "assistant", admin: "admin" };

/** How recently the admin must have entered their password to add or disable an admin. */
const REAUTH_WINDOW_SECONDS = 5 * 60;

const createSchema = z
  .object({
    type: z.enum(STAFF_ROLES).default("staff"),
    name: z.string().trim().min(1).max(120),
    email: z.string().trim().toLowerCase().email().max(200),
    doctorIds: z
      .array(z.string().trim())
      .max(MAX_DOCTORS_PER_ASSISTANT)
      .refine((ids) => new Set(ids).size === ids.length, "Each doctor can be chosen once")
      .optional(),
  })
  .strict()
  .refine((v) => v.type !== "assistant" || (v.doctorIds?.length ?? 0) > 0, {
    message: `Choose 1 to ${MAX_DOCTORS_PER_ASSISTANT} doctors for this assistant`,
    path: ["doctorIds"],
  });
const patchSchema = z.object({ isActive: z.boolean() }).strict();
const dto = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.role,
  isActive: users.isActive,
  createdAt: users.createdAt,
};

type DoctorRef = { id: string; name: string };

/** Throws unless the admin entered their password within the last few minutes. */
function requireRecentSignIn(req: Request, now: Date) {
  const authTime = req.firebase?.authTime;
  const age = authTime === undefined ? Infinity : now.getTime() / 1000 - authTime;
  if (!(age <= REAUTH_WINDOW_SECONDS)) {
    throw new HttpError(403, "reauth_required", "Confirm your password, then try again");
  }
}

/**
 * Accounts the admin makes (no self sign-up): lab staff work on lab orders and reports, an
 * assistant works on one doctor's appointment list, and an admin runs the hospital. The admin's
 * browser then sends Firebase's "set your password" email, so nobody but the person ever knows
 * the password. Adding or disabling an admin needs a fresh password check.
 */
export function adminStaffRouter(deps: AppDeps, guard: RequestHandler[]): Router {
  const { db } = deps;
  const router = Router();
  const now = () => deps.now();

  async function doctorsByAssistantEmail(emails: string[]): Promise<Map<string, DoctorRef[]>> {
    const map = new Map<string, DoctorRef[]>();
    if (emails.length === 0) return map;
    const rows = await db
      .select({ email: doctorAssistants.email, id: doctors.id, name: users.name })
      .from(doctorAssistants)
      .innerJoin(doctors, eq(doctors.id, doctorAssistants.doctorId))
      .innerJoin(users, eq(users.id, doctors.userId))
      .where(inArray(doctorAssistants.email, emails))
      .orderBy(asc(users.name));
    for (const r of rows) map.set(r.email, [...(map.get(r.email) ?? []), { id: r.id, name: r.name }]);
    return map;
  }

  router.get("/admin/staff", ...guard, async (_req, res) => {
    const rows = await db
      .select(dto)
      .from(users)
      .where(inArray(users.role, [...STAFF_ROLES]))
      .orderBy(asc(users.name));
    const assistants = await doctorsByAssistantEmail(rows.filter((r) => r.role === "assistant").map((r) => r.email));
    res.json(rows.map((r) => (r.role === "assistant" ? { ...r, doctors: assistants.get(r.email) ?? [] } : r)));
  });

  router.post("/admin/staff", ...guard, async (req, res) => {
    const { type, name, email, doctorIds } = parse(createSchema, req.body);
    if (type === "admin") requireRecentSignIn(req, now());
    if (!deps.accounts) throw new HttpError(503, "accounts_unavailable", "Staff accounts cannot be created on this server");
    const inUse = () => new HttpError(409, "email_in_use", "This email already has an account");
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (existing) throw inUse();

    // An assistant needs 1-3 approved doctors, each with room for one more, checked before any account exists.
    const chosen: DoctorRef[] = [];
    if (type === "assistant") {
      const ids = doctorIds ?? [];
      const notFound = () => new HttpError(404, "doctor_not_found", "Doctor not found");
      if (ids.some((id) => !isUuid(id))) throw notFound();
      const found = await db
        .select({ id: doctors.id, name: users.name })
        .from(doctors)
        .innerJoin(users, eq(users.id, doctors.userId))
        .where(and(inArray(doctors.id, ids), eq(doctors.status, "approved")))
        .orderBy(asc(users.name));
      if (found.length !== ids.length) throw notFound();
      for (const doctor of found) {
        const [{ n }] = await db.select({ n: count() }).from(doctorAssistants).where(eq(doctorAssistants.doctorId, doctor.id));
        if (Number(n) >= MAX_ASSISTANTS) {
          throw new HttpError(409, "assistant_limit", `${doctor.name} already has ${MAX_ASSISTANTS} assistants`);
        }
      }
      chosen.push(...found);
    }

    let uid: string;
    try {
      ({ uid } = await deps.accounts.createUser({ email, name }));
    } catch (err) {
      if (err instanceof AccountExistsError) throw inUse();
      throw err;
    }
    let row;
    try {
      row = await db.transaction(async (tx) => {
        const [created] = await tx.insert(users).values({ firebaseUid: uid, email, name, role: type }).returning(dto);
        if (chosen.length > 0) {
          await tx
            .insert(doctorAssistants)
            .values(chosen.map((d) => ({ doctorId: d.id, email, name })))
            .onConflictDoNothing({ target: [doctorAssistants.doctorId, doctorAssistants.email] });
        }
        return created;
      });
    } catch (e: any) {
      if ((e?.code ?? e?.cause?.code) === "23505") throw inUse();
      throw e;
    }
    await recordAudit(db, req, {
      action: "staff.create",
      targetType: "user",
      targetId: row.id,
      summary: `Added ${ROLE_LABEL[type]} ${name} (${email})${chosen.length ? ` for ${chosen.map((d) => d.name).join(", ")}` : ""}`,
      metadata: { email, role: type, ...(chosen.length ? { doctorIds: chosen.map((d) => d.id) } : {}) },
    });
    res.status(201).json(type === "assistant" ? { ...row, doctors: chosen } : row);
  });

  router.patch("/admin/staff/:id", ...guard, async (req, res) => {
    const id = String(req.params.id);
    const { isActive } = parse(patchSchema, req.body);
    const notFound = () => new HttpError(404, "not_found", "Staff not found");
    if (!isUuid(id)) throw notFound();
    if (id === req.user!.id) throw new HttpError(400, "cannot_change_self", "You cannot change your own account here");
    const [target] = await db
      .select({ role: users.role })
      .from(users)
      .where(and(eq(users.id, id), inArray(users.role, [...STAFF_ROLES])));
    if (!target) throw notFound();
    if (target.role === "admin") requireRecentSignIn(req, now());

    const [row] = await db
      .update(users)
      .set({ isActive })
      .where(and(eq(users.id, id), inArray(users.role, [...STAFF_ROLES])))
      .returning({ ...dto, firebaseUid: users.firebaseUid });
    if (!row) throw notFound();
    // The database flag already blocks every request; this also stops Firebase sign-in.
    try {
      await deps.accounts?.setDisabled(row.firebaseUid, !isActive);
    } catch (err) {
      console.error(`staff: could not update the sign-in account: ${err instanceof Error ? err.message : "failed"}`);
    }
    const label = ROLE_LABEL[row.role as StaffRole];
    await recordAudit(db, req, {
      action: isActive ? "staff.enable" : "staff.disable",
      targetType: "user",
      targetId: row.id,
      summary: `${isActive ? "Enabled" : "Disabled"} ${label} ${row.name} (${row.email})`,
    });
    const { firebaseUid: _uid, ...out } = row;
    res.json(out);
  });

  return router;
}
