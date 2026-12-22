import { Router, type RequestHandler } from "express";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { AccountExistsError } from "../../auth/verify";
import { users } from "../../db/schema";
import { recordAudit } from "../../lib/audit";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { parse } from "../../lib/validate";

const createSchema = z
  .object({ name: z.string().trim().min(1).max(120), email: z.string().trim().toLowerCase().email().max(200) })
  .strict();
const patchSchema = z.object({ isActive: z.boolean() }).strict();
const dto = { id: users.id, name: users.name, email: users.email, isActive: users.isActive, createdAt: users.createdAt };

/**
 * Hospital staff accounts: made by the admin (no self sign-up). Staff only work on lab orders and
 * test reports. The admin's browser then sends Firebase's "set your password" email, so nobody
 * but the staff member ever knows the password.
 */
export function adminStaffRouter(deps: AppDeps, guard: RequestHandler[]): Router {
  const { db } = deps;
  const router = Router();

  router.get("/admin/staff", ...guard, async (_req, res) => {
    res.json(await db.select(dto).from(users).where(eq(users.role, "staff")).orderBy(asc(users.name)));
  });

  router.post("/admin/staff", ...guard, async (req, res) => {
    const { name, email } = parse(createSchema, req.body);
    if (!deps.accounts) throw new HttpError(503, "accounts_unavailable", "Staff accounts cannot be created on this server");
    const inUse = () => new HttpError(409, "email_in_use", "This email already has an account");
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (existing) throw inUse();
    let uid: string;
    try {
      ({ uid } = await deps.accounts.createUser({ email, name }));
    } catch (err) {
      if (err instanceof AccountExistsError) throw inUse();
      throw err;
    }
    let row;
    try {
      [row] = await db.insert(users).values({ firebaseUid: uid, email, name, role: "staff" }).returning(dto);
    } catch (e: any) {
      if ((e?.code ?? e?.cause?.code) === "23505") throw inUse();
      throw e;
    }
    await recordAudit(db, req, {
      action: "staff.create",
      targetType: "user",
      targetId: row.id,
      summary: `Added staff ${name} (${email})`,
      metadata: { email },
    });
    res.status(201).json(row);
  });

  router.patch("/admin/staff/:id", ...guard, async (req, res) => {
    const id = String(req.params.id);
    const { isActive } = parse(patchSchema, req.body);
    if (!isUuid(id)) throw new HttpError(404, "not_found", "Staff not found");
    const [row] = await db
      .update(users)
      .set({ isActive })
      .where(and(eq(users.id, id), eq(users.role, "staff")))
      .returning({ ...dto, firebaseUid: users.firebaseUid });
    if (!row) throw new HttpError(404, "not_found", "Staff not found");
    // The database flag already blocks every request; this also stops Firebase sign-in.
    try {
      await deps.accounts?.setDisabled(row.firebaseUid, !isActive);
    } catch (err) {
      console.error(`staff: could not update the sign-in account: ${err instanceof Error ? err.message : "failed"}`);
    }
    await recordAudit(db, req, {
      action: isActive ? "staff.enable" : "staff.disable",
      targetType: "user",
      targetId: row.id,
      summary: `${isActive ? "Enabled" : "Disabled"} staff ${row.name} (${row.email})`,
    });
    const { firebaseUid: _uid, ...out } = row;
    res.json(out);
  });

  return router;
}
