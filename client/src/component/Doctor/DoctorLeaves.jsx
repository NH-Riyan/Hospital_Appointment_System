import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { ErrorState, LoadingState, StatusBadge } from "../UI";
import {
  addDays,
  apiErrorMessage,
  dhakaToday,
  formatDateLabel,
} from "../../utils/dhakaDate";
import { formatLongDate } from "../../utils/appointmentDisplay";

const insideWindowMessage = (targetFirstPlannedDate) =>
  `Patients can already book this day. Pick ${formatLongDate(targetFirstPlannedDate)} or later, or mark it as an emergency.`;

const REASON_REQUIRED_MESSAGE =
  "Give a short reason for an emergency day off.";

const DoctorLeaves = ({ id = "section-leaves", bookingDays = 7 }) => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const windowDays =
    Number.isInteger(bookingDays) && bookingDays >= 1 && bookingDays <= 7
      ? bookingDays
      : 7;
  const today = dhakaToday();
  const firstPlannedDate = addDays(today, windowDays);
  const maxDate = addDays(today, 180);

  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [emergency, setEmergency] = useState(false);
  const [formError, setFormError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [removingIds, setRemovingIds] = useState(() => new Set());

  const {
    data: leaves = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["doctorLeaves"],
    queryFn: async () => (await axiosSecure.get("/doctor/me/leaves")).data,
  });

  const addMutation = useMutation({
    mutationFn: async ({
      date: targetDate,
      reason: targetReason,
      cancelBookings,
      emergency: isEmergency,
    }) => {
      const body = { date: targetDate };
      if (targetReason) body.reason = targetReason;
      if (isEmergency) body.emergency = true;
      if (cancelBookings) body.cancelBookings = true;
      return (await axiosSecure.post("/doctor/me/leaves", body)).data;
    },
    onSuccess: (res) => {
      setDate("");
      setReason("");
      setEmergency(false);
      setFormError("");
      queryClient.invalidateQueries({ queryKey: ["doctorLeaves"] });
      queryClient.invalidateQueries({ queryKey: ["doctorDay"] });
      const cancelled = res?.cancelled ?? 0;
      setSavedMsg(
        cancelled > 0
          ? `Day off added. ${cancelled} ${cancelled === 1 ? "visit" : "visits"} cancelled.`
          : "Day off added.",
      );
    },
    onError: async (err, variables) => {
      setSavedMsg("");
      const apiErr = err?.response?.data?.error;
      if (apiErr?.code === "leave_has_bookings" && !variables?.cancelBookings) {
        const count = apiErr.details?.count ?? 0;
        const patientWord = count === 1 ? "patient is" : "patients are";
        const patientNotice = variables?.emergency
          ? "you had an emergency and cannot hold this session"
          : "you are not available";
        const result = await Swal.fire({
          title: "Patients are booked on this day",
          text: `${count} ${patientWord} booked on ${formatLongDate(variables.date)}. Adding this day off will cancel their visits and they will see that ${patientNotice}.`,
          icon: "warning",
          showCancelButton: true,
          confirmButtonColor: "#a33d3d",
          cancelButtonColor: "#52686d",
          confirmButtonText: "Cancel visits and add day off",
          cancelButtonText: "Keep the day",
        });
        if (result.isConfirmed) {
          addMutation.mutate({ ...variables, cancelBookings: true });
        }
        return;
      }
      if (apiErr?.code === "inside_booking_window") {
        setFormError(
          insideWindowMessage(
            apiErr.details?.firstPlannedDate || firstPlannedDate,
          ),
        );
        return;
      }
      if (apiErr?.code === "bookings_need_emergency") {
        // Turn the emergency option on so the doctor only has to add a reason.
        setEmergency(true);
        const count = apiErr.details?.count ?? 0;
        setFormError(
          `${count} ${count === 1 ? "patient has" : "patients have"} already booked this day, so it can only be closed as an emergency. Add a reason and submit again.`,
        );
        return;
      }
      if (apiErr?.code === "emergency_limit") {
        setFormError(
          apiErrorMessage(
            err,
            "You have taken 2 emergency days off in the last 30 days. Ask the admin to add this one.",
          ),
        );
        return;
      }
      if (apiErr?.code === "reason_required") {
        setFormError(REASON_REQUIRED_MESSAGE);
        return;
      }
      setFormError(apiErrorMessage(err, "Could not add day off."));
    },
  });

  const removeMutation = useMutation({
    mutationFn: async (leaveId) => {
      await axiosSecure.delete(`/doctor/me/leaves/${leaveId}`);
    },
    onMutate: (leaveId) => {
      setRemovingIds((prev) => new Set(prev).add(leaveId));
    },
    onSuccess: () => {
      setFormError("");
      setSavedMsg("Day off removed.");
      queryClient.invalidateQueries({ queryKey: ["doctorLeaves"] });
      queryClient.invalidateQueries({ queryKey: ["doctorDay"] });
    },
    onError: (err) => {
      Swal.fire({
        title: "Could not remove",
        text: apiErrorMessage(err, "Could not remove this day off."),
        icon: "error",
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: (_data, _err, leaveId) => {
      setRemovingIds((prev) => {
        const next = new Set(prev);
        next.delete(leaveId);
        return next;
      });
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (addMutation.isPending) return;
    setSavedMsg("");
    setFormError("");

    if (!date) {
      setFormError("Select a date to block.");
      return;
    }
    if (date < today || date > maxDate) {
      setFormError(
        `Select a date between ${formatDateLabel(today)} and ${formatDateLabel(maxDate)}.`,
      );
      return;
    }
    if (!emergency && date < firstPlannedDate) {
      setFormError(insideWindowMessage(firstPlannedDate));
      return;
    }
    const trimmedReason = reason.trim();
    if (emergency && trimmedReason.length < 5) {
      setFormError(REASON_REQUIRED_MESSAGE);
      return;
    }
    if (trimmedReason.length > 200) {
      setFormError("Reason must be 200 characters or fewer.");
      return;
    }

    addMutation.mutate({
      date,
      reason: trimmedReason || undefined,
      emergency,
    });
  };

  const handleRemove = async (leave) => {
    const result = await Swal.fire({
      title: "Reopen date?",
      text: `Reopen ${formatLongDate(leave.date)} for booking?`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#147d78",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Reopen date",
      cancelButtonText: "Keep day off",
    });
    if (result.isConfirmed) {
      removeMutation.mutate(leave.id);
    }
  };

  return (
    <section id={id} className="app-surface p-5 sm:p-6 space-y-5 scroll-mt-24">
      <div>
        <h2 className="app-section-title">Days off</h2>
        <p className="text-sm text-muted mt-0.5">
          Plan days off from {formatLongDate(firstPlannedDate)}. Patients can already book the days before that, so those can only be closed for an emergency. A day that patients have already booked also counts as an emergency.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid gap-4 sm:grid-cols-2 border-t border-line pt-4"
        noValidate
      >
        <div className="sm:col-span-2">
          <label
            htmlFor="leave-emergency"
            className="inline-flex items-center gap-2.5 min-h-[44px] cursor-pointer select-none"
          >
            <input
              id="leave-emergency"
              type="checkbox"
              className="app-checkbox"
              checked={emergency}
              disabled={addMutation.isPending}
              onChange={(e) => {
                setEmergency(e.target.checked);
                setFormError("");
                setSavedMsg("");
              }}
            />
            <span className="text-sm font-medium text-ink">
              This is an emergency
            </span>
          </label>
          <p className="text-xs text-muted">
            Up to 2 emergencies in 30 days. After that, ask the admin.
          </p>
        </div>

        <div className="app-field">
          <label htmlFor="leave-date" className="app-label">
            Date
          </label>
          <input
            id="leave-date"
            type="date"
            min={emergency ? today : firstPlannedDate}
            max={maxDate}
            className="app-input tabular-nums"
            value={date}
            disabled={addMutation.isPending}
            onChange={(e) => {
              setDate(e.target.value);
              setFormError("");
              setSavedMsg("");
            }}
          />
        </div>

        <div className="app-field">
          <label htmlFor="leave-reason" className="app-label">
            {emergency ? "Reason (required)" : "Reason"}
          </label>
          <input
            id="leave-reason"
            type="text"
            maxLength={200}
            required={emergency}
            aria-required={emergency ? "true" : undefined}
            className="app-input"
            placeholder={
              emergency
                ? "What happened? Shown to the admin."
                : "Reason (optional, shown to you only)"
            }
            value={reason}
            disabled={addMutation.isPending}
            onChange={(e) => {
              setReason(e.target.value);
              setFormError("");
              setSavedMsg("");
            }}
          />
        </div>

        {emergency && (
          <div role="note" className="sm:col-span-2 app-notice app-notice-danger">
            Booked patients that day will be cancelled and told you had an emergency. This is recorded for the admin.
          </div>
        )}

        {formError && (
          <div role="alert" className="sm:col-span-2 app-notice app-notice-danger">
            {formError}
          </div>
        )}
        {savedMsg && (
          <div role="status" className="sm:col-span-2 app-notice app-notice-success">
            {savedMsg}
          </div>
        )}

        <div className="sm:col-span-2 flex justify-end">
          <button
            type="submit"
            disabled={addMutation.isPending}
            className="app-action"
          >
            {addMutation.isPending ? "Adding…" : "Add day off"}
          </button>
        </div>
      </form>

      {isLoading ? (
        <LoadingState label="Loading days off" />
      ) : isError ? (
        <ErrorState
          title="Failed to load days off"
          description={apiErrorMessage(error, "Check your connection and try again.")}
          onRetry={refetch}
        />
      ) : leaves.length === 0 ? (
        <p className="text-sm text-muted border-t border-line pt-4">No days off planned.</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line" role="list">
          {leaves.map((leave) => {
            const isRemoving = removingIds.has(leave.id);
            return (
              <li
                key={leave.id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 py-3 first:pt-4 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-ink tabular-nums">
                      {formatLongDate(leave.date)}
                    </p>
                    {leave.emergency && (
                      <StatusBadge tone="danger">Emergency</StatusBadge>
                    )}
                  </div>
                  {leave.reason && (
                    <p className="text-sm text-muted break-words mt-0.5">
                      {leave.reason}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(leave)}
                  disabled={isRemoving}
                  className="app-action app-action-secondary app-action-sm shrink-0"
                >
                  {isRemoving ? "Removing…" : "Remove"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default DoctorLeaves;
