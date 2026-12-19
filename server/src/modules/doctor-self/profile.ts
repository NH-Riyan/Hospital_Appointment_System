import { asc, eq } from "drizzle-orm";
import type { Db } from "../../db/client";
import { departments, doctorDocuments, doctorSchedules, doctors } from "../../db/schema";
import { missingForSubmission } from "./completeness";

type ScheduleRow = typeof doctorSchedules.$inferSelect;

export const scheduleDto = (s: ScheduleRow) => ({
  weekday: s.weekday,
  startTime: s.startTime.slice(0, 5),
  endTime: s.endTime.slice(0, 5),
  maxPatients: s.maxPatients,
  avgMinutes: s.avgMinutes,
});

export async function buildDoctorProfile(db: Db, doctor: typeof doctors.$inferSelect) {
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
    ...(pendingDeptId ? { pendingDepartmentName: pendingDept?.name ?? null } : {}),
    schedules: schedules.map(scheduleDto),
    documents: docs,
    missing: missingForSubmission(doctor, schedules, docs),
  };
}

export async function loadDoctorProfile(db: Db, doctorId: string) {
  const [row] = await db.select().from(doctors).where(eq(doctors.id, doctorId));
  return row ? buildDoctorProfile(db, row) : null;
}
