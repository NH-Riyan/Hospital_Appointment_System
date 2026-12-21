import { Router } from "express";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { doctorReviews, doctorSchedules } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { bookingWindow, dhakaToday } from "../../lib/time";
import { promoteDueScheduleChanges } from "./schedules";
import { parse } from "../../lib/validate";
import { scheduleDto, upcomingSchedule } from "../doctor-self/profile";
import { getAvailability } from "./availability";
import { loadApprovedDoctor, searchDoctors, searchQuerySchema } from "./search";

export function doctorsRouter(deps: AppDeps): Router {
  const { db } = deps;
  const router = Router();

  router.get("/doctors", async (req, res) => {
    const now = deps.now();
    const query = parse(searchQuerySchema(bookingWindow(now)), req.query);
    res.json(await searchDoctors(db, query, now));
  });

  router.get("/doctors/:id", async (req, res) => {
    const notFound = () => new HttpError(404, "doctor_not_found", "Doctor not found");
    const id = req.params.id;
    if (!isUuid(id)) throw notFound();
    const doctor = await loadApprovedDoctor(db, id);
    if (!doctor) throw notFound();
    await promoteDueScheduleChanges(db, dhakaToday(deps.now()), id);
    const schedules = await db
      .select()
      .from(doctorSchedules)
      .where(eq(doctorSchedules.doctorId, id))
      .orderBy(asc(doctorSchedules.weekday));
    res.json({
      ...doctor,
      schedules: schedules.map(scheduleDto),
      upcomingSchedule: await upcomingSchedule(db, id),
      availability: await getAvailability(db, id, deps.now()),
    });
  });

  // Visible reviews of an approved doctor, newest first. Anonymous: no patient details.
  const reviewsQuery = z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
  });
  router.get("/doctors/:id/reviews", async (req, res) => {
    const id = req.params.id;
    if (!isUuid(id) || !(await loadApprovedDoctor(db, id))) {
      throw new HttpError(404, "doctor_not_found", "Doctor not found");
    }
    const { page, pageSize } = parse(reviewsQuery, req.query);
    const visible = and(eq(doctorReviews.doctorId, id), isNull(doctorReviews.removedAt));
    const rows = await db
      .select({ rating: doctorReviews.rating, comment: doctorReviews.comment, createdAt: doctorReviews.createdAt })
      .from(doctorReviews)
      .where(visible)
      .orderBy(desc(doctorReviews.createdAt), desc(doctorReviews.appointmentId))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(doctorReviews).where(visible);
    res.json({
      items: rows.map((r) => ({ rating: r.rating, comment: r.comment, createdAt: r.createdAt.toISOString() })),
      total,
      page,
      pageSize,
    });
  });

  return router;
}
