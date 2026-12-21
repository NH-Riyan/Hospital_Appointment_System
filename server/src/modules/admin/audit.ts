import { Router, type RequestHandler } from "express";
import { and, asc, desc, eq, gte, ilike, like, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { auditLogs } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { escapeLike } from "../../lib/like";
import { addDays, isDateString } from "../../lib/time";
import { parse } from "../../lib/validate";

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  action: z.preprocess(blankToUndefined, z.string().trim().min(1).max(100).optional()),
  q: z.preprocess(blankToUndefined, z.string().trim().min(1).max(100).optional()),
  from: z.preprocess(blankToUndefined, z.string().refine(isDateString, "from must be YYYY-MM-DD").optional()),
  to: z.preprocess(blankToUndefined, z.string().refine(isDateString, "to must be YYYY-MM-DD").optional()),
});

export function adminAuditRouter(deps: AppDeps, guard: RequestHandler[]): Router {
  const { db } = deps;
  const router = Router();

  router.get("/admin/audit-logs/actions", ...guard, async (_req, res) => {
    const rows = await db
      .selectDistinct({ action: auditLogs.action })
      .from(auditLogs)
      .orderBy(asc(auditLogs.action));
    res.json(rows.map((r) => r.action));
  });

  router.get("/admin/audit-logs", ...guard, async (req, res) => {
    const { page, limit, action, q, from, to } = parse(listQuery, req.query);
    if (from && to && from > to) {
      throw new HttpError(400, "invalid_range", "from must be on or before to");
    }

    const conditions = [];
    if (action) {
      if (action.endsWith(".")) {
        conditions.push(like(auditLogs.action, `${escapeLike(action)}%`));
      } else {
        conditions.push(eq(auditLogs.action, action));
      }
    }
    if (q) {
      const pat = `%${escapeLike(q)}%`;
      conditions.push(or(ilike(auditLogs.summary, pat), ilike(auditLogs.actorEmail, pat)));
    }
    if (from) {
      conditions.push(gte(auditLogs.createdAt, new Date(`${from}T00:00:00+06:00`)));
    }
    if (to) {
      conditions.push(lt(auditLogs.createdAt, new Date(`${addDays(to, 1)}T00:00:00+06:00`)));
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;
    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(auditLogs)
      .where(where);

    const rows = await db
      .select()
      .from(auditLogs)
      .where(where)
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(limit)
      .offset((page - 1) * limit);

    res.json({
      items: rows.map((r) => ({
        id: r.id,
        createdAt: r.createdAt.toISOString(),
        actor: {
          id: r.actorUserId,
          email: r.actorEmail,
          role: r.actorRole,
        },
        action: r.action,
        targetType: r.targetType,
        targetId: r.targetId ?? null,
        summary: r.summary,
        metadata: r.metadata ?? null,
        ip: r.ip ?? null,
        userAgent: r.userAgent ?? null,
      })),
      total,
      page,
      limit,
    });
  });

  return router;
}
