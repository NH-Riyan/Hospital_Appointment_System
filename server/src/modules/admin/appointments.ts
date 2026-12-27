import { Router, type RequestHandler } from "express";
import { and, asc, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { appointments, doctors, patients, users } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { escapeLike } from "../../lib/like";
import { addDays, dhakaToday, isDateString } from "../../lib/time";
import { parse } from "../../lib/validate";

const MAX_RANGE_DAYS = 92;
const APPT_STATUSES = ["booked", "checked_in", "in_progress", "completed", "cancelled", "no_show"] as const;
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const rangeFields = {
  from: z.preprocess(blankToUndefined, z.string().refine(isDateString, "from must be YYYY-MM-DD").optional()),
  to: z.preprocess(blankToUndefined, z.string().refine(isDateString, "to must be YYYY-MM-DD").optional()),
};

const overviewQuery = z.object(rangeFields);

const historyQuery = z.object({
  ...rangeFields,
  status: z.preprocess(blankToUndefined, z.enum(APPT_STATUSES).optional()),
  doctorId: z.preprocess(blankToUndefined, z.string().uuid().optional()),
  q: z.preprocess(blankToUndefined, z.string().trim().min(1).max(100).optional()),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  order: z.enum(["booked", "visit"]).default("booked"),
});

const byDoctorQuery = z.object({
  ...rangeFields,
  q: z.preprocess(blankToUndefined, z.string().trim().min(1).max(100).optional()),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(5),
});

function inclusiveDayCount(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000) + 1;
}

function resolveRange(rawFrom: string | undefined, rawTo: string | undefined, now: Date) {
  const today = dhakaToday(now);
  const from = rawFrom ?? today;
  const to = rawTo ?? today;
  const spanDays = inclusiveDayCount(from, to);
  if (from > to || spanDays > MAX_RANGE_DAYS) {
    throw new HttpError(400, "invalid_range", `Date range must be between 1 and ${MAX_RANGE_DAYS} days`);
  }
  return { from, to, spanDays };
}

export function adminAppointmentsRouter(deps: AppDeps, guard: RequestHandler[]): Router {
  const { db } = deps;
  const router = Router();

  router.get("/admin/appointments/overview", ...guard, async (req, res) => {
    const q = parse(overviewQuery, req.query);
    const { from, to, spanDays } = resolveRange(q.from, q.to, deps.now());
    const dateFilter = and(gte(appointments.date, from), lte(appointments.date, to));

    const [totals] = await db
      .select({
        total: sql<number>`count(*)::int`,
        booked: sql<number>`(count(*) filter (where ${appointments.status} in ('booked', 'checked_in', 'in_progress')))::int`,
        completed: sql<number>`(count(*) filter (where ${appointments.status} = 'completed'))::int`,
        cancelled: sql<number>`(count(*) filter (where ${appointments.status} = 'cancelled'))::int`,
        noShow: sql<number>`(count(*) filter (where ${appointments.status} = 'no_show'))::int`,
      })
      .from(appointments)
      .where(dateFilter);

    const dayRows = await db
      .select({
        date: appointments.date,
        total: sql<number>`count(*)::int`,
        cancelled: sql<number>`(count(*) filter (where ${appointments.status} = 'cancelled'))::int`,
      })
      .from(appointments)
      .where(dateFilter)
      .groupBy(appointments.date)
      .orderBy(asc(appointments.date));

    const dayMap = new Map(dayRows.map((r) => [r.date, r]));
    const byDay = Array.from({ length: spanDays }, (_, i) => {
      const date = addDays(from, i);
      const hit = dayMap.get(date);
      return { date, total: hit?.total ?? 0, cancelled: hit?.cancelled ?? 0 };
    });

    res.json({
      range: { from, to },
      totals,
      byDay,
    });
  });

  router.get("/admin/appointments/by-doctor", ...guard, async (req, res) => {
    const query = parse(byDoctorQuery, req.query);
    const { from, to } = resolveRange(query.from, query.to, deps.now());
    const dateFilter = and(gte(appointments.date, from), lte(appointments.date, to));
    const conditions = [dateFilter];
    if (query.q) {
      const pat = `%${escapeLike(query.q)}%`;
      conditions.push(or(ilike(users.name, pat), ilike(users.email, pat)));
    }
    const where = and(...conditions);

    const [{ total }] = await db
      .select({ total: sql<number>`count(distinct ${doctors.id})::int` })
      .from(appointments)
      .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
      .innerJoin(users, eq(users.id, doctors.userId))
      .where(where);

    const [{ rangeTotal }] = await db
      .select({ rangeTotal: sql<number>`count(*)::int` })
      .from(appointments)
      .where(dateFilter);

    const rows = await db
      .select({
        doctorId: doctors.id,
        name: users.name,
        email: users.email,
        specialty: doctors.specialty,
        photoUrl: users.photoUrl,
        total: sql<number>`count(*)::int`,
        booked: sql<number>`(count(*) filter (where ${appointments.status} in ('booked', 'checked_in', 'in_progress')))::int`,
        completed: sql<number>`(count(*) filter (where ${appointments.status} = 'completed'))::int`,
        cancelled: sql<number>`(count(*) filter (where ${appointments.status} = 'cancelled'))::int`,
        noShow: sql<number>`(count(*) filter (where ${appointments.status} = 'no_show'))::int`,
      })
      .from(appointments)
      .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
      .innerJoin(users, eq(users.id, doctors.userId))
      .where(where)
      .groupBy(doctors.id, users.name, users.email, doctors.specialty, users.photoUrl)
      .orderBy(desc(sql`count(*)`), asc(users.name), asc(doctors.id))
      .limit(query.limit)
      .offset((query.page - 1) * query.limit);

    res.json({
      items: rows.map((d) => ({ ...d, specialty: d.specialty ?? null, photoUrl: d.photoUrl ?? null })),
      total,
      page: query.page,
      limit: query.limit,
      rangeTotal,
    });
  });

  router.get("/admin/appointments/history", ...guard, async (req, res) => {
    const query = parse(historyQuery, req.query);
    const { from, to } = resolveRange(query.from, query.to, deps.now());

    const conditions = [gte(appointments.date, from), lte(appointments.date, to)];
    if (query.status) conditions.push(eq(appointments.status, query.status));
    if (query.doctorId) conditions.push(eq(appointments.doctorId, query.doctorId));
    if (query.q) {
      const pat = `%${escapeLike(query.q)}%`;
      conditions.push(or(ilike(patients.fullName, pat), ilike(patients.patientCode, pat))!);
    }
    const where = and(...conditions);

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(appointments)
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .where(where);

    const docUser = alias(users, "doc_user");
    const bookedByUser = alias(users, "booked_by_user");
    const cancelledByUser = alias(users, "cancelled_by_user");

    const rows = await db
      .select({
        id: appointments.id,
        date: appointments.date,
        serialNo: appointments.serialNo,
        type: appointments.type,
        cancelReason: appointments.cancelReason,
        status: appointments.status,
        createdAt: appointments.createdAt,
        cancelledAt: appointments.cancelledAt,
        completedAt: appointments.completedAt,
        patientId: patients.id,
        patientName: patients.fullName,
        patientCode: patients.patientCode,
        doctorId: doctors.id,
        doctorName: docUser.name,
        doctorSpecialty: doctors.specialty,
        bookedById: bookedByUser.id,
        bookedByName: bookedByUser.name,
        bookedByEmail: bookedByUser.email,
        bookedByRole: bookedByUser.role,
        cancelledById: cancelledByUser.id,
        cancelledByName: cancelledByUser.name,
        cancelledByEmail: cancelledByUser.email,
        cancelledByRole: cancelledByUser.role,
      })
      .from(appointments)
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
      .innerJoin(docUser, eq(docUser.id, doctors.userId))
      .innerJoin(bookedByUser, eq(bookedByUser.id, appointments.bookedByUserId))
      .leftJoin(cancelledByUser, eq(cancelledByUser.id, appointments.cancelledByUserId))
      .where(where)
      .orderBy(
        ...(query.order === "visit"
          ? [asc(appointments.date), asc(appointments.serialNo), asc(appointments.id)]
          : [desc(appointments.createdAt), desc(appointments.id)]),
      )
      .limit(query.limit)
      .offset((query.page - 1) * query.limit);

    res.json({
      items: rows.map((r) => ({
        id: r.id,
        date: r.date,
        serialNo: r.serialNo,
        type: r.type,
        cancelReason: r.cancelReason ?? null,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
        cancelledAt: r.cancelledAt?.toISOString() ?? null,
        completedAt: r.completedAt?.toISOString() ?? null,
        patient: {
          id: r.patientId,
          name: r.patientName,
          patientCode: r.patientCode,
        },
        doctor: {
          id: r.doctorId,
          name: r.doctorName,
          specialty: r.doctorSpecialty ?? null,
        },
        bookedBy: {
          id: r.bookedById,
          name: r.bookedByName,
          email: r.bookedByEmail,
          role: r.bookedByRole,
        },
        cancelledBy: r.cancelledById
          ? {
              id: r.cancelledById,
              name: r.cancelledByName!,
              email: r.cancelledByEmail!,
              role: r.cancelledByRole!,
            }
          : null,
      })),
      total,
      page: query.page,
      limit: query.limit,
    });
  });

  return router;
}
