export type CompletenessDoctor = {
  departmentId: string | null;
  specialty: string | null;
  degrees: string | null;
  bmdcRegNo: string | null;
  experienceYears: number | null;
  consultationFee: number | null;
  reportReviewFee: number | null;
};

const REQUIRED = [
  "departmentId",
  "specialty",
  "degrees",
  "bmdcRegNo",
  "experienceYears",
  "consultationFee",
  "reportReviewFee",
] as const;

/** Fields still missing before a doctor can submit for verification. */
export function missingForSubmission(doctor: CompletenessDoctor, schedules: unknown[], documents: unknown[]): string[] {
  const missing: string[] = REQUIRED.filter((k) => {
    const v = doctor[k];
    return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
  });
  if (schedules.length === 0) missing.push("schedule");
  if (documents.length === 0) missing.push("certificate");
  return missing;
}
