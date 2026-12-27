import { and, asc, eq, inArray } from "drizzle-orm";
import type { Db } from "../../db/client";
import { appointments, doctorAssistants, doctors, patients, users } from "../../db/schema";
import { HttpError } from "../../lib/errors";
import { ageOn, dhakaToday } from "../../lib/time";
import { isUuid } from "../../lib/ids";
import { loadAppointments } from "../appointments/load";

export const MAX_ASSISTANTS = 5;
/** One assistant (one email) can work for at most this many doctors. */
export const MAX_DOCTORS_PER_ASSISTANT = 3;

export type AssistantItem = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  registered: boolean;
  createdAt: Date;
};

/** One assistant row as the doctor and admin see it; old rows without a stored name show the account's name. */
export function assistantItem(r: {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  createdAt: Date;
  accountName: string | null;
}): AssistantItem {
  return {
    id: r.id,
    email: r.email,
    name: r.name ?? r.accountName ?? null,
    phone: r.phone ?? null,
    registered: r.accountName != null,
    createdAt: r.createdAt,
  };
}

export async function listDoctorAssistants(db: Db, doctorId: string): Promise<AssistantItem[]> {
  const rows = await db
    .select({
      id: doctorAssistants.id,
      email: doctorAssistants.email,
      name: doctorAssistants.name,
      phone: doctorAssistants.phone,
      createdAt: doctorAssistants.createdAt,
      accountName: users.name,
    })
    .from(doctorAssistants)
    .leftJoin(users, and(eq(users.email, doctorAssistants.email), eq(users.role, "assistant")))
    .where(eq(doctorAssistants.doctorId, doctorId))
    .orderBy(asc(doctorAssistants.createdAt));
  return rows.map(assistantItem);
}

export type AssistedDoctor = { id: string; name: string; photoUrl: string | null; specialty: string | null };

/** Doctors whose assistant list holds this email, by name. */
export async function assistedDoctors(db: Db, email: string): Promise<AssistedDoctor[]> {
  return db
    .select({ id: doctors.id, name: users.name, photoUrl: users.photoUrl, specialty: doctors.specialty })
    .from(doctorAssistants)
    .innerJoin(doctors, eq(doctors.id, doctorAssistants.doctorId))
    .innerJoin(users, eq(users.id, doctors.userId))
    .where(eq(doctorAssistants.email, email.toLowerCase()))
    .orderBy(asc(users.name));
}

/** Throws 404 unless this assistant email works for the doctor (404, not 403: no probing of doctor ids). */
export async function requireAssisting(db: Db, email: string, doctorId: string) {
  if (!isUuid(doctorId)) throw new HttpError(404, "not_found", "Doctor not found");
  const [row] = await db
    .select({ id: doctorAssistants.id })
    .from(doctorAssistants)
    .where(and(eq(doctorAssistants.doctorId, doctorId), eq(doctorAssistants.email, email.toLowerCase())));
  if (!row) throw new HttpError(404, "not_found", "Doctor not found");
}

/** An appointment of a doctor this assistant works for, or 404. */
export async function assistantAppointment(db: Db, email: string, id: string) {
  if (!isUuid(id)) throw new HttpError(404, "not_found", "Appointment not found");
  const [row] = await db
    .select({ id: appointments.id, doctorId: appointments.doctorId, date: appointments.date, serialNo: appointments.serialNo })
    .from(appointments)
    .innerJoin(
      doctorAssistants,
      and(eq(doctorAssistants.doctorId, appointments.doctorId), eq(doctorAssistants.email, email.toLowerCase())),
    )
    .where(eq(appointments.id, id));
  if (!row) throw new HttpError(404, "not_found", "Appointment not found");
  return row;
}

export type AssistantVisitDto = {
  id: string;
  date: string;
  serialNo: number;
  type: "consultation" | "report_review";
  status: typeof appointments.$inferSelect.status;
  estimatedTime: string | null;
  checkedInAt: string | null;
  completedAt: string | null;
  cancelReason: string | null;
  /** Only what an assistant needs to recognise the patient: no notes, records or prescriptions. */
  patient: {
    id: string;
    fullName: string;
    patientCode: string;
    dob: string | null;
    age: number | null;
    gender: string | null;
    /** The patient profile's phone and, if different, the phone of the account that booked. */
    phones: string[];
  };
};

/** One doctor's appointments on a day, in serial order, in the assistant's lean shape. */
export async function assistantDay(db: Db, doctorId: string, date: string, now: Date): Promise<AssistantVisitDto[]> {
  const items = await loadAppointments(db, and(eq(appointments.doctorId, doctorId), eq(appointments.date, date)), [
    asc(appointments.serialNo),
  ]);
  if (items.length === 0) return [];
  const ids = [...new Set(items.map((a) => a.patient.id))];
  const extra = await db
    .select({ id: patients.id, dob: patients.dob, gender: patients.gender, phone: patients.phone, accountPhone: users.phone })
    .from(patients)
    .innerJoin(users, eq(users.id, patients.accountUserId))
    .where(inArray(patients.id, ids));
  const byId = new Map(extra.map((p) => [p.id, p]));
  const today = dhakaToday(now);
  return items.map((a) => {
    const p = byId.get(a.patient.id);
    const phones = [...new Set([p?.phone, p?.accountPhone].map((x) => x?.trim()).filter((x): x is string => Boolean(x)))];
    return {
      id: a.id,
      date: a.date,
      serialNo: a.serialNo,
      type: a.type,
      status: a.status,
      estimatedTime: a.estimatedTime,
      checkedInAt: a.checkedInAt,
      completedAt: a.completedAt,
      cancelReason: a.cancelReason,
      patient: {
        id: a.patient.id,
        fullName: a.patient.fullName,
        patientCode: a.patient.patientCode,
        dob: p?.dob ?? null,
        age: p?.dob ? ageOn(p.dob, today) : null,
        gender: p?.gender ?? null,
        phones,
      },
    };
  });
}
