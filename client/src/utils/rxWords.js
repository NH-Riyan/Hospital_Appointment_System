// Doctors write prescriptions in English, often with the preset words ("After meal", "10 days").
// For a patient reading in Bangla, those preset words are shown translated; anything else stays as written.
const MEAL = { "before meal": "Before meal", "after meal": "After meal" };
const SPAN = /^(\d+)\s*(day|days|week|weeks|month|months)$/i;

export function rxWords(value, t) {
  if (typeof value !== "string") return "";
  const text = value.trim();
  const meal = MEAL[text.toLowerCase()];
  if (meal) return t(meal);
  const span = SPAN.exec(text);
  if (span) {
    const n = Number(span[1]);
    const unit = span[2].toLowerCase().replace(/s$/, "");
    return t(n === 1 ? `{n} ${unit}` : `{n} ${unit}s`, { n });
  }
  return text;
}
