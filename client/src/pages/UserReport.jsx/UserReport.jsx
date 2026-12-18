import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { FaFilePdf, FaClock, FaCheckCircle, FaFlask, FaCalendarAlt, FaTimesCircle } from "react-icons/fa";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { EmptyState, ErrorState, LoadingState, StatusBadge } from "../../component/UI";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import { formatTaka } from "../../utils/dhakaDate";

const TABS = [
  ["pending", "Pending", <FaClock key="p" className="text-xs" />],
  ["completed", "Completed", <FaCheckCircle key="c" className="text-xs" />],
  ["cancelled", "Cancelled", <FaTimesCircle key="x" className="text-xs" />],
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

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-600 via-white to-teal-600 p-6 md:p-10">
      <div className="max-w-5xl mx-auto">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold text-slate-900 flex items-center gap-3">
              <FaFlask className="text-sky-600" />
              My lab orders
            </h1>
            <p className="text-slate-500 mt-2">Track your lab tests and open reports once they are ready.</p>
          </div>
          <Link to="/tests" className="app-action">Order lab tests</Link>
        </div>

        <div className="flex gap-4 mb-8 border-b border-slate-200 pb-1" role="tablist">
          {TABS.map(([value, label, icon]) => (
            <button
              key={value}
              role="tab"
              aria-selected={activeTab === value}
              onClick={() => setActiveTab(value)}
              className={`px-6 py-3 rounded-t-xl font-semibold text-sm transition-all flex items-center gap-2 ${
                activeTab === value
                  ? "bg-white text-teal-700 border-t border-x border-slate-200 shadow-sm -mb-[1px]"
                  : "text-slate-500 hover:text-slate-700 hover:bg-slate-100/50"
              }`}
            >
              {icon}
              {label} ({counts[value]})
            </button>
          ))}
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {list.map((order) => (
              <div key={order.id} className="bg-white/90 rounded-2xl shadow-sm border border-slate-100 hover:shadow-md transition-all duration-300 overflow-hidden flex flex-col">
                <div className="p-6 border-b border-slate-50 bg-gradient-to-b from-white to-slate-50/30">
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <h3 className="font-bold text-slate-800 text-lg">
                        {new Date(order.createdAt).toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">Order ID: {order.id.slice(0, 8)}</p>
                    </div>
                    <StatusBadge tone={TONE[order.status]}>{order.status}</StatusBadge>
                  </div>
                </div>

                <div className="p-6 flex-1">
                  <p className="text-xs font-bold text-slate-400 uppercase mb-3">Tests ordered</p>
                  <ul className="space-y-2 mb-4">
                    {order.tests.map((t) => (
                      <li key={t.code} className="text-sm text-slate-700 flex items-center justify-between gap-2 bg-slate-50 p-2 rounded-lg">
                        <span className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-sky-400"></span>
                          {t.name}
                        </span>
                        <span className="text-slate-500">{formatTaka(t.price)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex items-center justify-between text-xs text-slate-500 mt-4 pt-4 border-t border-slate-100">
                    <span className="flex items-center gap-2">
                      <FaCalendarAlt /> Ordered {new Date(order.createdAt).toLocaleTimeString()}
                    </span>
                    <strong className="text-slate-800 text-sm">Total {formatTaka(order.total)}</strong>
                  </div>
                </div>

                <div className="p-4 bg-slate-50 border-t border-slate-100 mt-auto">
                  {order.status === "completed" && order.reportRecordId ? (
                    <OpenRecordButton
                      recordId={order.reportRecordId}
                      className="w-full py-3 bg-white border border-emerald-200 text-emerald-700 font-bold rounded-xl hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition-all flex items-center justify-center gap-2"
                    >
                      <FaFilePdf /> View report
                    </OpenRecordButton>
                  ) : order.status === "pending" ? (
                    <div className="w-full py-3 bg-slate-100 text-slate-400 font-bold rounded-xl flex items-center justify-center gap-2">
                      <FaClock /> Processing…
                    </div>
                  ) : (
                    <div className="w-full py-3 bg-slate-100 text-slate-400 font-bold rounded-xl flex items-center justify-center gap-2">
                      {order.status === "cancelled" ? "Order cancelled" : "Report not available"}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default UserReport;
