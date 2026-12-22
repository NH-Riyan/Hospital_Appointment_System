import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import {
  HiOutlineBeaker,
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineXCircle,
} from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useMe from "../../component/Hooks/useMe";
import Pagination from "../../component/Admin/Pagination";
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

const PAGE_LIMIT = 20;

const TABS = [
  ["pending", "Pending", HiOutlineClock],
  ["completed", "Completed", HiOutlineCheckCircle],
  ["cancelled", "Cancelled", HiOutlineXCircle],
];

const VALID_STATUSES = new Set(["pending", "completed", "cancelled"]);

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
  const { me } = useMe();
  const canCancel = me?.role === "admin";
  const [searchParams, setSearchParams] = useSearchParams();
  const rawStatus = searchParams.get("status") || "";
  const status = VALID_STATUSES.has(rawStatus) ? rawStatus : "pending";
  const rawPage = searchParams.get("page") || "";
  const parsedPage = /^\d+$/.test(rawPage) ? Number.parseInt(rawPage, 10) : 1;
  const page = parsedPage >= 1 ? parsedPage : 1;

  const setStatus = (nextStatus) => {
    const next = new URLSearchParams(searchParams);
    if (nextStatus === "pending" || !VALID_STATUSES.has(nextStatus)) {
      next.delete("status");
    } else {
      next.set("status", nextStatus);
    }
    next.delete("page");
    setSearchParams(next, { replace: true });
  };

  const setPage = (nextPage) => {
    const next = new URLSearchParams(searchParams);
    const safePage = Number.isInteger(nextPage) && nextPage >= 1 ? nextPage : 1;
    if (safePage === 1) {
      next.delete("page");
    } else {
      next.set("page", String(safePage));
    }
    setSearchParams(next, { replace: true });
  };

  const {
    data: ordersData,
    isLoading,
    isError,
    error,
    dataUpdatedAt,
    refetch,
  } = useQuery({
    queryKey: ["adminLabOrders", status, page],
    queryFn: async () =>
      (
        await axiosSecure.get("/admin/lab-orders", {
          params: { status, page, limit: PAGE_LIMIT },
        })
      ).data,
  });

  const statusCounts = ordersData?.counts ?? {
    pending: 0,
    completed: 0,
    cancelled: 0,
  };
  const orders = useMemo(
    () => dedupeOrders(ordersData?.items || []),
    [ordersData?.items],
  );
  const lastChecked = formatCheckedTime12(dataUpdatedAt);

  const queryClient = useQueryClient();
  const [cancellingId, setCancellingId] = useState("");
  const cancelMutation = useMutation({
    mutationFn: async ({ id, reason }) =>
      (await axiosSecure.post(`/admin/lab-orders/${id}/cancel`, reason ? { reason } : {})).data,
    onMutate: ({ id }) => setCancellingId(id),
    onSuccess: () => {
      Swal.fire({
        icon: "success",
        title: "Lab order cancelled",
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err) => {
      Swal.fire({
        icon: "error",
        title: "Could not cancel the order",
        text: apiErrorMessage(err, "Please try again."),
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => {
      setCancellingId("");
      queryClient.invalidateQueries({ queryKey: ["adminLabOrders"] });
      queryClient.invalidateQueries({ queryKey: ["adminStats"] });
    },
  });

  const confirmCancel = async (order) => {
    if (!canCancel) return;
    const result = await Swal.fire({
      title: "Cancel this lab order?",
      text: `${order.patient?.fullName || "The patient"}'s order will move to Cancelled and can no longer get a report.`,
      input: "text",
      inputPlaceholder: "Reason (optional), e.g. patient did not come",
      inputAttributes: { maxlength: "200", "aria-label": "Cancellation reason" },
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Cancel order",
      cancelButtonText: "Keep order",
    });
    if (result.isConfirmed) {
      cancelMutation.mutate({ id: order.id, reason: String(result.value || "").trim() });
    }
  };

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
          <>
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
                          <>
                            {canCancel && (
                              <button
                                type="button"
                                onClick={() => confirmCancel(order)}
                                disabled={cancellingId === order.id}
                                className="app-action app-action-danger app-action-sm"
                              >
                                {cancellingId === order.id ? "Cancelling…" : "Cancel order"}
                              </button>
                            )}
                            <Link
                              to={`/admin/report-submit/${order.id}`}
                              className="app-action app-action-sm"
                            >
                              Submit report
                            </Link>
                          </>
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

            <Pagination
              page={ordersData?.page ?? page}
              limit={ordersData?.limit ?? PAGE_LIMIT}
              total={ordersData?.total ?? 0}
              onPageChange={setPage}
            />
          </>
        )}
      </div>
    </div>
  );
};

export default Reports;
