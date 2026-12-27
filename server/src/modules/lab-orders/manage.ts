import { Router, type RequestHandler } from "express";
import { and, asc, eq, ilike, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { labTests } from "../../db/schema";
import { recordAudit } from "../../lib/audit";
import { HttpError } from "../../lib/errors";
import { escapeLike } from "../../lib/like";
import { parse } from "../../lib/validate";
import { CATEGORIES } from "../records/dto";

const name = z.string().trim().min(2).max(120);
const price = z.number().int().min(1).max(100000);
const category = z.enum(CATEGORIES);

const createSchema = z.object({ name, price, category }).strict();
const patchSchema = z
  .object({ name: name.optional(), category: category.optional(), isActive: z.boolean().optional(), price: price.optional() })
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), "At least one field is required");

const dto = {
  code: labTests.code,
  name: labTests.name,
  price: labTests.price,
  category: labTests.category,
  isActive: labTests.isActive,
  everOrdered: labTests.everOrdered,
};

const duplicate = () => new HttpError(409, "duplicate_test", "A lab test with this name already exists");
const notFound = () => new HttpError(404, "not_found", "Lab test not found");
const isUniqueViolation = (e: any) => (e?.code ?? e?.cause?.code) === "23505";

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug || "test";
}

/** Lab test catalog management for admin and staff. Price changes are admin-only. */
export function labTestAdminRouter(deps: AppDeps, guard: RequestHandler[]): Router {
  const { db } = deps;
  const router = Router();

  router.get("/admin/lab-tests", ...guard, async (_req, res) => {
    res.json(await db.select(dto).from(labTests).orderBy(asc(labTests.name)));
  });

  router.post("/admin/lab-tests", ...guard, async (req, res) => {
    const body = parse(createSchema, req.body);
    const [clash] = await db.select({ code: labTests.code }).from(labTests).where(ilike(labTests.name, escapeLike(body.name)));
    if (clash) throw duplicate();
    const base = slugify(body.name);
    const taken = new Set(
      (await db.select({ code: labTests.code }).from(labTests).where(ilike(labTests.code, `${escapeLike(base)}%`))).map((r) => r.code),
    );
    let code = base;
    for (let n = 2; taken.has(code); n++) code = `${base}-${n}`;
    let row;
    try {
      [row] = await db.insert(labTests).values({ code, ...body }).returning(dto);
    } catch (e) {
      if (isUniqueViolation(e)) throw duplicate();
      throw e;
    }
    await recordAudit(db, req, {
      action: "lab_test.create",
      targetType: "lab_test",
      targetId: row.code,
      summary: `Added lab test ${row.name} (${row.price} Taka)`,
      metadata: { name: row.name, price: row.price, category: row.category },
    });
    res.status(201).json(row);
  });

  router.patch("/admin/lab-tests/:code", ...guard, async (req, res) => {
    const code = String(req.params.code);
    const body = parse(patchSchema, req.body);
    const [before] = await db.select(dto).from(labTests).where(eq(labTests.code, code));
    if (!before) throw notFound();
    if (body.name !== undefined) {
      const [clash] = await db
        .select({ code: labTests.code })
        .from(labTests)
        .where(and(sql`lower(${labTests.name}) = lower(${body.name})`, sql`${labTests.code} <> ${code}`));
      if (clash) throw duplicate();
    }
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    const set: Partial<typeof labTests.$inferInsert> = {};
    for (const key of ["name", "category", "isActive", "price"] as const) {
      const to = body[key];
      if (to !== undefined && to !== before[key]) {
        changes[key] = { from: before[key], to };
        (set as Record<string, unknown>)[key] = to;
      }
    }
    let row = before;
    if (Object.keys(set).length > 0) {
      try {
        [row] = await db.update(labTests).set(set).where(eq(labTests.code, code)).returning(dto);
      } catch (e) {
        if (isUniqueViolation(e)) throw duplicate();
        throw e;
      }
      if (!row) throw notFound();
      const onlyToggle = Object.keys(body).length === 1 && body.isActive !== undefined;
      await recordAudit(db, req, {
        action: onlyToggle ? (body.isActive ? "lab_test.enable" : "lab_test.disable") : "lab_test.update",
        targetType: "lab_test",
        targetId: code,
        summary: onlyToggle
          ? `${body.isActive ? "Enabled" : "Disabled"} lab test ${row.name}`
          : `Updated lab test ${row.name} (${Object.keys(changes).join(", ")})`,
        metadata: onlyToggle ? null : { changes },
      });
    }
    res.json(row);
  });

  router.delete("/admin/lab-tests/:code", ...guard, async (req, res) => {
    const code = String(req.params.code);
    const [deleted] = await db
      .delete(labTests)
      .where(and(eq(labTests.code, code), eq(labTests.everOrdered, false)))
      .returning({ code: labTests.code, name: labTests.name });
    if (!deleted) {
      const [existing] = await db.select({ code: labTests.code }).from(labTests).where(eq(labTests.code, code));
      if (!existing) throw notFound();
      throw new HttpError(409, "test_in_use", "This test has been ordered before; disable it instead of deleting");
    }
    await recordAudit(db, req, {
      action: "lab_test.delete",
      targetType: "lab_test",
      targetId: deleted.code,
      summary: `Deleted lab test ${deleted.name}`,
    });
    res.status(204).end();
  });

  return router;
}
