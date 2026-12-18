import { useId, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FaSearch } from "react-icons/fa";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import {
  apiErrorMessage,
  dhakaToday,
  formatDateLabel,
  formatTaka,
} from "../../utils/dhakaDate";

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
          title="Completed report history"
          description="Newest completed lab orders and uploaded patient reports."
          action={
            <div className="app-field w-full sm:w-80">
              <label htmlFor={filterId} className="sr-only">
                Filter by patient name or code
              </label>
              <div className="relative">
                <FaSearch
                  className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id={filterId}
                  type="text"
                  placeholder="Filter by patient name or code…"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  className="app-input !pl-9"
                />
              </div>
            </div>
          }
        />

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
          />
        ) : (
          <div className="app-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Tests</th>
                  <th>Completed</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th className="text-right">Report</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((order) => {
                  const dateSrc = order.completedAt || order.createdAt;
                  const dateLabel = dateSrc
                    ? formatDateLabel(dhakaToday(new Date(dateSrc)))
                    : "—";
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
                          <p className="text-xs font-mono text-muted">
                            {order.patient.patientCode}
                          </p>
                        )}
                      </td>
                      <td>
                        <p className="text-sm text-ink max-w-md">
                          {testNames.length > 0 ? testNames.join(", ") : "—"}
                        </p>
                      </td>
                      <td>
                        <span className="text-sm text-ink whitespace-nowrap">
                          {dateLabel}
                        </span>
                      </td>
                      <td>
                        <span className="text-sm font-medium text-ink whitespace-nowrap">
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
        )}
      </div>
    </div>
  );
};

export default ReportHistory;
