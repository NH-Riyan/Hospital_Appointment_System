import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import { FaFilePdf, FaClock, FaCheckCircle, FaTimesCircle, FaTimes } from "react-icons/fa";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from "../../component/UI";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import { apiErrorMessage, formatTaka } from "../../utils/dhakaDate";

const TABS = [
  ["pending", "Pending", <FaClock key="p" className="w-3.5 h-3.5" />],
  ["completed", "Completed", <FaCheckCircle key="c" className="w-3.5 h-3.5" />],
  ["cancelled", "Cancelled", <FaTimesCircle key="x" className="w-3.5 h-3.5" />],
];
const VALID_TABS = new Set(TABS.map(([v]) => v));
const TONE = { pending: "warning", completed: "success", cancelled: "neutral" };
const STATUS_LABEL = { pending: "Pending", completed: "Completed", cancelled: "Cancelled" };

const formatDateTime = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" })} · ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
};

// "My lab orders": the patient's lab orders with a detail modal and Open report link once completed.
const UserReport = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab") || "";
  const activeTab = VALID_TABS.has(rawTab) ? rawTab : "pending";
  const setActiveTab = (nextTab) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === "pending" || !VALID_TABS.has(nextTab)) {
      next.delete("tab");
    } else {
      next.set("tab", nextTab);
    }
    setSearchParams(next, { replace: true });
  };
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const dialogRef = useRef(null);

  const { data: orders = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["labOrders", "mine"],
    queryFn: async () => (await axiosSecure.get("/lab-orders/mine")).data,
  });

  const { data: catalog = [] } = useQuery({
    queryKey: ["labTests"],
    queryFn: async () => (await axiosSecure.get("/lab-tests")).data,
    staleTime: 5 * 60 * 1000,
  });

  const cancelMutation = useMutation({
    mutationFn: async (id) => (await axiosSecure.post(`/lab-orders/${id}/cancel`)).data,
    onMutate: (id) => setCancellingId(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["labOrders"] });
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: "Lab order cancelled",
        showConfirmButton: false,
        timer: 3000,
        timerProgressBar: true,
      });
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: ["labOrders"] });
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "error",
        title: apiErrorMessage(err, "Could not cancel the lab order."),
        showConfirmButton: false,
        timer: 4000,
        timerProgressBar: true,
      });
    },
    onSettled: () => setCancellingId(null),
  });

  const catalogByCode = useMemo(
    () => new Map(catalog.map((t) => [t.code, t])),
    [catalog],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (selectedOrder) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [selectedOrder]);

  const counts = Object.fromEntries(TABS.map(([v]) => [v, orders.filter((o) => o.status === v).length]));
  const list = orders.filter((o) => o.status === activeTab);

  const openFromContainer = (e, order) => {
    if (e.target.closest("button, a")) return;
    setSelectedOrder(order);
  };

  const handleCancel = async (order) => {
    if (cancelMutation.isPending) return;
    // Close the details dialog first so SweetAlert2 is never hidden behind the native top-layer <dialog>.
    if (selectedOrder?.id === order.id) setSelectedOrder(null);
    const result = await Swal.fire({
      title: "Cancel this lab order?",
      text: "This will cancel your pending lab order.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Yes, cancel order",
      cancelButtonText: "Keep order",
    });
    if (result.isConfirmed) {
      cancelMutation.mutate(order.id);
    }
  };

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
      const isCancelling = cancelMutation.isPending && cancellingId === order.id;
      return (
        <button
          type="button"
          disabled={cancelMutation.isPending}
          onClick={() => handleCancel(order)}
          className={`app-action app-action-danger app-action-sm${fullWidth ? " w-full" : ""}`}
        >
          {isCancelling ? "Cancelling…" : "Cancel order"}
        </button>
      );
    }
    return (
      <span className="text-[13px] text-muted">
        {order.status === "cancelled" ? "Order cancelled" : "Report not available"}
      </span>
    );
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="My lab orders"
          description="Track your lab tests and open reports once they are ready."
          action={<Link to="/tests" className="app-action">Order lab tests</Link>}
        />

        <div>
          <div className="app-tabs" role="tablist" aria-label="Lab order status">
            {TABS.map(([value, label, icon]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={activeTab === value}
                onClick={() => setActiveTab(value)}
                className="app-tab inline-flex items-center gap-2 tabular-nums"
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
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((order) => (
                    <tr
                      key={order.id}
                      onClick={(e) => openFromContainer(e, order)}
                      className="cursor-pointer"
                    >
                      <td className="align-top whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(order)}
                          className="text-left group cursor-pointer"
                        >
                          <p className="text-[15px] font-semibold text-ink group-hover:text-brand transition-colors">
                            {new Date(order.createdAt).toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" })}
                          </p>
                          <p className="text-[13px] text-muted mt-0.5 tabular-nums">
                            {new Date(order.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · ID {order.id.slice(0, 8)}
                          </p>
                        </button>
                        {order.appointmentId && (
                          <Link
                            to={`/appointment-details/${order.appointmentId}`}
                            className="block mt-1 text-sm font-semibold text-brand-strong hover:text-brand"
                          >
                            From your visit
                          </Link>
                        )}
                      </td>
                      <td className="align-top">
                        <ul className="space-y-1.5 text-[15px] text-ink">
                          {order.tests.map((t, idx) => (
                            <li key={t.code ?? idx} className="flex items-center justify-between gap-4">
                              <span>{t.name}</span>
                              <span className="text-[13px] font-medium text-muted tabular-nums">{formatTaka(t.price)}</span>
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="align-top text-[15px] font-semibold text-ink whitespace-nowrap tabular-nums">
                        {formatTaka(order.total)}
                      </td>
                      <td className="align-top">
                        <StatusBadge tone={TONE[order.status]}>{STATUS_LABEL[order.status] || order.status}</StatusBadge>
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
                <li
                  key={order.id}
                  onClick={(e) => openFromContainer(e, order)}
                  className="p-5 space-y-3.5 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <button
                        type="button"
                        onClick={() => setSelectedOrder(order)}
                        className="text-left cursor-pointer"
                      >
                        <p className="text-[15px] font-semibold text-ink hover:text-brand transition-colors">
                          {new Date(order.createdAt).toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" })}
                        </p>
                        <p className="text-[13px] text-muted mt-0.5 tabular-nums">
                          {new Date(order.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · ID {order.id.slice(0, 8)}
                        </p>
                      </button>
                      {order.appointmentId && (
                        <Link
                          to={`/appointment-details/${order.appointmentId}`}
                          className="block mt-1 text-sm font-semibold text-brand-strong hover:text-brand"
                        >
                          From your visit
                        </Link>
                      )}
                    </div>
                    <StatusBadge tone={TONE[order.status]}>{STATUS_LABEL[order.status] || order.status}</StatusBadge>
                  </div>

                  <ul className="space-y-1.5 border-t border-b border-line py-3 text-[15px]">
                    {order.tests.map((t, idx) => (
                      <li key={t.code ?? idx} className="flex items-center justify-between gap-2 text-ink">
                        <span>{t.name}</span>
                        <span className="text-sm font-medium text-muted tabular-nums">{formatTaka(t.price)}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="app-panel-soft px-3.5 py-2.5 flex items-center justify-between text-[15px]">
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

      {/* Lab order details modal */}
      <dialog
        ref={dialogRef}
        className="modal"
        aria-labelledby="lab-order-modal-title"
        onCancel={() => setSelectedOrder(null)}
        onClose={() => setSelectedOrder(null)}
      >
        {selectedOrder && (
          <div className="modal-box max-w-xl bg-surface border border-line rounded-[14px] p-6 space-y-5 text-ink shadow-[0_12px_32px_rgb(16_42_46/0.16)]">
            <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 id="lab-order-modal-title" className="app-section-title tabular-nums">
                    Order #{selectedOrder.id.slice(0, 8)}
                  </h2>
                  <StatusBadge tone={TONE[selectedOrder.status]}>
                    {STATUS_LABEL[selectedOrder.status] || selectedOrder.status}
                  </StatusBadge>
                </div>
                <p className="text-xs font-mono text-muted break-all">
                  ID: {selectedOrder.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                aria-label="Close modal"
                className="w-11 h-11 rounded-[10px] inline-flex items-center justify-center text-muted hover:text-ink hover:bg-canvas transition-colors cursor-pointer shrink-0"
              >
                <FaTimes className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <dl className="app-panel-soft grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 text-sm">
              <div>
                <dt className="text-[13px] text-muted font-medium">Order date</dt>
                <dd className="font-semibold text-ink mt-0.5 tabular-nums">
                  {formatDateTime(selectedOrder.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-[13px] text-muted font-medium">Completed date</dt>
                <dd className="font-semibold text-ink mt-0.5 tabular-nums">
                  {selectedOrder.completedAt ? formatDateTime(selectedOrder.completedAt) : "Not completed yet"}
                </dd>
              </div>
            </dl>

            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-ink">Tests ordered</h3>
              <ul className="divide-y divide-line border border-line rounded-[12px] bg-white">
                {selectedOrder.tests.map((t, idx) => {
                  const catalogItem = t.code ? catalogByCode.get(t.code) : null;
                  const description = t.description || catalogItem?.description || null;
                  return (
                    <li key={t.code ?? idx} className="px-4 py-3 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold text-ink">{t.name}</p>
                        {description && (
                          <p className="text-[13px] text-muted mt-1 leading-relaxed">{description}</p>
                        )}
                      </div>
                      <span className="text-[15px] font-semibold text-ink tabular-nums shrink-0">
                        {formatTaka(t.price)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex items-center justify-between border-t border-line pt-4">
              <span className="text-sm font-semibold text-muted">Total price</span>
              <span className="font-display text-lg font-bold text-ink tabular-nums">
                {formatTaka(selectedOrder.total)}
              </span>
            </div>

            <div className="modal-action mt-0 pt-2 flex flex-wrap justify-end gap-2.5">
              {selectedOrder.status === "pending" && (
                <button
                  type="button"
                  disabled={cancelMutation.isPending}
                  onClick={() => handleCancel(selectedOrder)}
                  className="app-action app-action-danger"
                >
                  {cancelMutation.isPending && cancellingId === selectedOrder.id ? "Cancelling…" : "Cancel order"}
                </button>
              )}
              {selectedOrder.reportRecordId && (
                <OpenRecordButton recordId={selectedOrder.reportRecordId} className="app-action">
                  <FaFilePdf className="w-4 h-4" aria-hidden="true" />
                  Open report
                </OpenRecordButton>
              )}
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="app-action app-action-secondary"
              >
                Close
              </button>
            </div>
          </div>
        )}
        <form method="dialog" className="modal-backdrop bg-black/40">
          <button type="submit">close</button>
        </form>
      </dialog>
    </div>
  );
};

export default UserReport;
