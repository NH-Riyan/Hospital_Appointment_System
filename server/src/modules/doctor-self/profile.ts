import { asc, eq } from "drizzle-orm";
import type { Db } from "../../db/client";
import { departments, doctorDocuments, doctorScheduleChanges, doctorSchedules, doctors } from "../../db/schema";
import { promoteDueScheduleChanges } from "../doctors/schedules";
import { missingForSubmission } from "./completeness";

type ScheduleRow = Pick<typeof doctorSchedules.$inferSelect, "weekday" | "startTime" | "endTime" | "maxPatients" | "avgMinutes">;

export const scheduleDto = (s: ScheduleRow) => ({
  weekday: s.weekday,
  startTime: s.startTime.slice(0, 5),
  endTime: s.endTime.slice(0, 5),
  maxPatients: s.maxPatients,
  avgMinutes: s.avgMinutes,
});

/** The weekly schedule that will replace the current one, and from which date, if a change is waiting. */
export async function upcomingSchedule(db: Db, doctorId: string) {
  const [change] = await db.select().from(doctorScheduleChanges).where(eq(doctorScheduleChanges.doctorId, doctorId));
  if (!change) return null;
  return {
    effectiveFrom: change.effectiveFrom,
    schedules: [...change.schedules].sort((a, b) => a.weekday - b.weekday).map(scheduleDto),
  };
}

export async function buildDoctorProfile(db: Db, doctor: typeof doctors.$inferSelect, today: string) {
  await promoteDueScheduleChanges(db, today, doctor.id);
  const [dept] = doctor.departmentId
    ? await db.select({ name: departments.name }).from(departments).where(eq(departments.id, doctor.departmentId))
    : [];
  const pendingDeptId = doctor.pendingChanges?.departmentId;
  const [pendingDept] = pendingDeptId
    ? await db.select({ name: departments.name }).from(departments).where(eq(departments.id, pendingDeptId))
    : [];
  const schedules = await db
    .select()
    .from(doctorSchedules)
    .where(eq(doctorSchedules.doctorId, doctor.id))
    .orderBy(asc(doctorSchedules.weekday));
  const docs = await db
    .select({ id: doctorDocuments.id, label: doctorDocuments.label, mimeType: doctorDocuments.mimeType })
    .from(doctorDocuments)
    .where(eq(doctorDocuments.doctorId, doctor.id))
    .orderBy(asc(doctorDocuments.createdAt));
  return {
    id: doctor.id,
    departmentId: doctor.departmentId,
    departmentName: dept?.name ?? null,
    specialty: doctor.specialty,
    degrees: doctor.degrees,
    bmdcRegNo: doctor.bmdcRegNo,
    experienceYears: doctor.experienceYears,
    consultationFee: doctor.consultationFee,
    reportReviewFee: doctor.reportReviewFee,
    bio: doctor.bio,
    status: doctor.status,
    rejectionReason: doctor.rejectionReason,
    submittedAt: doctor.submittedAt?.toISOString() ?? null,
    approvedAt: doctor.approvedAt?.toISOString() ?? null,
    pendingChanges: doctor.pendingChanges ?? null,
    pendingChangesAt: doctor.pendingChangesAt?.toISOString() ?? null,
    changesReviewNote: doctor.changesReviewNote ?? null,
    bookingDays: doctor.bookingDays,
    ...(pendingDeptId ? { pendingDepartmentName: pendingDept?.name ?? null } : {}),
    schedules: schedules.map(scheduleDto),
    upcomingSchedule: await upcomingSchedule(db, doctor.id),
    documents: docs,
    missing: missingForSubmission(doctor, schedules, docs),
  };
}

export async function loadDoctorProfile(db: Db, doctorId: string, today: string) {
  const [row] = await db.select().from(doctors).where(eq(doctors.id, doctorId));
  return row ? buildDoctorProfile(db, row, today) : null;
}
