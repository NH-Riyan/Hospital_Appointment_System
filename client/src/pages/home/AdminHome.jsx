import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  HiChevronRight,
  HiOutlineArrowPath,
  HiOutlineBeaker,
  HiOutlineCheck,
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineDocumentArrowUp,
  HiOutlineDocumentCheck,
  HiOutlineUserGroup,
  HiOutlineUserMinus,
  HiOutlineUserPlus,
  HiOutlineXCircle,
} from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { formatCheckedTime12 } from "../../component/Admin/adminTime";
import StatsCounter from "../../component/UI/StatsCounter";
import { ErrorState, LoadingState, PageHeader } from "../../component/UI";
import { apiErrorMessage, dhakaToday } from "../../utils/dhakaDate";

// The previous "Live console" layout is kept unrouted in AdminHomeConsole.jsx.

// Long form for the Today panel, e.g. "Wednesday, 23 December".
const longDay = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

/* ---------- Today: the day's figures as glass tiles on the teal panel ---------- */

const DAY_TILES = [
  { key: "completed", label: "Completed", Icon: HiOutlineCheckCircle, tint: "text-[#9ff0cf]" },
  { key: "waiting", label: "Still waiting", Icon: HiOutlineClock, tint: "text-white" },
  { key: "noShow", label: "No-show", Icon: HiOutlineUserMinus, tint: "text-[#f6c47a]" },
  { key: "cancelled", label: "Cancelled", Icon: HiOutlineXCircle, tint: "text-[#f6aeab]" },
];

function TodayPanel({ day, approvedDoctors }) {
  const booked = day.appointments ?? 0; // cancelled bookings are not counted here
  const figures = {
    completed: day.completed ?? 0,
    noShow: day.noShow ?? 0,
    cancelled: day.cancelled ?? 0,
  };
  figures.waiting = Math.max(0, booked - figures.completed - figures.noShow);

  return (
    <section
      aria-labelledby="today-heading"
      className="relative overflow-hidden rounded-[20px] bg-gradient-to-br from-[#147d78] to-[#0e5652] p-6 text-white shadow-[0_18px_40px_-24px_rgb(15_92_88/0.7)] sm:p-8 lg:col-span-8"
    >

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="today-heading" className="text-sm font-medium text-white/75">
            Today
          </h2>
          <p className="mt-0.5 font-display text-lg font-semibold">{longDay(day.date)}</p>
        </div>
      </div>

      <p className="mt-7 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-display text-[64px] font-medium leading-[0.9] tracking-[-0.05em] tabular-nums">
          <StatsCounter value={booked} />
        </span>
        <span className="text-lg text-white/85">
          {booked === 1 ? "appointment booked for today" : "appointments booked for today"}
        </span>
      </p>

      <dl className="mt-7 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {DAY_TILES.map(({ key, label, Icon, tint }) => {
          const value = figures[key];
          return (
            <div
              key={key}
              className="rounded-2xl bg-white/[0.08] px-4 py-3.5 ring-1 ring-inset ring-white/15 backdrop-blur-sm"
            >
              <dt className="flex items-center gap-2 text-[13px] text-white/80">
                <Icon className={`h-[18px] w-[18px] ${value > 0 ? tint : "text-white/40"}`} aria-hidden="true" />
                {label}
              </dt>
              <dd
                className={`mt-2 font-display text-[40px] font-medium leading-none tracking-[-0.04em] tabular-nums ${
                  value > 0 ? "text-white" : "text-white/40"
                }`}
              >
                <StatsCounter value={value} />
              </dd>
            </div>
          );
        })}
      </dl>

      <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/12" aria-hidden="true">
            <HiOutlineUserGroup className="h-5 w-5" />
          </span>
          <p>
            <span className="block text-[13px] text-white/75">Doctors on duty</span>
            <span className="font-display text-2xl font-medium tabular-nums">{day.doctorsAvailable ?? 0}</span>
            <span className="ml-1.5 text-sm text-white/70 tabular-nums">of {approvedDoctors} approved</span>
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/12" aria-hidden="true">
            <HiOutlineBeaker className="h-5 w-5" />
          </span>
          <p>
            <span className="block text-[13px] text-white/75">Lab reports uploaded</span>
            <span className="font-display text-2xl font-medium tabular-nums">{day.labReports ?? 0}</span>
          </p>
        </div>
      </div>
    </section>
  );
}

/* ---------- Queue: work waiting on the admin; the count leads each row ---------- */

function QueueRow({ to, Icon, title, hint, count, loading, failed }) {
  const waiting = !loading && !failed && count > 0;
  const clear = !loading && !failed && count === 0;
  return (
    <li>
      <Link
        to={to}
        className="group flex items-center gap-4 rounded-xl px-3 py-3 transition-colors hover:bg-[#f3f7f6] focus-visible:outline-2 focus-visible:outline-brand"
      >
        <span
          className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl font-display text-[22px] font-semibold tabular-nums ${
            waiting
              ? "bg-[#fdf0e1] text-[#a75d16] ring-1 ring-inset ring-[#f3d3ad]"
              : failed
                ? "bg-[#fbeceb] text-danger"
                : "bg-canvas text-[#9aaba8]"
          }`}
        >
          {loading ? "–" : failed ? "!" : clear ? <HiOutlineCheck className="h-5 w-5 text-[#1f6f4a]" aria-hidden="true" /> : count}
          {clear && <span className="sr-only">0</span>}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[15px] font-semibold text-ink">
            <Icon className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
            {title}
          </span>
          <span className={`mt-0.5 block truncate text-[13px] ${failed ? "text-danger" : "text-muted"}`}>
            {failed ? "Could not load this count" : clear ? "Nothing waiting" : hint}
          </span>
        </span>
        <HiChevronRight
          className="h-4 w-4 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </Link>
    </li>
  );
}

function QueuePanel({ rows, loading, failed, onRetry }) {
  const waiting = rows.reduce((t, r) => t + (r.failed || r.loading ? 0 : r.count), 0);
  const calm = !loading && waiting === 0;
  return (
    <section aria-labelledby="queue-heading" className="app-surface flex flex-col overflow-hidden lg:col-span-4">
      <div className="flex items-end justify-between gap-3 px-5 pb-3 pt-5">
        <div>
          <h2 id="queue-heading" className="font-display text-[17px] font-semibold text-ink">
            Your queue
          </h2>
          <p className="mt-0.5 text-[13px] text-muted" role="status">
            {loading
              ? "Checking…"
              : calm
                ? "Nothing is waiting on you"
                : <><span className="sr-only">{waiting} </span>{waiting === 1 ? "Item waiting on you" : "Items waiting on you"}</>}
          </p>
        </div>
        {failed ? (
          <button type="button" onClick={onRetry} className="app-action app-action-secondary app-action-sm">
            Try again
          </button>
        ) : (
          <span
            className={`font-display text-[44px] font-medium leading-none tracking-[-0.05em] tabular-nums ${
              calm ? "text-[#1f6f4a]" : loading ? "text-[#c9d3d1]" : "text-[#a75d16]"
            }`}
            aria-hidden="true"
          >
            {loading ? "–" : waiting}
          </span>
        )}
      </div>
      <ul className="flex-1 space-y-1 px-2 pb-3" role="list">
        {rows.map((r) => (
          <QueueRow key={r.title} {...r} />
        ))}
      </ul>
    </section>
  );
}

/* ---------- People: all-time directory in one divided strip ---------- */

function PeopleStrip({ items }) {
  return (
    <section aria-labelledby="people-heading" className="space-y-3">
      <h2 id="people-heading" className="font-display text-[17px] font-semibold text-ink">
        People on MediCare
      </h2>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[14px] border border-line bg-line shadow-[var(--card-shadow)] lg:grid-cols-5">
        {items.map((item, i) => (
          <div
            key={item.label}
            className={`min-w-0 bg-surface px-5 py-5 text-center ${
              items.length % 2 === 1 && i === items.length - 1 ? "col-span-2 lg:col-span-1" : ""
            }`}
          >
            <dt className="text-[13px] font-medium text-muted">{item.label}</dt>
            <dd className="mt-2 font-display text-[30px] font-medium leading-none tracking-[-0.04em] text-ink tabular-nums">
              <StatsCounter value={item.value} />
            </dd>
            {item.sub && <p className="mt-1.5 text-xs text-muted tabular-nums">{item.sub}</p>}
          </div>
        ))}
      </dl>
    </section>
  );
}

/* ---------- Page ---------- */

const AdminHome = () => {
  const axiosSecure = useAxiosSecure();
  const today = dhakaToday();

  const stats = useQuery({
    queryKey: ["adminStats"],
    queryFn: async () => (await axiosSecure.get("/admin/stats")).data,
  });
  const changes = useQuery({
    queryKey: ["adminDoctorChangeRequests"],
    queryFn: async () => (await axiosSecure.get("/admin/doctors/change-requests")).data,
  });
  const orders = useQuery({
    queryKey: ["adminLabOrders", "pending", "count"],
    queryFn: async () =>
      (await axiosSecure.get("/admin/lab-orders", { params: { status: "pending", limit: 1 } })).data,
  });

  const s = stats.data;
  const doctorsTotal = s?.doctors?.total ?? 0;
  const approvedDoctors = s?.doctors?.approved ?? 0;

  const queueRows = [
    {
      to: "/docList?tab=pending",
      Icon: HiOutlineUserPlus,
      title: "Doctor approvals",
      hint: "New applications to verify",
      count: s?.doctors?.pending ?? 0,
      loading: stats.isLoading,
      failed: stats.isError,
    },
    {
      to: "/docList?tab=changes",
      Icon: HiOutlineDocumentCheck,
      title: "Profile changes",
      hint: "Edits doctors want to publish",
      count: changes.data?.length ?? 0,
      loading: changes.isLoading,
      failed: changes.isError,
    },
    {
      to: "/reports",
      Icon: HiOutlineBeaker,
      title: "Lab orders to collect",
      hint: "Waiting for payment",
      count: orders.data?.counts?.pending ?? 0,
      loading: orders.isLoading,
      failed: orders.isError,
    },
    {
      to: "/reports?status=paid",
      Icon: HiOutlineDocumentArrowUp,
      title: "Reports to upload",
      hint: "Paid, waiting for the report",
      count: orders.data?.counts?.paid ?? 0,
      loading: orders.isLoading,
      failed: orders.isError,
    },
  ];

  const people = [
    { label: "Doctors", value: doctorsTotal },
    {
      label: "Approved doctors",
      value: approvedDoctors,
      sub: doctorsTotal > 0 ? `${Math.round((approvedDoctors / doctorsTotal) * 100)}% of doctors` : null,
    },
    { label: "Pending doctors", value: s?.doctors?.pending ?? 0, sub: "Waiting for review" },
    { label: "Patient accounts", value: s?.patients?.total ?? 0, sub: "Excluding doctors" },
    {
      label: "Staff & assistants",
      value: s?.staff?.total ?? 0,
      sub: s?.staff
        ? `${s.staff.lab ?? 0} lab staff, ${s.staff.assistants ?? 0} ${s.staff.assistants === 1 ? "assistant" : "assistants"}`
        : null,
    },
  ];

  const refreshing = stats.isFetching || changes.isFetching || orders.isFetching;
  const lastUpdate = Math.max(stats.dataUpdatedAt || 0, changes.dataUpdatedAt || 0, orders.dataUpdatedAt || 0);
  const updated = lastUpdate ? formatCheckedTime12(lastUpdate) : null;
  const refreshAll = () => {
    stats.refetch();
    changes.refetch();
    orders.refetch();
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-8">
        <PageHeader
          title="Overview"
          description="What the hospital is doing today, and what is waiting on you."
          action={
            <span className="flex items-center gap-2 text-[13px] text-muted tabular-nums">
              {updated && <span>Updated {updated}</span>}
              <button
                type="button"
                onClick={refreshAll}
                disabled={refreshing}
                aria-label="Refresh overview"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-muted transition-[color,transform] duration-150 hover:text-ink active:scale-[0.94] disabled:opacity-60"
              >
                <HiOutlineArrowPath
                  className={`h-4 w-4 ${refreshing ? "motion-safe:animate-spin" : ""}`}
                  aria-hidden="true"
                />
              </button>
            </span>
          }
        />

        <div className="grid gap-5 lg:grid-cols-12">
          {stats.isLoading ? (
            <div className="lg:col-span-8">
              <LoadingState label="Loading today's figures" />
            </div>
          ) : stats.isError ? (
            <div className="lg:col-span-8">
              <ErrorState
                title="Could not load today's figures"
                description={apiErrorMessage(stats.error, "Check your connection and try again.")}
                onRetry={stats.refetch}
              />
            </div>
          ) : (
            <TodayPanel day={{ date: today, ...s.today }} approvedDoctors={approvedDoctors} />
          )}
          <QueuePanel
            rows={queueRows}
            loading={stats.isLoading || changes.isLoading || orders.isLoading}
            failed={stats.isError || changes.isError || orders.isError}
            onRetry={refreshAll}
          />
        </div>

        {!stats.isLoading && !stats.isError && <PeopleStrip items={people} />}
      </div>
    </div>
  );
};

export default AdminHome;
