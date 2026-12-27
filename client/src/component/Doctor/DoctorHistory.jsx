import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { HiOutlineCalendar } from "react-icons/hi2";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import Pagination from "../Admin/Pagination";
import SearchField from "../Admin/SearchField";
import StatsCounter from "../UI/StatsCounter";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../UI";
import { STATUS_LABEL, STATUS_TONE, displayStatus } from "../../utils/appointments";
import { visitTypeLabel } from "../../utils/appointmentDisplay";
import {
  apiErrorMessage,
  formatDateLabel,
  formatTaka,
} from "../../utils/dhakaDate";
import { formatSerial } from "../../utils/serial";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PAGE_LIMIT = 20;

const STATUS_TABS = [
  ["", "All"],
  ["completed", "Completed"],
  ["no_show", "No-show"],
  ["not_marked", "Not marked"],
  ["cancelled", "Cancelled"],
];

const VALID_STATUSES = new Set(["completed", "no_show", "not_marked", "cancelled"]);

const DoctorHistory = () => {
  const axiosSecure = useAxiosSecure();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawStatus = searchParams.get("status") || "";
  const statusFilter = VALID_STATUSES.has(rawStatus) ? rawStatus : "";
  const from = searchParams.get("from") || "";
  const to = searchParams.get("to") || "";
  const urlQ = searchParams.get("q") || "";
  const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);

  const searchId = useId();
  const fromInputId = useId();
  const toInputId = useId();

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

  const fromInvalid = Boolean(from && !DATE_RE.test(from));
  const toInvalid = Boolean(to && !DATE_RE.test(to));
  const rangeError =
    fromInvalid || toInvalid
      ? "Select valid start and end dates."
      : from && to && from > to
        ? "Start date must be on or before end date."
        : "";
  const isRangeValid = !rangeError;

  const trimmedUrlQ = urlQ.trim();
  const activeQueryQ = trimmedUrlQ.length >= 2 ? trimmedUrlQ : "";
  const shortSearchHint =
    searchInput.trim().length === 1
      ? "Enter at least 2 characters to search."
      : "";

  const updateParams = (patch, resetPage = true) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === null || v === "") next.delete(k);
      else next.set(k, String(v));
    }
    if (resetPage && patch.page === undefined) next.delete("page");
    setSearchParams(next, { replace: true });
  };

  const handleSearchChange = (value) => {
    setSearchInput(value);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      const trimmed = value.trim();
      const nextQ = trimmed.length >= 2 ? trimmed : "";
      lastWrittenQ.current = nextQ;
      updateParams({ q: nextQ });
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

  const handleClearAllFilters = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSearchInput("");
    lastWrittenQ.current = "";
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["doctorHistory", from, to, statusFilter, activeQueryQ, page],
    enabled: isRangeValid,
    queryFn: async () => {
      const params = { page, limit: PAGE_LIMIT };
      if (from) params.from = from;
      if (to) params.to = to;
      if (statusFilter) params.status = statusFilter;
      if (activeQueryQ) params.q = activeQueryQ;
      return (await axiosSecure.get("/doctor/me/history", { params })).data;
    },
  });

  const items = useMemo(() => data?.items || [], [data]);
  const summary = data?.summary;
  const groups = useMemo(() => {
    const byDate = new Map();
    for (const apt of items) {
      if (!byDate.has(apt.date)) byDate.set(apt.date, []);
      byDate.get(apt.date).push(apt);
    }
    return [...byDate.entries()];
  }, [items]);

  const hasActiveFilters = Boolean(statusFilter || activeQueryQ || from || to);

  const summaryCells = [
    { label: "Total visits", value: summary?.total ?? 0 },
    { label: "Completed", value: summary?.completed ?? 0 },
    { label: "No-show", value: summary?.noShow ?? 0 },
    {
      label: "Not marked",
      value: summary?.notMarked ?? 0,
      helper:
        !isRangeValid || isLoading || isError || !summary || (summary?.notMarked ?? 0) <= 0
          ? ""
          : "Open the day in Appointments to mark absentees as no-show",
    },
    { label: "Cancelled", value: summary?.cancelled ?? 0 },
  ];

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Visit history"
          description="Every visit booked with you, newest first, including cancelled ones."
        />

        {/* Summary */}
        <dl
          className="app-surface grid grid-cols-2 lg:grid-cols-5 overflow-hidden"
          aria-label="Visit summary"
        >
          {summaryCells.map((item, i) => (
            <div
              key={item.label}
              className={`px-5 py-4 min-w-0 border-line ${
                i === 4 ? "col-span-2 lg:col-span-1" : ""
              } ${i % 2 === 1 ? "border-l" : ""} ${
                i >= 2 ? "border-t lg:border-t-0" : ""
              } ${i > 0 ? "lg:border-l" : ""}`}
            >
              <dt className="text-[13px] font-medium text-muted">{item.label}</dt>
              <dd className="mt-1.5 font-display text-[28px] font-bold leading-none tracking-[-0.025em] text-ink tabular-nums">
                {!isRangeValid || isLoading || isError || !summary ? (
                  "—"
                ) : (
                  <StatsCounter value={item.value} />
                )}
              </dd>
              {item.helper && (
                <p className="mt-1.5 text-xs font-medium text-warn">{item.helper}</p>
              )}
            </div>
          ))}
        </dl>

        {/* Filters */}
        <section className="app-surface p-4 sm:p-5 space-y-4" aria-label="Filter visits">
          <div className="app-tabs max-w-full" role="tablist" aria-label="Visit status">
            {STATUS_TABS.map(([value, label]) => (
              <button
                key={value || "all"}
                type="button"
                role="tab"
                aria-selected={statusFilter === value}
                onClick={() => updateParams({ status: value })}
                className="app-tab"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
            <div className="sm:col-span-6 space-y-1">
              <SearchField
                id={searchId}
                label="Search patient"
                value={searchInput}
                maxLength={100}
                onChange={handleSearchChange}
                onClear={handleClearSearch}
                placeholder="Patient name or P-000123…"
              />
              {shortSearchHint && (
                <p className="app-help">{shortSearchHint}</p>
              )}
            </div>

            <div className="app-field sm:col-span-3">
              <label htmlFor={fromInputId} className="app-label">
                From
              </label>
              <input
                id={fromInputId}
                type="date"
                value={from}
                onChange={(e) => updateParams({ from: e.target.value })}
                className="app-input"
              />
            </div>

            <div className="app-field sm:col-span-3">
              <label htmlFor={toInputId} className="app-label">
                To
              </label>
              <input
                id={toInputId}
                type="date"
                value={to}
                onChange={(e) => updateParams({ to: e.target.value })}
                className="app-input"
              />
            </div>
          </div>

          {rangeError && (
            <p role="alert" className="app-notice app-notice-danger font-medium">
              {rangeError}
            </p>
          )}
        </section>

        {/* Results */}
        {!isRangeValid ? null : isLoading ? (
          <LoadingState label="Loading visit history" />
        ) : isError ? (
          <ErrorState
            title="Failed to load visit history"
            description={apiErrorMessage(error, "Check your connection and try again.")}
            onRetry={refetch}
          />
        ) : groups.length === 0 ? (
          hasActiveFilters ? (
            <EmptyState
              title="No visits match these filters"
              description="Try adjusting your status, patient search, or date range."
              action={
                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className="app-action app-action-secondary"
                >
                  Clear filters
                </button>
              }
            />
          ) : (
            <EmptyState
              title="No past visits yet"
              description="Completed, cancelled, no-show, and past appointments will appear here."
            />
          )
        ) : (
          <div className="space-y-6">
            <div className="space-y-8">
              {groups.map(([dateKey, list]) => (
                <section key={dateKey} className="space-y-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="app-section-title flex items-center gap-2.5">
                      <span className="app-icon-chip" aria-hidden="true">
                        <HiOutlineCalendar className="w-[18px] h-[18px]" />
                      </span>
                      <span>{formatDateLabel(dateKey)}</span>
                    </h2>
                    <span className="text-[13px] text-muted font-medium whitespace-nowrap tabular-nums">
                      {list.length} {list.length === 1 ? "visit" : "visits"}
                    </span>
                  </div>

                  {/* Desktop table */}
                  <div className="hidden md:block app-table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Serial</th>
                          <th>Patient</th>
                          <th>Visit type</th>
                          <th className="text-right">Fee</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {list.map((apt) => (
                          <tr
                            key={apt.id}
                            onClick={(e) => {
                              if (e.target.closest("a,button")) return;
                              navigate(`/appointment-details/${apt.id}`);
                            }}
                            className="cursor-pointer"
                          >
                            <td className="font-semibold text-navy whitespace-nowrap tabular-nums">
                              <Link
                                to={`/appointment-details/${apt.id}`}
                                className="app-link"
                              >
                                {formatSerial(apt.serialNo)}
                              </Link>
                            </td>
                            <td>
                              <p className="font-semibold text-ink text-sm">
                                {apt.patient?.fullName || "Patient"}
                              </p>
                              {apt.patient?.patientCode && (
                                <p className="text-xs text-muted tabular-nums">
                                  {apt.patient.patientCode}
                                </p>
                              )}
                            </td>
                            <td className="text-sm text-ink whitespace-nowrap">
                              {visitTypeLabel(apt.type)}
                            </td>
                            <td className="text-right font-semibold text-ink whitespace-nowrap tabular-nums">
                              {formatTaka(apt.fee)}
                            </td>
                            <td>
                              <StatusBadge tone={STATUS_TONE[displayStatus(apt)]}>
                                {STATUS_LABEL[displayStatus(apt)] || apt.status}
                              </StatusBadge>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile stacked cards */}
                  <ul className="md:hidden app-surface divide-y divide-line" role="list">
                    {list.map((apt) => (
                      <li key={apt.id}>
                        <Link
                          to={`/appointment-details/${apt.id}`}
                          className="block p-4 space-y-3 hover:bg-[#f8fbfa] transition-colors"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-semibold text-navy text-sm tabular-nums">
                                  {formatSerial(apt.serialNo)}
                                </span>
                                <span className="font-semibold text-ink text-sm truncate">
                                  {apt.patient?.fullName || "Patient"}
                                </span>
                              </div>
                              {apt.patient?.patientCode && (
                                <p className="text-xs text-muted tabular-nums mt-0.5">
                                  {apt.patient.patientCode}
                                </p>
                              )}
                            </div>
                            <StatusBadge tone={STATUS_TONE[displayStatus(apt)]}>
                              {STATUS_LABEL[displayStatus(apt)] || apt.status}
                            </StatusBadge>
                          </div>

                          <dl className="app-panel-soft p-3 grid grid-cols-2 gap-3 text-sm">
                            <div>
                              <dt className="text-xs text-muted font-medium">Visit type</dt>
                              <dd className="font-semibold text-ink mt-0.5">
                                {visitTypeLabel(apt.type)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-xs text-muted font-medium">Fee</dt>
                              <dd className="font-semibold text-ink tabular-nums mt-0.5">
                                {formatTaka(apt.fee)}
                              </dd>
                            </div>
                          </dl>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>

            <Pagination
              page={data.page}
              limit={data.limit}
              total={data.total}
              onPageChange={(nextPage) =>
                updateParams({ page: nextPage <= 1 ? "" : nextPage }, false)
              }
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default DoctorHistory;
