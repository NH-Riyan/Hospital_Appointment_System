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

const hasValue = (v: string | number | null | undefined) =>
  v !== null && v !== undefined && (typeof v !== "string" || v.trim() !== "");

/** Fields still missing before a doctor can submit for verification. */
export function missingForSubmission(doctor: CompletenessDoctor, schedules: unknown[], documents: unknown[]): string[] {
  const hasDepartment = hasValue(doctor.departmentId);
  const missing: string[] = REQUIRED.filter((k) => {
    if (k === "specialty" && hasDepartment) return false;
    return !hasValue(doctor[k]);
  });
  if (schedules.length === 0) missing.push("schedule");
  if (documents.length === 0) missing.push("certificate");
  return missing;
}
