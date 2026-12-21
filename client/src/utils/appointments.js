import { addDays, dhakaToday } from "./dhakaDate";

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

// Mirrors the server rule: only a booked appointment dated after Dhaka today can be cancelled.
export const canCancelAppointment = (apt, today = dhakaToday()) => apt?.status === "booked" && apt.date > today;

// A visit whose day has passed but was never closed by the doctor is shown as
// "Not marked" rather than still "Booked".
const OPEN_STATUSES = ["booked", "checked_in", "in_progress"];
export const displayStatus = (apt, today = dhakaToday()) =>
  apt && OPEN_STATUSES.includes(apt.status) && apt.date < today ? "not_recorded" : apt?.status;

export const tomorrow = () => addDays(dhakaToday(), 1);
