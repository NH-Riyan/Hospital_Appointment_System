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

const inputCls =
  "w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm text-slate-700 focus:ring-2 focus:ring-teal-400 outline-none disabled:bg-slate-100 disabled:text-slate-400";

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
    <section className="rounded-2xl border border-slate-200 bg-white/80 p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-lg font-bold text-slate-800">Weekly Schedule</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Toggle the days you see patients ({enabledCount} active day
            {enabledCount === 1 ? "" : "s"}). Disabled days are not saved.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        <div className="space-y-2.5">
          {rows.map((row) => {
            const disabled = !row.enabled || saveMutation.isPending;
            const err = rowErrors[row.weekday];
            return (
              <div
                key={row.weekday}
                className={`rounded-xl border p-3.5 transition ${
                  row.enabled
                    ? "border-teal-200 bg-teal-50/30"
                    : "border-slate-200 bg-slate-50/70"
                }`}
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <label className="md:col-span-3 flex items-center gap-3 cursor-pointer py-2">
                    <input
                      type="checkbox"
                      className="toggle toggle-sm toggle-primary"
                      checked={row.enabled}
                      disabled={saveMutation.isPending}
                      onChange={(e) =>
                        updateRow(row.weekday, { enabled: e.target.checked })
                      }
                    />
                    <span
                      className={`text-sm font-semibold ${
                        row.enabled ? "text-slate-800" : "text-slate-400"
                      }`}
                    >
                      {WEEKDAYS[row.weekday]}
                    </span>
                  </label>

                  <label className="md:col-span-2 grid gap-1 text-xs font-medium text-slate-600">
                    Start time
                    <input
                      type="time"
                      className={inputCls}
                      value={row.startTime}
                      disabled={disabled}
                      onChange={(e) =>
                        updateRow(row.weekday, { startTime: e.target.value })
                      }
                    />
                  </label>

                  <label className="md:col-span-2 grid gap-1 text-xs font-medium text-slate-600">
                    End time
                    <input
                      type="time"
                      className={inputCls}
                      value={row.endTime}
                      disabled={disabled}
                      onChange={(e) =>
                        updateRow(row.weekday, { endTime: e.target.value })
                      }
                    />
                  </label>

                  <label className="md:col-span-2 grid gap-1 text-xs font-medium text-slate-600">
                    Max patients
                    <input
                      type="number"
                      min={1}
                      max={200}
                      step={1}
                      className={inputCls}
                      value={row.maxPatients}
                      disabled={disabled}
                      onChange={(e) =>
                        updateRow(row.weekday, { maxPatients: e.target.value })
                      }
                    />
                  </label>

                  <label className="md:col-span-3 grid gap-1 text-xs font-medium text-slate-600">
                    Avg. minutes / patient
                    <input
                      type="number"
                      min={1}
                      max={120}
                      step={1}
                      className={inputCls}
                      value={row.avgMinutes}
                      disabled={disabled}
                      onChange={(e) =>
                        updateRow(row.weekday, { avgMinutes: e.target.value })
                      }
                    />
                  </label>
                </div>

                {err && (
                  <p role="alert" className="text-xs text-red-600 mt-2">
                    {err}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {saveError && (
          <p role="alert" className="text-sm text-red-700">
            {saveError}
          </p>
        )}
        {savedMsg && (
          <p role="status" className="text-sm text-emerald-700">
            {savedMsg}
          </p>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saveMutation.isPending}
            className="px-6 py-2.5 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-indigo-500 via-blue-500 to-teal-500 hover:opacity-90 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saveMutation.isPending ? "Saving schedule…" : "Save Schedule"}
          </button>
        </div>
      </form>
    </section>
  );
};

export default DoctorScheduleEditor;
