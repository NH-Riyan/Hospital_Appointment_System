import { Router } from "express";
import { asc, eq } from "drizzle-orm";
import type { AppDeps } from "../../app";
import { doctorSchedules } from "../../db/schema";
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

  return router;
}
