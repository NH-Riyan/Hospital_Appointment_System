import { dhakaToday } from "./dhakaDate";

function toUtcDayMs(dateStr) {
  if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * Compare `dateStr` ("YYYY-MM-DD") against today's date in Asia/Dhaka.
 * Returns "Today", "Tomorrow", "In N days", "Yesterday", "N days ago", or "N weeks ago".
 */
export function relativeDay(dateStr, now = new Date()) {
  const targetMs = toUtcDayMs(dateStr);
  if (targetMs === null) return "";
  const todayMs = toUtcDayMs(dhakaToday(now));
  if (todayMs === null) return "";

  const diffDays = Math.round((targetMs - todayMs) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Tomorrow";
  if (diffDays > 1) return `In ${diffDays} days`;
  if (diffDays === -1) return "Yesterday";

  const absDays = Math.abs(diffDays);
  if (absDays >= 14) {
    const weeks = Math.round(absDays / 7);
    return `${weeks} weeks ago`;
  }
  return `${absDays} days ago`;
}
