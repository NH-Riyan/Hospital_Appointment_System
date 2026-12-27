import { Router, type RequestHandler } from "express";
import { and, gte, lte, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { appointments, labOrders } from "../../db/schema";
import { addDays, dhakaToday } from "../../lib/time";
import { parse } from "../../lib/validate";

// Trend data for the admin Analytics page: appointments and lab orders per day
// or per month, split by status, plus totals for this period and the one before.

const RANGES = {
  "7d": { granularity: "day", count: 7 },
  "30d": { granularity: "day", count: 30 },
  "90d": { granularity: "day", count: 90 },
  "6m": { granularity: "month", count: 6 },
  "12m": { granularity: "month", count: 12 },
} as const;
type RangeKey = keyof typeof RANGES;

const query = z.object({
  range: z.enum(Object.keys(RANGES) as [RangeKey, ...RangeKey[]]).default("30d"),
});

/** "YYYY-MM" shifted by n months. */
function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

function windowFor(key: RangeKey, today: string) {
  const { granularity, count } = RANGES[key];
  if (granularity === "day") {
    const from = addDays(today, -(count - 1));
    const keys = Array.from({ length: count }, (_, i) => addDays(from, i));
    return { granularity, from, to: today, keys, prevFrom: addDays(from, -count), prevTo: addDays(from, -1) };
  }
  const thisMonth = today.slice(0, 7);
  const firstMonth = addMonths(thisMonth, -(count - 1));
  const keys = Array.from({ length: count }, (_, i) => addMonths(firstMonth, i));
  const from = `${firstMonth}-01`;
  return {
    granularity,
    from,
    to: today,
    keys,
    prevFrom: `${addMonths(firstMonth, -count)}-01`,
    prevTo: addDays(from, -1),
  };
}

type ApptCounts = { total: number; completed: number; upcoming: number; cancelled: number; noShow: number };
type LabCounts = { total: number; completed: number; inProgress: number; cancelled: number };

const emptyAppt = (): ApptCounts => ({ total: 0, completed: 0, upcoming: 0, cancelled: 0, noShow: 0 });
const emptyLab = (): LabCounts => ({ total: 0, completed: 0, inProgress: 0, cancelled: 0 });

export function adminAnalyticsRouter(deps: AppDeps, guard: RequestHandler[]): Router {
  const { db } = deps;
  const router = Router();

  // Lab orders have no visit date: they count on the Dhaka day they were placed.
  const labDay = sql`(${labOrders.createdAt} at time zone 'Asia/Dhaka')::date`;

  const apptCols = {
    total: sql<number>`count(*)::int`,
    completed: sql<number>`(count(*) filter (where ${appointments.status} = 'completed'))::int`,
    upcoming: sql<number>`(count(*) filter (where ${appointments.status} in ('booked', 'checked_in', 'in_progress')))::int`,
    cancelled: sql<number>`(count(*) filter (where ${appointments.status} = 'cancelled'))::int`,
    noShow: sql<number>`(count(*) filter (where ${appointments.status} = 'no_show'))::int`,
  };
  const labCols = {
    total: sql<number>`count(*)::int`,
    completed: sql<number>`(count(*) filter (where ${labOrders.status} = 'completed'))::int`,
    inProgress: sql<number>`(count(*) filter (where ${labOrders.status} in ('pending', 'paid')))::int`,
    cancelled: sql<number>`(count(*) filter (where ${labOrders.status} = 'cancelled'))::int`,
  };

  const apptIn = (from: string, to: string): SQL => and(gte(appointments.date, from), lte(appointments.date, to))!;
  const labIn = (from: string, to: string): SQL => sql`${labDay} between ${from}::date and ${to}::date`;

  async function totals(from: string, to: string) {
    const [a] = await db.select(apptCols).from(appointments).where(apptIn(from, to));
    const [l] = await db.select(labCols).from(labOrders).where(labIn(from, to));
    return { appointments: a as ApptCounts, lab: l as LabCounts };
  }

  router.get("/admin/analytics", ...guard, async (req, res) => {
    const { range } = parse(query, req.query);
    const w = windowFor(range, dhakaToday(deps.now()));

    const apptKey =
      w.granularity === "day" ? sql<string>`${appointments.date}::text` : sql<string>`to_char(${appointments.date}, 'YYYY-MM')`;
    const labKey =
      w.granularity === "day" ? sql<string>`${labDay}::text` : sql<string>`to_char(${labDay}, 'YYYY-MM')`;

    const [apptRows, labRows, current, previous] = await Promise.all([
      db.select({ key: apptKey, ...apptCols }).from(appointments).where(apptIn(w.from, w.to)).groupBy(apptKey),
      db.select({ key: labKey, ...labCols }).from(labOrders).where(labIn(w.from, w.to)).groupBy(labKey),
      totals(w.from, w.to),
      totals(w.prevFrom, w.prevTo),
    ]);

    const apptMap = new Map(apptRows.map(({ key, ...c }) => [key, c as ApptCounts]));
    const labMap = new Map(labRows.map(({ key, ...c }) => [key, c as LabCounts]));

    res.json({
      range: { from: w.from, to: w.to, granularity: w.granularity },
      buckets: w.keys.map((key) => ({
        key,
        appointments: apptMap.get(key) ?? emptyAppt(),
        lab: labMap.get(key) ?? emptyLab(),
      })),
      totals: current,
      previous,
    });
  });

  return router;
}
