import type { Request } from "express";
import { and, count, eq, gte, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../../db/client";
import { appointments, auditLogs, doctorLeaves, patients, waitlistEntries } from "../../db/schema";
import { notify, visitDateLabel } from "../notifications/notify";
import { auditDoctorName, recordAudit } from "../../lib/audit";
import { HttpError } from "../../lib/errors";
import { addDays, dhakaToday, isDateString } from "../../lib/time";

/** How far ahead a day off can be planned. */
export const LEAVE_HORIZON_DAYS = 180;
/** A doctor may take this many emergency days off within EMERGENCY_LIMIT_DAYS; more needs the admin. */
export const EMERGENCY_LIMIT = 2;
export const EMERGENCY_LIMIT_DAYS = 30;
const EMERGENCY_REASON_MIN = 5;
const LEAVE_CANCEL_REASON = "The doctor is not available on this day";
const EMERGENCY_CANCEL_REASON = "The doctor had an emergency and cannot hold this session";

export const leaveBodySchema = z
  .object({
    date: z.string().refine(isDateString, "date must be YYYY-MM-DD"),
    reason: z.string().trim().max(200).optional(),
    cancelBookings: z.boolean().optional(),
    emergency: z.boolean().optional(),
  })
  .strict();

export type LeaveBody = z.infer<typeof leaveBodySchema>;

export const leaveDto = (l: typeof doctorLeaves.$inferSelect) => ({
  id: l.id,
  date: l.date,
  reason: l.reason,
  emergency: l.emergency,
});

/**
 * Adds a day off for a doctor and cancels that day's booked visits when confirmed.
 *
 * - The doctor (byAdmin false) may plan a day off only after their booking window and only
 *   on a day nobody has booked. Inside the window, or on a booked day, only as an emergency
 *   with a reason, at most EMERGENCY_LIMIT times in EMERGENCY_LIMIT_DAYS days
 *   (409 emergency_limit: the admin has to add it).
 * - The admin (byAdmin true) may add any day in range, with a reason, without the limit.
 * Booked visits that day are refused with leave_has_bookings unless cancelBookings is true.
 */
export async function addLeave(
  db: Db,
  req: Request,
  now: Date,
  p: { doctor: { id: string; bookingDays: number }; doctorName: string; body: LeaveBody; byAdmin: boolean },
) {
  const { doctor, body, byAdmin } = p;
  const today = dhakaToday(now);
  if (body.date < today || body.date > addDays(today, LEAVE_HORIZON_DAYS)) {
    throw new HttpError(422, "outside_window", `A day off must be between today and ${LEAVE_HORIZON_DAYS} days ahead`);
  }
  const firstPlannedDate = addDays(today, doctor.bookingDays);
  const insideWindow = body.date < firstPlannedDate;
  const reason = body.reason || null;
  const affected = await db
    .select({ id: appointments.id, accountUserId: patients.accountUserId, patientName: patients.fullName })
    .from(appointments)
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .where(and(eq(appointments.doctorId, doctor.id), eq(appointments.date, body.date), eq(appointments.status, "booked")));
  // Closing a day that patients already booked is short notice for them, wherever the
  // booking window stands now (it may have been shortened after they booked).
  const emergency = insideWindow || affected.length > 0;

  if (!byAdmin && insideWindow && !body.emergency) {
    throw new HttpError(
      422,
      "inside_booking_window",
      `Patients can already book up to ${addDays(firstPlannedDate, -1)}. Plan a day off from ${firstPlannedDate}, or mark it as an emergency.`,
      { bookingDays: doctor.bookingDays, firstPlannedDate },
    );
  }
  if (!byAdmin && emergency && !body.emergency) {
    throw new HttpError(
      422,
      "bookings_need_emergency",
      `${affected.length} patient(s) already booked this day, so it can only be closed as an emergency.`,
      { count: affected.length },
    );
  }
  if ((emergency || byAdmin) && (reason ?? "").length < EMERGENCY_REASON_MIN) {
    throw new HttpError(422, "reason_required", "Give a short reason for this day off");
  }
  if (!byAdmin && emergency) {
    const since = new Date(now.getTime() - EMERGENCY_LIMIT_DAYS * 24 * 60 * 60 * 1000);
    const [{ used }] = await db
      .select({ used: count() })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.action, "doctor.emergency_leave"),
          eq(auditLogs.targetId, doctor.id),
          eq(auditLogs.actorRole, "doctor"),
          gte(auditLogs.createdAt, since),
        ),
      );
    if (used >= EMERGENCY_LIMIT) {
      throw new HttpError(
        409,
        "emergency_limit",
        `You have taken ${EMERGENCY_LIMIT} emergency days off in the last ${EMERGENCY_LIMIT_DAYS} days. Ask the admin to add this one.`,
        { limit: EMERGENCY_LIMIT, days: EMERGENCY_LIMIT_DAYS },
      );
    }
  }

  if (affected.length && !body.cancelBookings) {
    throw new HttpError(409, "leave_has_bookings", `${affected.length} patient(s) are booked on that day`, {
      count: affected.length,
    });
  }

  const leave = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(doctorLeaves)
      .values({ doctorId: doctor.id, date: body.date, reason, emergency })
      .onConflictDoNothing()
      .returning();
    if (!row) throw new HttpError(409, "leave_exists", "That day is already marked as a day off");
    // Nobody can be seen that day, so its waitlist closes too.
    await tx
      .update(waitlistEntries)
      .set({ status: "cancelled" })
      .where(
        and(
          eq(waitlistEntries.doctorId, doctor.id),
          eq(waitlistEntries.date, body.date),
          inArray(waitlistEntries.status, ["waiting", "offered"]),
        ),
      );
    if (affected.length) {
      const cancelReason = emergency ? EMERGENCY_CANCEL_REASON : LEAVE_CANCEL_REASON;
      const cancelled = await tx
        .update(appointments)
        .set({
          status: "cancelled",
          cancelledAt: now,
          cancelledByUserId: req.user!.id,
          cancelReason,
        })
        .where(and(inArray(appointments.id, affected.map((a) => a.id)), eq(appointments.status, "booked")))
        .returning({ id: appointments.id });
      const done = new Set(cancelled.map((c) => c.id));
      const doctorLabel = auditDoctorName(p.doctorName);
      await notify(
        tx,
        affected
          .filter((a) => done.has(a.id))
          .map((a) => ({
            userId: a.accountUserId,
            kind: "appointment_cancelled" as const,
            title: `${doctorLabel} cancelled ${a.patientName}'s visit on ${visitDateLabel(body.date)}`,
            body: `${cancelReason}. You can book another day.`,
            link: `/appointment-details/${a.id}`,
          })),
      );
    }
    return row;
  });

  const name = auditDoctorName(p.doctorName);
  if (byAdmin) {
    await recordAudit(db, req, {
      action: "doctor.leave_by_admin",
      targetType: "doctor",
      targetId: doctor.id,
      summary: `Added a day off for ${name} on ${body.date}; ${affected.length} visit(s) cancelled`,
      metadata: { date: body.date, reason, cancelled: affected.length, emergency },
    });
  } else if (emergency) {
    await recordAudit(db, req, {
      action: "doctor.emergency_leave",
      targetType: "doctor",
      targetId: doctor.id,
      summary: `${name} took an emergency day off on ${body.date}; ${affected.length} visit(s) cancelled`,
      metadata: { date: body.date, reason, cancelled: affected.length },
    });
  }
  return { ...leaveDto(leave), cancelled: affected.length };
}

/** Upcoming days off (today and later) for a doctor, earliest first. */
export async function listLeaves(db: Db, doctorId: string, now: Date) {
  const rows = await db
    .select()
    .from(doctorLeaves)
    .where(and(eq(doctorLeaves.doctorId, doctorId), gte(doctorLeaves.date, dhakaToday(now))))
    .orderBy(doctorLeaves.date);
  return rows.map(leaveDto);
}

/** Removes a day off; visits already cancelled for it stay cancelled. Returns false when not found. */
export async function removeLeave(db: Db, doctorId: string, leaveId: string) {
  const deleted = await db
    .delete(doctorLeaves)
    .where(and(eq(doctorLeaves.id, leaveId), eq(doctorLeaves.doctorId, doctorId)))
    .returning();
  return deleted[0] ?? null;
}
