import { dhakaToday, formatDateLabel } from "../../utils/dhakaDate";
import { relativeDay } from "../../utils/relativeDay";
import { formatTime12 } from "../../utils/time12";

const dhakaTimeFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Dhaka",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * Format a numeric timestamp (e.g. React Query `dataUpdatedAt`) in Asia/Dhaka 12-hour time.
 */
export function formatCheckedTime12(timestampMs) {
  if (!timestampMs) return "";
  const dt = new Date(timestampMs);
  if (Number.isNaN(dt.getTime())) return "";
  const parts = Object.fromEntries(dhakaTimeFmt.formatToParts(dt).map((p) => [p.type, p.value]));
  const hour = parts.hour === "24" ? "00" : parts.hour;
  return formatTime12(`${hour}:${parts.minute}`);
}

/**
 * Return relative day ("Today", "2 days ago"), absolute date ("Fri, 18 Dec"),
 * and 12-hour Dhaka time ("12:00 PM") for an ISO timestamp.
 */
export function formatOrderDateSummary(isoStr) {
  if (!isoStr) return { relative: "", absolute: "—", time: "" };
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return { relative: "", absolute: "—", time: "" };
  const dateStr = dhakaToday(dt);
  return {
    relative: relativeDay(dateStr),
    absolute: formatDateLabel(dateStr),
    time: formatCheckedTime12(dt.getTime()),
  };
}

/**
 * Format a relative time label ("Just now", "12 minutes ago", "2 hours ago",
 * or "Yesterday" / "3 days ago") for an ISO timestamp in Asia/Dhaka.
 */
export function formatRelativeTimestamp(isoStr, now = new Date()) {
  if (!isoStr) return "";
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return "";
  const diffMs = now.getTime() - dt.getTime();
  if (diffMs >= 0 && diffMs < 86400000 && dhakaToday(dt) === dhakaToday(now)) {
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins} ${mins === 1 ? "minute" : "minutes"} ago`;
    const hours = Math.floor(mins / 60);
    return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  }
  return relativeDay(dhakaToday(dt), now);
}
