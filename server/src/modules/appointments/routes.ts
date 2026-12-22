import { Router } from "express";
import { and, asc, desc, eq, gt, gte, ilike, inArray, isNull, lt, lte, notInArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import { appointments, doctorLeaves, doctorReviews, doctors, patients, prescriptions } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { escapeLike } from "../../lib/like";
import { addDays, ageOn, dhakaToday, isDateString } from "../../lib/time";
import { isCancellable, isClosedForToday } from "../doctors/availability";
import { parse } from "../../lib/validate";
import { bookAppointment, reportReviewBasis } from "./booking";
import { advanceWaitlist } from "../waitlist/service";
import { sessionFor } from "../doctors/schedules";
import { loadAppointments } from "./load";
import { notify, visitDateLabel } from "../notifications/notify";
import { REVIEW_WINDOW_DAYS, reviewBodySchema } from "./review";
import { allergyCheckBodySchema, checkAllergies } from "./allergy-check";
import { aiCheckLimiter } from "../../lib/rateLimit";
import { auditDoctorName } from "../../lib/audit";
import {
  MAX_FOLLOW_UP_DAYS,
  PRESCRIPTION_EDIT_HOURS,
  isEmptyPrescription,
  prescriptionBodySchema,
} from "./prescription";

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

const basisQuerySchema = z.object({ doctorId: z.string().uuid(), patientId: z.string().uuid().optional() });
const mineQuerySchema = z.object({ tab: z.enum(["upcoming", "completed", "cancelled"]).default("upcoming") });
const dayQuerySchema = z.object({ date: z.string().refine(isDateString, "date must be YYYY-MM-DD").optional() });
const noShowBodySchema = z.object({ date: z.string().refine(isDateString, "date must be YYYY-MM-DD") }).strict();
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const historyQuerySchema = z.object({
  from: z.preprocess(blankToUndefined, z.string().refine(isDateString, "from must be YYYY-MM-DD").optional()),
  to: z.preprocess(blankToUndefined, z.string().refine(isDateString, "to must be YYYY-MM-DD").optional()),
  status: z.preprocess(blankToUndefined, z.enum(["completed", "no_show", "cancelled", "not_marked"]).optional()),
  q: z.preprocess(blankToUndefined, z.string().trim().min(2).max(100).optional()),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
/** How many earlier visits the doctor sees beside the current one. */
const PREVIOUS_VISITS_LIMIT = 10;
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

  // Whether this patient may book the lower-fee report review with this doctor, and until when.
  router.get("/appointments/report-review-basis", authenticate(deps), requireRole("patient"), async (req, res) => {
    const user = req.user!;
    const q = parse(basisQuerySchema, req.query);
    const [patient] = await db
      .select({ id: patients.id })
      .from(patients)
      .where(
        and(
          eq(patients.accountUserId, user.id),
          q.patientId ? eq(patients.id, q.patientId) : eq(patients.relation, "self"),
        ),
      );
    if (!patient) throw new HttpError(403, "forbidden", "That patient profile is not yours");
    res.json(await reportReviewBasis(db, patient.id, q.doctorId));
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
      .select({
        accountUserId: patients.accountUserId,
        status: appointments.status,
        date: appointments.date,
        doctorId: appointments.doctorId,
      })
      .from(appointments)
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .where(eq(appointments.id, id));
    if (!row) throw notFound();
    if (user.role !== "patient" || row.accountUserId !== user.id) {
      throw new HttpError(403, "forbidden", "Only the booking account can cancel");
    }
    const schedule = await sessionFor(db, row.doctorId, row.date);
    const cannotCancel = new HttpError(
      409,
      "cannot_cancel",
      "A booked appointment can be cancelled until its session starts",
    );
    if (!isCancellable({ status: row.status, date: row.date, startTime: schedule?.startTime ?? null, now: deps.now() })) {
      throw cannotCancel;
    }
    // Status re-checked in the update so a concurrent change cannot be overwritten.
    const updated = await db
      .update(appointments)
      .set({ status: "cancelled", cancelledAt: deps.now(), cancelledByUserId: user.id })
      .where(and(eq(appointments.id, id), eq(appointments.status, "booked")))
      .returning({ id: appointments.id });
    if (updated.length === 0) throw cannotCancel;
    // The freed serial goes to the waitlist; a failure there must not undo the cancellation.
    try {
      await advanceWaitlist(db, row.doctorId, row.date, deps.now());
    } catch (err) {
      console.error("waitlist advance failed", err);
    }
    const [dto] = await loadAppointments(db, eq(appointments.id, id), []);
    res.json(dto);
  });

  // The booking account's own completed visit, for rating it.
  async function reviewableVisit(id: string, userId: string) {
    if (!isUuid(id)) throw notFound();
    const [row] = await db
      .select({
        accountUserId: patients.accountUserId,
        status: appointments.status,
        date: appointments.date,
        doctorId: appointments.doctorId,
        removedAt: doctorReviews.removedAt,
        hasReview: doctorReviews.appointmentId,
      })
      .from(appointments)
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .leftJoin(doctorReviews, eq(doctorReviews.appointmentId, appointments.id))
      .where(eq(appointments.id, id));
    if (!row) throw notFound();
    if (row.accountUserId !== userId) throw new HttpError(403, "forbidden", "You cannot review this appointment");
    if (row.status !== "completed") {
      throw new HttpError(409, "visit_not_completed", "Only a completed visit can be rated");
    }
    if (addDays(row.date, REVIEW_WINDOW_DAYS) < dhakaToday(deps.now())) {
      throw new HttpError(
        409,
        "review_window_closed",
        `A visit can be rated for ${REVIEW_WINDOW_DAYS} days after it`,
        { days: REVIEW_WINDOW_DAYS },
      );
    }
    if (row.removedAt) {
      throw new HttpError(409, "review_removed", "This review was removed by the hospital and cannot be changed");
    }
    return row;
  }

  router.put("/appointments/:id/review", authenticate(deps), requireRole("patient"), async (req, res) => {
    const id = String(req.params.id);
    const visit = await reviewableVisit(id, req.user!.id);
    const body = parse(reviewBodySchema, req.body);
    const now = deps.now();
    await db
      .insert(doctorReviews)
      .values({ appointmentId: id, doctorId: visit.doctorId, rating: body.rating, comment: body.comment, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: doctorReviews.appointmentId,
        set: { rating: body.rating, comment: body.comment, updatedAt: now },
        // A review removed while this request was in flight stays removed.
        setWhere: sql`${doctorReviews.removedAt} is null`,
      });
    const [dto] = await loadAppointments(db, eq(appointments.id, id), []);
    res.json(dto);
  });

  router.delete("/appointments/:id/review", authenticate(deps), requireRole("patient"), async (req, res) => {
    const id = String(req.params.id);
    const visit = await reviewableVisit(id, req.user!.id);
    if (!visit.hasReview) throw new HttpError(404, "not_found", "No review to delete");
    await db.delete(doctorReviews).where(and(eq(doctorReviews.appointmentId, id), isNull(doctorReviews.removedAt)));
    res.status(204).end();
  });

  // "Mark everyone who did not come as no-show" opens only once the day's session is over:
  // any past date, or today after the schedule's end time (or today with no session at all).
  async function noShowWindow(doctorId: string, date: string) {
    const today = dhakaToday(deps.now());
    const schedule = await sessionFor(db, doctorId, date);
    const sessionEnd = schedule ? schedule.endTime.slice(0, 5) : null;
    const available =
      date < today || (date === today && (!schedule || isClosedForToday(date, schedule.endTime, deps.now())));
    return { available, sessionEnd };
  }

  router.get("/doctor/me/day", authenticate(deps), requireRole("doctor"), async (req, res) => {
    const q = parse(dayQuerySchema, req.query);
    const date = q.date ?? dhakaToday(deps.now());
    const [doc] = await db.select({ id: doctors.id }).from(doctors).where(eq(doctors.userId, req.user!.id));
    if (!doc) throw new HttpError(404, "not_found", "Doctor profile not found");
    const items = await loadAppointments(db, and(eq(appointments.doctorId, doc.id), eq(appointments.date, date)), [
      asc(appointments.serialNo),
    ]);
    const [leave] = await db
      .select({ id: doctorLeaves.id, reason: doctorLeaves.reason })
      .from(doctorLeaves)
      .where(and(eq(doctorLeaves.doctorId, doc.id), eq(doctorLeaves.date, date)));
    const count = (f: (a: (typeof items)[number]) => boolean) => items.filter(f).length;
    res.json({
      date,
      stats: {
        total: items.length,
        completed: count((a) => a.status === "completed"),
        waiting: count((a) => ["booked", "checked_in", "in_progress"].includes(a.status)),
        reportReviews: count((a) => a.type === "report_review" && a.status !== "cancelled"),
        cancelled: count((a) => a.status === "cancelled"),
        noShow: count((a) => a.status === "no_show"),
      },
      noShow: { ...(await noShowWindow(doc.id, date)), remaining: count((a) => a.status === "booked") },
      leave: leave ? { id: leave.id, reason: leave.reason } : null,
      items,
    });
  });

  // Marks every still-booked visit of that day as no-show in one go, once the session is over.
  // A late patient marked by mistake can still be marked completed afterwards.
  router.post("/doctor/me/day/no-show", authenticate(deps), requireRole("doctor"), async (req, res) => {
    const { date } = parse(noShowBodySchema, req.body ?? {});
    const [doc] = await db.select({ id: doctors.id }).from(doctors).where(eq(doctors.userId, req.user!.id));
    if (!doc) throw new HttpError(404, "not_found", "Doctor profile not found");
    const window = await noShowWindow(doc.id, date);
    if (!window.available) {
      throw new HttpError(
        409,
        "session_not_over",
        window.sessionEnd
          ? `You can mark no-shows after your session ends at ${window.sessionEnd}`
          : "You can mark no-shows once the visit day has ended",
      );
    }
    const marked = await db
      .update(appointments)
      .set({ status: "no_show" })
      .where(and(eq(appointments.doctorId, doc.id), eq(appointments.date, date), eq(appointments.status, "booked")))
      .returning({ id: appointments.id });
    res.json({ date, marked: marked.length });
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
    // "not_marked": the visit day has passed but the doctor never closed it.
    const notMarked = and(inArray(appointments.status, ["booked", "checked_in", "in_progress"]), lt(appointments.date, today));
    const listWhere = !query.status
      ? baseWhere
      : query.status === "not_marked"
        ? and(baseWhere, notMarked)
        : and(baseWhere, eq(appointments.status, query.status));

    const [summary] = await db
      .select({
        total: sql<number>`count(*)::int`,
        completed: sql<number>`(count(*) filter (where ${appointments.status} = 'completed'))::int`,
        noShow: sql<number>`(count(*) filter (where ${appointments.status} = 'no_show'))::int`,
        cancelled: sql<number>`(count(*) filter (where ${appointments.status} = 'cancelled'))::int`,
        notMarked: sql<number>`(count(*) filter (where ${notMarked}))::int`,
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

  // The doctor's own appointment, or 404/403.
  async function ownAppointment(id: string, userId: string) {
    if (!isUuid(id)) throw notFound();
    const [row] = await db
      .select({
        userId: doctors.userId,
        doctorId: appointments.doctorId,
        date: appointments.date,
        status: appointments.status,
        serialNo: appointments.serialNo,
        completedAt: appointments.completedAt,
      })
      .from(appointments)
      .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
      .where(eq(appointments.id, id));
    if (!row) throw notFound();
    if (row.userId !== userId) throw new HttpError(403, "forbidden", "Not your appointment");
    return row;
  }

  // Calls a waiting patient in: today only, one patient with the doctor at a time.
  router.post("/doctor/appointments/:id/start", authenticate(deps), requireRole("doctor"), async (req, res) => {
    const id = String(req.params.id);
    const row = await ownAppointment(id, req.user!.id);
    if (row.date !== dhakaToday(deps.now())) {
      throw new HttpError(409, "not_today", "Only today's patients can be called in");
    }
    const started = await db.transaction(async (tx) => {
      // Lock the doctor's row so two quick clicks cannot start two visits.
      await tx.select({ id: doctors.id }).from(doctors).where(eq(doctors.id, row.doctorId)).for("update");
      const [busy] = await tx
        .select({ id: appointments.id, serialNo: appointments.serialNo })
        .from(appointments)
        .where(
          and(
            eq(appointments.doctorId, row.doctorId),
            eq(appointments.date, row.date),
            eq(appointments.status, "in_progress"),
          ),
        );
      if (busy && busy.id !== id) {
        throw new HttpError(409, "visit_in_progress", `Serial ${busy.serialNo} is still with you. Finish that visit first.`, {
          serialNo: busy.serialNo,
        });
      }
      return tx
        .update(appointments)
        .set({ status: "in_progress" })
        .where(and(eq(appointments.id, id), inArray(appointments.status, ["booked", "checked_in", "no_show", "in_progress"])))
        .returning({ id: appointments.id });
    });
    if (started.length === 0) {
      throw new HttpError(409, "invalid_transition", "This patient cannot be called in");
    }
    const [dto] = await loadAppointments(db, eq(appointments.id, id), []);
    res.json(dto);
  });

  // Skips a patient whose turn came but who is not there. They stop counting as "ahead" for
  // the others; if they arrive later the doctor can still call them in (start allows no_show).
  // Uses the no_show status: during the session the app shows it as "Skipped".
  router.post("/doctor/appointments/:id/skip", authenticate(deps), requireRole("doctor"), async (req, res) => {
    const id = String(req.params.id);
    const row = await ownAppointment(id, req.user!.id);
    if (row.date !== dhakaToday(deps.now())) {
      throw new HttpError(409, "not_today", "Only today's patients can be skipped");
    }
    const updated = await db
      .update(appointments)
      .set({ status: "no_show" })
      .where(and(eq(appointments.id, id), inArray(appointments.status, ["booked", "checked_in", "in_progress"])))
      .returning({ id: appointments.id });
    if (updated.length === 0) {
      throw new HttpError(409, "invalid_transition", "This patient cannot be skipped");
    }
    const [dto] = await loadAppointments(db, eq(appointments.id, id), []);
    res.json(dto);
  });

  // Undo a call-in made by mistake: the patient goes back to waiting with the same serial.
  router.post("/doctor/appointments/:id/return", authenticate(deps), requireRole("doctor"), async (req, res) => {
    const id = String(req.params.id);
    await ownAppointment(id, req.user!.id);
    const updated = await db
      .update(appointments)
      .set({ status: "booked" })
      .where(and(eq(appointments.id, id), eq(appointments.status, "in_progress")))
      .returning({ id: appointments.id });
    if (updated.length === 0) {
      throw new HttpError(409, "invalid_transition", "This patient is not with you right now");
    }
    const [dto] = await loadAppointments(db, eq(appointments.id, id), []);
    res.json(dto);
  });

  // The same patient's earlier completed visits with this doctor, newest first, for continuity of care.
  router.get("/doctor/appointments/:id/previous-visits", authenticate(deps), requireRole("doctor"), async (req, res) => {
    const id = String(req.params.id);
    const own = await ownAppointment(id, req.user!.id);
    const [cur] = await db
      .select({ patientId: appointments.patientId })
      .from(appointments)
      .where(eq(appointments.id, id));
    const items = await loadAppointments(
      db,
      and(
        eq(appointments.doctorId, own.doctorId),
        eq(appointments.patientId, cur!.patientId),
        eq(appointments.status, "completed"),
        or(lt(appointments.date, own.date), and(eq(appointments.date, own.date), lt(appointments.serialNo, own.serialNo))),
      ),
      [desc(appointments.date), desc(appointments.serialNo)],
    );
    res.json({ items: items.slice(0, PREVIOUS_VISITS_LIMIT) });
  });

  // The patient's own health notes for one visit (caller must already own the visit).
  async function visitHealth(id: string) {
    const [p] = await db
      .select({
        dob: patients.dob,
        gender: patients.gender,
        bloodGroup: patients.bloodGroup,
        allergies: patients.allergies,
        medicalHistory: patients.medicalHistory,
      })
      .from(appointments)
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .where(eq(appointments.id, id));
    const blank = (v: string | null) => (v && v.trim() ? v.trim() : null);
    return {
      age: p!.dob ? ageOn(p!.dob, dhakaToday(deps.now())) : null,
      gender: p!.gender ?? null,
      bloodGroup: p!.bloodGroup ?? null,
      allergies: blank(p!.allergies),
      medicalHistory: blank(p!.medicalHistory),
    };
  }

  // The patient's own health notes (blood group, allergies, history) for the doctor of this visit only.
  router.get("/doctor/appointments/:id/patient-health", authenticate(deps), requireRole("doctor"), async (req, res) => {
    const id = String(req.params.id);
    await ownAppointment(id, req.user!.id);
    res.json(await visitHealth(id));
  });

  // AI check of a draft prescription against the patient's allergies and history. Advisory only:
  // it never blocks saving, and answers "unavailable" when no AI is configured or the AI fails.
  router.post(
    "/doctor/appointments/:id/allergy-check",
    authenticate(deps),
    requireRole("doctor"),
    aiCheckLimiter(),
    async (req, res) => {
      const id = String(req.params.id);
      await ownAppointment(id, req.user!.id);
      const body = parse(allergyCheckBodySchema, req.body);
      const h = await visitHealth(id);
      res.json(
        await checkAllergies(deps.aiChat, {
          medicines: body.medicines,
          allergies: h.allergies,
          medicalHistory: h.medicalHistory,
          age: h.age,
          gender: h.gender,
        }),
      );
    },
  );

  // Writes or replaces the visit's prescription: while the patient is with the doctor, or
  // up to PRESCRIPTION_EDIT_HOURS after the visit was completed (for corrections).
  router.put("/doctor/appointments/:id/prescription", authenticate(deps), requireRole("doctor"), async (req, res) => {
    const id = String(req.params.id);
    const row = await ownAppointment(id, req.user!.id);
    const body = parse(prescriptionBodySchema, req.body);
    const now = deps.now();

    if (row.status === "completed") {
      const editableUntil = row.completedAt
        ? row.completedAt.getTime() + PRESCRIPTION_EDIT_HOURS * 3600_000
        : 0;
      if (now.getTime() > editableUntil) {
        throw new HttpError(
          409,
          "prescription_locked",
          `A prescription can be changed for ${PRESCRIPTION_EDIT_HOURS} hours after the visit`,
          { hours: PRESCRIPTION_EDIT_HOURS },
        );
      }
    } else if (row.status !== "in_progress") {
      throw new HttpError(409, "visit_not_started", "Call the patient in before writing a prescription", {
        status: row.status,
      });
    }

    if (isEmptyPrescription(body)) {
      throw new HttpError(422, "empty_prescription", "Add a diagnosis, a medicine, a test or advice");
    }
    if (body.followUpDate && (body.followUpDate <= row.date || body.followUpDate > addDays(row.date, MAX_FOLLOW_UP_DAYS))) {
      throw new HttpError(
        422,
        "invalid_follow_up",
        `The follow-up date must be after the visit and within ${MAX_FOLLOW_UP_DAYS} days`,
        { maxDays: MAX_FOLLOW_UP_DAYS },
      );
    }

    const values = {
      diagnosis: body.diagnosis,
      medicines: body.medicines,
      tests: body.tests,
      advice: body.advice,
      followUpDate: body.followUpDate,
    };
    const isNew = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: prescriptions.appointmentId })
        .from(prescriptions)
        .where(eq(prescriptions.appointmentId, id));
      await tx
        .insert(prescriptions)
        .values({ appointmentId: id, ...values, createdAt: now, updatedAt: now })
        .onConflictDoUpdate({ target: prescriptions.appointmentId, set: { ...values, updatedAt: now } });
      return !existing;
    });

    const [dto] = await loadAppointments(db, eq(appointments.id, id), []);
    if (isNew) {
      // Only the first save is news to the patient; later corrections update it quietly.
      const [owner] = await db
        .select({ userId: patients.accountUserId })
        .from(patients)
        .where(eq(patients.id, dto.patient.id));
      await notify(db, [
        {
          userId: owner.userId,
          kind: "prescription_added",
          title: `${auditDoctorName(dto.doctor.name)} added a prescription for ${dto.patient.fullName}`,
          body: `Visit on ${visitDateLabel(dto.date)}`,
          link: `/appointment-details/${id}#prescription`,
        },
      ]);
    }
    res.json(dto);
  });

  return router;
}
