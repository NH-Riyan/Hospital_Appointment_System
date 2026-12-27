import { useEffect, useId, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { HiOutlineChevronDown } from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import Pagination from "../../component/Admin/Pagination";
import SearchField from "../../component/Admin/SearchField";
import {
  formatOrderDateSummary,
  formatRelativeTimestamp,
} from "../../component/Admin/adminTime";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import { apiErrorMessage } from "../../utils/dhakaDate";
import { categoryLabel } from "../../utils/records";

const LOCAL_IPS = new Set(["::1", "127.0.0.1"]);
const formatIp = (ip) => (!ip ? "—" : LOCAL_IPS.has(ip) ? `${ip} (this computer)` : ip);
// Internal ids are noise for a reader; the summary already names the target.
const isInternalKey = (k) => /id$/i.test(k);

const PAGE_LIMIT = 25;

const ACTION_LABELS = {
  "doctor.approve": "Doctor approved",
  "doctor.reject": "Doctor rejected",
  "doctor.suspend": "Doctor suspended",
  "doctor.reinstate": "Doctor reinstated",
  "doctor.changes_approve": "Doctor changes approved",
  "doctor.changes_reject": "Doctor changes rejected",
  "doctor.emergency_leave": "Emergency day off",
  "doctor.leave_by_admin": "Day off added by admin",
  "doctor.leave_removed_by_admin": "Day off removed by admin",
  "doctor.review_removed": "Patient review removed",
  "assistant.add": "Assistant added",
  "assistant.remove": "Assistant removed",
  "staff.create": "Staff account created",
  "staff.disable": "Staff account disabled",
  "staff.enable": "Staff account enabled",
  "site_review.delete": "Site review deleted",
  "user.activate": "User activated",
  "user.deactivate": "User deactivated",
  "department.create": "Department created",
  "department.rename": "Department renamed",
  "department.delete": "Department deleted",
  "lab_order.report": "Lab report submitted",
  "lab_order.cancel": "Lab order cancelled",
  "record.upload": "Record uploaded",
  "appointment.cancel": "Appointment cancelled",
  "appointment.check_in": "Patient checked in",
  "appointment.undo_check_in": "Check-in undone",
  "appointment.start": "Patient called in",
  "appointment.return": "Sent back to waiting",
  "appointment.skip": "Patient skipped",
  "lab_order.payment": "Lab payment recorded",
  "lab_test.create": "Lab test added",
  "lab_test.update": "Lab test edited",
  "lab_test.enable": "Lab test enabled",
  "lab_test.disable": "Lab test disabled",
  "lab_test.delete": "Lab test deleted",
};

const ROLE_LABELS = {
  admin: "Admin",
  staff: "Staff",
  assistant: "Assistant",
  doctor: "Doctor",
  patient: "Patient",
};

function actionLabel(code) {
  return ACTION_LABELS[code] || code;
}

function actionTone(code) {
  if (!code) return "neutral";
  if (/(?:^|\.)(reject|changes_reject|delete|suspend|deactivate|emergency_leave|leave_by_admin)$/.test(code)) {
    return "danger";
  }
  if (/(?:^|\.)(approve|changes_approve|create)$/.test(code)) {
    return "success";
  }
  return "neutral";
}

function formatMetaKey(key) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
}

function formatMetaValue(val) {
  if (val === null || val === undefined) return "—";
  if (Array.isArray(val)) return val.join(", ");
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

const AuditLog = () => {
  const axiosSecure = useAxiosSecure();
  const [searchParams, setSearchParams] = useSearchParams();

  const actionFilter = searchParams.get("action") || "";
  const urlQ = searchParams.get("q") || "";
  const from = searchParams.get("from") || "";
  const to = searchParams.get("to") || "";
  const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);

  const actionSelectId = useId();
  const searchId = useId();
  const fromId = useId();
  const toId = useId();

  const [searchInput, setSearchInput] = useState(urlQ);
  const [expandedIds, setExpandedIds] = useState(() => new Set());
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

  const clearAllFilters = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSearchInput("");
    lastWrittenQ.current = "";
    setSearchParams({}, { replace: true });
  };

  const toggleExpanded = (id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const rangeError = from && to && from > to ? "From date must be on or before To date." : "";

  const { data: actionCodes = [] } = useQuery({
    queryKey: ["adminAuditActions"],
    queryFn: async () => (await axiosSecure.get("/admin/audit-logs/actions")).data,
  });

  const {
    data: auditData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["adminAuditLogs", actionFilter, urlQ.trim(), from, to, page],
    enabled: !rangeError,
    queryFn: async () => {
      const params = { page, limit: PAGE_LIMIT };
      if (actionFilter) params.action = actionFilter;
      if (urlQ.trim()) params.q = urlQ.trim();
      if (from) params.from = from;
      if (to) params.to = to;
      return (await axiosSecure.get("/admin/audit-logs", { params })).data;
    },
  });

  const hasFilters = Boolean(actionFilter || urlQ.trim() || from || to);
  const items = auditData?.items || [];

  const renderMoreBlock = (item) => {
    const entries = item.metadata ? Object.entries(item.metadata).filter(([k]) => !isInternalKey(k)) : [];
    if (entries.length === 0 && !item.userAgent) return null;
    const isOpen = expandedIds.has(item.id);
    const panelId = `audit-details-${item.id}`;

    return (
      <div className="mt-1">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={() => toggleExpanded(item.id)}
          className="inline-flex items-center gap-1 min-h-[44px] py-2 text-xs font-semibold text-brand-strong hover:text-brand cursor-pointer"
        >
          <span>{isOpen ? "Less" : "More"}</span>
          <HiOutlineChevronDown
            className={`w-3.5 h-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>

        {isOpen && (
          <dl
            id={panelId}
            className="mt-1 rounded-[10px] border border-line bg-canvas/70 px-3 py-2.5 text-xs space-y-1.5"
          >
            {entries.map(([k, v]) => (
              <div key={k} className="flex flex-wrap gap-x-2 gap-y-0.5">
                <dt className="font-medium text-muted">{formatMetaKey(k)}:</dt>
                <dd className="text-ink break-words">{k === "category" ? categoryLabel(v) : formatMetaValue(v)}</dd>
              </div>
            ))}
            {item.userAgent && (
              <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                <dt className="font-medium text-muted">Browser:</dt>
                <dd className="text-ink break-all">{item.userAgent}</dd>
              </div>
            )}
          </dl>
        )}
      </div>
    );
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Audit log"
          description="Every sensitive action by admins, staff and doctors, with time, account and IP address."
        />

        {/* Filters */}
        <section className="app-surface p-4 sm:p-5 space-y-3" aria-label="Audit log filters">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            <SearchField
              id={searchId}
              label="Search"
              value={searchInput}
              maxLength={100}
              onChange={handleSearchChange}
              onClear={handleClearSearch}
              placeholder="Search summary or account email…"
              className="lg:col-span-4"
            />

            <div className="app-field lg:col-span-3">
              <label htmlFor={actionSelectId} className="app-label">
                Action
              </label>
              <select
                id={actionSelectId}
                value={actionFilter}
                onChange={(e) => updateParams({ action: e.target.value })}
                className="app-input app-select"
              >
                <option value="">All actions</option>
                {actionCodes.map((code) => (
                  <option key={code} value={code}>
                    {actionLabel(code)}
                  </option>
                ))}
              </select>
            </div>

            <div className="app-field lg:col-span-2">
              <label htmlFor={fromId} className="app-label">
                From
              </label>
              <input
                id={fromId}
                type="date"
                value={from}
                onChange={(e) => updateParams({ from: e.target.value })}
                className="app-input"
              />
            </div>

            <div className="app-field lg:col-span-2">
              <label htmlFor={toId} className="app-label">
                To
              </label>
              <input
                id={toId}
                type="date"
                value={to}
                onChange={(e) => updateParams({ to: e.target.value })}
                className="app-input"
              />
            </div>

            {hasFilters && (
              <div className="lg:col-span-1 flex lg:justify-end">
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="app-action app-action-secondary app-action-sm w-full lg:w-auto"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {rangeError && (
            <p role="alert" className="app-notice app-notice-danger font-medium">
              {rangeError}
            </p>
          )}
        </section>

        {/* Results */}
        {!rangeError && (
          isLoading ? (
            <LoadingState label="Loading audit log" />
          ) : isError ? (
            <ErrorState
              title="Failed to load audit log"
              description={apiErrorMessage(error, "Check your connection and try again.")}
              onRetry={refetch}
            />
          ) : items.length === 0 ? (
            <EmptyState
              title={hasFilters ? "No matching audit entries" : "No actions recorded yet"}
              description={
                hasFilters
                  ? "Try clearing or adjusting your filters."
                  : "Sensitive actions will appear here once recorded."
              }
              action={
                hasFilters ? (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="app-action app-action-secondary"
                  >
                    Clear filters
                  </button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="hidden lg:block app-table-wrap">
                <table className="table-fixed">
                  <colgroup>
                    <col className="w-[170px]" />
                    <col className="w-[220px]" />
                    <col className="w-[190px]" />
                    <col />
                    <col className="w-[190px]" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>When</th>
                      <th>Account</th>
                      <th>Action</th>
                      <th>Details</th>
                      <th>IP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => {
                      const when = formatOrderDateSummary(item.createdAt);
                      const rel = formatRelativeTimestamp(item.createdAt);
                      return (
                        <tr key={item.id}>
                          <td className="align-top">
                            <p className="text-sm text-ink whitespace-nowrap tabular-nums">
                              {when.absolute}
                              {when.time ? `, ${when.time}` : ""}
                            </p>
                            {rel && (
                              <p className="text-xs text-muted whitespace-nowrap tabular-nums mt-0.5">
                                {rel}
                              </p>
                            )}
                          </td>
                          <td className="align-top">
                            <p className="text-sm font-medium text-ink truncate" title={item.actor?.email}>
                              {item.actor?.email}
                            </p>
                            <p className="text-xs text-muted mt-0.5">
                              {ROLE_LABELS[item.actor?.role] || item.actor?.role}
                            </p>
                          </td>
                          <td className="align-top">
                            <StatusBadge tone={actionTone(item.action)}>
                              {actionLabel(item.action)}
                            </StatusBadge>
                          </td>
                          <td className="align-top">
                            <p className="text-sm text-ink break-words">{item.summary}</p>
                            {renderMoreBlock(item)}
                          </td>
                          <td className="align-top">
                            <span className="text-sm text-ink whitespace-nowrap tabular-nums">
                              {formatIp(item.ip)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <ul className="lg:hidden app-surface divide-y divide-line" role="list">
                {items.map((item) => {
                  const when = formatOrderDateSummary(item.createdAt);
                  const rel = formatRelativeTimestamp(item.createdAt);
                  return (
                    <li key={item.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ink tabular-nums">
                            {when.absolute}
                            {when.time ? `, ${when.time}` : ""}
                          </p>
                          {rel && <p className="text-xs text-muted tabular-nums">{rel}</p>}
                        </div>
                        <StatusBadge tone={actionTone(item.action)}>
                          {actionLabel(item.action)}
                        </StatusBadge>
                      </div>

                      <p className="text-sm text-ink break-words">{item.summary}</p>
                      {renderMoreBlock(item)}

                      <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                        <span className="break-all">
                          {item.actor?.email} ({ROLE_LABELS[item.actor?.role] || item.actor?.role})
                        </span>
                        <span className="tabular-nums">IP: {formatIp(item.ip)}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <Pagination
                page={auditData.page}
                limit={auditData.limit}
                total={auditData.total}
                onPageChange={(nextPage) => updateParams({ page: nextPage }, false)}
              />
            </>
          )
        )}
      </div>
    </div>
  );
};

export default AuditLog;
