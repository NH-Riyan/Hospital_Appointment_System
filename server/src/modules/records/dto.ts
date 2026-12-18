import { eq } from "drizzle-orm";
import type { Db } from "../../db/client";
import { doctors, medicalRecords, users } from "../../db/schema";

export const CATEGORIES = ["blood_test", "xray", "mri", "ct_scan", "prescription", "other"] as const;

export type RecordDto = {
  id: string;
  patientId: string;
  category: (typeof CATEGORIES)[number];
  title: string;
  testDate: string | null;
  facility: string | null;
  mimeType: string;
  sizeBytes: number;
  source: "patient" | "hospital";
  relatedDoctorName: string | null;
  createdAt: string;
};

/** Shared by records and appointments: the record columns a client may see (never the file key or a URL). */
export function selectRecordDtos(db: Db) {
  return db
    .select({
      id: medicalRecords.id,
      patientId: medicalRecords.patientId,
      category: medicalRecords.category,
      title: medicalRecords.title,
      testDate: medicalRecords.testDate,
      facility: medicalRecords.facility,
      mimeType: medicalRecords.mimeType,
      sizeBytes: medicalRecords.sizeBytes,
      source: medicalRecords.source,
      relatedDoctorName: users.name,
      createdAt: medicalRecords.createdAt,
    })
    .from(medicalRecords)
    .leftJoin(doctors, eq(doctors.id, medicalRecords.relatedDoctorId))
    .leftJoin(users, eq(users.id, doctors.userId));
}

export function toRecordDto(r: Awaited<ReturnType<typeof selectRecordDtos>>[number]): RecordDto {
  return { ...r, relatedDoctorName: r.relatedDoctorName ?? null, createdAt: r.createdAt.toISOString() };
}
