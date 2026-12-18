import { eq, inArray, type SQL } from "drizzle-orm";
import type { Db } from "../../db/client";
import { appointmentRecords, appointments, doctorSchedules, doctors, medicalRecords, patients, users } from "../../db/schema";
import { estimatedTime, weekdayOf } from "../../lib/time";
import { selectRecordDtos, toRecordDto, type RecordDto } from "../records/dto";

export type AppointmentDto = {
  id: string;
  date: string;
  serialNo: number;
  estimatedTime: string | null;
  type: "consultation" | "report_review";
  status: typeof appointments.$inferSelect.status;
  fee: number;
  notes: string | null;
  doctor: { id: string; name: string; specialty: string | null; photoUrl: string | null };
  patient: { id: string; fullName: string; patientCode: string };
  records: RecordDto[];
  createdAt: string;
};

/**
 * Loads appointments matching `where` as DTOs, in the order given by `orderBy`.
 * Fixed number of queries regardless of result size: appointments (joined to doctor and
 * patient), schedules for the involved doctors, and records for all appointments at once.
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
      createdAt: appointments.createdAt,
      doctorId: doctors.id,
      doctorName: users.name,
      specialty: doctors.specialty,
      photoUrl: users.photoUrl,
      patientId: patients.id,
      patientName: patients.fullName,
      patientCode: patients.patientCode,
    })
    .from(appointments)
    .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
    .innerJoin(users, eq(users.id, doctors.userId))
    .innerJoin(patients, eq(patients.id, appointments.patientId))
    .where(where)
    .$dynamic();
  const rows = await (orderBy.length > 0 ? query.orderBy(...orderBy) : query);
  if (rows.length === 0) return [];

  const doctorIds = [...new Set(rows.map((r) => r.doctorId))];
  const schedules = await db.select().from(doctorSchedules).where(inArray(doctorSchedules.doctorId, doctorIds));
  const scheduleOf = new Map(schedules.map((s) => [`${s.doctorId}:${s.weekday}`, s]));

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
  for (const list of recordsOf.values()) list.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

  return rows.map((r) => {
    const sched = scheduleOf.get(`${r.doctorId}:${weekdayOf(r.date)}`);
    return {
      id: r.id,
      date: r.date,
      serialNo: r.serialNo,
      estimatedTime: sched ? estimatedTime(sched.startTime, r.serialNo, sched.avgMinutes) : null,
      type: r.type,
      status: r.status,
      fee: r.fee,
      notes: r.notes,
      doctor: { id: r.doctorId, name: r.doctorName, specialty: r.specialty, photoUrl: r.photoUrl },
      patient: { id: r.patientId, fullName: r.patientName, patientCode: r.patientCode },
      records: recordsOf.get(r.id) ?? [],
      createdAt: r.createdAt.toISOString(),
    };
  });
}

