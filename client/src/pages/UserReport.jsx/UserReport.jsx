import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { FaFilePdf, FaClock, FaCheckCircle, FaTimesCircle } from "react-icons/fa";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from "../../component/UI";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import { formatTaka } from "../../utils/dhakaDate";

const TABS = [
  ["pending", "Pending", <FaClock key="p" className="w-3.5 h-3.5" />],
  ["completed", "Completed", <FaCheckCircle key="c" className="w-3.5 h-3.5" />],
  ["cancelled", "Cancelled", <FaTimesCircle key="x" className="w-3.5 h-3.5" />],
];
const TONE = { pending: "warning", completed: "success", cancelled: "danger" };

// "My lab orders": the patient's lab orders with a View report link once completed.
const UserReport = () => {
  const axiosSecure = useAxiosSecure();
  const [activeTab, setActiveTab] = useState("pending");

  const { data: orders = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["labOrders", "mine"],
    queryFn: async () => (await axiosSecure.get("/lab-orders/mine")).data,
  });

  const counts = Object.fromEntries(TABS.map(([v]) => [v, orders.filter((o) => o.status === v).length]));
  const list = orders.filter((o) => o.status === activeTab);

  const renderAction = (order, fullWidth = false) => {
    if (order.status === "completed" && order.reportRecordId) {
      return (
        <OpenRecordButton
          recordId={order.reportRecordId}
          className={`app-action app-action-secondary app-action-sm${fullWidth ? " w-full" : ""}`}
        >
          <FaFilePdf className="w-3.5 h-3.5" aria-hidden="true" />
          View report
        </OpenRecordButton>
      );
    }
    if (order.status === "pending") {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
          <FaClock className="w-3.5 h-3.5" aria-hidden="true" />
          Processing…
        </span>
      );
    }
    return (
      <span className="text-xs text-muted">
        {order.status === "cancelled" ? "Order cancelled" : "Report not available"}
      </span>
    );
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content">
        <PageHeader
          title="My lab orders"
          description="Track your lab tests and open reports once they are ready."
          action={<Link to="/tests" className="app-action">Order lab tests</Link>}
        />

        <div className="mb-6">
          <div className="app-tabs" role="tablist" aria-label="Lab order status">
            {TABS.map(([value, label, icon]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={activeTab === value}
                onClick={() => setActiveTab(value)}
                className="app-tab inline-flex items-center gap-2"
              >
                <span aria-hidden="true">{icon}</span>
                {label} ({counts[value]})
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <LoadingState label="Loading your lab orders" />
        ) : isError ? (
          <ErrorState title="Failed to load your lab orders" onRetry={refetch} />
        ) : list.length === 0 ? (
          <EmptyState
            title={`No ${activeTab} orders`}
            description={activeTab === "pending" ? "You have no pending lab orders." : activeTab === "completed" ? "No reports are ready yet." : "You have no cancelled orders."}
          />
        ) : (
          <>
            <div className="hidden md:block app-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Ordered</th>
                    <th>Tests</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th className="text-right">Report</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((order) => (
                    <tr key={order.id}>
                      <td className="align-top whitespace-nowrap">
                        <p className="text-sm font-semibold text-ink">
                          {new Date(order.createdAt).toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" })}
                        </p>
                        <p className="text-xs text-muted mt-0.5">
                          {new Date(order.createdAt).toLocaleTimeString()} · ID {order.id.slice(0, 8)}
                        </p>
                      </td>
                      <td className="align-top">
                        <ul className="space-y-1 text-sm text-ink">
                          {order.tests.map((t) => (
                            <li key={t.code} className="flex items-center justify-between gap-4">
                              <span>{t.name}</span>
                              <span className="text-xs text-muted tabular-nums">{formatTaka(t.price)}</span>
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="align-top text-sm font-bold text-ink whitespace-nowrap">
                        {formatTaka(order.total)}
                      </td>
                      <td className="align-top">
                        <StatusBadge tone={TONE[order.status]}>{order.status}</StatusBadge>
                      </td>
                      <td className="align-top text-right whitespace-nowrap">
                        {renderAction(order)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="md:hidden app-surface divide-y divide-line">
              {list.map((order) => (
                <li key={order.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        {new Date(order.createdAt).toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" })}
                      </p>
                      <p className="text-xs text-muted mt-0.5">
                        {new Date(order.createdAt).toLocaleTimeString()} · ID {order.id.slice(0, 8)}
                      </p>
                    </div>
                    <StatusBadge tone={TONE[order.status]}>{order.status}</StatusBadge>
                  </div>

                  <ul className="space-y-1.5 border-t border-b border-line py-2.5 text-sm">
                    {order.tests.map((t) => (
                      <li key={t.code} className="flex items-center justify-between gap-2 text-ink">
                        <span>{t.name}</span>
                        <span className="text-muted tabular-nums">{formatTaka(t.price)}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted font-medium">Total</span>
                    <strong className="text-ink tabular-nums">{formatTaka(order.total)}</strong>
                  </div>

                  <div>{renderAction(order, true)}</div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
};

export default UserReport;
