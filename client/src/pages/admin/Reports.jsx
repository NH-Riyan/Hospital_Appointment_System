import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { FaCheckCircle, FaClock } from "react-icons/fa";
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

const TABS = [
  ["pending", "Pending", FaClock],
  ["completed", "Completed", FaCheckCircle],
];

const STATUS_TONE = {
  pending: "warning",
  completed: "success",
  cancelled: "danger",
};

const Reports = () => {
  const axiosSecure = useAxiosSecure();
  const [status, setStatus] = useState("pending");

  const {
    data: rawOrders = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["adminLabOrders", status],
    queryFn: async () =>
      (await axiosSecure.get("/admin/lab-orders", { params: { status } })).data,
  });

  // Dedupe by order id in case a left-joined record ever yields multiple rows.
  const orders = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const order of rawOrders) {
      if (!order?.id || seen.has(order.id)) continue;
      seen.add(order.id);
      list.push(order);
    }
    return list;
  }, [rawOrders]);

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Lab orders queue"
          description="Review pending laboratory orders and upload patient diagnostic reports."
          action={
            <div className="flex flex-wrap gap-2">
              <Link
                to="/admin/direct-upload"
                className="app-action app-action-secondary"
              >
                Direct upload
              </Link>
              <Link to="/admin/report-history" className="app-action">
                Report history
              </Link>
            </div>
          }
        />

        {/* Filter Tabs */}
        <div className="app-tabs" role="tablist" aria-label="Lab order status">
          {TABS.map(([value, label, Icon]) => {
            const active = status === value;
            return (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatus(value)}
                className="app-tab inline-flex items-center gap-2"
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>

        {/* Table */}
        {isLoading ? (
          <LoadingState label="Loading lab orders" />
        ) : isError ? (
          <ErrorState
            title="Failed to load lab orders"
            description={apiErrorMessage(
              error,
              "Check your connection and try again.",
            )}
            onRetry={refetch}
          />
        ) : orders.length === 0 ? (
          <EmptyState
            title={`No ${status} lab orders`}
            description={
              status === "pending"
                ? "All pending lab orders have been processed."
                : "No completed lab orders were found."
            }
          />
        ) : (
          <div className="app-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Tests</th>
                  <th>Ordered</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => {
                  const orderedLabel = order.createdAt
                    ? formatDateLabel(dhakaToday(new Date(order.createdAt)))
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
                          {orderedLabel}
                        </span>
                      </td>
                      <td>
                        <span className="text-sm font-medium text-ink whitespace-nowrap">
                          {formatTaka(order.total)}
                        </span>
                      </td>
                      <td>
                        <StatusBadge tone={STATUS_TONE[order.status] || "neutral"}>
                          {order.status}
                        </StatusBadge>
                      </td>
                      <td className="text-right">
                        {order.status === "pending" ? (
                          <Link
                            to={`/admin/report-submit/${order.id}`}
                            className="app-action app-action-sm whitespace-nowrap"
                          >
                            Submit report
                          </Link>
                        ) : order.reportRecordId ? (
                          <OpenRecordButton
                            recordId={order.reportRecordId}
                            className="app-action app-action-secondary app-action-sm whitespace-nowrap"
                          >
                            View report
                          </OpenRecordButton>
                        ) : (
                          <span className="text-xs text-muted">No file</span>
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

export default Reports;
