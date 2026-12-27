import { Router } from "express";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireUser } from "../../auth/middleware";
import { siteReviews, users } from "../../db/schema";
import { recordAudit } from "../../lib/audit";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { parse } from "../../lib/validate";

const createSchema = z
  .object({ rating: z.number().int().min(1).max(5), text: z.string().trim().min(5).max(1000) })
  .strict();

export function siteReviewsRouter(deps: AppDeps): Router {
  const { db } = deps;
  const router = Router();
  const guard = [authenticate(deps), requireUser];

  const select = () =>
    db
      .select({
        id: siteReviews.id,
        rating: siteReviews.rating,
        text: siteReviews.text,
        userName: users.name,
        userPhotoUrl: users.photoUrl,
        createdAt: siteReviews.createdAt,
      })
      .from(siteReviews)
      .innerJoin(users, eq(users.id, siteReviews.userId));
  const dto = (r: Awaited<ReturnType<typeof select>>[number]) => ({ ...r, createdAt: r.createdAt.toISOString() });

  router.get("/site-reviews", async (_req, res) => {
    const rows = await select().orderBy(desc(siteReviews.createdAt), desc(siteReviews.id)).limit(50);
    res.json(rows.map(dto));
  });

  // The caller's own reviews (same DTO), so the UI can offer "delete" without exposing user ids publicly.
  router.get("/site-reviews/mine", ...guard, async (req, res) => {
    const rows = await select()
      .where(eq(siteReviews.userId, req.user!.id))
      .orderBy(desc(siteReviews.createdAt), desc(siteReviews.id));
    res.json(rows.map(dto));
  });

  router.post("/site-reviews", ...guard, async (req, res) => {
    const body = parse(createSchema, req.body ?? {});
    const [ins] = await db
      .insert(siteReviews)
      .values({ userId: req.user!.id, rating: body.rating, text: body.text })
      .returning({ id: siteReviews.id });
    const [row] = await select().where(eq(siteReviews.id, ins.id));
    res.status(201).json(dto(row));
  });

  router.delete("/site-reviews/:id", ...guard, async (req, res) => {
    const notFound = new HttpError(404, "not_found", "Review not found");
    const id = String(req.params.id);
    if (!isUuid(id)) throw notFound;
    const [review] = await db
      .select({ userId: siteReviews.userId, rating: siteReviews.rating, text: siteReviews.text, authorName: users.name })
      .from(siteReviews)
      .innerJoin(users, eq(users.id, siteReviews.userId))
      .where(eq(siteReviews.id, id));
    if (!review) throw notFound;
    const own = review.userId === req.user!.id;
    if (!own && req.user!.role !== "admin") {
      throw new HttpError(403, "forbidden", "Not allowed");
    }
    await db.delete(siteReviews).where(eq(siteReviews.id, id));
    if (!own) {
      await recordAudit(db, req, {
        action: "site_review.delete",
        targetType: "site_review",
        targetId: id,
        summary: `Deleted a ${review.rating}-star site review by ${review.authorName}`,
        metadata: { rating: review.rating, text: review.text.slice(0, 200) },
      });
    }
    res.status(204).end();
  });

  return router;
}
