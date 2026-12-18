export type LabTest = { code: string; name: string; price: number };

/** Lab test catalog (prices in Taka). Mirrors the list previously hardcoded in the client's Test.jsx. */
export const LAB_TESTS: readonly LabTest[] = [
  { code: "cbc", name: "Complete Blood Count (CBC)", price: 500 },
  { code: "lipid-profile", name: "Lipid Profile", price: 800 },
  { code: "lft", name: "Liver Function Test (LFT)", price: 750 },
  { code: "kft", name: "Kidney Function Test (KFT)", price: 700 },
  { code: "thyroid-profile", name: "Thyroid Profile (T3, T4, TSH)", price: 1200 },
  { code: "blood-sugar-fasting", name: "Blood Sugar (Fasting)", price: 300 },
  { code: "hba1c", name: "HbA1c (Diabetes)", price: 600 },
  { code: "urine-routine", name: "Urine Routine & Microscopy", price: 400 },
  { code: "vitamin-d", name: "Vitamin D Total", price: 1500 },
  { code: "vitamin-b12", name: "Vitamin B12", price: 1200 },
  { code: "crp", name: "CRP (C-Reactive Protein)", price: 550 },
  { code: "ecg", name: "ECG", price: 400 },
  { code: "ultrasound-abdomen", name: "Ultrasound (Abdomen)", price: 1800 },
  { code: "xray-chest-pa", name: "X-Ray Chest PA View", price: 600 },
];
