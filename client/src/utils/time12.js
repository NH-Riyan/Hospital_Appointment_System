/**
 * Convert a 24-hour "HH:MM" (or "HH:MM:SS") string to 12-hour "h:mm AM/PM".
 * Returns "" for empty or invalid input.
 */
export function formatTime12(timeStr) {
  if (typeof timeStr !== "string") return "";
  const trimmed = timeStr.trim();
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (!match) return "";

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = match[3] !== undefined ? Number(match[3]) : 0;

  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    !Number.isInteger(seconds) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59 ||
    seconds < 0 ||
    seconds > 59
  ) {
    return "";
  }

  const period = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${String(minutes).padStart(2, "0")} ${period}`;
}

/**
 * Format a 24-hour start/end range as "h:mm AM/PM – h:mm AM/PM".
 * Returns "" if either time is empty or invalid.
 */
export function formatRange12(start, end) {
  const s = formatTime12(start);
  const e = formatTime12(end);
  if (!s || !e) return "";
  return `${s} – ${e}`;
}
