import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { WEEKDAYS, apiErrorMessage } from "../../utils/dhakaDate";
import { formatLongDate } from "../../utils/appointmentDisplay";
import { formatRange12, formatTime12 } from "../../utils/time12";
import confirmReviewPause from "./confirmReviewPause";
import {
  WEEKDAY_ORDER,
  formatScheduleSummary,
  validateSchedulesRows,
} from "./doctorProfileUtils";

const summarizeSchedulesList = (list = []) => {
  if (!Array.isArray(list) || list.length === 0) return "No working days";
  const byDay = new Map(list.map((s) => [s.weekday, s]));
  return WEEKDAY_ORDER.filter((wd) => byDay.has(wd))
    .map((wd) => {
      const s = byDay.get(wd);
      const range =
        formatRange12(s.startTime, s.endTime) || `${s.startTime} – ${s.endTime}`;
      return `${WEEKDAYS[wd].slice(0, 3)} ${range}`;
    })
    .join(" · ");
};

const buildRows = (schedules = []) => {
  const byDay = new Map((schedules || []).map((s) => [s.weekday, s]));
  return WEEKDAY_ORDER.map((weekday) => {
    const existing = byDay.get(weekday);
    if (existing) {
      return {
        weekday,
        enabled: true,
        startTime: existing.startTime,
        endTime: existing.endTime,
        maxPatients: String(existing.maxPatients),
        avgMinutes: String(existing.avgMinutes),
      };
    }
    return {
      weekday,
      enabled: false,
      startTime: "09:00",
      endTime: "13:00",
      maxPatients: "20",
      avgMinutes: "10",
    };
  });
};

const DoctorScheduleEditor = ({
  schedules,
  upcomingSchedule = null,
  pendingSchedules = null,
  needsReview = false,
  hasPendingChanges = false,
  id = "section-schedule",
}) => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [rows, setRows] = useState(() =>
    buildRows(pendingSchedules ?? upcomingSchedule?.schedules ?? schedules),
  );
  const [rowErrors, setRowErrors] = useState({});
  const [saveError, setSaveError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [withdrawError, setWithdrawError] = useState("");

  const saveMutation = useMutation({
    mutationFn: async (payload) =>
      (await axiosSecure.put("/doctor/me/schedules", payload)).data,
    onSuccess: (data) => {
      const waiting = data?.pendingChanges?.schedules ?? null;
      const nextSchedules =
        waiting ?? data?.upcomingSchedule?.schedules ?? data?.schedules ?? [];
      setRows(buildRows(nextSchedules));
      setRowErrors({});
      setWithdrawError("");
      queryClient.invalidateQueries({ queryKey: ["doctorProfile"] });
      queryClient.invalidateQueries({ queryKey: ["doctorDay"] });
      setSaveError("");
      setSavedMsg(
        waiting
          ? "Sent for admin review. Patients can't book you until it's approved."
          : needsReview
            ? "This matches your current schedule, so nothing waits for review."
            : data?.upcomingSchedule?.effectiveFrom
          ? `Saved. It starts on ${formatLongDate(data.upcomingSchedule.effectiveFrom)} because patients are booked under your current schedule.`
          : "Weekly schedule saved.",
      );
    },
    onError: (err) => {
      setSavedMsg("");
      setSaveError(apiErrorMessage(err, "Could not save weekly schedule."));
    },
  });

  const withdrawMutation = useMutation({
    mutationFn: async () => {
      await axiosSecure.delete("/doctor/me/schedules/upcoming");
    },
    onSuccess: () => {
      setWithdrawError("");
      setSaveError("");
      setRowErrors({});
      setRows(buildRows(schedules));
      setSavedMsg("New schedule withdrawn. Your current schedule stays in place.");
      queryClient.invalidateQueries({ queryKey: ["doctorProfile"] });
      queryClient.invalidateQueries({ queryKey: ["doctorDay"] });
    },
    onError: (err) => {
      setWithdrawError(
        apiErrorMessage(err, "Could not withdraw the new schedule."),
      );
    },
  });

  const handleWithdraw = async () => {
    if (withdrawMutation.isPending || saveMutation.isPending) return;
    setWithdrawError("");
    const result = await Swal.fire({
      title: "Withdraw new schedule?",
      text: "Your waiting schedule change will be removed and your current schedule will stay in place.",
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#147d78",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Withdraw new schedule",
      cancelButtonText: "Keep it",
    });
    if (result.isConfirmed) {
      withdrawMutation.mutate();
    }
  };

  const updateRow = (weekday, patch) => {
    setSavedMsg("");
    setSaveError("");
    setWithdrawError("");
    setRowErrors((prev) => {
      if (!prev[weekday]) return prev;
      const next = { ...prev };
      delete next[weekday];
      return next;
    });
    setRows((prev) =>
      prev.map((r) => (r.weekday === weekday ? { ...r, ...patch } : r)),
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saveMutation.isPending || withdrawMutation.isPending) return;
    setSavedMsg("");
    setSaveError("");
    setWithdrawError("");

    const { rowErrors: nextErrors, payload } = validateSchedulesRows(rows);
    if (Object.keys(nextErrors).length > 0) {
      setRowErrors(nextErrors);
      return;
    }

    setRowErrors({});
    if (!(await confirmReviewPause({ needsReview, alreadyWaiting: hasPendingChanges }))) return;
    saveMutation.mutate(payload);
  };

  const enabledCount = rows.filter((r) => r.enabled).length;
  const isBusy = saveMutation.isPending || withdrawMutation.isPending;

  return (
    <section id={id} className="app-surface p-5 sm:p-6 space-y-5 scroll-mt-24">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="app-section-title">Weekly schedule</h2>
          <p className="text-sm text-muted mt-0.5">
            Set the days you see patients, session hours, and capacity ({enabledCount} working{" "}
            {enabledCount === 1 ? "day" : "days"}).
          </p>
        </div>
      </div>

      {pendingSchedules && (
        <div role="status" className="app-notice app-notice-warning space-y-1">
          <p className="text-sm font-semibold">
            These hours are waiting for admin approval. Patients see your current hours and can&apos;t
            book you until an admin approves the change.
          </p>
          <p className="text-xs tabular-nums">
            Current schedule: {summarizeSchedulesList(schedules)}
          </p>
        </div>
      )}

      {upcomingSchedule?.effectiveFrom && (
        <div role="status" className="app-notice space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-sm font-semibold text-ink">
                Your new schedule starts on{" "}
                {formatLongDate(upcomingSchedule.effectiveFrom)}. Patients are
                already booked under the current one, so it stays until then.
              </p>
              <p className="text-xs text-muted tabular-nums">
                Current schedule: {summarizeSchedulesList(schedules)}
              </p>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={handleWithdraw}
              className="app-action app-action-secondary app-action-sm shrink-0"
            >
              {withdrawMutation.isPending
                ? "Withdrawing…"
                : "Withdraw new schedule"}
            </button>
          </div>
          {withdrawError && (
            <p role="alert" className="app-error-text">
              {withdrawError}
            </p>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-2.5">
          {rows.map((row) => {
            const disabled = !row.enabled || isBusy;
            const err = rowErrors[row.weekday];
            const dayId = `schedule-day-${row.weekday}`;
            const startId = `schedule-start-${row.weekday}`;
            const endId = `schedule-end-${row.weekday}`;
            const maxId = `schedule-max-${row.weekday}`;
            const avgId = `schedule-avg-${row.weekday}`;
            const start12 = formatTime12(row.startTime);
            const end12 = formatTime12(row.endTime);
            const summary = formatScheduleSummary(row);

            return (
              <div
                key={row.weekday}
                className={`rounded-[12px] border p-4 transition-colors ${
                  row.enabled
                    ? "bg-[rgb(20_125_120/0.05)] border-[rgb(20_125_120/0.2)]"
                    : "bg-canvas/60 border-line"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line/70">
                  <button
                    id={dayId}
                    type="button"
                    role="switch"
                    aria-checked={row.enabled}
                    aria-label={`${WEEKDAYS[row.weekday]} working status`}
                    disabled={isBusy}
                    onClick={() => updateRow(row.weekday, { enabled: !row.enabled })}
                    className="app-switch-btn"
                  >
                    <span className="app-switch-track" aria-hidden="true">
                      <span className="app-switch-thumb" />
                    </span>
                    <span
                      className={`text-[15px] font-semibold ${
                        row.enabled ? "text-ink" : "text-muted"
                      }`}
                    >
                      {WEEKDAYS[row.weekday]}
                    </span>
                    <span
                      className={`text-xs font-semibold px-2 py-0.5 rounded-[6px] ${
                        row.enabled
                          ? "bg-brand-soft text-brand-strong"
                          : "bg-[#e5ecea] text-muted"
                      }`}
                    >
                      {row.enabled ? "Working" : "Off"}
                    </span>
                  </button>

                  <p className="text-[13px] font-medium text-muted tabular-nums">
                    {summary}
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3">
                  <div className="app-field">
                    <div className="flex items-baseline justify-between gap-2">
                      <label htmlFor={startId} className="app-label text-xs">
                        Start time
                      </label>
                      {row.enabled && start12 && (
                        <span className="hidden sm:inline whitespace-nowrap text-[12px] font-semibold text-brand-strong tabular-nums">
                          {start12}
                        </span>
                      )}
                    </div>
                    <input
                      id={startId}
                      type="time"
                      className="app-input text-sm tabular-nums"
                      value={row.startTime}
                      disabled={disabled}
                      onChange={(e) =>
                        updateRow(row.weekday, { startTime: e.target.value })
                      }
                    />
                  </div>

                  <div className="app-field">
                    <div className="flex items-baseline justify-between gap-2">
                      <label htmlFor={endId} className="app-label text-xs">
                        End time
                      </label>
                      {row.enabled && end12 && (
                        <span className="hidden sm:inline whitespace-nowrap text-[12px] font-semibold text-brand-strong tabular-nums">
                          {end12}
                        </span>
                      )}
                    </div>
                    <input
                      id={endId}
                      type="time"
                      className="app-input text-sm tabular-nums"
                      value={row.endTime}
                      disabled={disabled}
                      onChange={(e) =>
                        updateRow(row.weekday, { endTime: e.target.value })
                      }
                    />
                  </div>

                  <div className="app-field">
                    <label htmlFor={maxId} className="app-label text-xs">
                      Max patients
                    </label>
                    <input
                      id={maxId}
                      type="number"
                      min={1}
                      max={200}
                      step={1}
                      className="app-input text-sm tabular-nums"
                      value={row.maxPatients}
                      disabled={disabled}
                      onChange={(e) =>
                        updateRow(row.weekday, { maxPatients: e.target.value })
                      }
                    />
                  </div>

                  <div className="app-field">
                    <label htmlFor={avgId} className="app-label text-xs">
                      Avg. minutes
                    </label>
                    <input
                      id={avgId}
                      type="number"
                      min={1}
                      max={120}
                      step={1}
                      className="app-input text-sm tabular-nums"
                      value={row.avgMinutes}
                      disabled={disabled}
                      onChange={(e) =>
                        updateRow(row.weekday, { avgMinutes: e.target.value })
                      }
                    />
                  </div>
                </div>

                {err && (
                  <p role="alert" className="app-error-text mt-2.5">
                    {err}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {saveError && (
          <div role="alert" className="app-notice app-notice-danger">
            {saveError}
          </div>
        )}
        {savedMsg && (
          <div role="status" className="app-notice app-notice-success">
            {savedMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-muted">
            Changes that affect booked patients start after your booking window; no visit is cancelled.
          </p>
          <button
            type="submit"
            disabled={isBusy}
            className="app-action shrink-0"
          >
            {saveMutation.isPending
              ? needsReview
                ? "Sending…"
                : "Saving schedule…"
              : needsReview
                ? "Submit for review"
                : "Save schedule"}
          </button>
        </div>
      </form>
    </section>
  );
};

export default DoctorScheduleEditor;
