import { Router } from "express";
import { and, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import { appointments, doctorReviews, doctors, prescriptions } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { addDays, dhakaToday } from "../../lib/time";
import { parse } from "../../lib/validate";
import { getAvailability } from "../doctors/availability";

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

const statsQuerySchema = z.object({ month: z.string().regex(MONTH_RE, "month must be YYYY-MM").optional() }).strict();

/** First and last YYYY-MM-DD of a YYYY-MM month. */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

/** YYYY-MM shifted by `delta` months. */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export const TREND_MONTHS = 6;

/** The doctor's own numbers for one month, plus the booking window ahead. */
export function doctorStatsRouter(deps: AppDeps): Router {
  const { db } = deps;
  const router = Router();

  router.get("/doctor/me/stats", authenticate(deps), requireRole("doctor"), async (req, res) => {
    const query = parse(statsQuerySchema, req.query);
    const today = dhakaToday(deps.now());
    const thisMonth = today.slice(0, 7);
    const month = query.month ?? thisMonth;
    if (month > thisMonth) throw new HttpError(400, "future_month", "Choose this month or an earlier one");

    const [doc] = await db.select({ id: doctors.id }).from(doctors).where(eq(doctors.userId, req.user!.id));
    if (!doc) throw new HttpError(404, "not_found", "Doctor profile not found");
    const { from, to } = monthRange(month);
    const inMonth = and(eq(appointments.doctorId, doc.id), gte(appointments.date, from), lte(appointments.date, to));

    const n = (expr: ReturnType<typeof sql>) => sql<number>`${expr}`.mapWith(Number);
    const [totals] = await db
      .select({
        completed: n(sql`count(*) filter (where ${appointments.status} = 'completed')`),
        noShow: n(sql`count(*) filter (where ${appointments.status} = 'no_show')`),
        cancelled: n(sql`count(*) filter (where ${appointments.status} = 'cancelled')`),
        // Still open: today's waiting patients and future bookings this month.
        upcoming: n(
          sql`count(*) filter (where ${appointments.status} in ('booked', 'checked_in', 'in_progress') and ${appointments.date} >= ${today})`,
        ),
        // The day passed and the doctor never marked the visit.
        notMarked: n(
          sql`count(*) filter (where ${appointments.status} in ('booked', 'checked_in', 'in_progress') and ${appointments.date} < ${today})`,
        ),
        consultations: n(sql`count(*) filter (where ${appointments.status} = 'completed' and ${appointments.type} = 'consultation')`),
        reportReviews: n(sql`count(*) filter (where ${appointments.status} = 'completed' and ${appointments.type} = 'report_review')`),
        consultationFees: n(
          sql`coalesce(sum(${appointments.fee}) filter (where ${appointments.status} = 'completed' and ${appointments.type} = 'consultation'), 0)`,
        ),
        reportReviewFees: n(
          sql`coalesce(sum(${appointments.fee}) filter (where ${appointments.status} = 'completed' and ${appointments.type} = 'report_review'), 0)`,
        ),
      })
      .from(appointments)
      .where(inMonth);

    const byDayRows = await db
      .select({
        date: appointments.date,
        completed: n(sql`count(*) filter (where ${appointments.status} = 'completed')`),
        noShow: n(sql`count(*) filter (where ${appointments.status} = 'no_show')`),
        cancelled: n(sql`count(*) filter (where ${appointments.status} = 'cancelled')`),
        open: n(sql`count(*) filter (where ${appointments.status} in ('booked', 'checked_in', 'in_progress'))`),
      })
      .from(appointments)
      .where(inMonth)
      .groupBy(appointments.date);
    const byDate = new Map(byDayRows.map((r) => [r.date, r]));
    const days: { date: string; completed: number; noShow: number; cancelled: number; open: number }[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const r = byDate.get(d);
      days.push({ date: d, completed: r?.completed ?? 0, noShow: r?.noShow ?? 0, cancelled: r?.cancelled ?? 0, open: r?.open ?? 0 });
    }

    // New patient: their first completed visit with this doctor falls in this month.
    const [patientsRow] = await db
      .select({
        seen: n(sql`count(*)`),
        newPatients: n(sql`count(*) filter (where first_visit >= ${from})`),
      })
      .from(
        sql`(select ${appointments.patientId} as patient_id, min(${appointments.date}) as first_visit
             from ${appointments}
             where ${appointments.doctorId} = ${doc.id} and ${appointments.status} = 'completed' and ${appointments.date} <= ${to}
             group by ${appointments.patientId}
             having count(*) filter (where ${appointments.date} >= ${from}) > 0) as p`,
      );

    const [rx] = await db
      .select({ written: n(sql`count(*)`) })
      .from(prescriptions)
      .innerJoin(appointments, eq(appointments.id, prescriptions.appointmentId))
      .where(and(inMonth, eq(appointments.status, "completed")));

    const [rating] = await db
      .select({
        average: sql<number | null>`round(avg(${doctorReviews.rating})::numeric, 1)::float8`,
        count: n(sql`count(*)`),
        thisMonth: n(sql`count(*) filter (where (${doctorReviews.createdAt} at time zone 'Asia/Dhaka')::date between ${from} and ${to})`),
      })
      .from(doctorReviews)
      .where(and(eq(doctorReviews.doctorId, doc.id), isNull(doctorReviews.removedAt)));

    // The chosen month and the five before it, oldest first, for the overview chart.
    const trendFrom = `${shiftMonth(month, -(TREND_MONTHS - 1))}-01`;
    const trendRows = await db
      .select({
        month: sql<string>`to_char(${appointments.date}::date, 'YYYY-MM')`,
        completed: n(sql`count(*) filter (where ${appointments.status} = 'completed')`),
        noShow: n(sql`count(*) filter (where ${appointments.status} = 'no_show')`),
        cancelled: n(sql`count(*) filter (where ${appointments.status} = 'cancelled')`),
        fees: n(sql`coalesce(sum(${appointments.fee}) filter (where ${appointments.status} = 'completed'), 0)`),
      })
      .from(appointments)
      .where(and(eq(appointments.doctorId, doc.id), gte(appointments.date, trendFrom), lte(appointments.date, to)))
      .groupBy(sql`1`);
    const trendBy = new Map(trendRows.map((r) => [r.month, r]));
    const trend = Array.from({ length: TREND_MONTHS }, (_, i) => {
      const m = shiftMonth(month, i - (TREND_MONTHS - 1));
      const r = trendBy.get(m);
      return { month: m, completed: r?.completed ?? 0, noShow: r?.noShow ?? 0, cancelled: r?.cancelled ?? 0, fees: r?.fees ?? 0 };
    });

    const closed = totals.completed + totals.noShow;
    const ahead = (await getAvailability(db, doc.id, deps.now())).map((d) => ({
      date: d.date,
      working: d.working,
      onLeave: d.onLeave ?? false,
      booked: d.booked,
      capacity: d.capacity,
    }));

    res.json({
      month,
      from,
      to,
      visits: {
        completed: totals.completed,
        noShow: totals.noShow,
        cancelled: totals.cancelled,
        upcoming: totals.upcoming,
        notMarked: totals.notMarked,
      },
      // Share of closed visits where the patient did not come; null before any visit is closed.
      noShowRate: closed > 0 ? Math.round((totals.noShow / closed) * 1000) / 10 : null,
      fees: {
        total: totals.consultationFees + totals.reportReviewFees,
        consultation: { count: totals.consultations, amount: totals.consultationFees },
        reportReview: { count: totals.reportReviews, amount: totals.reportReviewFees },
      },
      patients: { seen: patientsRow.seen, new: patientsRow.newPatients, returning: patientsRow.seen - patientsRow.newPatients },
      prescriptionsWritten: rx.written,
      rating: { average: rating.average, count: rating.count, newThisMonth: rating.thisMonth },
      days,
      trend,
      ahead,
    });
  });

  return router;
}
