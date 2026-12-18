/* eslint-disable react/prop-types */
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { WEEKDAYS, apiErrorMessage } from "../../utils/dhakaDate";
import { WEEKDAY_ORDER, validateSchedulesRows } from "./doctorProfileUtils";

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

const DoctorScheduleEditor = ({ schedules }) => {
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
    <section className="app-surface p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="app-section-title">Weekly schedule</h3>
          <p className="text-xs text-muted mt-0.5">
            Toggle the days you see patients ({enabledCount} active day
            {enabledCount === 1 ? "" : "s"}). Disabled days are not saved.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="divide-y divide-line border-t border-b border-line">
          {rows.map((row) => {
            const disabled = !row.enabled || saveMutation.isPending;
            const err = rowErrors[row.weekday];
            const dayId = `schedule-day-${row.weekday}`;
            const startId = `schedule-start-${row.weekday}`;
            const endId = `schedule-end-${row.weekday}`;
            const maxId = `schedule-max-${row.weekday}`;
            const avgId = `schedule-avg-${row.weekday}`;

            return (
              <div key={row.weekday} className="py-3.5">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-3 flex items-center gap-3 py-2">
                    <input
                      id={dayId}
                      type="checkbox"
                      className="h-4 w-4 rounded cursor-pointer"
                      checked={row.enabled}
                      disabled={saveMutation.isPending}
                      onChange={(e) =>
                        updateRow(row.weekday, { enabled: e.target.checked })
                      }
                    />
                    <label
                      htmlFor={dayId}
                      className={`text-sm font-semibold cursor-pointer ${
                        row.enabled ? "text-ink" : "text-muted"
                      }`}
                    >
                      {WEEKDAYS[row.weekday]}
                    </label>
                  </div>

                  <div className="md:col-span-2 app-field">
                    <label htmlFor={startId} className="app-label text-xs">
                      Start time
                    </label>
                    <input
                      id={startId}
                      type="time"
                      className="app-input text-sm"
                      value={row.startTime}
                      disabled={disabled}
                      onChange={(e) =>
                        updateRow(row.weekday, { startTime: e.target.value })
                      }
                    />
                  </div>

                  <div className="md:col-span-2 app-field">
                    <label htmlFor={endId} className="app-label text-xs">
                      End time
                    </label>
                    <input
                      id={endId}
                      type="time"
                      className="app-input text-sm"
                      value={row.endTime}
                      disabled={disabled}
                      onChange={(e) =>
                        updateRow(row.weekday, { endTime: e.target.value })
                      }
                    />
                  </div>

                  <div className="md:col-span-2 app-field">
                    <label htmlFor={maxId} className="app-label text-xs">
                      Max patients
                    </label>
                    <input
                      id={maxId}
                      type="number"
                      min={1}
                      max={200}
                      step={1}
                      className="app-input text-sm"
                      value={row.maxPatients}
                      disabled={disabled}
                      onChange={(e) =>
                        updateRow(row.weekday, { maxPatients: e.target.value })
                      }
                    />
                  </div>

                  <div className="md:col-span-3 app-field">
                    <label htmlFor={avgId} className="app-label text-xs">
                      Avg. minutes / patient
                    </label>
                    <input
                      id={avgId}
                      type="number"
                      min={1}
                      max={120}
                      step={1}
                      className="app-input text-sm"
                      value={row.avgMinutes}
                      disabled={disabled}
                      onChange={(e) =>
                        updateRow(row.weekday, { avgMinutes: e.target.value })
                      }
                    />
                  </div>
                </div>

                {err && (
                  <p role="alert" className="app-error-text mt-2">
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
