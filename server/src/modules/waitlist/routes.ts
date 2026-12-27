import { Router } from "express";
import { and, asc, count, eq, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { authenticate, requireRole } from "../../auth/middleware";
import { appointments, doctorLeaves, doctors, patients, users, waitlistEntries } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { bookingWindow, isDateString } from "../../lib/time";
import { parse } from "../../lib/validate";
import { isClosedForToday } from "../doctors/availability";
import { sessionFor } from "../doctors/schedules";
import { advanceForAccount, advanceWaitlist, liveOfferCounts, positionSql } from "./service";

/** How many people may wait for one doctor's day. */
export const WAITLIST_LIMIT = 30;

const joinSchema = z.object({
  doctorId: z.string().refine(isUuid, "Invalid doctor"),
  date: z.string().refine(isDateString, "Invalid date"),
  patientId: z.string().refine(isUuid, "Invalid patient").optional(),
});

export function waitlistRouter(deps: AppDeps): Router {
  const { db } = deps;
  const router = Router();
  const guard = [authenticate(deps), requireRole("patient")];

  async function loadMine(userId: string, onlyId?: string) {
    return db
      .select({
        id: waitlistEntries.id,
        status: waitlistEntries.status,
        date: waitlistEntries.date,
        offerExpiresAt: waitlistEntries.offerExpiresAt,
        createdAt: waitlistEntries.createdAt,
        position: positionSql,
        doctorId: doctors.id,
        doctorName: users.name,
        doctorPhoto: users.photoUrl,
        specialty: doctors.specialty,
        patientId: patients.id,
        patientName: patients.fullName,
        patientRelation: patients.relation,
      })
      .from(waitlistEntries)
      .innerJoin(patients, eq(patients.id, waitlistEntries.patientId))
      .innerJoin(doctors, eq(doctors.id, waitlistEntries.doctorId))
      .innerJoin(users, eq(users.id, doctors.userId))
      .where(
        and(
          eq(patients.accountUserId, userId),
          inArray(waitlistEntries.status, ["waiting", "offered"]),
          onlyId ? eq(waitlistEntries.id, onlyId) : undefined,
        ),
      )
      .orderBy(asc(waitlistEntries.date), asc(waitlistEntries.createdAt));
  }

  function toDto(r: Awaited<ReturnType<typeof loadMine>>[number]) {
    return {
      id: r.id,
      status: r.status,
      date: r.date,
      // An offered entry is no longer in the queue; its position is meaningless.
      position: r.status === "waiting" ? r.position : null,
      offerExpiresAt: r.status === "offered" ? r.offerExpiresAt?.toISOString() ?? null : null,
      joinedAt: r.createdAt.toISOString(),
      doctor: { id: r.doctorId, name: r.doctorName, photoUrl: r.doctorPhoto, specialty: r.specialty },
      patient: { id: r.patientId, name: r.patientName, relation: r.patientRelation },
    };
  }

  router.get("/waitlist/mine", ...guard, async (req, res) => {
    await advanceForAccount(db, req.user!.id, deps.now());
    res.json((await loadMine(req.user!.id)).map(toDto));
  });

  router.post("/waitlist", ...guard, async (req, res) => {
    const body = parse(joinSchema, req.body ?? {});
    const now = deps.now();
    const userId = req.user!.id;

    const id = await db.transaction(async (tx) => {
      // Same lock as booking and advancing, so "is the day full" cannot change under us.
      const [doctor] = await tx.select().from(doctors).where(eq(doctors.id, body.doctorId)).for("update");
      if (!doctor || doctor.status !== "approved") throw new HttpError(404, "doctor_not_found", "Doctor not found");
      const [doctorUser] = await tx.select({ isActive: users.isActive }).from(users).where(eq(users.id, doctor.userId));
      if (!doctorUser?.isActive) throw new HttpError(404, "doctor_not_found", "Doctor not found");
      if (doctor.pendingChanges) {
        throw new HttpError(422, "doctor_under_review", "This doctor's profile changes are waiting for approval, so booking is paused");
      }

      if (!bookingWindow(now, doctor.bookingDays).includes(body.date)) {
        throw new HttpError(422, "outside_window", "Date is outside the booking window");
      }
      const schedule = await sessionFor(tx, doctor.id, body.date);
      if (!schedule) throw new HttpError(422, "not_working_day", "Doctor does not work on that day");
      const [leave] = await tx
        .select({ id: doctorLeaves.id })
        .from(doctorLeaves)
        .where(and(eq(doctorLeaves.doctorId, doctor.id), eq(doctorLeaves.date, body.date)));
      if (leave) throw new HttpError(422, "doctor_on_leave", "The doctor is not available on that day");
      if (isClosedForToday(body.date, schedule.endTime, now)) {
        throw new HttpError(422, "closed_for_today", "Today's session has ended");
      }

      const [patient] = await tx
        .select({ id: patients.id })
        .from(patients)
        .where(
          and(
            eq(patients.accountUserId, userId),
            body.patientId ? eq(patients.id, body.patientId) : eq(patients.relation, "self"),
          ),
        );
      if (!patient) {
        if (body.patientId) throw new HttpError(403, "forbidden", "That patient profile is not yours");
        throw new HttpError(409, "profile_required", "Complete your patient profile first");
      }

      const [existing] = await tx
        .select({ id: appointments.id })
        .from(appointments)
        .where(
          and(
            eq(appointments.patientId, patient.id),
            eq(appointments.doctorId, doctor.id),
            eq(appointments.date, body.date),
            ne(appointments.status, "cancelled"),
          ),
        );
      if (existing) throw new HttpError(409, "already_booked", "This patient already has a serial with this doctor that day");

      const [{ active }] = await tx
        .select({ active: count() })
        .from(appointments)
        .where(and(eq(appointments.doctorId, doctor.id), eq(appointments.date, body.date), ne(appointments.status, "cancelled")));
      const offers = (await liveOfferCounts(tx, [doctor.id], [body.date], now)).get(`${doctor.id}|${body.date}`) ?? 0;
      if (active + offers < schedule.maxPatients) {
        throw new HttpError(409, "day_not_full", "Serials are still open that day; book one instead");
      }

      const [{ waiting }] = await tx
        .select({ waiting: count() })
        .from(waitlistEntries)
        .where(
          and(
            eq(waitlistEntries.doctorId, doctor.id),
            eq(waitlistEntries.date, body.date),
            inArray(waitlistEntries.status, ["waiting", "offered"]),
          ),
        );
      if (waiting >= WAITLIST_LIMIT) throw new HttpError(409, "waitlist_full", "The waitlist for that day is full");

      const [row] = await tx
        .insert(waitlistEntries)
        .values({ patientId: patient.id, doctorId: doctor.id, joinedByUserId: userId, date: body.date })
        .onConflictDoNothing()
        .returning({ id: waitlistEntries.id });
      if (!row) throw new HttpError(409, "already_waiting", "This patient is already on the waitlist for that day");
      return row.id;
    });

    const [dto] = await loadMine(userId, id);
    res.status(201).json(toDto(dto));
  });

  router.delete("/waitlist/:id", ...guard, async (req, res) => {
    const id = String(req.params.id);
    if (!isUuid(id)) throw new HttpError(404, "not_found", "Waitlist entry not found");
    const [entry] = await db
      .select({ id: waitlistEntries.id, doctorId: waitlistEntries.doctorId, date: waitlistEntries.date })
      .from(waitlistEntries)
      .innerJoin(patients, eq(patients.id, waitlistEntries.patientId))
      .where(and(eq(waitlistEntries.id, id), eq(patients.accountUserId, req.user!.id)));
    if (!entry) throw new HttpError(404, "not_found", "Waitlist entry not found");

    const left = await db
      .update(waitlistEntries)
      .set({ status: "cancelled" })
      .where(and(eq(waitlistEntries.id, id), inArray(waitlistEntries.status, ["waiting", "offered"])))
      .returning({ id: waitlistEntries.id });
    if (left.length === 0) throw new HttpError(409, "not_waiting", "That entry is no longer waiting");
    // A seat this entry held goes to the next person in line.
    await advanceWaitlist(db, entry.doctorId, entry.date, deps.now());
    res.status(204).end();
  });

  return router;
}
