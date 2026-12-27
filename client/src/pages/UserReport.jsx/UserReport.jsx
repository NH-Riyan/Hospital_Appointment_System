import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import { FaFilePdf, FaClock, FaMoneyBillWave, FaCheckCircle, FaTimesCircle, FaTimes } from "react-icons/fa";
import useT from "../../i18n/useT";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useFamily, { RELATION_LABELS } from "../../component/Family/useFamily";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from "../../component/UI";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import { apiErrorMessage, formatTaka } from "../../utils/dhakaDate";

const TABS = [
  ["pending", "Pending", <FaClock key="p" className="w-3.5 h-3.5" />],
  ["paid", "Paid", <FaMoneyBillWave key="pd" className="w-3.5 h-3.5" />],
  ["completed", "Completed", <FaCheckCircle key="c" className="w-3.5 h-3.5" />],
  ["cancelled", "Cancelled", <FaTimesCircle key="x" className="w-3.5 h-3.5" />],
];
const VALID_TABS = new Set(TABS.map(([v]) => v));
const TONE = { pending: "warning", paid: "neutral", completed: "success", cancelled: "neutral" };
const STATUS_LABEL = {
  pending: "Pending",
  paid: "Paid — test pending",
  completed: "Completed",
  cancelled: "Cancelled",
};

const orderTotal = (order) =>
  (order?.tests || []).reduce((sum, test) => sum + (Number(test.price) || 0), 0);

const formatDateTime = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" })} · ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
};

const EMPTY_TITLES = {
  pending: "No pending orders",
  paid: "No paid orders",
  completed: "No completed orders",
  cancelled: "No cancelled orders",
};

const EMPTY_DESCRIPTIONS = {
  pending: "You have no pending lab orders.",
  paid: "You have no paid orders waiting for a test.",
  completed: "No reports are ready yet.",
  cancelled: "You have no cancelled orders.",
};

// "My lab orders": the patient's lab orders with a detail modal and Open report link once completed.
const UserReport = () => {
  const { t } = useT();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const { self, members } = useFamily();
  const hasMembers = members.length > 0;
  const orderedPeople = self ? [self, ...members] : members;
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab") || "";
  const activeTab = VALID_TABS.has(rawTab) ? rawTab : "pending";
  const rawFor = searchParams.get("for") || "";
  const selectedPerson = hasMembers ? orderedPeople.find((p) => p.id === rawFor) || null : null;
  const selectedFor = selectedPerson ? selectedPerson.id : "";
  const setActiveTab = (nextTab) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === "pending" || !VALID_TABS.has(nextTab)) {
      next.delete("tab");
    } else {
      next.set("tab", nextTab);
    }
    setSearchParams(next, { replace: true });
  };
  const setFor = (nextFor) => {
    const next = new URLSearchParams(searchParams);
    if (!nextFor) {
      next.delete("for");
    } else {
      next.set("for", nextFor);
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
        title: t("Lab order cancelled"),
        showConfirmButton: false,
        timer: 3000,
        timerProgressBar: true,
      });
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: ["labOrders"] });
      const title =
        err?.response?.data?.error?.code === "already_paid"
          ? t("This order is already paid and cannot be cancelled.")
          : apiErrorMessage(err, t("Could not cancel the lab order."));
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "error",
        title,
        showConfirmButton: false,
        timer: 4000,
        timerProgressBar: true,
      });
    },
    onSettled: () => setCancellingId(null),
  });

  const catalogByCode = useMemo(
    () => new Map(catalog.map((item) => [item.code, item])),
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

  const filteredOrders = selectedFor
    ? orders.filter((o) => o.patientId === selectedFor)
    : orders;
  const counts = Object.fromEntries(
    TABS.map(([v]) => [v, filteredOrders.filter((o) => o.status === v).length]),
  );
  const list = filteredOrders.filter((o) => o.status === activeTab);

  const openFromContainer = (e, order) => {
    if (e.target.closest("button, a")) return;
    setSelectedOrder(order);
  };

  const handleCancel = async (order) => {
    if (cancelMutation.isPending) return;
    // Close the details dialog first so SweetAlert2 is never hidden behind the native top-layer <dialog>.
    if (selectedOrder?.id === order.id) setSelectedOrder(null);
    const result = await Swal.fire({
      title: t("Cancel this lab order?"),
      text: t("This will cancel your pending lab order."),
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: t("Yes, cancel order"),
      cancelButtonText: t("Keep order"),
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
          {t("View report")}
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
          {isCancelling ? t("Cancelling…") : t("Cancel order")}
        </button>
      );
    }
    if (order.status === "paid") {
      return (
        <span className="text-[13px] text-muted tabular-nums">
          {t("Paid")} {formatTaka(order.paidAmount)}
        </span>
      );
    }
    if (order.status === "cancelled") {
      return (
        <div className="space-y-1">
          <span className="text-[13px] text-muted">{t("Order cancelled")}</span>
          {order.cancelReason && (
            <p className="text-[13px] text-muted">
              {t("Reason")}: {order.cancelReason}
            </p>
          )}
        </div>
      );
    }
    return (
      <span className="text-[13px] text-muted">
        {t("Report not available")}
      </span>
    );
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title={t("My lab orders")}
          description={t("Track your lab tests and open reports once they are ready.")}
          action={<Link to="/tests" className="app-action">{t("Order lab tests")}</Link>}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="app-tabs w-full sm:w-auto grid! grid-cols-2 sm:inline-flex!" role="tablist" aria-label={t("Lab order status")}>
            {TABS.map(([value, label, icon]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={activeTab === value}
                onClick={() => setActiveTab(value)}
                className="app-tab sm:flex-initial inline-flex items-center justify-center gap-2 whitespace-nowrap tabular-nums"
              >
                <span aria-hidden="true">{icon}</span>
                {t(label)} ({counts[value]})
              </button>
            ))}
          </div>

          {hasMembers && (
            <div className="flex w-full sm:w-auto items-center gap-2.5">
              <label htmlFor="lab-orders-for-filter" className="sr-only">
                {t("Showing")}
              </label>
              <select
                id="lab-orders-for-filter"
                className="app-select flex-1 min-w-0 sm:flex-initial sm:w-auto sm:min-w-[180px]"
                value={selectedFor}
                onChange={(e) => setFor(e.target.value)}
              >
                <option value="">{t("Everyone")}</option>
                {orderedPeople.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.relation === "self"
                      ? t("{name} (You)", { name: person.fullName })
                      : `${person.fullName} (${t(RELATION_LABELS[person.relation] || person.relation)})`}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {isLoading ? (
          <LoadingState label={t("Loading your lab orders")} />
        ) : isError ? (
          <ErrorState title={t("Failed to load your lab orders")} onRetry={refetch} />
        ) : list.length === 0 ? (
          <EmptyState
            title={t(EMPTY_TITLES[activeTab])}
            description={
              selectedPerson
                ? t("No items for {name}.", { name: selectedPerson.fullName })
                : t(EMPTY_DESCRIPTIONS[activeTab])
            }
            action={
              selectedPerson ? (
                <button
                  type="button"
                  onClick={() => setFor("")}
                  className="app-action app-action-secondary mt-2"
                >
                  {t("Show everyone")}
                </button>
              ) : undefined
            }
          />
        ) : (
          <ul className="grid gap-5 lg:grid-cols-2" role="list">
            {list.map((order) => (
              <li
                key={order.id}
                onClick={(e) => openFromContainer(e, order)}
                className="app-surface p-5 flex flex-col gap-4 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedOrder(order)}
                      className="text-left group cursor-pointer"
                    >
                      <p className="text-[15px] font-semibold text-ink group-hover:text-brand transition-colors">
                        {new Date(order.createdAt).toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" })}
                      </p>
                      <p className="text-[13px] text-muted mt-0.5 tabular-nums">
                        {new Date(order.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · {t("ID {id}", { id: order.id.slice(0, 8) })}
                      </p>
                    </button>
                    {order.appointmentId && (
                      <Link
                        to={`/appointment-details/${order.appointmentId}`}
                        className="block mt-1 text-sm font-semibold text-brand-strong hover:text-brand"
                      >
                        {t("From your visit")}
                      </Link>
                    )}
                  </div>
                  <div className="shrink-0">
                    <StatusBadge tone={TONE[order.status]}>{t(STATUS_LABEL[order.status] || order.status)}</StatusBadge>
                  </div>
                </div>

                <div>
                  <ul className="space-y-1.5 text-[15px] text-ink">
                    {order.tests.map((test, idx) => (
                      <li key={test.code ?? idx} className="flex items-baseline justify-between gap-4">
                        <span className="min-w-0 break-words">{test.name}</span>
                        <span className="text-sm text-muted tabular-nums whitespace-nowrap shrink-0">{formatTaka(test.price)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 pt-2 border-t border-line flex items-baseline justify-between gap-4">
                    <span className="text-sm font-medium text-muted">
                      {order.tests.length === 1 ? t("Total (1 test)") : t("Total ({n} tests)", { n: order.tests.length })}
                    </span>
                    <span className="text-[15px] font-semibold text-ink tabular-nums whitespace-nowrap shrink-0">{formatTaka(orderTotal(order))}</span>
                  </div>
                </div>

                <div className="mt-auto pt-3 border-t border-line">
                  {renderAction(order, true)}
                </div>
              </li>
            ))}
          </ul>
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
                    {t("Order #{id}", { id: selectedOrder.id.slice(0, 8) })}
                  </h2>
                  <StatusBadge tone={TONE[selectedOrder.status]}>
                    {t(STATUS_LABEL[selectedOrder.status] || selectedOrder.status)}
                  </StatusBadge>
                </div>
                <p className="text-xs tabular-nums text-muted break-all">
                  {t("ID: {id}", { id: selectedOrder.id })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                aria-label={t("Close modal")}
                className="w-11 h-11 rounded-[10px] inline-flex items-center justify-center text-muted hover:text-ink hover:bg-canvas transition-colors cursor-pointer shrink-0"
              >
                <FaTimes className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <dl className="app-panel-soft grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 text-sm">
              <div>
                <dt className="text-[13px] text-muted font-medium">{t("Order date")}</dt>
                <dd className="font-semibold text-ink mt-0.5 tabular-nums">
                  {formatDateTime(selectedOrder.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-[13px] text-muted font-medium">{t("Completed date")}</dt>
                <dd className="font-semibold text-ink mt-0.5 tabular-nums">
                  {selectedOrder.completedAt ? formatDateTime(selectedOrder.completedAt) : t("Not completed yet")}
                </dd>
              </div>
            </dl>

            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-ink">{t("Tests ordered")}</h3>
              <ul className="divide-y divide-line border border-line rounded-[12px] bg-white">
                {selectedOrder.tests.map((test, idx) => {
                  const catalogItem = test.code ? catalogByCode.get(test.code) : null;
                  const description = test.description || catalogItem?.description || null;
                  return (
                    <li key={test.code ?? idx} className="px-4 py-3 flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold text-ink">{test.name}</p>
                        {description && (
                          <p className="text-[13px] text-muted mt-1 leading-relaxed">{description}</p>
                        )}
                      </div>
                      <span className="text-[15px] font-semibold text-ink tabular-nums shrink-0">
                        {formatTaka(test.price)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex items-center justify-between border-t border-line pt-4">
              <span className="text-sm font-semibold text-muted">{t("Total price")}</span>
              <span className="font-display text-lg font-bold text-ink tabular-nums">
                {formatTaka(orderTotal(selectedOrder))}
              </span>
            </div>

            {selectedOrder.status === "paid" && (
              <p className="text-sm text-muted tabular-nums">
                {t("Paid")} {formatTaka(selectedOrder.paidAmount)}
              </p>
            )}

            {selectedOrder.status === "cancelled" && selectedOrder.cancelReason && (
              <p className="text-sm text-muted">
                {t("Reason")}: {selectedOrder.cancelReason}
              </p>
            )}

            <div className="modal-action mt-0 pt-2 flex flex-wrap justify-end gap-2.5">
              {selectedOrder.status === "pending" && (
                <button
                  type="button"
                  disabled={cancelMutation.isPending}
                  onClick={() => handleCancel(selectedOrder)}
                  className="app-action app-action-danger"
                >
                  {cancelMutation.isPending && cancellingId === selectedOrder.id ? t("Cancelling…") : t("Cancel order")}
                </button>
              )}
              {selectedOrder.reportRecordId && (
                <OpenRecordButton recordId={selectedOrder.reportRecordId} className="app-action">
                  <FaFilePdf className="w-4 h-4" aria-hidden="true" />
                  {t("Open report")}
                </OpenRecordButton>
              )}
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="app-action app-action-secondary"
              >
                {t("Close")}
              </button>
            </div>
          </div>
        )}
        <form method="dialog" className="modal-backdrop bg-black/40">
          <button type="submit">{t("Close")}</button>
        </form>
      </dialog>
    </div>
  );
};

export default UserReport;
