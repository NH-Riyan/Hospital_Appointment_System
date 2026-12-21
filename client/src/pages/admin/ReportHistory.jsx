import { useId, useMemo, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import SearchField from "../../component/Admin/SearchField";
import { formatOrderDateSummary } from "../../component/Admin/adminTime";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import { apiErrorMessage, formatTaka } from "../../utils/dhakaDate";

const ReportHistory = () => {
  const axiosSecure = useAxiosSecure();
  const [filterText, setFilterText] = useState("");
  const filterId = useId();

  const {
    data: rawOrders = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["adminLabOrders", "completed"],
    queryFn: async () =>
      (
        await axiosSecure.get("/admin/lab-orders", {
          params: { status: "completed" },
        })
      ).data,
  });

  const completedOrders = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const order of rawOrders) {
      if (!order?.id || seen.has(order.id)) continue;
      seen.add(order.id);
      list.push(order);
    }
    list.sort((a, b) =>
      String(b.completedAt || b.createdAt || "").localeCompare(
        String(a.completedAt || a.createdAt || ""),
      ),
    );
    return list;
  }, [rawOrders]);

  const filteredOrders = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return completedOrders;
    return completedOrders.filter((order) => {
      const name = String(order.patient?.fullName || "").toLowerCase();
      const code = String(order.patient?.patientCode || "").toLowerCase();
      return name.includes(q) || code.includes(q);
    });
  }, [completedOrders, filterText]);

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
            value={filterText}
            onChange={setFilterText}
            onClear={() => setFilterText("")}
            placeholder="Filter by patient name or code…"
            className="w-full sm:max-w-sm"
          />
          {!isLoading && !isError && (
            <p className="text-[13px] text-muted tabular-nums">
              {filteredOrders.length} of {completedOrders.length} completed{" "}
              {completedOrders.length === 1 ? "order" : "orders"}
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
        ) : filteredOrders.length === 0 ? (
          <EmptyState
            title="No completed reports found"
            description={
              filterText.trim()
                ? "Try clearing or changing your patient filter."
                : "Completed lab orders will appear here."
            }
            action={
              filterText.trim() ? (
                <button
                  type="button"
                  onClick={() => setFilterText("")}
                  className="app-action app-action-secondary"
                >
                  Clear filter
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
                    <th>Patient</th>
                    <th>Tests</th>
                    <th>Completed</th>
                    <th className="text-right">Total</th>
                    <th>Status</th>
                    <th className="text-right">Report</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.map((order) => {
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
                          {order.reportRecordId ? (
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

            <ul className="md:hidden app-surface divide-y divide-line" role="list">
              {filteredOrders.map((order) => {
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
                      {order.reportRecordId ? (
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
          </>
        )}
      </div>
    </div>
  );
};

export default ReportHistory;
