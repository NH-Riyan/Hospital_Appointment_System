import { inArray } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../../db/client";
import { doctorReviews } from "../../db/schema";

/** A patient can rate a completed visit for this many days after its date. */
export const REVIEW_WINDOW_DAYS = 60;
export const MAX_REVIEW_COMMENT = 500;

export const reviewBodySchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    comment: z
      .string()
      .trim()
      .max(MAX_REVIEW_COMMENT)
      .nullish()
      .transform((v) => (v ? v : null)),
  })
  .strict();

export type ReviewDto = {
  rating: number;
  comment: string | null;
  /** Removed by an admin: hidden from the doctor's page and no longer editable. */
  removed: boolean;
  createdAt: string;
  updatedAt: string;
};

export function toReviewDto(r: typeof doctorReviews.$inferSelect): ReviewDto {
  return {
    rating: r.rating,
    comment: r.comment,
    removed: r.removedAt !== null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export async function loadReviews(db: Db, appointmentIds: string[]): Promise<Map<string, ReviewDto>> {
  const out = new Map<string, ReviewDto>();
  if (appointmentIds.length === 0) return out;
  const rows = await db.select().from(doctorReviews).where(inArray(doctorReviews.appointmentId, appointmentIds));
  for (const r of rows) out.set(r.appointmentId, toReviewDto(r));
  return out;
}
