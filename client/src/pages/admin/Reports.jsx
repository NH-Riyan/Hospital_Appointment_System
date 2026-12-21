import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  HiOutlineBeaker,
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineXCircle,
} from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import {
  formatCheckedTime12,
  formatOrderDateSummary,
} from "../../component/Admin/adminTime";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import { apiErrorMessage, formatTaka } from "../../utils/dhakaDate";

const TABS = [
  ["pending", "Pending", HiOutlineClock],
  ["completed", "Completed", HiOutlineCheckCircle],
  ["cancelled", "Cancelled", HiOutlineXCircle],
];

const STATUS_TONE = {
  pending: "warning",
  completed: "success",
  cancelled: "danger",
};

const STATUS_LABEL = {
  pending: "Pending",
  completed: "Completed",
  cancelled: "Cancelled",
};

function dedupeOrders(rawOrders) {
  const seen = new Set();
  const list = [];
  for (const order of rawOrders) {
    if (!order?.id || seen.has(order.id)) continue;
    seen.add(order.id);
    list.push(order);
  }
  return list;
}

const Reports = () => {
  const axiosSecure = useAxiosSecure();
  const [status, setStatus] = useState("pending");

  const { data: allOrdersRaw = [] } = useQuery({
    queryKey: ["adminLabOrders", "all"],
    queryFn: async () => (await axiosSecure.get("/admin/lab-orders")).data,
  });

  const statusCounts = useMemo(() => {
    const counts = { pending: 0, completed: 0, cancelled: 0 };
    for (const o of dedupeOrders(allOrdersRaw)) {
      if (o?.status && counts[o.status] !== undefined) {
        counts[o.status] += 1;
      }
    }
    return counts;
  }, [allOrdersRaw]);

  const {
    data: rawOrders = [],
    isLoading,
    isError,
    error,
    dataUpdatedAt,
    refetch,
  } = useQuery({
    queryKey: ["adminLabOrders", status],
    queryFn: async () =>
      (await axiosSecure.get("/admin/lab-orders", { params: { status } })).data,
  });

  const orders = useMemo(() => dedupeOrders(rawOrders), [rawOrders]);
  const lastChecked = formatCheckedTime12(dataUpdatedAt);

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Lab orders"
          description="Review laboratory orders and upload patient diagnostic reports."
          action={
            <div className="flex flex-wrap gap-2">
              <Link
                to="/admin/direct-upload"
                className="app-action app-action-secondary"
              >
                Direct upload
              </Link>
              <Link
                to="/admin/report-history"
                className="app-action app-action-secondary"
              >
                Report history
              </Link>
            </div>
          }
        />

        {/* Filter Tabs */}
        <div className="app-tabs max-w-full" role="tablist" aria-label="Lab order status">
          {TABS.map(([value, label, Icon]) => {
            const active = status === value;
            return (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatus(value)}
                className="app-tab inline-flex items-center gap-2 tabular-nums"
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {label} ({statusCounts[value] ?? 0})
              </button>
            );
          })}
        </div>

        {/* Order Cards */}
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
          status === "pending" ? (
            <EmptyState
              title="All caught up"
              description={
                lastChecked
                  ? `No pending lab orders. Last checked at ${lastChecked}.`
                  : "No pending lab orders right now."
              }
              action={
                <Link
                  to="/admin/direct-upload"
                  className="app-action app-action-secondary"
                >
                  Direct upload
                </Link>
              }
            />
          ) : (
            <EmptyState
              title={`No ${status} lab orders`}
              description={
                status === "completed"
                  ? "Completed lab orders and uploaded reports will appear here."
                  : "No cancelled lab orders were found."
              }
            />
          )
        ) : (
          <div className="space-y-4">
            {orders.map((order) => {
              const ordered = formatOrderDateSummary(order.createdAt);
              const tests = order.tests || [];

              return (
                <article
                  key={order.id}
                  className="app-surface p-5 space-y-4"
                >
                  {/* Top row: patient + status */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[17px] font-semibold text-ink truncate">
                          {order.patient?.fullName || "Unknown patient"}
                        </h2>
                        {order.patient?.patientCode && (
                          <span className="font-mono text-[13px] text-muted tabular-nums">
                            {order.patient.patientCode}
                          </span>
                        )}
                      </div>
                      <p className="text-[13px] text-muted tabular-nums">
                        Ordered{" "}
                        {ordered.relative ? `${ordered.relative} · ` : ""}
                        {ordered.absolute}
                        {ordered.time ? `, ${ordered.time}` : ""}
                      </p>
                    </div>

                    <StatusBadge tone={STATUS_TONE[order.status] || "neutral"}>
                      {STATUS_LABEL[order.status] || order.status}
                    </StatusBadge>
                  </div>

                  {/* Tests with prices */}
                  <div className="rounded-[12px] border border-line bg-canvas/50 overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-line bg-[#f5f8f7] flex items-center justify-between gap-2 text-[13px] font-semibold text-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <HiOutlineBeaker className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
                        Requested tests ({tests.length})
                      </span>
                      <span>Price</span>
                    </div>
                    <ul className="divide-y divide-line bg-white">
                      {tests.map((t, idx) => (
                        <li
                          key={t.code || idx}
                          className="px-4 py-2.5 flex items-center justify-between gap-3 text-[14px]"
                        >
                          <span className="text-ink font-medium min-w-0 break-words">
                            {t.name}
                          </span>
                          <span className="text-ink font-semibold tabular-nums shrink-0">
                            {formatTaka(t.price)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Footer: total + action */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="app-panel-soft px-3.5 py-2 inline-flex items-baseline gap-2.5">
                      <span className="text-[13px] font-medium text-muted">
                        Total
                      </span>
                      <span className="font-display text-[17px] font-bold text-ink tabular-nums">
                        {formatTaka(order.total)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {order.status === "pending" ? (
                        <Link
                          to={`/admin/report-submit/${order.id}`}
                          className="app-action app-action-sm"
                        >
                          Submit report
                        </Link>
                      ) : order.status === "completed" ? (
                        order.reportRecordId ? (
                          <OpenRecordButton
                            recordId={order.reportRecordId}
                            className="app-action app-action-secondary app-action-sm"
                          >
                            View report
                          </OpenRecordButton>
                        ) : (
                          <span className="text-[13px] text-muted">
                            No file attached
                          </span>
                        )
                      ) : (
                        <span className="text-[13px] text-muted">
                          Cancelled by patient
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default Reports;
