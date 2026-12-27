import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import ByDoctorSection from "../../component/Admin/ByDoctorSection";
import DoctorAppointmentsModal from "../../component/Admin/DoctorAppointmentsModal";
import Pagination from "../../component/Admin/Pagination";
import SearchField from "../../component/Admin/SearchField";
import StatsCounter from "../../component/UI/StatsCounter";
import { formatOrderDateSummary } from "../../component/Admin/adminTime";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import {
  addDays,
  apiErrorMessage,
  dhakaToday,
  formatDateLabel,
} from "../../utils/dhakaDate";
import { STATUS_LABEL, STATUS_TONE, displayStatus } from "../../utils/appointments";
import { doctorDisplayName } from "../../utils/doctorName";
import { formatSerial } from "../../utils/serial";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 92;
const PAGE_LIMIT = 25;

const PRESETS = [
  ["today", "Today"],
  ["7d", "Last 7 days"],
  ["30d", "Last 30 days"],
  ["custom", "Custom"],
];

const STATUS_OPTIONS = [
  ["", "All statuses"],
  ["booked", "Booked"],
  ["checked_in", "Checked in"],
  ["in_progress", "In progress"],
  ["completed", "Completed"],
  ["cancelled", "Cancelled"],
  ["no_show", "No show"],
];

const ROLE_LABELS = {
  patient: "Self",
  admin: "Admin",
  doctor: "Doctor",
  staff: "Staff",
};

function inclusiveDaySpan(from, to) {
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) return 0;
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000) + 1;
}

function presetDates(preset, today) {
  if (preset === "7d") return { from: addDays(today, -6), to: today };
  if (preset === "30d") return { from: addDays(today, -29), to: today };
  return { from: today, to: today };
}

function formatRoleLabel(role) {
  if (!role) return "";
  return ROLE_LABELS[role] || role;
}

function formatBookedOn(isoStr) {
  const s = formatOrderDateSummary(isoStr);
  if (!s.time) return s.absolute;
  return `${s.absolute}, ${s.time}`;
}

const READOUT = [
  { key: "total", label: "Total appointments", dot: "bg-[#147d78]" },
  { key: "booked", label: "Upcoming", dot: "bg-[#5d7f86]" },
  { key: "completed", label: "Completed", dot: "bg-[#1f6f4a]" },
  { key: "noShow", label: "No-show", dot: "bg-[#e0952b]" },
  { key: "cancelled", label: "Cancelled", dot: "bg-[#c8504f]" },
];

/* Light control strip: what range is shown, and the preset switch. */
function RangeBar({ preset, onPresetChange, summary, children }) {
  return (
    <section className="app-surface p-4 sm:p-5" aria-label="Date range">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="h-9 w-1 rounded-full bg-[#147d78]" aria-hidden="true" />
          <div>
            <p className="text-[13px] text-muted">Showing</p>
            <p className="font-display text-[17px] font-semibold text-ink tabular-nums">{summary}</p>
          </div>
        </div>
        <div className="app-tabs max-w-full w-full sm:w-auto grid! grid-cols-2 sm:inline-flex!" role="tablist" aria-label="Appointment date range">
          {PRESETS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={preset === value}
              onClick={() => onPresetChange(value)}
              className="app-tab justify-center whitespace-nowrap"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {children}
    </section>
  );
}

/* One divided strip of figures; total is the anchor cell, the rest carry their share. */
function RangeReadout({ totals, loading }) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-line bg-line shadow-[var(--card-shadow)] sm:grid-cols-5">
      {READOUT.map(({ key, label, dot }) => {
        const value = totals[key] ?? 0;
        const isTotal = key === "total";
        const share =
          !isTotal && totals.total > 0 ? Math.round((value / totals.total) * 100) : null;
        return (
          <div
            key={key}
            className={`min-w-0 px-5 py-5 ${
              isTotal ? "col-span-2 bg-[#f1f8f7] sm:col-span-1" : "bg-surface"
            }`}
          >
            <dt className="flex items-center gap-2 text-[13px] font-medium text-muted">
              <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
              {label}
            </dt>
            <dd
              className={`mt-3 font-display text-[36px] font-medium leading-none tracking-[-0.04em] tabular-nums ${
                isTotal ? "text-[#0f6662]" : value > 0 ? "text-ink" : "text-[#9aaba8]"
              }`}
            >
              {loading ? "–" : <StatsCounter value={value} />}
            </dd>
            <p className="mt-2 h-4 text-xs text-muted tabular-nums">
              {loading ? "" : isTotal ? "in this range" : share !== null ? `${share}% of total` : ""}
            </p>
          </div>
        );
      })}
    </dl>
  );
}

/* One tile per day that had bookings; the total leads, cancellations sit beneath. */
function DayTiles({ days, maxTotal }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7" role="list">
      {days.map((day) => {
        const busiest = day.total === maxTotal;
        return (
          <li
            key={day.date}
            className={`rounded-[14px] border px-4 py-3.5 text-center ${
              busiest ? "border-[#b9dcd9] bg-[#e8f3f2]" : "border-line bg-surface"
            }`}
          >
            <p className="text-[13px] font-medium text-muted tabular-nums">{formatDateLabel(day.date)}</p>
            <p
              className={`mt-1.5 font-display text-[32px] font-medium leading-none tracking-[-0.04em] tabular-nums ${
                busiest ? "text-[#0f6662]" : "text-ink"
              }`}
            >
              {day.total}
            </p>
            <p className="mt-1 text-xs text-muted tabular-nums">
              {day.total === 1 ? "appointment" : "appointments"}
            </p>
            <p
              className={`mt-2 text-xs font-medium tabular-nums ${
                day.cancelled > 0 ? "text-[#a33d3d]" : "text-[#9aaba8]"
              }`}
            >
              {day.cancelled} cancelled
            </p>
          </li>
        );
      })}
    </ul>
  );
}

const AppointmentsOverview = () => {
  const axiosSecure = useAxiosSecure();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = dhakaToday();

  const rawPreset = searchParams.get("range");
  const preset = ["today", "7d", "30d", "custom"].includes(rawPreset)
    ? rawPreset
    : searchParams.get("from") || searchParams.get("to")
      ? "custom"
      : "today";

  const derived = presetDates(preset, today);
  const from = preset === "custom" ? searchParams.get("from") || today : derived.from;
  const to = preset === "custom" ? searchParams.get("to") || today : derived.to;
  const statusFilter = searchParams.get("status") || "";
  const urlQ = searchParams.get("q") || "";
  const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);

  const fromInputId = useId();
  const toInputId = useId();
  const statusSelectId = useId();
  const searchId = useId();

  const [searchInput, setSearchInput] = useState(urlQ);
  const timerRef = useRef(null);
  const lastWrittenQ = useRef(urlQ.trim());

  useEffect(() => {
    if (urlQ.trim() !== lastWrittenQ.current) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setSearchInput(urlQ);
      lastWrittenQ.current = urlQ.trim();
    }
  }, [urlQ]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const spanDays = inclusiveDaySpan(from, to);
  const rangeError =
    !DATE_RE.test(from) || !DATE_RE.test(to)
      ? "Select valid start and end dates."
      : from > to
        ? "Start date must be on or before end date."
        : spanDays > MAX_RANGE_DAYS
          ? `Date range cannot exceed ${MAX_RANGE_DAYS} days.`
          : "";
  const isRangeValid = !rangeError;
  const isSingleDay = isRangeValid && from === to;
  const [openDoctor, setOpenDoctor] = useState(null);

  const updateParams = (patch, resetPage = true) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === null || v === "") next.delete(k);
      else next.set(k, String(v));
    }
    if (resetPage && patch.page === undefined) next.delete("page");
    setSearchParams(next, { replace: true });
  };

  const handlePresetChange = (nextPreset) => {
    if (nextPreset === "custom") {
      updateParams({ range: "custom", from, to });
      return;
    }
    if (nextPreset === "today") {
      updateParams({ range: "", from: "", to: "" });
      return;
    }
    const dates = presetDates(nextPreset, today);
    updateParams({ range: nextPreset, from: dates.from, to: dates.to });
  };

  const handleSearchChange = (value) => {
    setSearchInput(value);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      const trimmed = value.trim();
      lastWrittenQ.current = trimmed;
      updateParams({ q: trimmed });
    }, 300);
  };

  const handleClearSearch = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSearchInput("");
    lastWrittenQ.current = "";
    updateParams({ q: "" });
  };

  const {
    data: overview,
    isLoading: overviewLoading,
    isError: overviewError,
    error: overviewErrObj,
    refetch: refetchOverview,
  } = useQuery({
    queryKey: ["adminAppointmentsOverview", from, to],
    enabled: isRangeValid,
    queryFn: async () =>
      (await axiosSecure.get("/admin/appointments/overview", { params: { from, to } })).data,
  });

  const {
    data: history,
    isLoading: historyLoading,
    isError: historyError,
    error: historyErrObj,
    refetch: refetchHistory,
  } = useQuery({
    queryKey: [
      "adminAppointmentsHistory",
      from,
      to,
      statusFilter,
      urlQ.trim(),
      page,
    ],
    enabled: isRangeValid,
    queryFn: async () => {
      const params = { from, to, page, limit: PAGE_LIMIT };
      if (statusFilter) params.status = statusFilter;
      if (urlQ.trim()) params.q = urlQ.trim();
      return (await axiosSecure.get("/admin/appointments/history", { params })).data;
    },
  });

  const totals = overview?.totals || {
    total: 0,
    booked: 0,
    completed: 0,
    cancelled: 0,
    noShow: 0,
  };
  const byDay = useMemo(() => overview?.byDay || [], [overview]);
  const activeDays = useMemo(() => byDay.filter((d) => (d.total || 0) > 0), [byDay]);

  const maxDayTotal = useMemo(
    () => Math.max(1, ...byDay.map((d) => d.total || 0)),
    [byDay],
  );

  const rangeSummaryText = isRangeValid
    ? isSingleDay
      ? formatDateLabel(from)
      : `${formatDateLabel(from)} – ${formatDateLabel(to)} (${spanDays} days)`
    : "Invalid date range";

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-8">
        <PageHeader
          title="Appointments"
          description="Monitor appointment volume, doctor share, daily trends, and booking history."
        />

        <RangeBar
          preset={preset}
          onPresetChange={handlePresetChange}
          summary={rangeSummaryText}
        >
          {preset === "custom" && (
            <div className="mt-4 grid max-w-lg grid-cols-1 gap-3 border-t border-line pt-4 sm:grid-cols-2">
              <div className="app-field">
                <label htmlFor={fromInputId} className="app-label">
                  From
                </label>
                <input
                  id={fromInputId}
                  type="date"
                  value={from}
                  onChange={(e) => updateParams({ range: "custom", from: e.target.value, to })}
                  className="app-input"
                />
              </div>
              <div className="app-field">
                <label htmlFor={toInputId} className="app-label">
                  To
                </label>
                <input
                  id={toInputId}
                  type="date"
                  value={to}
                  onChange={(e) => updateParams({ range: "custom", from, to: e.target.value })}
                  className="app-input"
                />
              </div>
            </div>
          )}
          {rangeError && (
            <p role="alert" className="app-notice app-notice-danger mt-4 font-medium">
              {rangeError}
            </p>
          )}
        </RangeBar>

        {isRangeValid && (
          <>
            {!overviewError && <RangeReadout totals={totals} loading={overviewLoading} />}
            {overviewError && (
              <ErrorState
                title="Failed to load appointment summary"
                description={apiErrorMessage(overviewErrObj, "Check your connection and try again.")}
                onRetry={refetchOverview}
              />
            )}

            <ByDoctorSection from={from} to={to} onOpen={setOpenDoctor} />

            {/* By day (ranges longer than one day) */}
            {!isSingleDay && (
              <section className="space-y-3" aria-labelledby="by-day-heading">
                <h2 id="by-day-heading" className="app-section-title">
                  By day
                </h2>
                {overviewLoading ? (
                  <LoadingState label="Loading daily breakdown" />
                ) : overviewError ? (
                  <ErrorState
                    title="Failed to load daily breakdown"
                    description={apiErrorMessage(overviewErrObj, "Check your connection and try again.")}
                    onRetry={refetchOverview}
                  />
                ) : activeDays.length === 0 ? (
                  <EmptyState
                    title="No appointments in this range"
                    description="Days with bookings will appear here."
                  />
                ) : (
                  <>
                  <DayTiles days={activeDays} maxTotal={maxDayTotal} />
                  {byDay.length > activeDays.length && (
                    <p className="text-xs text-muted">
                      {byDay.length - activeDays.length} day
                      {byDay.length - activeDays.length === 1 ? "" : "s"} with no appointments hidden.
                    </p>
                  )}
                  </>
                )}
              </section>
            )}

            {/* Appointment log */}
            <section className="space-y-4" aria-labelledby="appointment-log-heading">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="appointment-log-heading" className="app-section-title">
                  Appointment log
                </h2>
              </div>

              <div className="app-surface p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <SearchField
                  id={searchId}
                  label="Search patient"
                  value={searchInput}
                  maxLength={100}
                  onChange={handleSearchChange}
                  onClear={handleClearSearch}
                  placeholder="Patient name or P-000123…"
                  className="sm:col-span-6 lg:col-span-5"
                />

                <div className="app-field sm:col-span-6 lg:col-span-3">
                  <label htmlFor={statusSelectId} className="app-label">
                    Status
                  </label>
                  <select
                    id={statusSelectId}
                    value={statusFilter}
                    onChange={(e) => updateParams({ status: e.target.value })}
                    className="app-input app-select"
                  >
                    {STATUS_OPTIONS.map(([val, label]) => (
                      <option key={val || "all"} value={val}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {historyLoading ? (
                <LoadingState label="Loading appointment log" />
              ) : historyError ? (
                <ErrorState
                  title="Failed to load appointment log"
                  description={apiErrorMessage(historyErrObj, "Check your connection and try again.")}
                  onRetry={refetchHistory}
                />
              ) : (history?.items || []).length === 0 ? (
                <EmptyState
                  title="No appointments matched"
                  description={
                    statusFilter || urlQ.trim()
                      ? "Try clearing your status or patient filters."
                      : "No appointments fall within this date range."
                  }
                  action={
                    statusFilter || urlQ.trim() ? (
                      <button
                        type="button"
                        onClick={() => {
                          handleClearSearch();
                          updateParams({ status: "", q: "" });
                        }}
                        className="app-action app-action-secondary"
                      >
                        Clear filters
                      </button>
                    ) : undefined
                  }
                />
              ) : (
                <>
                  <div className="hidden lg:block app-table-wrap app-table-filled">
                    <table>
                      <thead>
                        <tr>
                          <th>Booked on</th>
                          <th>Visit date</th>
                          <th>Patient</th>
                          <th>Doctor</th>
                          <th>Status</th>
                          <th>Booked by</th>
                          <th>Cancelled by</th>
                        </tr>
                      </thead>
                      <tbody>
                        {history.items.map((item) => {
                          const bookedOn = formatBookedOn(item.createdAt);
                          const cancelledOn = item.cancelledAt ? formatBookedOn(item.cancelledAt) : "";
                          return (
                            <tr key={item.id}>
                              <td>
                                <span className="text-sm text-ink whitespace-nowrap tabular-nums">
                                  {bookedOn}
                                </span>
                              </td>
                              <td>
                                <span className="text-sm font-medium text-ink whitespace-nowrap tabular-nums">
                                  {formatDateLabel(item.date)} &middot; {formatSerial(item.serialNo)}
                                </span>
                              </td>
                              <td>
                                <p className="font-semibold text-ink text-sm">
                                  {item.patient?.name}
                                </p>
                                <p className="text-xs text-muted tabular-nums">
                                  {item.patient?.patientCode}
                                </p>
                              </td>
                              <td>
                                <p className="font-semibold text-ink text-sm">
                                  {doctorDisplayName(item.doctor?.name)}
                                </p>
                                {item.doctor?.specialty && (
                                  <p className="text-xs text-muted">{item.doctor.specialty}</p>
                                )}
                              </td>
                              <td>
                                <StatusBadge tone={STATUS_TONE[displayStatus(item)]}>
                                  {STATUS_LABEL[displayStatus(item)] || item.status}
                                </StatusBadge>
                              </td>
                              <td>
                                <div className="space-y-1">
                                  <p className="text-sm font-medium text-ink">
                                    {item.bookedBy?.name}
                                  </p>
                                  <StatusBadge tone="neutral">
                                    {formatRoleLabel(item.bookedBy?.role)}
                                  </StatusBadge>
                                </div>
                              </td>
                              <td>
                                {item.status !== "cancelled" ? (
                                  <span className="text-sm text-muted">—</span>
                                ) : item.cancelledBy ? (
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-sm font-medium text-ink">
                                        {item.cancelledBy.name}
                                      </span>
                                      <StatusBadge tone="neutral">
                                        {formatRoleLabel(item.cancelledBy.role)}
                                      </StatusBadge>
                                    </div>
                                    {cancelledOn && (
                                      <p className="text-xs text-muted tabular-nums">{cancelledOn}</p>
                                    )}
                                    {item.cancelReason && (
                                      <p className="text-xs text-muted break-words">{item.cancelReason}</p>
                                    )}
                                  </div>
                                ) : (
                                  <div className="space-y-0.5">
                                    <span className="text-sm text-muted">Not recorded</span>
                                    {cancelledOn && (
                                      <p className="text-xs text-muted tabular-nums">{cancelledOn}</p>
                                    )}
                                    {item.cancelReason && (
                                      <p className="text-xs text-muted break-words">{item.cancelReason}</p>
                                    )}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <ul className="lg:hidden app-surface divide-y divide-line" role="list">
                    {history.items.map((item) => {
                      const bookedOn = formatBookedOn(item.createdAt);
                      const cancelledOn = item.cancelledAt ? formatBookedOn(item.cancelledAt) : "";
                      return (
                        <li key={item.id}>
                          <div className="p-4 space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-semibold text-ink text-sm tabular-nums">
                                  {formatDateLabel(item.date)} &middot; {formatSerial(item.serialNo)}
                                </p>
                                <p className="text-xs text-muted tabular-nums">
                                  Booked {bookedOn}
                                </p>
                              </div>
                              <StatusBadge tone={STATUS_TONE[displayStatus(item)]}>
                                {STATUS_LABEL[displayStatus(item)] || item.status}
                              </StatusBadge>
                            </div>

                            <div className="text-sm text-ink space-y-0.5">
                              <p className="font-semibold">
                                {item.patient?.name}{" "}
                                <span className="font-normal text-xs text-muted tabular-nums">
                                  ({item.patient?.patientCode})
                                </span>
                              </p>
                              <p className="text-[13px] text-muted">
                                {doctorDisplayName(item.doctor?.name)}
                                {item.doctor?.specialty ? ` · ${item.doctor.specialty}` : ""}
                              </p>
                            </div>

                            <div className="pt-2 border-t border-line text-xs text-muted space-y-1">
                              <p>
                                Booked by{" "}
                                <span className="font-medium text-ink">{item.bookedBy?.name}</span> (
                                {formatRoleLabel(item.bookedBy?.role)})
                              </p>
                              {item.status === "cancelled" && (
                                <div className="space-y-0.5">
                                  <p className="tabular-nums">
                                    Cancelled by{" "}
                                    {item.cancelledBy ? (
                                      <>
                                        <span className="font-medium text-ink">
                                          {item.cancelledBy.name}
                                        </span>{" "}
                                        ({formatRoleLabel(item.cancelledBy.role)})
                                      </>
                                    ) : (
                                      "Not recorded"
                                    )}
                                    {cancelledOn ? ` · ${cancelledOn}` : ""}
                                  </p>
                                  {item.cancelReason && (
                                    <p className="text-xs text-muted break-words">
                                      {item.cancelReason}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  <Pagination
                    page={history.page}
                    limit={history.limit}
                    total={history.total}
                    onPageChange={(nextPage) => updateParams({ page: nextPage }, false)}
                  />
                </>
              )}
            </section>
          </>
        )}
      </div>
      {openDoctor && isRangeValid && (
        <DoctorAppointmentsModal
          key={`${openDoctor.doctorId}|${from}|${to}`}
          doctor={openDoctor}
          from={from}
          to={to}
          rangeLabel={rangeSummaryText}
          onClose={() => setOpenDoctor(null)}
        />
      )}
    </div>
  );
};

export default AppointmentsOverview;
