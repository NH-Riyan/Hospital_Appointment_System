// Splits the patient's free-text allergy note into terms ("Penicillin, sulfa; dust" -> 3 terms).
export const allergyTerms = (allergies) =>
  (allergies || "")
    .split(/[,;\n/]|\band\b/i)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length >= 3);

// The allergy term a medicine name seems to hit, or null. A hint for the doctor, not a drug database.
export const matchAllergy = (medicineName, terms) => {
  const name = (medicineName || "").trim().toLowerCase();
  if (name.length < 3) return null;
  const words = name.split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
  return terms.find((t) => name.includes(t) || words.some((w) => t.includes(w))) ?? null;
};
