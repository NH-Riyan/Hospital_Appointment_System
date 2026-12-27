import { Router, type RequestHandler } from "express";
import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { AppDeps } from "../../app";
import { appointments, departments, doctorDocuments, doctorReviews, doctors, patients, users } from "../../db/schema";
import { auditDoctorName, recordAudit } from "../../lib/audit";
import { HttpError } from "../../lib/errors";
import { isUuid } from "../../lib/ids";
import { escapeLike } from "../../lib/like";
import { dhakaToday } from "../../lib/time";
import { parse } from "../../lib/validate";
import { loadDoctorProfile, scheduleDto } from "../doctor-self/profile";
import { applyScheduleChange } from "../doctors/schedule-change";
import { listDoctorAssistants } from "../assistants/service";
import { loadScheduleState, promoteDueScheduleChanges } from "../doctors/schedules";
import { addLeave, leaveBodySchema, listLeaves, removeLeave } from "../doctors/leaves";

const STATUSES = ["draft", "pending", "approved", "rejected", "suspended"] as const;
const DOC_URL_TTL_SECONDS = 300;
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const listQuery = z.object({
  status: z.preprocess(blankToUndefined, z.enum(STATUSES).optional()),
  q: z.preprocess(blankToUndefined, z.string().trim().min(1).max(100).optional()),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
const rejectSchema = z.object({ reason: z.string().trim().min(5).max(500) }).strict();
const suspendSchema = z.object({ reason: z.string().trim().min(1).max(500).optional() }).strict();
const rejectChangesSchema = z.object({ note: z.string().trim().min(1).max(500) }).strict();

type Status = (typeof STATUSES)[number];

export function adminDoctorsRouter(deps: AppDeps, guard: RequestHandler[]): Router {
  const { db, storage } = deps;
  const router = Router();
  const notFound = () => new HttpError(404, "not_found", "Doctor not found");

  function idParam(raw: unknown): string {
    const id = String(raw);
    if (!isUuid(id)) throw notFound();
    return id;
  }

  async function detail(id: string) {
    const profile = await loadDoctorProfile(db, id, dhakaToday(deps.now()));
    if (!profile) throw notFound();
    const [row] = await db
      .select({ name: users.name, email: users.email, phone: users.phone, photoUrl: users.photoUrl })
      .from(doctors)
      .innerJoin(users, eq(users.id, doctors.userId))
      .where(eq(doctors.id, id));
    return { ...profile, name: row.name, email: row.email, phone: row.phone, photoUrl: row.photoUrl };
  }

  // One conditional UPDATE so concurrent admin actions cannot double-apply.
  async function transition(id: string, from: Status, set: Partial<typeof doctors.$inferInsert>) {
    const updated = await db
      .update(doctors)
      .set(set)
      .where(and(eq(doctors.id, id), eq(doctors.status, from)))
      .returning({ id: doctors.id });
    if (updated.length === 0) {
      const [exists] = await db.select({ id: doctors.id }).from(doctors).where(eq(doctors.id, id));
      if (!exists) throw notFound();
      throw new HttpError(409, "invalid_transition", `Doctor is not ${from}`);
    }
    return detail(id);
  }

  router.get("/admin/doctors", ...guard, async (req, res) => {
    const { status, q, page, limit } = parse(listQuery, req.query);
    const conditions: SQL[] = [];
    if (status) conditions.push(eq(doctors.status, status));
    if (q) {
      const pat = `%${escapeLike(q)}%`;
      conditions.push(or(ilike(users.name, pat), ilike(users.email, pat), ilike(doctors.bmdcRegNo, pat))!);
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(doctors)
      .innerJoin(users, eq(users.id, doctors.userId))
      .where(where);

    const [counts] = await db
      .select({
        all: sql<number>`count(*)::int`,
        pending: sql<number>`(count(*) filter (where ${doctors.status} = 'pending'))::int`,
        approved: sql<number>`(count(*) filter (where ${doctors.status} = 'approved'))::int`,
        rejected: sql<number>`(count(*) filter (where ${doctors.status} = 'rejected'))::int`,
        suspended: sql<number>`(count(*) filter (where ${doctors.status} = 'suspended'))::int`,
      })
      .from(doctors);

    const rows = await db
      .select({
        id: doctors.id,
        name: users.name,
        email: users.email,
        specialty: doctors.specialty,
        departmentName: departments.name,
        bmdcRegNo: doctors.bmdcRegNo,
        status: doctors.status,
        submittedAt: doctors.submittedAt,
        photoUrl: users.photoUrl,
      })
      .from(doctors)
      .innerJoin(users, eq(users.id, doctors.userId))
      .leftJoin(departments, eq(departments.id, doctors.departmentId))
      .where(where)
      .orderBy(sql`${doctors.submittedAt} asc nulls last`, asc(users.name), asc(doctors.id))
      .limit(limit)
      .offset((page - 1) * limit);

    res.json({
      items: rows.map((r) => ({ ...r, submittedAt: r.submittedAt?.toISOString() ?? null })),
      total,
      page,
      limit,
      counts,
    });
  });

  router.get("/admin/doctors/change-requests", ...guard, async (_req, res) => {
    const rows = await db
      .select({
        id: doctors.id,
        name: users.name,
        photoUrl: users.photoUrl,
        departmentId: doctors.departmentId,
        specialty: doctors.specialty,
        degrees: doctors.degrees,
        bmdcRegNo: doctors.bmdcRegNo,
        experienceYears: doctors.experienceYears,
        consultationFee: doctors.consultationFee,
        reportReviewFee: doctors.reportReviewFee,
        bio: doctors.bio,
        bookingDays: doctors.bookingDays,
        pendingChanges: doctors.pendingChanges,
        pendingChangesAt: doctors.pendingChangesAt,
      })
      .from(doctors)
      .innerJoin(users, eq(users.id, doctors.userId))
      .where(and(eq(doctors.status, "approved"), isNotNull(doctors.pendingChanges)))
      .orderBy(asc(doctors.pendingChangesAt), asc(users.name));

    const deptIds = new Set<string>();
    for (const r of rows) {
      if (r.pendingChanges?.departmentId) {
        if (r.departmentId) deptIds.add(r.departmentId);
        deptIds.add(r.pendingChanges.departmentId);
      }
    }
    const deptMap = new Map<string, string>();
    if (deptIds.size > 0) {
      const depts = await db
        .select({ id: departments.id, name: departments.name })
        .from(departments)
        .where(inArray(departments.id, [...deptIds]));
      for (const d of depts) deptMap.set(d.id, d.name);
    }

    // Today's weekly hours, for doctors asking to change them.
    const withSchedules = rows.filter((r) => r.pendingChanges?.schedules).map((r) => r.id);
    const today = dhakaToday(deps.now());
    for (const id of withSchedules) await promoteDueScheduleChanges(db, today, id);
    const scheduleState = withSchedules.length ? await loadScheduleState(db, withSchedules) : null;
    const sortedDtos = (list: Iterable<Parameters<typeof scheduleDto>[0]>) =>
      [...list].sort((a, b) => a.weekday - b.weekday).map(scheduleDto);

    res.json(
      rows.map((r) => {
        const pc = r.pendingChanges ?? {};
        const current: Record<string, unknown> = {};
        const pending: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(pc)) {
          if (v === undefined) continue;
          current[k] = (r as Record<string, unknown>)[k] ?? null;
          pending[k] = v;
        }
        if (pc.schedules !== undefined) {
          current.schedules = sortedDtos(scheduleState?.current.get(r.id)?.values() ?? []);
          pending.schedules = sortedDtos(pc.schedules);
        }
        if (pc.departmentId !== undefined) {
          current.departmentName = r.departmentId ? (deptMap.get(r.departmentId) ?? null) : null;
          pending.departmentName = deptMap.get(pc.departmentId) ?? null;
        }
        return {
          id: r.id,
          name: r.name,
          photoUrl: r.photoUrl,
          pendingChangesAt: r.pendingChangesAt?.toISOString() ?? null,
          current,
          pending,
        };
      }),
    );
  });

  router.get("/admin/doctors/:id", ...guard, async (req, res) => {
    res.json(await detail(idParam(req.params.id)));
  });

  // Days off the admin manages for a doctor, e.g. an emergency beyond the doctor's own limit.
  async function doctorForLeave(raw: unknown) {
    const id = idParam(raw);
    const [row] = await db
      .select({ id: doctors.id, bookingDays: doctors.bookingDays, status: doctors.status, name: users.name })
      .from(doctors)
      .innerJoin(users, eq(users.id, doctors.userId))
      .where(eq(doctors.id, id));
    if (!row) throw notFound();
    return row;
  }

  router.get("/admin/doctors/:id/leaves", ...guard, async (req, res) => {
    const doctor = await doctorForLeave(req.params.id);
    res.json(await listLeaves(db, doctor.id, deps.now()));
  });

  router.get("/admin/doctors/:id/assistants", ...guard, async (req, res) => {
    const doctor = await doctorForLeave(req.params.id);
    res.json(await listDoctorAssistants(db, doctor.id));
  });

  router.post("/admin/doctors/:id/leaves", ...guard, async (req, res) => {
    const doctor = await doctorForLeave(req.params.id);
    const body = parse(leaveBodySchema.omit({ emergency: true }), req.body ?? {});
    const result = await addLeave(db, req, deps.now(), { doctor, doctorName: doctor.name, body, byAdmin: true });
    res.status(201).json(result);
  });

  router.delete("/admin/doctors/:id/leaves/:leaveId", ...guard, async (req, res) => {
    const doctor = await doctorForLeave(req.params.id);
    const leaveId = String(req.params.leaveId);
    const missing = new HttpError(404, "not_found", "Day off not found");
    if (!isUuid(leaveId)) throw missing;
    const removed = await removeLeave(db, doctor.id, leaveId);
    if (!removed) throw missing;
    await recordAudit(db, req, {
      action: "doctor.leave_removed_by_admin",
      targetType: "doctor",
      targetId: doctor.id,
      summary: `Reopened ${removed.date} for ${auditDoctorName(doctor.name)}`,
      metadata: { date: removed.date },
    });
    res.status(204).end();
  });

  // Every review of a doctor, removed ones included, with who wrote it, for moderation.
  router.get("/admin/doctors/:id/reviews", ...guard, async (req, res) => {
    const doctor = await doctorForLeave(req.params.id);
    const rows = await db
      .select({
        appointmentId: doctorReviews.appointmentId,
        rating: doctorReviews.rating,
        comment: doctorReviews.comment,
        removedAt: doctorReviews.removedAt,
        createdAt: doctorReviews.createdAt,
        visitDate: appointments.date,
        patientName: patients.fullName,
        patientCode: patients.patientCode,
      })
      .from(doctorReviews)
      .innerJoin(appointments, eq(appointments.id, doctorReviews.appointmentId))
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .where(eq(doctorReviews.doctorId, doctor.id))
      .orderBy(desc(doctorReviews.createdAt))
      .limit(100);
    res.json(
      rows.map((r) => ({
        appointmentId: r.appointmentId,
        rating: r.rating,
        comment: r.comment,
        removed: r.removedAt !== null,
        createdAt: r.createdAt.toISOString(),
        visitDate: r.visitDate,
        patient: { fullName: r.patientName, patientCode: r.patientCode },
      })),
    );
  });

  const removeReviewBody = z.object({ reason: z.string().trim().max(200).optional() }).strict();
  router.post("/admin/doctors/:id/reviews/:appointmentId/remove", ...guard, async (req, res) => {
    const doctor = await doctorForLeave(req.params.id);
    const appointmentId = String(req.params.appointmentId);
    const missing = new HttpError(404, "not_found", "Review not found");
    if (!isUuid(appointmentId)) throw missing;
    const { reason } = parse(removeReviewBody, req.body ?? {});
    const [removed] = await db
      .update(doctorReviews)
      .set({ removedAt: deps.now() })
      .where(
        and(
          eq(doctorReviews.appointmentId, appointmentId),
          eq(doctorReviews.doctorId, doctor.id),
          isNull(doctorReviews.removedAt),
        ),
      )
      .returning({ rating: doctorReviews.rating, comment: doctorReviews.comment });
    if (!removed) throw missing;
    await recordAudit(db, req, {
      action: "doctor.review_removed",
      targetType: "doctor",
      targetId: doctor.id,
      summary: `Removed a ${removed.rating}-star review of ${auditDoctorName(doctor.name)}`,
      metadata: { appointmentId, rating: removed.rating, comment: removed.comment, reason: reason || null },
    });
    res.status(204).end();
  });

  router.get("/admin/doctors/:id/documents/:docId/url", ...guard, async (req, res) => {
    const id = idParam(req.params.id);
    const docId = String(req.params.docId);
    const missing = new HttpError(404, "not_found", "Document not found");
    if (!isUuid(docId)) throw missing;
    const [doc] = await db
      .select({ fileKey: doctorDocuments.fileKey })
      .from(doctorDocuments)
      .where(and(eq(doctorDocuments.id, docId), eq(doctorDocuments.doctorId, id)));
    if (!doc) throw missing;
    res.json({ url: storage.signedUrl(doc.fileKey, DOC_URL_TTL_SECONDS), expiresIn: DOC_URL_TTL_SECONDS });
  });

  router.post("/admin/doctors/:id/approve", ...guard, async (req, res) => {
    const id = idParam(req.params.id);
    const profile = await loadDoctorProfile(db, id, dhakaToday(deps.now()));
    if (!profile) throw notFound();
    if (profile.status !== "pending") {
      throw new HttpError(409, "invalid_transition", "Doctor is not pending");
    }
    if (profile.missing.length > 0) {
      throw new HttpError(422, "incomplete_profile", "Profile is incomplete", profile.missing);
    }
    const updated = await transition(id, "pending", { status: "approved", approvedAt: deps.now(), rejectionReason: null });
    await recordAudit(db, req, {
      action: "doctor.approve",
      targetType: "doctor",
      targetId: id,
      summary: `Approved ${auditDoctorName(updated.name)}`,
    });
    res.json(updated);
  });

  router.post("/admin/doctors/:id/reject", ...guard, async (req, res) => {
    const id = idParam(req.params.id);
    const { reason } = parse(rejectSchema, req.body);
    const updated = await transition(id, "pending", { status: "rejected", rejectionReason: reason });
    await recordAudit(db, req, {
      action: "doctor.reject",
      targetType: "doctor",
      targetId: id,
      summary: `Rejected ${auditDoctorName(updated.name)}`,
      metadata: { reason },
    });
    res.json(updated);
  });

  router.post("/admin/doctors/:id/suspend", ...guard, async (req, res) => {
    const id = idParam(req.params.id);
    const { reason } = parse(suspendSchema, req.body ?? {});
    const updated = await transition(id, "approved", { status: "suspended" });
    await recordAudit(db, req, {
      action: "doctor.suspend",
      targetType: "doctor",
      targetId: id,
      summary: `Suspended ${auditDoctorName(updated.name)}`,
      metadata: reason ? { reason } : null,
    });
    res.json(updated);
  });

  router.post("/admin/doctors/:id/reinstate", ...guard, async (req, res) => {
    const id = idParam(req.params.id);
    const updated = await transition(id, "suspended", { status: "approved" });
    await recordAudit(db, req, {
      action: "doctor.reinstate",
      targetType: "doctor",
      targetId: id,
      summary: `Reinstated ${auditDoctorName(updated.name)}`,
    });
    res.json(updated);
  });

  router.post("/admin/doctors/:id/changes/approve", ...guard, async (req, res) => {
    const id = idParam(req.params.id);
    const [doc] = await db.select().from(doctors).where(eq(doctors.id, id));
    if (!doc) throw notFound();
    const pc = doc.pendingChanges;
    if (!pc || Object.keys(pc).length === 0) {
      throw new HttpError(409, "no_pending_changes", "Doctor has no pending profile changes");
    }

    const apply: Partial<typeof doctors.$inferInsert> = {};
    if (pc.departmentId !== undefined) apply.departmentId = pc.departmentId;
    if (pc.specialty !== undefined) apply.specialty = pc.specialty;
    if (pc.degrees !== undefined) apply.degrees = pc.degrees;
    if (pc.bmdcRegNo !== undefined) apply.bmdcRegNo = pc.bmdcRegNo;
    if (pc.experienceYears !== undefined) apply.experienceYears = pc.experienceYears;
    if (pc.consultationFee !== undefined) apply.consultationFee = pc.consultationFee;
    if (pc.reportReviewFee !== undefined) apply.reportReviewFee = pc.reportReviewFee;
    if (pc.bio !== undefined) apply.bio = pc.bio;
    if (pc.bookingDays !== undefined) apply.bookingDays = pc.bookingDays;

    // New weekly hours go in the same way a doctor's own change would: at once, or from the
    // first date no booked visit is affected. If booked visits now block them, nothing applies.
    if (pc.schedules !== undefined) {
      await applyScheduleChange(
        db,
        { id: doc.id, bookingDays: pc.bookingDays ?? doc.bookingDays },
        pc.schedules,
        dhakaToday(deps.now()),
        deps.now(),
      );
    }

    const updated = await db
      .update(doctors)
      .set({
        ...apply,
        pendingChanges: null,
        pendingChangesAt: null,
        changesReviewNote: null,
      })
      .where(and(eq(doctors.id, id), isNotNull(doctors.pendingChanges)))
      .returning({ id: doctors.id });
    if (updated.length === 0) {
      throw new HttpError(409, "no_pending_changes", "Doctor has no pending profile changes");
    }
    const updatedDetail = await detail(id);
    await recordAudit(db, req, {
      action: "doctor.changes_approve",
      targetType: "doctor",
      targetId: id,
      summary: `Approved profile changes for ${auditDoctorName(updatedDetail.name)}`,
      metadata: { fields: Object.keys(pc), changes: pc },
    });
    res.json(updatedDetail);
  });

  router.post("/admin/doctors/:id/changes/reject", ...guard, async (req, res) => {
    const id = idParam(req.params.id);
    const { note } = parse(rejectChangesSchema, req.body);
    const updated = await db
      .update(doctors)
      .set({
        pendingChanges: null,
        pendingChangesAt: null,
        changesReviewNote: note,
      })
      .where(and(eq(doctors.id, id), isNotNull(doctors.pendingChanges)))
      .returning({ id: doctors.id });
    if (updated.length === 0) {
      const [exists] = await db.select({ id: doctors.id }).from(doctors).where(eq(doctors.id, id));
      if (!exists) throw notFound();
      throw new HttpError(409, "no_pending_changes", "Doctor has no pending profile changes");
    }
    const updatedDetail = await detail(id);
    await recordAudit(db, req, {
      action: "doctor.changes_reject",
      targetType: "doctor",
      targetId: id,
      summary: `Rejected profile changes for ${auditDoctorName(updatedDetail.name)}`,
      metadata: { note },
    });
    res.json(updatedDetail);
  });

  return router;
}
