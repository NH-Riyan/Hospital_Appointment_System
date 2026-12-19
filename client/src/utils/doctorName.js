/**
 * Format a doctor's display name without duplicating an existing "Dr" / "Dr." prefix.
 */
export function doctorDisplayName(name) {
  const trimmed = typeof name === "string" ? name.trim() : "";
  if (!trimmed) return "Doctor";
  if (/^dr\.?(?:\s|$)/i.test(trimmed)) return trimmed;
  return `Dr. ${trimmed}`;
}

/**
 * Compute up to two uppercase initials from a person's name.
 */
export function getInitials(name, fallback = "?") {
  const raw = typeof name === "string" ? name.trim() : "";
  const cleaned = raw.replace(/^dr\.?\s+/i, "").trim() || raw;
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}
