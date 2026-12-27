import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import {
  HiOutlineBanknotes,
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
  ["paid", "Paid", HiOutlineBanknotes],
  ["completed", "Completed", HiOutlineCheckCircle],
  ["cancelled", "Cancelled", HiOutlineXCircle],
];

const VALID_STATUSES = new Set(["pending", "paid", "completed", "cancelled"]);

const STATUS_TONE = {
  pending: "warning",
  paid: "neutral",
  completed: "success",
  cancelled: "danger",
};

const STATUS_LABEL = {
  pending: "Pending",
  paid: "Paid — test pending",
  completed: "Completed",
  cancelled: "Cancelled",
};

const PAYMENT_METHOD_LABEL = {
  cash: "Cash",
  card: "Card",
  bkash: "bKash",
};

function orderTotal(order) {
  return (order?.tests || []).reduce((sum, t) => sum + (Number(t.price) || 0), 0);
}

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
  const isAdmin = me?.role === "admin";
  const isStaff = me?.role === "staff";
  // Only lab staff cancel orders; admins watch lab orders without changing them.
  const canCancel = isStaff;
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

  // No counts until the first answer arrives, so a tab never claims "(0)" while loading.
  const statusCounts = ordersData?.counts ?? null;
  const orders = useMemo(
    () => dedupeOrders(ordersData?.items || []),
    [ordersData?.items],
  );
  const lastChecked = formatCheckedTime12(dataUpdatedAt);

  // A page past the end (its last order was just paid or cancelled): go to the last page that has orders.
  const totalOrders = ordersData?.total ?? 0;
  useEffect(() => {
    if (isLoading || isError || page <= 1 || orders.length > 0 || totalOrders === 0) return;
    setPage(Math.max(1, Math.ceil(totalOrders / PAGE_LIMIT)));
    // setPage changes every render; the page, list and total decide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, isError, page, orders.length, totalOrders]);

  const queryClient = useQueryClient();
  // Orders with a request in flight, by id -> "paying" | "cancelling". Several orders can be busy at once.
  const [busyOrders, setBusyOrders] = useState({});
  const markBusy = (id, what) => setBusyOrders((prev) => ({ ...prev, [id]: what }));
  const markDone = (id) =>
    setBusyOrders((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  const payMutation = useMutation({
    mutationFn: async ({ id, method }) =>
      (await axiosSecure.post(`/admin/lab-orders/${id}/payment`, { method })).data,
    onMutate: ({ id }) => markBusy(id, "paying"),
    onSuccess: (data, { order, method }) => {
      const name = order.patient?.fullName || "the patient";
      const amount = formatTaka(data?.paidAmount ?? orderTotal(order));
      Swal.fire({
        icon: "success",
        title: "Payment recorded",
        text: `${amount} received from ${name} by ${PAYMENT_METHOD_LABEL[method] || method}. You can now upload the report.`,
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err) => {
      const code = err?.response?.data?.error?.code;
      const text =
        code === "not_payable"
          ? "This order is no longer waiting for payment."
          : apiErrorMessage(err, "Please try again.");
      Swal.fire({
        icon: "error",
        title: "Could not record payment",
        text,
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: (_data, _err, { id }) => {
      markDone(id);
      queryClient.invalidateQueries({ queryKey: ["adminLabOrders"] });
      queryClient.invalidateQueries({ queryKey: ["adminStats"] });
    },
  });

  const confirmPayment = async (order) => {
    if (!isStaff || busyOrders[order.id]) return;
    const total = orderTotal(order);
    const result = await Swal.fire({
      title: "Take payment?",
      text: `${order.patient?.fullName || "The patient"} · Total ${formatTaka(total)}. Once recorded, the payment is final: the order can no longer be cancelled or refunded.`,
      input: "select",
      inputOptions: PAYMENT_METHOD_LABEL,
      inputPlaceholder: "Choose payment method",
      inputAttributes: { "aria-label": "Payment method" },
      inputValidator: (value) => (value ? undefined : "Please choose a payment method."),
      showCancelButton: true,
      confirmButtonColor: "#147d78",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Confirm payment",
      cancelButtonText: "Cancel",
    });
    if (result.isConfirmed && result.value) {
      payMutation.mutate({ id: order.id, method: result.value, order });
    }
  };

  const cancelMutation = useMutation({
    mutationFn: async ({ id, reason }) =>
      (await axiosSecure.post(`/admin/lab-orders/${id}/cancel`, reason ? { reason } : {})).data,
    onMutate: ({ id }) => markBusy(id, "cancelling"),
    onSuccess: (_data, { order }) => {
      const name = order.patient?.fullName || "The patient";
      Swal.fire({
        icon: "success",
        title: "Lab order cancelled",
        text: `${name} has been notified that the order was cancelled.`,
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err) => {
      const code = err?.response?.data?.error?.code;
      Swal.fire({
        icon: "error",
        title: "Could not cancel the order",
        text:
          code === "order_not_pending"
            ? "This order's status changed. The list has been refreshed."
            : code === "order_paid"
              ? "This order was paid meanwhile. A paid order cannot be cancelled. The list has been refreshed."
              : apiErrorMessage(err, "Please try again."),
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: (_data, _err, { id }) => {
      markDone(id);
      queryClient.invalidateQueries({ queryKey: ["adminLabOrders"] });
      queryClient.invalidateQueries({ queryKey: ["adminStats"] });
    },
  });

  const confirmCancel = async (order) => {
    if (!canCancel || busyOrders[order.id]) return;
    if (order.status !== "pending") return;
    const result = await Swal.fire({
      title: "Cancel this lab order?",
      text: `${order.patient?.fullName || "The patient"}'s order will be cancelled and no report can be uploaded for it. The patient will be notified.`,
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
      cancelMutation.mutate({ id: order.id, reason: String(result.value || "").trim(), order });
    }
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Lab orders"
          description={
            isAdmin
              ? "See every lab order and where it stands. Lab staff take payments, upload reports and cancel orders."
              : "Review laboratory orders and upload patient diagnostic reports."
          }
          action={
            isAdmin ? (
              <Link
                to="/admin/report-history"
                className="app-action app-action-secondary"
              >
                Report history
              </Link>
            ) : undefined
          }
        />

        {/* Filter Tabs */}
        <div className="app-tabs max-w-full grid! grid-cols-2 sm:inline-flex!" role="group" aria-label="Lab order status">
          {TABS.map(([value, label, Icon]) => {
            const active = status === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                onClick={() => setStatus(value)}
                className={`app-tab inline-flex items-center justify-center sm:justify-start gap-2 tabular-nums whitespace-nowrap ${active ? "is-active" : ""}`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {label}{statusCounts ? ` (${statusCounts[value] ?? 0})` : ""}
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
                isStaff ? (
                  <Link
                    to="/admin/direct-upload"
                    className="app-action app-action-secondary"
                  >
                    Direct upload
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <EmptyState
              title={`No ${status} lab orders`}
              description={
                status === "paid"
                  ? "No paid lab orders waiting for a test."
                  : status === "completed"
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

                    {order.status === "paid" && (
                      <p className="text-[13px] text-muted tabular-nums">
                        Paid {formatTaka(order.paidAmount)} by{" "}
                        {PAYMENT_METHOD_LABEL[order.paymentMethod] || order.paymentMethod || "—"}
                        {order.paidBy?.name ? ` · ${order.paidBy.name}` : ""}
                      </p>
                    )}

                    {/* Footer: total + action */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="app-panel-soft px-3.5 py-2 inline-flex items-baseline gap-2.5">
                        <span className="text-[13px] font-medium text-muted">
                          Total
                        </span>
                        <span className="font-display text-[17px] font-bold text-ink tabular-nums">
                          {formatTaka(orderTotal(order))}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {order.status === "pending" ? (
                          canCancel || isStaff ? (
                            <>
                              {canCancel && (
                                <button
                                  type="button"
                                  onClick={() => confirmCancel(order)}
                                  disabled={Boolean(busyOrders[order.id])}
                                  className="app-action app-action-danger app-action-sm"
                                >
                                  {busyOrders[order.id] === "cancelling" ? "Cancelling…" : "Cancel order"}
                                </button>
                              )}
                              {isStaff && (
                                <button
                                  type="button"
                                  onClick={() => confirmPayment(order)}
                                  disabled={Boolean(busyOrders[order.id])}
                                  className="app-action app-action-sm"
                                >
                                  {busyOrders[order.id] === "paying" ? "Recording…" : "Payment received"}
                                </button>
                              )}
                            </>
                          ) : (
                            <span className="text-[13px] text-muted">Waiting for payment</span>
                          )
                        ) : order.status === "paid" ? (
                          isStaff ? (
                            <Link
                              to={`/admin/report-submit/${order.id}`}
                              className="app-action app-action-sm"
                            >
                              Submit report
                            </Link>
                          ) : (
                            <span className="text-[13px] text-muted">Waiting for the report</span>
                          )
                        ) : order.status === "completed" ? (
                          order.reportRecordId && isAdmin ? (
                            <span className="text-[13px] text-muted">Report uploaded</span>
                          ) : order.reportRecordId ? (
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
                          <span className="text-[13px] text-muted max-w-xs text-right">
                            {order.cancelReason ? `Cancelled: ${order.cancelReason}` : "Cancelled"}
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
