import { Router } from "express";
import { and, asc, desc, eq, gt, gte, ilike, inArray, lt, lte, notInArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import { appointments, doctors, patients } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { escapeLike } from "../../lib/like";
import { dhakaToday, isDateString } from "../../lib/time";
import { parse } from "../../lib/validate";
import { bookAppointment } from "./booking";
import { loadAppointments } from "./load";

const bookSchema = z
  .object({
    doctorId: z.string(),
    date: z.string().refine(isDateString, "date must be YYYY-MM-DD"),
    type: z.enum(["consultation", "report_review"]),
    notes: z.string().trim().max(1000).optional(),
    recordIds: z.array(z.string().uuid()).max(10).optional(),
    patientId: z.string().uuid().optional(),
  })
  .strict();

const mineQuerySchema = z.object({ tab: z.enum(["upcoming", "completed", "cancelled"]).default("upcoming") });
const dayQuerySchema = z.object({ date: z.string().refine(isDateString, "date must be YYYY-MM-DD").optional() });
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const historyQuerySchema = z.object({
  from: z.preprocess(blankToUndefined, z.string().refine(isDateString, "from must be YYYY-MM-DD").optional()),
  to: z.preprocess(blankToUndefined, z.string().refine(isDateString, "to must be YYYY-MM-DD").optional()),
  status: z.preprocess(blankToUndefined, z.enum(["completed", "no_show", "cancelled"]).optional()),
  q: z.preprocess(blankToUndefined, z.string().trim().min(2).max(100).optional()),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
const notFound = () => new HttpError(404, "not_found", "Appointment not found");

export function appointmentsRouter(deps: AppDeps): Router {
  const { db } = deps;
  const router = Router();

  router.post("/appointments", authenticate(deps), requireRole("patient"), async (req, res) => {
    const user = req.user!;
    const body = parse(bookSchema, req.body ?? {});
    let patientId = body.patientId;
    if (patientId === undefined) {
      const [self] = await db
        .select({ id: patients.id })
        .from(patients)
        .where(and(eq(patients.accountUserId, user.id), eq(patients.relation, "self")));
      if (!self) throw new HttpError(404, "not_found", "Patient profile not found");
      patientId = self.id;
    }
    const result = await bookAppointment(
      db,
      {
        userId: user.id,
        patientId,
        doctorId: body.doctorId,
        date: body.date,
        type: body.type,
        notes: body.notes || undefined,
        recordIds: body.recordIds ?? [],
      },
      deps.now(),
    );
    res.status(201).json(result);
  });

  router.get("/appointments/mine", authenticate(deps), requireRole("patient"), async (req, res) => {
    const { tab } = parse(mineQuerySchema, req.query);
    const owned = db.select({ id: patients.id }).from(patients).where(eq(patients.accountUserId, req.user!.id));
    const mine = inArray(appointments.patientId, owned);
    const today = dhakaToday(deps.now());
    if (tab === "upcoming") {
      const where = and(
        mine,
        inArray(appointments.status, ["booked", "checked_in", "in_progress"]),
        gte(appointments.date, today),
      );
      return void res.json(await loadAppointments(db, where, [asc(appointments.date), asc(appointments.serialNo)]));
    }
    // "Past" also holds visits whose day has gone by without the doctor closing
    // them; otherwise they would sit in no tab at all.
    const where =
      tab === "completed"
        ? and(
            mine,
            or(
              inArray(appointments.status, ["completed", "no_show"]),
              and(inArray(appointments.status, ["booked", "checked_in", "in_progress"]), lt(appointments.date, today)),
            ),
          )
        : and(mine, eq(appointments.status, "cancelled"));
    res.json(await loadAppointments(db, where, [desc(appointments.date), desc(appointments.serialNo)]));
  });

  router.get("/appointments/:id", authenticate(deps), requireRole("patient", "doctor", "admin"), async (req, res) => {
    const id = String(req.params.id);
    if (!isUuid(id)) throw notFound();
    const [dto] = await loadAppointments(db, eq(appointments.id, id), []);
    if (!dto) throw notFound();
    const user = req.user!;
    let allowed = user.role === "admin";
    if (user.role === "patient") {
      const [own] = await db
        .select({ id: patients.id })
        .from(patients)
        .where(and(eq(patients.id, dto.patient.id), eq(patients.accountUserId, user.id)));
      allowed = !!own;
    } else if (user.role === "doctor") {
      const [mineDoc] = await db
        .select({ id: doctors.id })
        .from(doctors)
        .where(and(eq(doctors.id, dto.doctor.id), eq(doctors.userId, user.id)));
      allowed = !!mineDoc;
    }
    if (!allowed) throw new HttpError(403, "forbidden", "You cannot view this appointment");
    res.json(dto);
  });

  router.post("/appointments/:id/cancel", authenticate(deps), requireRole("patient", "doctor", "admin"), async (req, res) => {
    const id = String(req.params.id);
    if (!isUuid(id)) throw notFound();
    const user = req.user!;
    const [row] = await db
      .select({ accountUserId: patients.accountUserId })
      .from(appointments)
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .where(eq(appointments.id, id));
    if (!row) throw notFound();
    if (user.role !== "patient" || row.accountUserId !== user.id) {
      throw new HttpError(403, "forbidden", "Only the booking account can cancel");
    }
    const updated = await db
      .update(appointments)
      .set({ status: "cancelled", cancelledAt: deps.now(), cancelledByUserId: user.id })
      .where(
        and(eq(appointments.id, id), eq(appointments.status, "booked"), gt(appointments.date, dhakaToday(deps.now()))),
      )
      .returning({ id: appointments.id });
    if (updated.length === 0) {
      throw new HttpError(409, "cannot_cancel", "Only booked appointments before their date can be cancelled");
    }
    const [dto] = await loadAppointments(db, eq(appointments.id, id), []);
    res.json(dto);
  });

  router.get("/doctor/me/day", authenticate(deps), requireRole("doctor"), async (req, res) => {
    const q = parse(dayQuerySchema, req.query);
    const date = q.date ?? dhakaToday(deps.now());
    const [doc] = await db.select({ id: doctors.id }).from(doctors).where(eq(doctors.userId, req.user!.id));
    if (!doc) throw new HttpError(404, "not_found", "Doctor profile not found");
    const items = await loadAppointments(db, and(eq(appointments.doctorId, doc.id), eq(appointments.date, date)), [
      asc(appointments.serialNo),
    ]);
    const count = (f: (a: (typeof items)[number]) => boolean) => items.filter(f).length;
    res.json({
      date,
      stats: {
        total: items.length,
        completed: count((a) => a.status === "completed"),
        waiting: count((a) => ["booked", "checked_in", "in_progress"].includes(a.status)),
        reportReviews: count((a) => a.type === "report_review" && a.status !== "cancelled"),
        cancelled: count((a) => a.status === "cancelled"),
      },
      items,
    });
  });

  router.get("/doctor/me/history", authenticate(deps), requireRole("doctor"), async (req, res) => {
    const query = parse(historyQuerySchema, req.query);
    if (query.from && query.to && query.from > query.to) {
      throw new HttpError(400, "invalid_range", "from must be on or before to");
    }
    const [doc] = await db.select({ id: doctors.id }).from(doctors).where(eq(doctors.userId, req.user!.id));
    if (!doc) throw new HttpError(404, "not_found", "Doctor profile not found");

    const today = dhakaToday(deps.now());
    const baseConditions = [
      eq(appointments.doctorId, doc.id),
      or(lt(appointments.date, today), inArray(appointments.status, ["completed", "no_show", "cancelled"]))!,
    ];
    if (query.from) baseConditions.push(gte(appointments.date, query.from));
    if (query.to) baseConditions.push(lte(appointments.date, query.to));
    if (query.q) {
      const pat = `%${escapeLike(query.q)}%`;
      baseConditions.push(or(ilike(patients.fullName, pat), ilike(patients.patientCode, pat))!);
    }

    const baseWhere = and(...baseConditions);
    const listWhere = query.status ? and(baseWhere, eq(appointments.status, query.status)) : baseWhere;

    const [summary] = await db
      .select({
        total: sql<number>`count(*)::int`,
        completed: sql<number>`(count(*) filter (where ${appointments.status} = 'completed'))::int`,
        noShow: sql<number>`(count(*) filter (where ${appointments.status} = 'no_show'))::int`,
        cancelled: sql<number>`(count(*) filter (where ${appointments.status} = 'cancelled'))::int`,
      })
      .from(appointments)
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .where(baseWhere);

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(appointments)
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .where(listWhere);

    const order = [desc(appointments.date), asc(appointments.serialNo)];
    const pageRows = await db
      .select({ id: appointments.id })
      .from(appointments)
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .where(listWhere)
      .orderBy(...order)
      .limit(query.limit)
      .offset((query.page - 1) * query.limit);

    const items =
      pageRows.length === 0
        ? []
        : await loadAppointments(
            db,
            inArray(
              appointments.id,
              pageRows.map((r) => r.id),
            ),
            order,
          );

    res.json({
      items,
      total,
      page: query.page,
      limit: query.limit,
      summary,
    });
  });

  router.post("/doctor/appointments/:id/complete", authenticate(deps), requireRole("doctor"), async (req, res) => {
    const id = String(req.params.id);
    if (!isUuid(id)) throw notFound();
    const [row] = await db
      .select({ userId: doctors.userId, date: appointments.date })
      .from(appointments)
      .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
      .where(eq(appointments.id, id));
    if (!row) throw notFound();
    if (row.userId !== req.user!.id) throw new HttpError(403, "forbidden", "Not your appointment");
    if (row.date > dhakaToday(deps.now())) {
      throw new HttpError(409, "appointment_in_future", "Future appointments cannot be completed");
    }
    const updated = await db
      .update(appointments)
      .set({ status: "completed", completedAt: deps.now() })
      .where(and(eq(appointments.id, id), notInArray(appointments.status, ["cancelled", "completed"])))
      .returning({ id: appointments.id });
    if (updated.length === 0) {
      throw new HttpError(409, "invalid_transition", "This appointment cannot be completed");
    }
    const [dto] = await loadAppointments(db, eq(appointments.id, id), []);
    res.json(dto);
  });

  return router;
}
