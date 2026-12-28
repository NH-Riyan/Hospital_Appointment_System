import { Router, type RequestHandler } from "express";
import { and, asc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { appointments, doctorLeaves, doctorSchedules, doctors, labOrders, patients, users } from "../../db/schema";
import { recordAudit } from "../../lib/audit";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { escapeLike } from "../../lib/like";
import { dhakaToday, weekdayOf } from "../../lib/time";
import { parse } from "../../lib/validate";
import { promoteDueScheduleChanges } from "../doctors/schedules";

const searchQuery = z.object({ q: z.string().trim().min(2).max(100) });
const patchSchema = z.object({ isActive: z.boolean() }).strict();

export function adminDashboardRouter(deps: AppDeps, guard: RequestHandler[]): Router {
  const { db } = deps;
  const router = Router();

  const userColumns = {
    id: users.id,
    email: users.email,
    name: users.name,
    role: users.role,
    isActive: users.isActive,
    patientCode: patients.patientCode,
    doctorStatus: doctors.status,
  };
  const userQuery = () =>
    db
      .select(userColumns)
      .from(users)
      .leftJoin(patients, and(eq(patients.accountUserId, users.id), eq(patients.relation, "self")))
      .leftJoin(doctors, eq(doctors.userId, users.id));

  type UserRow = Awaited<ReturnType<typeof userQuery>>[number];
  const userDto = (r: UserRow) => ({
    id: r.id,
    email: r.email,
    name: r.name,
    role: r.role,
    ...(r.patientCode ? { patientCode: r.patientCode } : {}),
    ...(r.doctorStatus ? { doctorStatus: r.doctorStatus } : {}),
    isActive: r.isActive,
  });

  router.get("/admin/stats", ...guard, async (_req, res) => {
    const today = dhakaToday(deps.now());
    const [d] = await db
      .select({
        total: sql<number>`count(*)::int`,
        approved: sql<number>`(count(*) filter (where ${doctors.status} = 'approved'))::int`,
        pending: sql<number>`(count(*) filter (where ${doctors.status} = 'pending'))::int`,
      })
      .from(doctors);
    const [p] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, "patient"));
    const [st] = await db
      .select({
        total: sql<number>`count(*)::int`,
        active: sql<number>`(count(*) filter (where ${users.isActive}))::int`,
        lab: sql<number>`(count(*) filter (where ${users.role} = 'staff'))::int`,
        assistants: sql<number>`(count(*) filter (where ${users.role} = 'assistant'))::int`,
      })
      .from(users)
      .where(inArray(users.role, ["staff", "assistant"]));
    const [a] = await db
      .select({
        appointments: sql<number>`(count(*) filter (where ${appointments.status} <> 'cancelled'))::int`,
        completed: sql<number>`(count(*) filter (where ${appointments.status} = 'completed'))::int`,
        cancelled: sql<number>`(count(*) filter (where ${appointments.status} = 'cancelled'))::int`,
        noShow: sql<number>`(count(*) filter (where ${appointments.status} = 'no_show'))::int`,
      })
      .from(appointments)
      .where(eq(appointments.date, today));
    // Lab reports uploaded today, by the Dhaka calendar day of completed_at.
    const [lab] = await db
      .select({ labReports: sql<number>`count(*)::int` })
      .from(labOrders)
      .where(
        and(
          eq(labOrders.status, "completed"),
          sql`(${labOrders.completedAt} at time zone 'Asia/Dhaka')::date = ${today}::date`,
        ),
      );
    // Approved doctors whose weekly schedule includes today's weekday and who are not on a day off.
    // Schedule changes due today are applied first so "current" is today's schedule.
    await promoteDueScheduleChanges(db, today);
    const [avail] = await db
      .select({ count: sql<number>`count(distinct ${doctors.id})::int` })
      .from(doctors)
      .innerJoin(doctorSchedules, eq(doctorSchedules.doctorId, doctors.id))
      .where(
        and(
          eq(doctors.status, "approved"),
          eq(doctorSchedules.weekday, weekdayOf(today)),
          sql`not exists (select 1 from ${doctorLeaves} where ${doctorLeaves.doctorId} = ${doctors.id} and ${doctorLeaves.date} = ${today})`,
        ),
      );
    res.json({ doctors: d, patients: p, staff: st, today: { date: today, doctorsAvailable: avail.count, ...a, labReports: lab.labReports } });
  });

  router.get("/admin/users", ...guard, async (req, res) => {
    const { q } = parse(searchQuery, req.query);
    const pat = `%${escapeLike(q)}%`;
    const rows = await userQuery()
      .where(
        or(
          ilike(users.email, pat),
          ilike(users.name, pat),
          // Any profile on the account counts: a family member's code or name finds the account holder.
          sql`exists (select 1 from ${patients} p2 where p2.account_user_id = ${users.id}
                and (p2.patient_code ilike ${pat} or p2.full_name ilike ${pat}))`,
        ),
      )
      .orderBy(asc(users.name), asc(users.id))
      .limit(20);
    res.json(rows.map(userDto));
  });

  router.patch("/admin/users/:id", ...guard, async (req, res) => {
    const id = String(req.params.id);
    if (!isUuid(id)) throw new HttpError(404, "not_found", "User not found");
    const { isActive } = parse(patchSchema, req.body ?? {});
    if (!isActive && id === req.user!.id) {
      throw new HttpError(409, "cannot_deactivate_self", "You cannot deactivate your own account");
    }
    if (!isActive) {
      const [target] = await db.select({ role: users.role }).from(users).where(eq(users.id, id));
      if (target?.role === "admin") {
        throw new HttpError(409, "cannot_deactivate_admin", "Admin accounts cannot be deactivated from here");
      }
    }
    const updated = await db.update(users).set({ isActive }).where(eq(users.id, id)).returning({ id: users.id });
    if (updated.length === 0) throw new HttpError(404, "not_found", "User not found");
    const [row] = await userQuery().where(eq(users.id, id));
    const dto = userDto(row);
    await recordAudit(db, req, {
      action: isActive ? "user.activate" : "user.deactivate",
      targetType: "user",
      targetId: id,
      summary: `${isActive ? "Activated" : "Deactivated"} ${row.name} (${row.email})`,
      metadata: { role: row.role, isActive },
    });
    res.json(dto);
  });

  return router;
}
