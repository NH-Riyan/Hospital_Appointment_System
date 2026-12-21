/* eslint-disable react/prop-types */
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { WEEKDAYS, apiErrorMessage } from "../../utils/dhakaDate";
import { formatTime12 } from "../../utils/time12";
import {
  WEEKDAY_ORDER,
  formatScheduleSummary,
  validateSchedulesRows,
} from "./doctorProfileUtils";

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

const DoctorScheduleEditor = ({ schedules, id = "section-schedule" }) => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [rows, setRows] = useState(() => buildRows(schedules));
  const [rowErrors, setRowErrors] = useState({});
  const [saveError, setSaveError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  const saveMutation = useMutation({
    mutationFn: async (payload) =>
      (await axiosSecure.put("/doctor/me/schedules", payload)).data,
    onSuccess: (savedSchedules) => {
      setRows(buildRows(savedSchedules));
      setRowErrors({});
      queryClient.invalidateQueries({ queryKey: ["doctorProfile"] });
      setSaveError("");
      setSavedMsg("Weekly schedule saved.");
    },
    onError: (err) => {
      setSavedMsg("");
      setSaveError(apiErrorMessage(err, "Could not save weekly schedule."));
    },
  });

  const updateRow = (weekday, patch) => {
    setSavedMsg("");
    setSaveError("");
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

  const handleSubmit = (e) => {
    e.preventDefault();
    if (saveMutation.isPending) return;
    setSavedMsg("");
    setSaveError("");

    const { rowErrors: nextErrors, payload } = validateSchedulesRows(rows);
    if (Object.keys(nextErrors).length > 0) {
      setRowErrors(nextErrors);
      return;
    }

    setRowErrors({});
    saveMutation.mutate(payload);
  };

  const enabledCount = rows.filter((r) => r.enabled).length;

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

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-2.5">
          {rows.map((row) => {
            const disabled = !row.enabled || saveMutation.isPending;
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
                    disabled={saveMutation.isPending}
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
                        <span className="text-[12px] font-semibold text-brand-strong tabular-nums">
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
                        <span className="text-[12px] font-semibold text-brand-strong tabular-nums">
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

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={saveMutation.isPending}
            className="app-action"
          >
            {saveMutation.isPending ? "Saving schedule…" : "Save schedule"}
          </button>
        </div>
      </form>
    </section>
  );
};

export default DoctorScheduleEditor;
