import { Router } from "express";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import { departments } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { parse } from "../../lib/validate";
import { slugify } from "./slug";

export { slugify };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bodySchema = z.object({ name: z.string().trim().min(2).max(80) });
const dto = { id: departments.id, name: departments.name, slug: departments.slug };

export function departmentsRouter(deps: AppDeps): Router {
  const { db } = deps;
  const router = Router();
  const adminOnly = [authenticate(deps), requireRole("admin")];

  router.get("/departments", async (_req, res) => {
    res.json(await db.select(dto).from(departments).orderBy(asc(departments.name)));
  });

  router.post("/admin/departments", ...adminOnly, async (req, res) => {
    const { name } = parse(bodySchema, req.body);
    const slug = slugify(name);
    if (!slug) throw new HttpError(400, "validation_error", "Name must contain letters or digits");
    const [row] = await db.insert(departments).values({ name, slug }).returning(dto);
    res.status(201).json(row);
  });

  router.patch("/admin/departments/:id", ...adminOnly, async (req, res) => {
    const id = String(req.params.id);
    const { name } = parse(bodySchema, req.body);
    const slug = slugify(name);
    if (!slug) throw new HttpError(400, "validation_error", "Name must contain letters or digits");
    if (!UUID_RE.test(id)) throw new HttpError(404, "not_found", "Department not found");
    const [row] = await db.update(departments).set({ name, slug }).where(eq(departments.id, id)).returning(dto);
    if (!row) throw new HttpError(404, "not_found", "Department not found");
    res.json(row);
  });

  return router;
}
