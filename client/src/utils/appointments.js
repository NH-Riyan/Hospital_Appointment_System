import { addDays, dhakaToday } from "./dhakaDate";

export const STATUS_LABEL = {
  booked: "Booked",
  checked_in: "Checked in",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No show",
};

export const STATUS_TONE = {
  booked: "warning",
  checked_in: "warning",
  in_progress: "warning",
  completed: "success",
  cancelled: "danger",
  no_show: "neutral",
};

// Mirrors the server rule: only a booked appointment dated after Dhaka today can be cancelled.
export const canCancelAppointment = (apt, today = dhakaToday()) => apt?.status === "booked" && apt.date > today;

export const tomorrow = () => addDays(dhakaToday(), 1);
