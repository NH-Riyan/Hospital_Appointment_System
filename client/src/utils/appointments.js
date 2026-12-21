import { addDays, dhakaNowTime, dhakaToday } from "./dhakaDate";

export const STATUS_LABEL = {
  booked: "Booked",
  checked_in: "Checked in",
  in_progress: "With the doctor",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No show",
  skipped: "Skipped",
  not_recorded: "Not marked",
};

export const STATUS_TONE = {
  booked: "warning",
  checked_in: "warning",
  in_progress: "success",
  completed: "success",
  cancelled: "danger",
  no_show: "neutral",
  skipped: "warning",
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

// A visit whose day has passed without being closed is shown as "Not marked".
// A no-show dated Dhaka today while its session is still running is shown as "Skipped".
export const displayStatus = (apt, today = dhakaToday(), nowTime = dhakaNowTime()) => {
  if (!apt) return undefined;
  if (OPEN_STATUSES.includes(apt.status) && apt.date < today) return "not_recorded";
  if (
    apt.status === "no_show" &&
    apt.date === today &&
    (!apt.session || nowTime < apt.session.endTime)
  ) {
    return "skipped";
  }
  return apt.status;
};

export const tomorrow = () => addDays(dhakaToday(), 1);
