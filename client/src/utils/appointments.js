import { addDays, dhakaNowTime, dhakaToday } from "./dhakaDate";

export const STATUS_LABEL = {
  booked: "Booked",
  checked_in: "Checked in",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No show",
  not_recorded: "Not marked",
};

export const STATUS_TONE = {
  booked: "warning",
  checked_in: "warning",
  in_progress: "warning",
  completed: "success",
  cancelled: "danger",
  no_show: "neutral",
  not_recorded: "neutral",
};

const OPEN_STATUSES = ["booked", "checked_in", "in_progress"];

// Mirrors the server rule: a booked appointment can be cancelled on any date after
// Dhaka today, or on Dhaka today while before its session starts (or anytime today
// if it has no session).
export const canCancelAppointment = (apt, now = new Date()) => {
  if (apt?.status !== "booked" || !apt.date) return false;
  const today = dhakaToday(now);
  if (apt.date > today) return true;
  if (apt.date < today) return false;
  if (!apt.session) return true;
  return dhakaNowTime(now) < apt.session.startTime;
};

// True for an open appointment dated Dhaka today whose session has not ended yet.
export const isActiveToday = (apt, now = new Date()) => {
  if (!apt || !OPEN_STATUSES.includes(apt.status)) return false;
  if (apt.date !== dhakaToday(now)) return false;
  return !apt.session || dhakaNowTime(now) < apt.session.endTime;
};

// A visit whose day has passed but was never closed by the doctor is shown as
// "Not marked" rather than still "Booked".
export const displayStatus = (apt, today = dhakaToday()) =>
  apt && OPEN_STATUSES.includes(apt.status) && apt.date < today ? "not_recorded" : apt?.status;

export const tomorrow = () => addDays(dhakaToday(), 1);
