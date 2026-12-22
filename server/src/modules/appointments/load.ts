import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "../../db/client";
import {
  appointmentRecords,
  appointments,
  departments,
  doctors,
  medicalRecords,
  patients,
  users,
} from "../../db/schema";
import { estimatedTime } from "../../lib/time";
import { loadScheduleState, sessionOn } from "../doctors/schedules";
import { selectRecordDtos, toRecordDto, type RecordDto } from "../records/dto";
import { loadPrescriptions, type PrescriptionDto } from "./prescription";
import { loadReviews, type ReviewDto } from "./review";

export type AppointmentDto = {
  id: string;
  date: string;
  serialNo: number;
  estimatedTime: string | null;
  session: { startTime: string; endTime: string; avgMinutes: number } | null;
  type: "consultation" | "report_review";
  status: typeof appointments.$inferSelect.status;
  fee: number;
  notes: string | null;
  /**
   * For an open visit (booked, checked in or being seen): patients still waiting or being
   * seen with a lower serial, the serial now with the doctor (null when nobody is), how many
   * the doctor has finished, and all non-cancelled bookings of that session.
   */
  queue: { ahead: number; nowServing: number | null; seen: number; totalBooked: number } | null;
  doctor: {
    id: string;
    name: string;
    specialty: string | null;
    degrees: string | null;
    departmentName: string | null;
    photoUrl: string | null;
  };
  patient: { id: string; fullName: string; patientCode: string };
  records: RecordDto[];
  /** Written by the doctor during or after the visit; null until then. */
  prescription: PrescriptionDto | null;
  /** The patient's rating of this visit, if they left one. */
  review: ReviewDto | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  completedAt: string | null;
  /** When the patient was marked as arrived. */
  checkedInAt: string | null;
  createdAt: string;
};

/**
 * Loads appointments matching `where` as DTOs, in the order given by `orderBy`.
 * Fixed number of queries regardless of result size: appointments (joined to doctor,
 * department and patient), schedules for the involved doctors, grouped queue counts
 * for booked appointments, and records for all appointments at once.
 */
export async function loadAppointments(db: Db, where: SQL | undefined, orderBy: SQL[] = []): Promise<AppointmentDto[]> {
  const query = db
    .select({
      id: appointments.id,
      date: appointments.date,
      serialNo: appointments.serialNo,
      type: appointments.type,
      status: appointments.status,
      fee: appointments.fee,
      notes: appointments.notes,
      cancelledAt: appointments.cancelledAt,
      cancelReason: appointments.cancelReason,
      completedAt: appointments.completedAt,
      checkedInAt: appointments.checkedInAt,
      createdAt: appointments.createdAt,
      doctorId: doctors.id,
      doctorName: users.name,
      specialty: doctors.specialty,
      degrees: doctors.degrees,
      departmentName: departments.name,
      photoUrl: users.photoUrl,
      patientId: patients.id,
      patientName: patients.fullName,
      patientCode: patients.patientCode,
    })
    .from(appointments)
    .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
    .innerJoin(users, eq(users.id, doctors.userId))
    .leftJoin(departments, eq(departments.id, doctors.departmentId))
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .where(where)
    .$dynamic();
  const rows = await (orderBy.length > 0 ? query.orderBy(...orderBy) : query);
  if (rows.length === 0) return [];

  const doctorIds = [...new Set(rows.map((r) => r.doctorId))];
  const scheduleState = await loadScheduleState(db, doctorIds);

  const OPEN = ["booked", "checked_in", "in_progress"];
  const openIds = new Set(rows.filter((r) => OPEN.includes(r.status)).map((r) => r.id));
  const queueOf = new Map<string, NonNullable<AppointmentDto["queue"]>>();
  // Non-cancelled bookings with a lower serial the same day: sets the estimated time.
  const beforeOf = new Map<string, number>();
  if (rows.length > 0) {
    const peer = alias(appointments, "peer");
    const queueRows = await db
      .select({
        id: appointments.id,
        before: sql<number>`count(*) filter (where ${peer.status} <> 'cancelled' and ${peer.serialNo} < ${appointments.serialNo})`.mapWith(
          Number,
        ),
        ahead: sql<number>`count(*) filter (where ${peer.status} in ('booked', 'checked_in', 'in_progress') and ${peer.serialNo} < ${appointments.serialNo})`.mapWith(
          Number,
        ),
        nowServing: sql<number | null>`max(${peer.serialNo}) filter (where ${peer.status} = 'in_progress')`,
        seen: sql<number>`count(*) filter (where ${peer.status} = 'completed')`.mapWith(Number),
        totalBooked: sql<number>`count(*) filter (where ${peer.status} <> 'cancelled')`.mapWith(Number),
      })
      .from(appointments)
      .innerJoin(peer, and(eq(peer.doctorId, appointments.doctorId), eq(peer.date, appointments.date)))
      .where(inArray(appointments.id, rows.map((r) => r.id)))
      .groupBy(appointments.id);
    for (const q of queueRows) {
      beforeOf.set(q.id, q.before);
      if (!openIds.has(q.id)) continue;
      queueOf.set(q.id, {
        ahead: q.ahead,
        nowServing: q.nowServing === null ? null : Number(q.nowServing),
        seen: q.seen,
        totalBooked: q.totalBooked,
      });
    }
  }

  const links = await db
    .select({ appointmentId: appointmentRecords.appointmentId, recordId: appointmentRecords.recordId })
    .from(appointmentRecords)
    .where(inArray(appointmentRecords.appointmentId, rows.map((r) => r.id)));
  const recordsById = new Map<string, RecordDto>();
  if (links.length > 0) {
    const recs = await selectRecordDtos(db).where(inArray(medicalRecords.id, [...new Set(links.map((l) => l.recordId))]));
    for (const r of recs) recordsById.set(r.id, toRecordDto(r));
  }
  const recordsOf = new Map<string, RecordDto[]>();
  for (const l of links) {
    const rec = recordsById.get(l.recordId);
    if (!rec) continue;
    const list = recordsOf.get(l.appointmentId) ?? [];
    list.push(rec);
    recordsOf.set(l.appointmentId, list);
  }
  const prescriptionOf = await loadPrescriptions(db, rows.map((r) => r.id));
  const reviewOf = await loadReviews(db, rows.map((r) => r.id));

  for (const list of recordsOf.values()) list.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

  return rows.map((r) => {
    const sched = sessionOn(scheduleState, r.doctorId, r.date);
    return {
      id: r.id,
      date: r.date,
      serialNo: r.serialNo,
      estimatedTime: sched ? estimatedTime(sched.startTime, beforeOf.get(r.id) ?? 0, sched.avgMinutes) : null,
      session: sched
        ? {
            startTime: sched.startTime.slice(0, 5),
            endTime: sched.endTime.slice(0, 5),
            avgMinutes: sched.avgMinutes,
          }
        : null,
      type: r.type,
      status: r.status,
      fee: r.fee,
      notes: r.notes,
      queue: OPEN.includes(r.status) ? (queueOf.get(r.id) ?? { ahead: 0, nowServing: null, seen: 0, totalBooked: 1 }) : null,
      doctor: {
        id: r.doctorId,
        name: r.doctorName,
        specialty: r.specialty,
        degrees: r.degrees,
        departmentName: r.departmentName ?? null,
        photoUrl: r.photoUrl,
      },
      patient: { id: r.patientId, fullName: r.patientName, patientCode: r.patientCode },
      records: recordsOf.get(r.id) ?? [],
      prescription: prescriptionOf.get(r.id) ?? null,
      review: reviewOf.get(r.id) ?? null,
      cancelledAt: r.cancelledAt ? r.cancelledAt.toISOString() : null,
      cancelReason: r.cancelReason ?? null,
      completedAt: r.completedAt ? r.completedAt.toISOString() : null,
      checkedInAt: r.checkedInAt ? r.checkedInAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    };
  });
}

