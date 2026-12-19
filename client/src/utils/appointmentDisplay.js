import { dhakaToday, formatDateLabel } from "./dhakaDate";
import { formatTime12 } from "./time12";

export const STATUS_GUIDANCE = {
  booked: "Arrive a little before your estimated time and tell the desk your serial number.",
  checked_in: "You are checked in. Wait near the consultation room until your serial is called.",
  in_progress: "Your consultation is underway.",
  completed: "Your visit is complete. Reports appear in My Records when uploaded.",
  cancelled: "This booking was cancelled. Serial numbers are not reused.",
  no_show: "This appointment was marked as not attended. You can book a new visit anytime.",
};

export function visitTypeLabel(type) {
  return type === "report_review" ? "Report review" : "Consultation";
}

export function isUpcomingAppointment(apt, today = dhakaToday()) {
  return Boolean(
    apt &&
      ["booked", "checked_in", "in_progress"].includes(apt.status) &&
      apt.date >= today,
  );
}

/**
 * Format "YYYY-MM-DD" as "Sunday, 22 December 2026".
 */
export function formatLongDate(dateStr) {
  if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || "";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long" }).format(dt);
  const rest = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(dt);
  return `${weekday}, ${rest}`;
}

/**
 * Format "YYYY-MM-DD" as "December 2026" for timeline month headers.
 */
export function formatMonthYear(dateStr) {
  if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/**
 * Parse "YYYY-MM-DD" into short calendar tile parts.
 */
export function parseDateBlock(dateStr) {
  if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return { weekday: "", day: "—", month: "" };
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    weekday: new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short" }).format(dt),
    day: String(d),
    month: new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "short" }).format(dt),
  };
}

const dhakaStampFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Dhaka",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * Format an ISO timestamp in Asia/Dhaka using 12-hour time via `formatTime12`.
 */
export function formatTimestamp12(isoStr) {
  if (!isoStr) return "";
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return "";
  const parts = Object.fromEntries(dhakaStampFmt.formatToParts(dt).map((p) => [p.type, p.value]));
  const hour = parts.hour === "24" ? "00" : parts.hour;
  const dateStr = `${parts.year}-${parts.month}-${parts.day}`;
  const timeStr = `${hour}:${parts.minute}`;
  const datePart = formatDateLabel(dateStr);
  const timePart = formatTime12(timeStr);
  return timePart ? `${datePart}, ${timePart}` : datePart;
}

/**
 * Group an ordered list of appointments by month ("December 2026"), preserving order.
 */
export function groupAppointmentsByMonth(items) {
  const groups = [];
  const byKey = new Map();
  for (const item of items) {
    const label = formatMonthYear(item.date) || "Other";
    let group = byKey.get(label);
    if (!group) {
      group = { label, items: [] };
      byKey.set(label, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}
