import { CATEGORIES } from "../records/dto";

export type RecordCategory = (typeof CATEGORIES)[number];
export type LabTest = { code: string; name: string; price: number; category: RecordCategory };

export const LAB_REPORT_MAX_TITLE_LENGTH = 120;

/** Lab test catalog (prices in Taka). Mirrors the list previously hardcoded in the client's Test.jsx. */
export const LAB_TESTS: readonly LabTest[] = [
  { code: "cbc", name: "Complete Blood Count (CBC)", price: 500, category: "blood_test" },
  { code: "lipid-profile", name: "Lipid Profile", price: 800, category: "blood_test" },
  { code: "lft", name: "Liver Function Test (LFT)", price: 750, category: "blood_test" },
  { code: "kft", name: "Kidney Function Test (KFT)", price: 700, category: "blood_test" },
  { code: "thyroid-profile", name: "Thyroid Profile (T3, T4, TSH)", price: 1200, category: "blood_test" },
  { code: "blood-sugar-fasting", name: "Blood Sugar (Fasting)", price: 300, category: "blood_test" },
  { code: "hba1c", name: "HbA1c (Diabetes)", price: 600, category: "blood_test" },
  { code: "urine-routine", name: "Urine Routine & Microscopy", price: 400, category: "other" },
  { code: "vitamin-d", name: "Vitamin D Total", price: 1500, category: "blood_test" },
  { code: "vitamin-b12", name: "Vitamin B12", price: 1200, category: "blood_test" },
  { code: "crp", name: "CRP (C-Reactive Protein)", price: 550, category: "blood_test" },
  { code: "ecg", name: "ECG", price: 400, category: "other" },
  { code: "ultrasound-abdomen", name: "Ultrasound (Abdomen)", price: 1800, category: "other" },
  { code: "xray-chest-pa", name: "X-Ray Chest PA View", price: 600, category: "xray" },
];

const CATEGORY_BY_NAME = new Map<string, RecordCategory>(LAB_TESTS.map((t) => [t.name, t.category]));

export function deriveLabReportCategory(tests: readonly { name: string }[]): RecordCategory {
  if (tests.length === 0) return "other";
  const found = new Set<RecordCategory>();
  for (const t of tests) {
    const category = CATEGORY_BY_NAME.get(t.name);
    if (!category) return "other";
    found.add(category);
  }
  return found.size === 1 ? [...found][0] : "other";
}

export function deriveLabReportTitle(tests: readonly { name: string }[]): string {
  const names = tests.map((t) => t.name.trim()).filter(Boolean);
  const raw = names.length > 0 ? `${names.join(" + ")} report` : "Lab report";
  return raw.slice(0, LAB_REPORT_MAX_TITLE_LENGTH).trimEnd();
}
