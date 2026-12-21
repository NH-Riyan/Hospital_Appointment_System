import { inArray } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../../db/client";
import { prescriptions, type PrescriptionMedicine } from "../../db/schema";
import { isDateString } from "../../lib/time";

/** How long after completing a visit the doctor can still correct its prescription. */
export const PRESCRIPTION_EDIT_HOURS = 24;
export const MAX_MEDICINES = 20;
export const MAX_TESTS = 20;
/** A follow-up is at most this many days after the visit. */
export const MAX_FOLLOW_UP_DAYS = 365;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const medicineSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    dose: optionalText(40),
    frequency: z.string().trim().min(1).max(40),
    duration: optionalText(40),
    instructions: optionalText(120),
  })
  .strict();

export const prescriptionBodySchema = z
  .object({
    diagnosis: optionalText(500),
    medicines: z.array(medicineSchema).max(MAX_MEDICINES).default([]),
    tests: z.array(z.string().trim().min(1).max(120)).max(MAX_TESTS).default([]),
    advice: optionalText(2000),
    followUpDate: z
      .string()
      .refine(isDateString, "followUpDate must be YYYY-MM-DD")
      .nullish()
      .transform((v) => v ?? null),
  })
  .strict();

export type PrescriptionBody = z.infer<typeof prescriptionBodySchema>;

export type PrescriptionDto = {
  diagnosis: string | null;
  medicines: PrescriptionMedicine[];
  tests: string[];
  advice: string | null;
  followUpDate: string | null;
  createdAt: string;
  updatedAt: string;
};

export function toPrescriptionDto(row: typeof prescriptions.$inferSelect): PrescriptionDto {
  return {
    diagnosis: row.diagnosis,
    medicines: row.medicines,
    tests: row.tests,
    advice: row.advice,
    followUpDate: row.followUpDate,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Prescriptions keyed by appointment id, one query for any number of visits. */
export async function loadPrescriptions(db: Db, appointmentIds: string[]): Promise<Map<string, PrescriptionDto>> {
  const out = new Map<string, PrescriptionDto>();
  if (appointmentIds.length === 0) return out;
  const rows = await db.select().from(prescriptions).where(inArray(prescriptions.appointmentId, appointmentIds));
  for (const r of rows) out.set(r.appointmentId, toPrescriptionDto(r));
  return out;
}

/** True when nothing was written: no diagnosis, medicine, test or advice. */
export function isEmptyPrescription(body: PrescriptionBody): boolean {
  return !body.diagnosis && body.medicines.length === 0 && body.tests.length === 0 && !body.advice;
}
