import { Router } from "express";
import { and, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import {
  appointments,
  departments,
  doctorDocuments,
  doctorScheduleChanges,
  doctorSchedules,
  doctors,
  type DoctorPendingChanges,
  type ScheduleSpec,
} from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { uploadSingle } from "../../lib/upload";
import { addDays, dhakaToday, MAX_BOOKING_DAYS, weekdayOf } from "../../lib/time";
import { parse } from "../../lib/validate";
import { loadScheduleState, promoteDueScheduleChanges, sameSession, sessionOn } from "../doctors/schedules";
import { addLeave, leaveBodySchema, listLeaves, removeLeave } from "../doctors/leaves";
import { buildDoctorProfile, scheduleDto } from "./profile";
import { applyScheduleChange, planScheduleChange } from "../doctors/schedule-change";

const MAX_DOCUMENTS = 10;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const PROFILE_FIELDS = [
  "departmentId",
  "specialty",
  "degrees",
  "bmdcRegNo",
  "experienceYears",
  "consultationFee",
  "reportReviewFee",
  "bio",
] as const;

const profileSchema = z
  .object({
    departmentId: z.string().uuid(),
    specialty: z.string().trim().min(1).max(120),
    degrees: z.string().trim().min(1).max(500),
    bmdcRegNo: z.string().regex(/^[A-Za-z0-9-]{3,20}$/),
    experienceYears: z.number().int().min(0).max(70),
    consultationFee: z.number().int().min(1).max(100000),
    reportReviewFee: z.number().int().min(1).max(100000),
    bio: z.string().trim().max(2000),
  })
  .partial()
  .strict();

const scheduleSchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    startTime: z.string().regex(HHMM),
    endTime: z.string().regex(HHMM),
    maxPatients: z.number().int().min(1).max(200),
    avgMinutes: z.number().int().min(1).max(120),
  })
  .strict()
  .refine((s) => s.endTime > s.startTime, { message: "endTime must be after startTime", path: ["endTime"] });

const schedulesSchema = z
  .array(scheduleSchema)
  .max(7)
  .refine((a) => new Set(a.map((s) => s.weekday)).size === a.length, "weekdays must be unique");

const labelSchema = z.string().trim().min(1).max(120);

const bookingDaysSchema = z.object({ days: z.number().int().min(1).max(MAX_BOOKING_DAYS) }).strict();



export function doctorSelfRouter(deps: AppDeps): Router {
  const { db, storage } = deps;
  const router = Router();
  const guard = [authenticate(deps), requireRole("doctor")];

  async function ownDoctor(userId: string) {
    const [row] = await db.select().from(doctors).where(eq(doctors.userId, userId));
    if (!row) throw new HttpError(404, "not_found", "Doctor profile not found");
    return row;
  }

  const dto = (doctor: typeof doctors.$inferSelect) => buildDoctorProfile(db, doctor, dhakaToday(deps.now()));

  // Puts one booking setting into the changes waiting for admin review (or takes it out
  // when it matches what patients already see). Anything waiting pauses booking.
  async function setPendingBookingKey<K extends "bookingDays" | "schedules">(
    doctor: typeof doctors.$inferSelect,
    key: K,
    value: DoctorPendingChanges[K] | undefined,
  ) {
    const next: DoctorPendingChanges = { ...(doctor.pendingChanges ?? {}) };
    if (value === undefined) delete next[key];
    else next[key] = value;
    const empty = Object.keys(next).length === 0;
    const [updated] = await db
      .update(doctors)
      .set({
        pendingChanges: empty ? null : next,
        pendingChangesAt: empty ? null : deps.now(),
        changesReviewNote: null,
      })
      .where(eq(doctors.id, doctor.id))
      .returning();
    return updated;
  }

  router.get("/doctor/me/profile", ...guard, async (req, res) => {
    res.json(await dto(await ownDoctor(req.user!.id)));
  });

  router.put("/doctor/me/profile", ...guard, async (req, res) => {
    const body = parse(profileSchema, req.body);
    const current = await ownDoctor(req.user!.id);
    const patch: DoctorPendingChanges = Object.fromEntries(
      Object.entries(body).filter(([, v]) => v !== undefined),
    );
    if (Object.keys(patch).length === 0) return void res.json(await dto(current));

    let deptName: string | undefined;
    if (patch.departmentId) {
      const [d] = await db
        .select({ id: departments.id, name: departments.name })
        .from(departments)
        .where(eq(departments.id, patch.departmentId));
      if (!d) throw new HttpError(400, "invalid_department", "Department does not exist");
      deptName = d.name;
    }

    if (current.status === "approved") {
      const prevPending = current.pendingChanges ?? {};
      const nextPatch: DoctorPendingChanges = { ...patch };
      let clearPendingSpecialty = false;
      if (nextPatch.departmentId !== undefined && nextPatch.specialty === undefined) {
        if (nextPatch.departmentId !== current.departmentId) {
          nextPatch.specialty = deptName;
        } else if (prevPending.departmentId !== undefined) {
          if (current.specialty != null) {
            nextPatch.specialty = current.specialty;
          } else {
            clearPendingSpecialty = true;
          }
        }
      }

      const merged: DoctorPendingChanges = { ...prevPending, ...nextPatch };
      if (clearPendingSpecialty) delete merged.specialty;

      const fee = merged.consultationFee ?? current.consultationFee;
      const reviewFee = merged.reportReviewFee ?? current.reportReviewFee;
      if (fee != null && reviewFee != null && reviewFee > fee) {
        throw new HttpError(400, "validation_error", "reportReviewFee cannot exceed consultationFee");
      }

      if (merged.bmdcRegNo !== undefined && merged.bmdcRegNo !== current.bmdcRegNo) {
        const [dup] = await db
          .select({ id: doctors.id })
          .from(doctors)
          .where(and(eq(doctors.bmdcRegNo, merged.bmdcRegNo), ne(doctors.id, current.id)));
        if (dup) throw new HttpError(409, "conflict", "Resource already exists");
      }

      const diff: DoctorPendingChanges = {};
      for (const key of PROFILE_FIELDS) {
        const nextVal = merged[key];
        if (nextVal === undefined) continue;
        const currVal = current[key];
        if (key === "bio") {
          if ((nextVal ?? "") !== (currVal ?? "")) {
            diff.bio = nextVal as string;
          }
        } else if (nextVal !== currVal) {
          (diff as Record<string, unknown>)[key] = nextVal;
        }
      }

      // Booking settings waiting for review are not profile fields; keep them as they are.
      const keep: DoctorPendingChanges = {};
      if (prevPending.bookingDays !== undefined) keep.bookingDays = prevPending.bookingDays;
      if (prevPending.schedules !== undefined) keep.schedules = prevPending.schedules;

      if (Object.keys(diff).length === 0) {
        if (current.pendingChanges === null) {
          return void res.json(await dto(current));
        }
        const rest = Object.keys(keep).length > 0 ? keep : null;
        const [cleared] = await db
          .update(doctors)
          .set({ pendingChanges: rest, pendingChangesAt: rest ? current.pendingChangesAt : null })
          .where(eq(doctors.id, current.id))
          .returning();
        return void res.json(await dto(cleared));
      }

      const [updated] = await db
        .update(doctors)
        .set({
          pendingChanges: { ...keep, ...diff },
          pendingChangesAt: deps.now(),
          changesReviewNote: null,
        })
        .where(eq(doctors.id, current.id))
        .returning();
      return void res.json(await dto(updated));
    }

    if (deptName !== undefined && patch.specialty === undefined) {
      patch.specialty = deptName;
    }
    const fee = patch.consultationFee ?? current.consultationFee;
    const reviewFee = patch.reportReviewFee ?? current.reportReviewFee;
    if (fee != null && reviewFee != null && reviewFee > fee) {
      throw new HttpError(400, "validation_error", "reportReviewFee cannot exceed consultationFee");
    }
    const [updated] = await db.update(doctors).set(patch).where(eq(doctors.id, current.id)).returning();
    res.json(await dto(updated));
  });

  router.delete("/doctor/me/profile/pending-changes", ...guard, async (req, res) => {
    const doctor = await ownDoctor(req.user!.id);
    await db
      .update(doctors)
      .set({ pendingChanges: null, pendingChangesAt: null })
      .where(eq(doctors.id, doctor.id));
    res.status(204).end();
  });

  // Dates from today on that still have patients waiting (booked, checked in or being seen).
  async function datesWithVisits(doctorId: string): Promise<string[]> {
    const rows = await db
      .selectDistinct({ date: appointments.date })
      .from(appointments)
      .where(
        and(
          eq(appointments.doctorId, doctorId),
          inArray(appointments.status, ["booked", "checked_in", "in_progress"]),
          gte(appointments.date, dhakaToday(deps.now())),
        ),
      );
    return rows.map((r) => r.date).sort();
  }

  const sortSpecs = (list: ScheduleSpec[]) => [...list].sort((a, b) => a.weekday - b.weekday);

  // Saves the weekly schedule without ever cancelling a booked visit:
  // - if no booked date's session changes, it applies at once;
  // - otherwise it is stored as an upcoming change that starts on the first date after the
  //   booking window (or after the last affected booking, if later), and patients keep the
  //   session they booked.
  router.put("/doctor/me/schedules", ...guard, async (req, res) => {
    const body = parse(schedulesSchema, req.body);
    const doctor = await ownDoctor(req.user!.id);
    const today = dhakaToday(deps.now());
    if (doctor.status !== "approved") {
      res.json(await applyScheduleChange(db, doctor, body, today, deps.now()));
      return;
    }
    // An approved doctor's new hours wait for admin review. Check now that they could take
    // effect without moving a booked visit, so the doctor hears about a clash straight away.
    const plan = await planScheduleChange(db, doctor, body, today);
    const unchanged =
      plan.current.size === body.length && body.every((s) => sameSession(plan.current.get(s.weekday), s));
    const updated = await setPendingBookingKey(doctor, "schedules", unchanged ? undefined : body);
    res.json(await dto(updated));
  });

  // Drops a waiting schedule change, unless patients have already booked under it.
  router.delete("/doctor/me/schedules/upcoming", ...guard, async (req, res) => {
    const doctor = await ownDoctor(req.user!.id);
    const today = dhakaToday(deps.now());
    await promoteDueScheduleChanges(db, today, doctor.id);
    const state = await loadScheduleState(db, [doctor.id]);
    if (!state.upcoming.has(doctor.id)) throw new HttpError(404, "not_found", "No schedule change is waiting");
    const current = state.current.get(doctor.id) ?? new Map<number, ScheduleSpec>();
    const visitDates = await datesWithVisits(doctor.id);
    const booked = visitDates.filter(
      (d) => !sameSession(sessionOn(state, doctor.id, d), current.get(weekdayOf(d))),
    );
    if (booked.length) {
      throw new HttpError(
        409,
        "schedule_change_has_bookings",
        "Patients have already booked under the new schedule, so it can no longer be withdrawn",
        { dates: booked },
      );
    }
    await db.delete(doctorScheduleChanges).where(eq(doctorScheduleChanges.doctorId, doctor.id));
    res.status(204).end();
  });

  router.get("/doctor/me/leaves", ...guard, async (req, res) => {
    const doctor = await ownDoctor(req.user!.id);
    res.json(await listLeaves(db, doctor.id, deps.now()));
  });

  // Sets how many dates ahead (today included) patients may book. Visits already booked
  // further out than the new window stay booked.
  router.put("/doctor/me/booking-days", ...guard, async (req, res) => {
    const { days } = parse(bookingDaysSchema, req.body ?? {});
    const doctor = await ownDoctor(req.user!.id);
    if (doctor.status === "approved") {
      // Waits for admin review like the rest of the profile.
      const updated = await setPendingBookingKey(doctor, "bookingDays", days === doctor.bookingDays ? undefined : days);
      res.json({ bookingDays: updated.bookingDays, pendingBookingDays: updated.pendingChanges?.bookingDays ?? null });
      return;
    }
    await db.update(doctors).set({ bookingDays: days }).where(eq(doctors.id, doctor.id));
    res.json({ bookingDays: days, pendingBookingDays: null });
  });

  // Adds a day off; the rules (booking window, emergency limit, confirmation) live in addLeave.
  router.post("/doctor/me/leaves", ...guard, async (req, res) => {
    const body = parse(leaveBodySchema, req.body ?? {});
    const doctor = await ownDoctor(req.user!.id);
    const result = await addLeave(db, req, deps.now(), { doctor, doctorName: req.user!.name, body, byAdmin: false });
    res.status(201).json(result);
  });

  // Removing a day off reopens the day for booking; visits cancelled for it stay cancelled.
  router.delete("/doctor/me/leaves/:id", ...guard, async (req, res) => {
    const id = String(req.params.id);
    const doctor = await ownDoctor(req.user!.id);
    const notFound = new HttpError(404, "not_found", "Day off not found");
    if (!isUuid(id)) throw notFound;
    if (!(await removeLeave(db, doctor.id, id))) throw notFound;
    res.status(204).end();
  });

  router.post("/doctor/me/documents", ...guard, uploadSingle("file"), async (req, res) => {
    const label = parse(labelSchema, req.body?.label);
    const doctor = await ownDoctor(req.user!.id);
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(doctorDocuments)
      .where(eq(doctorDocuments.doctorId, doctor.id));
    if (n >= MAX_DOCUMENTS) throw new HttpError(409, "too_many_documents", `At most ${MAX_DOCUMENTS} documents are allowed`);
    const file = req.file!;
    const { key } = await storage.put(
      { buffer: file.buffer, mimeType: file.mimetype, originalName: file.originalname },
      `doctors/${doctor.id}`,
    );
    try {
      const [row] = await db
        .insert(doctorDocuments)
        .values({ doctorId: doctor.id, label, fileKey: key, mimeType: file.mimetype })
        .returning();
      res.status(201).json({ id: row.id, label: row.label, mimeType: row.mimeType });
    } catch (err) {
      await storage.remove(key).catch(() => undefined);
      throw err;
    }
  });

  router.delete("/doctor/me/documents/:id", ...guard, async (req, res) => {
    const id = String(req.params.id);
    const doctor = await ownDoctor(req.user!.id);
    const notFound = new HttpError(404, "not_found", "Document not found");
    if (!isUuid(id)) throw notFound;
    const deleted = await db
      .delete(doctorDocuments)
      .where(and(eq(doctorDocuments.id, id), eq(doctorDocuments.doctorId, doctor.id)))
      .returning({ fileKey: doctorDocuments.fileKey });
    if (deleted.length === 0) throw notFound;
    await storage
      .remove(deleted[0].fileKey)
      .catch((e: unknown) => console.error("doctor-self: failed to remove file", deleted[0].fileKey, e));
    res.status(204).end();
  });

  router.post("/doctor/me/submit", ...guard, async (req, res) => {
    const doctor = await ownDoctor(req.user!.id);
    if (doctor.status !== "draft" && doctor.status !== "rejected") {
      throw new HttpError(409, "invalid_transition", `Cannot submit a ${doctor.status} profile`);
    }
    const current = await dto(doctor);
    if (current.missing.length > 0) {
      throw new HttpError(422, "incomplete_profile", "Profile is incomplete", current.missing);
    }
    const [updated] = await db
      .update(doctors)
      .set({ status: "pending", rejectionReason: null, submittedAt: deps.now() })
      .where(eq(doctors.id, doctor.id))
      .returning();
    res.json(await dto(updated));
  });

  return router;
}
