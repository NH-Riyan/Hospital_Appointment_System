import { formatTime12 } from "../../utils/time12";

export const SPECIALTY_SUGGESTIONS = [
  "Cardiology",
  "Neurology",
  "Dermatology",
  "Orthopedics",
  "Pediatrics",
  "General Medicine",
  "Gynecology & Obstetrics",
  "Psychiatry",
  "Radiology",
  "Oncology",
  "Gastroenterology",
  "Endocrinology",
  "Urology",
  "Nephrology",
  "Pulmonology",
  "Ophthalmology",
  "ENT (Otolaryngology)",
  "Anesthesiology",
  "Plastic Surgery",
  "Physiotherapy",
];

// Saturday through Friday using server weekday numbering (0 = Sunday .. 6 = Saturday).
export const WEEKDAY_ORDER = [6, 0, 1, 2, 3, 4, 5];

export const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const BMDC_RE = /^[A-Za-z0-9-]{3,20}$/;
export const MAX_DOCUMENTS = 10;

export const MISSING_FIELD_LABELS = {
  departmentId: "Department",
  specialty: "Specialty",
  degrees: "Degrees",
  bmdcRegNo: "BMDC registration number",
  experienceYears: "Years of experience",
  consultationFee: "Consultation fee",
  reportReviewFee: "Report review fee",
  schedule: "At least one weekly schedule",
  certificate: "At least one certificate or document",
};

export const formatMissingField = (key) => MISSING_FIELD_LABELS[key] || key;

const isWholeNumber = (v) => /^\d+$/.test(String(v).trim());

export function validateAndBuildProfilePayload(form, currentProfile) {
  const errors = {};
  const payload = {};

  const dept = String(form.departmentId || "").trim();
  if (dept) {
    payload.departmentId = dept;
  } else if (currentProfile?.departmentId) {
    errors.departmentId = "Department cannot be cleared.";
  }

  const specialty = String(form.specialty || "").trim();
  if (specialty) {
    if (specialty.length > 120) {
      errors.specialty = "Specialty must be 120 characters or fewer.";
    } else {
      payload.specialty = specialty;
    }
  } else if (currentProfile?.specialty) {
    errors.specialty = "Specialty cannot be empty.";
  }

  const degrees = String(form.degrees || "").trim();
  if (degrees) {
    if (degrees.length > 500) {
      errors.degrees = "Degrees must be 500 characters or fewer.";
    } else {
      payload.degrees = degrees;
    }
  } else if (currentProfile?.degrees) {
    errors.degrees = "Degrees cannot be empty.";
  }

  const bmdcRegNo = String(form.bmdcRegNo || "").trim();
  if (bmdcRegNo) {
    if (!BMDC_RE.test(bmdcRegNo)) {
      errors.bmdcRegNo = "BMDC registration must be 3–20 letters, digits, or hyphens.";
    } else {
      payload.bmdcRegNo = bmdcRegNo;
    }
  } else if (currentProfile?.bmdcRegNo) {
    errors.bmdcRegNo = "BMDC registration number cannot be empty.";
  }

  const expStr = String(form.experienceYears ?? "").trim();
  if (expStr !== "") {
    if (!isWholeNumber(expStr)) {
      errors.experienceYears = "Enter a whole number between 0 and 70.";
    } else {
      const n = Number(expStr);
      if (n < 0 || n > 70) {
        errors.experienceYears = "Years of experience must be between 0 and 70.";
      } else {
        payload.experienceYears = n;
      }
    }
  } else if (currentProfile?.experienceYears != null) {
    errors.experienceYears = "Years of experience cannot be empty.";
  }

  const feeStr = String(form.consultationFee ?? "").trim();
  if (feeStr !== "") {
    if (!isWholeNumber(feeStr)) {
      errors.consultationFee = "Enter a whole number in Taka (1–100,000).";
    } else {
      const n = Number(feeStr);
      if (n < 1 || n > 100000) {
        errors.consultationFee = "Consultation fee must be between 1 and 100,000 Taka.";
      } else {
        payload.consultationFee = n;
      }
    }
  } else if (currentProfile?.consultationFee != null) {
    errors.consultationFee = "Consultation fee cannot be empty.";
  }

  const reviewFeeStr = String(form.reportReviewFee ?? "").trim();
  if (reviewFeeStr !== "") {
    if (!isWholeNumber(reviewFeeStr)) {
      errors.reportReviewFee = "Enter a whole number in Taka (1–100,000).";
    } else {
      const n = Number(reviewFeeStr);
      if (n < 1 || n > 100000) {
        errors.reportReviewFee = "Report review fee must be between 1 and 100,000 Taka.";
      } else {
        payload.reportReviewFee = n;
      }
    }
  } else if (currentProfile?.reportReviewFee != null) {
    errors.reportReviewFee = "Report review fee cannot be empty.";
  }

  const effectiveFee = payload.consultationFee ?? currentProfile?.consultationFee;
  const effectiveReviewFee = payload.reportReviewFee ?? currentProfile?.reportReviewFee;
  if (
    !errors.consultationFee &&
    !errors.reportReviewFee &&
    effectiveFee != null &&
    effectiveReviewFee != null &&
    effectiveReviewFee > effectiveFee
  ) {
    errors.reportReviewFee = "Report review fee cannot exceed consultation fee.";
  }

  const bio = String(form.bio ?? "").trim();
  if (bio.length > 2000) {
    errors.bio = "Bio must be 2000 characters or fewer.";
  } else {
    payload.bio = bio;
  }

  return { errors, payload };
}

export function validateSchedulesRows(rows) {
  const rowErrors = {};
  const payload = [];

  for (const row of rows) {
    if (!row.enabled) continue;

    const startTime = String(row.startTime || "").trim();
    const endTime = String(row.endTime || "").trim();
    const maxStr = String(row.maxPatients ?? "").trim();
    const avgStr = String(row.avgMinutes ?? "").trim();

    if (!HHMM_RE.test(startTime)) {
      rowErrors[row.weekday] = "Start time must be in HH:MM (24-hour) format.";
      continue;
    }
    if (!HHMM_RE.test(endTime)) {
      rowErrors[row.weekday] = "End time must be in HH:MM (24-hour) format.";
      continue;
    }
    if (endTime <= startTime) {
      rowErrors[row.weekday] = "End time must be after start time.";
      continue;
    }
    if (!isWholeNumber(maxStr) || Number(maxStr) < 1 || Number(maxStr) > 200) {
      rowErrors[row.weekday] = "Max patients must be a whole number between 1 and 200.";
      continue;
    }
    if (!isWholeNumber(avgStr) || Number(avgStr) < 1 || Number(avgStr) > 120) {
      rowErrors[row.weekday] = "Average minutes must be a whole number between 1 and 120.";
      continue;
    }

    payload.push({
      weekday: row.weekday,
      startTime,
      endTime,
      maxPatients: Number(maxStr),
      avgMinutes: Number(avgStr),
    });
  }

  return { rowErrors, payload };
}

/**
 * Deduplicated checklist mapping server `missing` keys to profile sections & inputs.
 */
export const SUBMISSION_CHECKLIST = [
  {
    id: "department",
    keys: ["departmentId", "specialty"],
    label: "Specialty / department",
    sectionId: "section-professional",
    focusId: "doc-department",
  },
  {
    id: "degrees",
    keys: ["degrees"],
    label: "Degrees",
    sectionId: "section-professional",
    focusId: "doc-degrees",
  },
  {
    id: "bmdcRegNo",
    keys: ["bmdcRegNo"],
    label: "BMDC registration number",
    sectionId: "section-professional",
    focusId: "doc-bmdc",
  },
  {
    id: "experienceYears",
    keys: ["experienceYears"],
    label: "Years of experience",
    sectionId: "section-professional",
    focusId: "doc-experience",
  },
  {
    id: "consultationFee",
    keys: ["consultationFee"],
    label: "Consultation fee",
    sectionId: "section-fees",
    focusId: "doc-consultation-fee",
  },
  {
    id: "reportReviewFee",
    keys: ["reportReviewFee"],
    label: "Report review fee",
    sectionId: "section-fees",
    focusId: "doc-review-fee",
  },
  {
    id: "schedule",
    keys: ["schedule"],
    label: "At least one weekly schedule day",
    sectionId: "section-schedule",
    focusId: "schedule-day-6",
  },
  {
    id: "certificate",
    keys: ["certificate"],
    label: "At least one certificate file",
    sectionId: "section-certificates",
    focusId: "doc-upload-label",
  },
];

export function getChecklistState(missing = []) {
  const missingSet = new Set(Array.isArray(missing) ? missing : []);
  return SUBMISSION_CHECKLIST.map((item) => ({
    ...item,
    isMissing: item.keys.some((k) => missingSet.has(k)),
  }));
}

export function countMissingChecklist(missing = []) {
  return getChecklistState(missing).filter((item) => item.isMissing).length;
}

/**
 * Live 12-hour summary for a single schedule row, e.g.
 * "up to 25 patients · ~10 min each · ends 8:30 PM".
 */
export function formatScheduleSummary(row) {
  if (!row?.enabled) return "Off";
  const max = Number(row.maxPatients);
  const avg = Number(row.avgMinutes);
  const end12 = formatTime12(row.endTime);
  const parts = [];
  if (Number.isInteger(max) && max > 0) {
    parts.push(`up to ${max} ${max === 1 ? "patient" : "patients"}`);
  }
  if (Number.isInteger(avg) && avg > 0) {
    parts.push(`~${avg} min each`);
  }
  if (end12) {
    parts.push(`ends ${end12}`);
  }
  return parts.join(" · ") || "Working day";
}
