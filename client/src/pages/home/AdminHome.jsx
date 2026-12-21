import { useMemo } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  HiOutlineArrowRight,
  HiOutlineBeaker,
  HiOutlineCalendarDays,
  HiOutlineCheckCircle,
  HiOutlineDocumentCheck,
  HiOutlineUserPlus,
} from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { formatCheckedTime12 } from "../../component/Admin/adminTime";
import StatsCounter from "../../component/UI/StatsCounter";
import {
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import {
  apiErrorMessage,
  dhakaToday,
  formatDateLabel,
} from "../../utils/dhakaDate";

function QueueCard({
  title,
  description,
  unit,
  to,
  count,
  actionLabel,
  Icon,
  isLoading,
  isError,
  onRetry,
  checkedAt,
}) {
  if (isError) {
    return (
      <div className="app-surface p-5 flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[16px] font-semibold text-ink">{title}</h3>
          <span className="app-icon-chip" aria-hidden="true">
            <Icon className="w-[18px] h-[18px]" />
          </span>
        </div>
        <p className="text-sm text-danger">Could not load queue count.</p>
        <div>
          <button
            type="button"
            onClick={onRetry}
            className="app-action app-action-secondary app-action-sm"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  const isEmpty = !isLoading && count === 0;
  const checkedLabel = formatCheckedTime12(checkedAt);

  return (
    <Link
      to={to}
      className="app-surface app-card-link group p-5 flex flex-col"
    >
      {/* Identity + status share the top row, away from the footer rule. */}
      <div className="flex items-start justify-between gap-3">
        <span className="app-icon-chip shrink-0" aria-hidden="true">
          <Icon className="w-[18px] h-[18px]" />
        </span>
        {!isLoading &&
          (isEmpty ? (
            <StatusBadge tone="success">All caught up</StatusBadge>
          ) : (
            <StatusBadge tone="warning">Needs action</StatusBadge>
          ))}
      </div>

      <h3 className="mt-3.5 text-[15px] font-semibold text-ink">{title}</h3>
      <p className="mt-0.5 text-[13px] leading-snug text-muted">{description}</p>

      <p className="mt-4 mb-4 flex items-baseline gap-2">
        <span className="font-display text-[34px] font-bold leading-none tracking-[-0.025em] text-ink">
          {isLoading ? "—" : <StatsCounter value={count} />}
        </span>
        <span className="text-[13px] font-medium text-muted">{unit}</span>
      </p>

      <div className="mt-auto pt-3.5 border-t border-line flex items-center justify-between gap-3 text-[13px]">
        <span className="inline-flex items-center gap-1.5 text-muted tabular-nums min-w-0">
          <HiOutlineCheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          {isLoading ? "Checking…" : checkedLabel ? `Checked ${checkedLabel}` : "Checked"}
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-brand-strong shrink-0">
          {isEmpty ? "Open" : actionLabel}
          <HiOutlineArrowRight
            className="w-4 h-4 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </span>
      </div>
    </Link>
  );
}

function OverviewLinkCard() {
  return (
    <section
      aria-labelledby="admin-overview-link-heading"
      className="app-surface p-5 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6"
    >
      <div className="flex items-start gap-3.5 sm:flex-1 min-w-0">
        <span className="app-icon-chip shrink-0" aria-hidden="true">
          <HiOutlineCalendarDays className="w-[18px] h-[18px]" />
        </span>
        <div className="min-w-0">
          <h2 id="admin-overview-link-heading" className="text-[16px] font-semibold text-ink">
            Appointments overview
          </h2>
          <p className="mt-0.5 text-sm text-muted max-w-[52ch]">
            Doctor-wise counts, daily volume and the full booking log: who booked, who cancelled and when.
          </p>
        </div>
      </div>

      <Link to="/admin/appointments" className="app-action app-action-secondary shrink-0 self-start sm:self-center">
        Open appointments overview
        <HiOutlineArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
      </Link>
    </section>
  );
}

// One surface per group, cells split by hairlines instead of separate tiles.
function StatGroup({ id, title, meta, action, items }) {
  return (
    <section className="space-y-3" aria-labelledby={id}>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id={id} className="app-section-title">
            {title}
          </h2>
          {meta && <p className="text-sm text-muted mt-0.5">{meta}</p>}
        </div>
        {action}
      </div>
      <dl className="app-surface grid grid-cols-2 lg:grid-cols-4 overflow-hidden">
        {items.map((item, i) => (
          <div
            key={item.label}
            className={`px-5 py-4 min-w-0 border-line ${i % 2 === 1 ? "border-l" : ""} ${
              i >= 2 ? "border-t lg:border-t-0" : ""
            } ${i === 2 ? "lg:border-l" : ""}`}
          >
            <dt className="text-[13px] font-medium text-muted">{item.label}</dt>
            <dd className="mt-1.5 font-display text-[28px] font-bold leading-none tracking-[-0.025em] text-ink tabular-nums">
              <StatsCounter value={item.value} />
            </dd>
            {item.sub && (
              <p className="mt-1.5 text-xs text-muted tabular-nums">{item.sub}</p>
            )}
          </div>
        ))}
      </dl>
    </section>
  );
}

const AdminHome = () => {
  const axiosSecure = useAxiosSecure();
  const today = dhakaToday();

  const {
    data: stats,
    isLoading: statsLoading,
    isError: statsError,
    error: statsErrObj,
    dataUpdatedAt: statsUpdatedAt,
    refetch: refetchStats,
  } = useQuery({
    queryKey: ["adminStats"],
    queryFn: async () => (await axiosSecure.get("/admin/stats")).data,
  });

  const {
    data: changeRequests = [],
    isLoading: changesLoading,
    isError: changesError,
    dataUpdatedAt: changesUpdatedAt,
    refetch: refetchChanges,
  } = useQuery({
    queryKey: ["adminDoctorChangeRequests"],
    queryFn: async () =>
      (await axiosSecure.get("/admin/doctors/change-requests")).data,
  });

  const {
    data: rawPendingOrders = [],
    isLoading: ordersLoading,
    isError: ordersError,
    dataUpdatedAt: ordersUpdatedAt,
    refetch: refetchOrders,
  } = useQuery({
    queryKey: ["adminLabOrders", "pending"],
    queryFn: async () =>
      (
        await axiosSecure.get("/admin/lab-orders", {
          params: { status: "pending" },
        })
      ).data,
  });

  const pendingOrdersCount = useMemo(() => {
    const ids = new Set();
    for (const order of rawPendingOrders) {
      if (order?.id) ids.add(order.id);
    }
    return ids.size;
  }, [rawPendingOrders]);

  const doctorsTotal = stats?.doctors?.total ?? 0;
  const approvedDoctors = stats?.doctors?.approved ?? 0;
  const todayStats = stats?.today ?? {};
  const waitingToday = Math.max(
    0,
    (todayStats.appointments ?? 0) - (todayStats.completed ?? 0) - (todayStats.noShow ?? 0),
  );

  const directoryItems = [
    { label: "Total doctors", value: doctorsTotal },
    {
      label: "Approved doctors",
      value: approvedDoctors,
      sub: doctorsTotal > 0 ? `${Math.round((approvedDoctors / doctorsTotal) * 100)}% of doctors` : null,
    },
    { label: "Pending doctors", value: stats?.doctors?.pending ?? 0, sub: "Waiting for review" },
    { label: "Patient accounts", value: stats?.patients?.total ?? 0, sub: "Registered users, excluding doctors" },
  ];

  const todayItems = [
    {
      label: "Doctors on duty",
      value: todayStats.doctorsAvailable ?? 0,
      sub: `of ${approvedDoctors} approved`,
    },
    {
      label: "Appointments",
      value: todayStats.appointments ?? 0,
      sub: `${waitingToday} still waiting`,
    },
    { label: "Completed", value: todayStats.completed ?? 0 },
    {
      label: "Cancelled",
      value: todayStats.cancelled ?? 0,
      sub: todayStats.noShow ? `${todayStats.noShow} no-show` : null,
    },
  ];

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-8">
        <PageHeader
          title="Administrator workspace"
          description={`Hospital overview for ${formatDateLabel(stats?.today?.date || today)}`}
          action={
            <Link to="/admin/users" className="app-action">
              Search users
            </Link>
          }
        />

        {/* Actionable Queues First */}
        <section className="space-y-3" aria-labelledby="admin-queues-heading">
          <h2 id="admin-queues-heading" className="app-section-title">
            Needs attention
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <QueueCard
              title="Doctor approvals"
              description="New doctor applications to verify"
              unit="pending"
              to="/docList?tab=pending"
              count={stats?.doctors?.pending ?? 0}
              actionLabel="Review applications"
              Icon={HiOutlineUserPlus}
              isLoading={statsLoading}
              isError={statsError}
              onRetry={refetchStats}
              checkedAt={statsUpdatedAt}
            />
            <QueueCard
              title="Profile changes"
              description="Edits approved doctors want to publish"
              unit="requests"
              to="/docList?tab=changes"
              count={changeRequests.length}
              actionLabel="Review changes"
              Icon={HiOutlineDocumentCheck}
              isLoading={changesLoading}
              isError={changesError}
              onRetry={refetchChanges}
              checkedAt={changesUpdatedAt}
            />
            <QueueCard
              title="Pending lab orders"
              description="Tests waiting for a report upload"
              unit="orders"
              to="/reports"
              count={pendingOrdersCount}
              actionLabel="Submit reports"
              Icon={HiOutlineBeaker}
              isLoading={ordersLoading}
              isError={ordersError}
              onRetry={refetchOrders}
              checkedAt={ordersUpdatedAt}
            />
          </div>
        </section>

        {statsLoading ? (
          <LoadingState label="Loading hospital statistics" />
        ) : statsError ? (
          <ErrorState
            title="Failed to load hospital statistics"
            description={apiErrorMessage(statsErrObj, "Check your connection and try again.")}
            onRetry={refetchStats}
          />
        ) : (
          <>
            <StatGroup
              id="admin-today-heading"
              title="Today"
              meta={formatDateLabel(todayStats.date || today)}
              items={todayItems}
            />
            <OverviewLinkCard />
            <StatGroup
              id="admin-directory-heading"
              title="Doctors and patients"
              meta="All-time totals"
              items={directoryItems}
            />
          </>
        )}
      </div>
    </div>
  );
};

export default AdminHome;
