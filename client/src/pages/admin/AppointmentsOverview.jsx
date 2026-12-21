import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { HiOutlineXMark } from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import DoctorAvatar from "../../component/Appointment/DoctorAvatar";
import DayScheduleSection from "../../component/Admin/DayScheduleSection";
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

const AppointmentsOverview = () => {
  const axiosSecure = useAxiosSecure();
  const navigate = useNavigate();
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
  const doctorIdFilter = searchParams.get("doctorId") || "";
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
      doctorIdFilter,
      urlQ.trim(),
      page,
    ],
    enabled: isRangeValid,
    queryFn: async () => {
      const params = { from, to, page, limit: PAGE_LIMIT };
      if (statusFilter) params.status = statusFilter;
      if (doctorIdFilter) params.doctorId = doctorIdFilter;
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
    fees: 0,
  };
  const byDoctor = useMemo(() => overview?.byDoctor || [], [overview]);
  const byDay = useMemo(() => overview?.byDay || [], [overview]);
  const activeDays = useMemo(() => byDay.filter((d) => (d.total || 0) > 0), [byDay]);

  const cancelledShare =
    totals.total > 0 ? Math.round((totals.cancelled / totals.total) * 100) : 0;

  const maxDayTotal = useMemo(
    () => Math.max(1, ...byDay.map((d) => d.total || 0)),
    [byDay],
  );

  const selectedDoctorName = useMemo(() => {
    if (!doctorIdFilter) return "";
    const fromOverview = byDoctor.find((d) => d.doctorId === doctorIdFilter);
    if (fromOverview) return doctorDisplayName(fromOverview.name);
    const fromHistory = (history?.items || []).find((i) => i.doctor?.id === doctorIdFilter);
    if (fromHistory) return doctorDisplayName(fromHistory.doctor.name);
    return "Selected doctor";
  }, [doctorIdFilter, byDoctor, history]);

  const statTiles = [
    { label: "Total", value: totals.total },
    { label: "Upcoming", value: totals.booked },
    { label: "Completed", value: totals.completed },
    {
      label: "Cancelled",
      value: totals.cancelled,
      sub: totals.total > 0 ? `${cancelledShare}% of total` : undefined,
    },
    { label: "No-show", value: totals.noShow },
    { label: "Fees collected (৳)", value: Number(totals.fees || 0) },
  ];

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
          action={
            <Link to="/admin/audit-log" className="app-action app-action-secondary">
              Audit log
            </Link>
          }
        />

        {/* Range control */}
        <section className="app-surface p-4 sm:p-5 space-y-4" aria-label="Date range">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="app-tabs max-w-full" role="tablist" aria-label="Appointment date range">
              {PRESETS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={preset === value}
                  onClick={() => handlePresetChange(value)}
                  className="app-tab"
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-sm font-medium text-muted tabular-nums">{rangeSummaryText}</p>
          </div>

          {preset === "custom" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg pt-2 border-t border-line">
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
            <p role="alert" className="app-notice app-notice-danger font-medium">
              {rangeError}
            </p>
          )}
        </section>

        {isRangeValid && (
          <>
            {/* Stat tiles */}
            <section className="space-y-3" aria-labelledby="overview-stats-heading">
              <h2 id="overview-stats-heading" className="app-section-title">
                Summary
              </h2>
              {overviewLoading ? (
                <LoadingState label="Loading appointment summary" />
              ) : overviewError ? (
                <ErrorState
                  title="Failed to load appointment summary"
                  description={apiErrorMessage(overviewErrObj, "Check your connection and try again.")}
                  onRetry={refetchOverview}
                />
              ) : (
                <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {statTiles.map((tile) => (
                    <div key={tile.label} className="app-stat-tile">
                      <dt>{tile.label}</dt>
                      <dd>
                        <StatsCounter value={tile.value} />
                      </dd>
                      {tile.sub && (
                        <p className="text-xs text-muted mt-1 tabular-nums">{tile.sub}</p>
                      )}
                    </div>
                  ))}
                </dl>
              )}
            </section>

            {/* By doctor */}
            <section className="space-y-3" aria-labelledby="by-doctor-heading">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id="by-doctor-heading" className="app-section-title">
                    By doctor
                  </h2>
                  <p className="text-sm text-muted mt-0.5">
                    Click a doctor to filter the appointment log below.
                  </p>
                </div>
                {doctorIdFilter && (
                  <button
                    type="button"
                    onClick={() => updateParams({ doctorId: "" })}
                    className="app-action app-action-secondary app-action-sm"
                  >
                    <span>Doctor: {selectedDoctorName}</span>
                    <HiOutlineXMark className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="sr-only">Clear doctor filter</span>
                  </button>
                )}
              </div>

              {overviewLoading ? (
                <LoadingState label="Loading doctor breakdown" />
              ) : overviewError ? (
                <ErrorState
                  title="Failed to load doctor breakdown"
                  description={apiErrorMessage(overviewErrObj, "Check your connection and try again.")}
                  onRetry={refetchOverview}
                />
              ) : byDoctor.length === 0 ? (
                <EmptyState
                  title="No doctor appointments in this range"
                  description="Choose a wider date range to inspect doctor workload."
                />
              ) : (
                <>
                  <div className="hidden md:block app-table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Doctor</th>
                          <th>Total</th>
                          <th className="text-right">Completed</th>
                          <th className="text-right">Cancelled</th>
                          <th className="text-right">No-show</th>
                        </tr>
                      </thead>
                      <tbody>
                        {byDoctor.map((doc) => {
                          const sharePct =
                            totals.total > 0 ? Math.round((doc.total / totals.total) * 100) : 0;
                          const isSelected = doctorIdFilter === doc.doctorId;
                          return (
                            <tr
                              key={doc.doctorId}
                              onClick={() =>
                                updateParams({ doctorId: isSelected ? "" : doc.doctorId })
                              }
                              className={`cursor-pointer transition-colors ${
                                isSelected ? "bg-brand-soft/60" : ""
                              }`}
                            >
                              <td>
                                <button
                                  type="button"
                                  aria-pressed={isSelected}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    updateParams({ doctorId: isSelected ? "" : doc.doctorId });
                                  }}
                                  className="flex items-center gap-3 text-left min-w-0 w-full cursor-pointer"
                                >
                                  <DoctorAvatar doctor={doc} size="md" />
                                  <div className="min-w-0">
                                    <p className="font-semibold text-ink text-sm truncate">
                                      {doctorDisplayName(doc.name)}
                                    </p>
                                    {doc.specialty && (
                                      <p className="text-xs text-muted truncate">{doc.specialty}</p>
                                    )}
                                  </div>
                                </button>
                              </td>
                              <td>
                                <div className="flex items-center gap-3 min-w-[170px]">
                                  <span className="font-semibold text-ink tabular-nums w-8">
                                    {doc.total}
                                  </span>
                                  <div
                                    className="flex-1 h-2 rounded-full bg-[#e5ecea] overflow-hidden"
                                    aria-hidden="true"
                                  >
                                    <div
                                      className="h-full rounded-full bg-brand"
                                      style={{ width: `${sharePct}%` }}
                                    />
                                  </div>
                                  <span className="text-xs text-muted tabular-nums w-9 text-right">
                                    {sharePct}%
                                  </span>
                                </div>
                              </td>
                              <td className="text-right tabular-nums">{doc.completed}</td>
                              <td className="text-right tabular-nums">{doc.cancelled}</td>
                              <td className="text-right tabular-nums">{doc.noShow}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <ul className="md:hidden app-surface divide-y divide-line" role="list">
                    {byDoctor.map((doc) => {
                      const sharePct =
                        totals.total > 0 ? Math.round((doc.total / totals.total) * 100) : 0;
                      const isSelected = doctorIdFilter === doc.doctorId;
                      return (
                        <li key={doc.doctorId}>
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() =>
                              updateParams({ doctorId: isSelected ? "" : doc.doctorId })
                            }
                            className={`w-full text-left p-4 space-y-3 transition-colors cursor-pointer ${
                              isSelected ? "bg-brand-soft/60" : ""
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <DoctorAvatar doctor={doc} size="md" />
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-ink text-sm truncate">
                                  {doctorDisplayName(doc.name)}
                                </p>
                                {doc.specialty && (
                                  <p className="text-xs text-muted truncate">{doc.specialty}</p>
                                )}
                              </div>
                              <span className="font-semibold text-ink text-sm tabular-nums shrink-0">
                                {doc.total} ({sharePct}%)
                              </span>
                            </div>

                            <div
                              className="h-2 rounded-full bg-[#e5ecea] overflow-hidden"
                              aria-hidden="true"
                            >
                              <div
                                className="h-full rounded-full bg-brand"
                                style={{ width: `${sharePct}%` }}
                              />
                            </div>

                            <div className="grid grid-cols-3 gap-2 text-xs text-muted tabular-nums">
                              <span>Completed: {doc.completed}</span>
                              <span>Cancelled: {doc.cancelled}</span>
                              <span>No-show: {doc.noShow}</span>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </section>

            {/* By day (> 1 day) or Day schedule (single day) */}
            {!isSingleDay ? (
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
                  <ul className="app-surface divide-y divide-line" role="list">
                    {activeDays.map((day) => {
                      const barPct = Math.round((day.total / maxDayTotal) * 100);
                      return (
                        <li
                          key={day.date}
                          className="px-4 sm:px-5 py-3 flex flex-wrap sm:flex-nowrap items-center gap-3 sm:gap-4"
                        >
                          <span className="text-sm font-medium text-ink w-28 shrink-0 tabular-nums">
                            {formatDateLabel(day.date)}
                          </span>
                          <div
                            className="flex-1 min-w-[120px] h-2.5 rounded-full bg-[#e5ecea] overflow-hidden"
                            aria-hidden="true"
                          >
                            <div
                              className="h-full rounded-full bg-brand"
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                          <div className="flex items-center gap-3 text-sm tabular-nums shrink-0">
                            <span className="font-semibold text-ink">
                              {day.total} total
                            </span>
                            <span className="text-muted">
                              {day.cancelled} cancelled
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {byDay.length > activeDays.length && (
                    <p className="text-xs text-muted">
                      {byDay.length - activeDays.length} day
                      {byDay.length - activeDays.length === 1 ? "" : "s"} with no appointments hidden.
                    </p>
                  )}
                  </>
                )}
              </section>
            ) : (
              <DayScheduleSection date={from} />
            )}

            {/* Appointment log */}
            <section className="space-y-4" aria-labelledby="appointment-log-heading">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="appointment-log-heading" className="app-section-title">
                  Appointment log
                </h2>
                {doctorIdFilter && (
                  <button
                    type="button"
                    onClick={() => updateParams({ doctorId: "" })}
                    className="app-action app-action-secondary app-action-sm"
                  >
                    <span>Clear doctor filter ({selectedDoctorName})</span>
                    <HiOutlineXMark className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </button>
                )}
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
                    statusFilter || doctorIdFilter || urlQ.trim()
                      ? "Try clearing your status, doctor, or patient filters."
                      : "No appointments fall within this date range."
                  }
                  action={
                    statusFilter || doctorIdFilter || urlQ.trim() ? (
                      <button
                        type="button"
                        onClick={() => {
                          handleClearSearch();
                          updateParams({ status: "", doctorId: "", q: "" });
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
                  <div className="hidden md:block app-table-wrap">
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
                            <tr
                              key={item.id}
                              onClick={(e) => {
                                if (e.target.closest("a,button")) return;
                                navigate(`/appointment-details/${item.id}`);
                              }}
                              className="cursor-pointer"
                            >
                              <td>
                                <span className="text-sm text-ink whitespace-nowrap tabular-nums">
                                  {bookedOn}
                                </span>
                              </td>
                              <td>
                                <Link
                                  to={`/appointment-details/${item.id}`}
                                  className="app-link whitespace-nowrap tabular-nums"
                                >
                                  {formatDateLabel(item.date)} &middot; #{item.serialNo}
                                </Link>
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

                  <ul className="md:hidden app-surface divide-y divide-line" role="list">
                    {history.items.map((item) => {
                      const bookedOn = formatBookedOn(item.createdAt);
                      const cancelledOn = item.cancelledAt ? formatBookedOn(item.cancelledAt) : "";
                      return (
                        <li key={item.id}>
                          <Link
                            to={`/appointment-details/${item.id}`}
                            className="block p-4 space-y-2.5 hover:bg-[#f8fbfa] transition-colors"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-semibold text-ink text-sm tabular-nums">
                                  {formatDateLabel(item.date)} &middot; #{item.serialNo}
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
                          </Link>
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
    </div>
  );
};

export default AppointmentsOverview;
