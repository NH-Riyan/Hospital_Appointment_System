import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import Pagination from "../../component/Admin/Pagination";
import SearchField from "../../component/Admin/SearchField";
import { formatOrderDateSummary } from "../../component/Admin/adminTime";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import useMe from "../../component/Hooks/useMe";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import { apiErrorMessage, formatTaka } from "../../utils/dhakaDate";

const PAGE_LIMIT = 20;

const ReportHistory = () => {
  const { me } = useMe();
  // Admins see that a report exists; only staff open lab report files.
  const isAdmin = me?.role === "admin";
  const axiosSecure = useAxiosSecure();
  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const timerRef = useRef(null);
  const filterId = useId();

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleSearchChange = (value) => {
    setSearchInput(value);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setQ(value.trim());
      setPage(1);
    }, 300);
  };

  const handleClearSearch = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSearchInput("");
    setQ("");
    setPage(1);
  };

  const {
    data: ordersData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["adminLabOrders", "completed", q, page],
    queryFn: async () => {
      const params = { status: "completed", page, limit: PAGE_LIMIT };
      if (q) params.q = q;
      return (await axiosSecure.get("/admin/lab-orders", { params })).data;
    },
  });

  // A page past the end (e.g. after narrowing the filter): go back to the last page with results.
  const matchedTotal = ordersData?.total ?? 0;
  const itemsOnPage = ordersData?.items?.length ?? 0;
  useEffect(() => {
    if (isLoading || isError || page <= 1 || itemsOnPage > 0 || matchedTotal === 0) return;
    setPage(Math.max(1, Math.ceil(matchedTotal / PAGE_LIMIT)));
  }, [isLoading, isError, page, itemsOnPage, matchedTotal]);

  const completedOrders = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const order of ordersData?.items || []) {
      if (!order?.id || seen.has(order.id)) continue;
      seen.add(order.id);
      list.push(order);
    }
    return list;
  }, [ordersData?.items]);

  const totalMatched = ordersData?.total ?? 0;
  const totalCompleted = ordersData?.counts?.completed ?? totalMatched;

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Report history"
          description="Completed laboratory orders and uploaded patient reports."
          action={
            <Link to="/reports" className="app-action">
              Pending lab orders
            </Link>
          }
        />

        {/* Search toolbar */}
        <div className="app-surface p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <SearchField
            id={filterId}
            label="Filter by patient name or code"
            hideLabel
            value={searchInput}
            maxLength={100}
            onChange={handleSearchChange}
            onClear={handleClearSearch}
            placeholder="Filter by patient name or code…"
            className="w-full sm:max-w-sm"
          />
          {!isLoading && !isError && (
            <p className="text-[13px] text-muted tabular-nums">
              {q
                ? `${totalMatched} of ${totalCompleted} completed ${totalCompleted === 1 ? "order" : "orders"}`
                : `${totalCompleted} completed ${totalCompleted === 1 ? "order" : "orders"}`}
            </p>
          )}
        </div>

        {/* Content */}
        {isLoading ? (
          <LoadingState label="Loading report history" />
        ) : isError ? (
          <ErrorState
            title="Failed to load completed reports"
            description={apiErrorMessage(
              error,
              "Check your connection and try again.",
            )}
            onRetry={refetch}
          />
        ) : completedOrders.length === 0 ? (
          <EmptyState
            title="No completed reports found"
            description={
              q || searchInput.trim()
                ? "Try clearing or changing your patient filter."
                : "Completed lab orders will appear here."
            }
            action={
              q || searchInput.trim() ? (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="app-action app-action-secondary"
                >
                  Clear filter
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="hidden lg:block app-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Tests</th>
                    <th>Completed</th>
                    <th className="text-right">Total</th>
                    <th>Status</th>
                    <th className="text-right">Report</th>
                  </tr>
                </thead>
                <tbody>
                  {completedOrders.map((order) => {
                    const completed = formatOrderDateSummary(
                      order.completedAt || order.createdAt,
                    );
                    const testNames = (order.tests || [])
                      .map((t) => t.name)
                      .filter(Boolean);

                    return (
                      <tr key={order.id}>
                        <td>
                          <p className="font-semibold text-ink text-sm">
                            {order.patient?.fullName || "Unknown patient"}
                          </p>
                          {order.patient?.patientCode && (
                            <p className="text-xs font-mono text-muted tabular-nums">
                              {order.patient.patientCode}
                            </p>
                          )}
                        </td>
                        <td>
                          <p className="text-sm text-ink max-w-md break-words">
                            {testNames.length > 0 ? testNames.join(", ") : "—"}
                          </p>
                        </td>
                        <td>
                          <span className="text-sm text-ink whitespace-nowrap tabular-nums">
                            {completed.absolute}
                            {completed.time ? `, ${completed.time}` : ""}
                          </span>
                        </td>
                        <td className="text-right">
                          <span className="text-sm font-semibold text-ink whitespace-nowrap tabular-nums">
                            {formatTaka(order.total)}
                          </span>
                        </td>
                        <td>
                          <StatusBadge tone="success">Completed</StatusBadge>
                        </td>
                        <td className="text-right">
                          {order.reportRecordId && isAdmin ? (
                            <span className="text-xs text-muted">Report uploaded</span>
                          ) : order.reportRecordId ? (
                            <OpenRecordButton
                              recordId={order.reportRecordId}
                              className="app-action app-action-secondary app-action-sm whitespace-nowrap"
                            >
                              View report
                            </OpenRecordButton>
                          ) : (
                            <span className="text-xs text-muted">
                              No file attached
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="lg:hidden app-surface divide-y divide-line" role="list">
              {completedOrders.map((order) => {
                const completed = formatOrderDateSummary(
                  order.completedAt || order.createdAt,
                );
                const testNames = (order.tests || [])
                  .map((t) => t.name)
                  .filter(Boolean);

                return (
                  <li key={order.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-ink text-sm truncate">
                          {order.patient?.fullName || "Unknown patient"}
                        </p>
                        {order.patient?.patientCode && (
                          <p className="text-xs font-mono text-muted tabular-nums">
                            {order.patient.patientCode}
                          </p>
                        )}
                      </div>
                      <StatusBadge tone="success">Completed</StatusBadge>
                    </div>

                    <p className="text-[13px] text-ink break-words">
                      {testNames.length > 0 ? testNames.join(", ") : "—"}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line">
                      <div className="text-[13px] text-muted tabular-nums">
                        <span>
                          {completed.absolute}
                          {completed.time ? `, ${completed.time}` : ""}
                        </span>{" "}
                        &middot;{" "}
                        <span className="font-semibold text-ink">
                          {formatTaka(order.total)}
                        </span>
                      </div>
                      {order.reportRecordId && isAdmin ? (
                            <span className="text-xs text-muted">Report uploaded</span>
                          ) : order.reportRecordId ? (
                        <OpenRecordButton
                          recordId={order.reportRecordId}
                          className="app-action app-action-secondary app-action-sm"
                        >
                          View report
                        </OpenRecordButton>
                      ) : (
                        <span className="text-xs text-muted">
                          No file attached
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            <Pagination
              page={ordersData?.page ?? page}
              limit={ordersData?.limit ?? PAGE_LIMIT}
              total={totalMatched}
              onPageChange={setPage}
            />
          </>
        )}
      </div>
    </div>
  );
};

export default ReportHistory;
