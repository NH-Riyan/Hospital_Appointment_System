import { Link, useSearchParams } from "react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import {
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import {
  apiErrorMessage,
  dhakaToday,
  formatTaka,
} from "../../utils/dhakaDate";
import { formatLongDate } from "../../utils/appointmentDisplay";
import VisitsChart from "./VisitsChart";
import DailyTrend from "./DailyTrend";

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

const monthFormatter = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function formatMonthLabel(monthStr) {
  return monthFormatter.format(new Date(`${monthStr}-01T00:00:00Z`));
}

function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function plural(count, singular, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

const Practice = () => {
  const axiosSecure = useAxiosSecure();
  const [searchParams, setSearchParams] = useSearchParams();

  const currentMonth = dhakaToday().slice(0, 7);
  const rawMonth = searchParams.get("month");
  const month =
    rawMonth && MONTH_PATTERN.test(rawMonth) && rawMonth <= currentMonth
      ? rawMonth
      : currentMonth;
  const isCurrentMonth = month === currentMonth;
  const monthLabel = formatMonthLabel(month);

  const selectMonth = (nextMonth) => {
    const clamped = nextMonth > currentMonth ? currentMonth : nextMonth;
    const nextParams = new URLSearchParams(searchParams);
    if (clamped === currentMonth) {
      nextParams.delete("month");
    } else {
      nextParams.set("month", clamped);
    }
    setSearchParams(nextParams);
  };

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["doctorStats", month],
    queryFn: async () => {
      const params = isCurrentMonth ? {} : { month };
      return (await axiosSecure.get("/doctor/me/stats", { params })).data;
    },
    // Keep the last month on screen while the next loads, so the chart keeps
    // its Months/Days choice instead of remounting.
    placeholderData: keepPreviousData,
  });

  const visits = data?.visits ?? {
    completed: 0,
    noShow: 0,
    cancelled: 0,
    upcoming: 0,
    notMarked: 0,
  };
  const fees = data?.fees ?? {
    total: 0,
    consultation: { count: 0, amount: 0 },
    reportReview: { count: 0, amount: 0 },
  };
  const patients = data?.patients ?? { seen: 0, new: 0, returning: 0 };
  const rating = data?.rating ?? { average: null, count: 0, newThisMonth: 0 };
  const days = data?.days ?? [];
  const ahead = data?.ahead ?? [];

  const closedVisits = visits.completed + visits.noShow;
  const monthSwitcher = (
    <div
      className="flex items-center justify-between gap-2 sm:justify-end"
      role="group"
      aria-label="Select month"
    >
      <button
        type="button"
        className="app-action app-action-secondary app-action-sm whitespace-nowrap"
        onClick={() => selectMonth(shiftMonth(month, -1))}
      >
        <span className="sm:hidden">Previous</span>
        <span className="hidden sm:inline">Previous month</span>
      </button>
      <span
        className="min-w-0 sm:min-w-[10rem] text-center whitespace-nowrap text-sm font-semibold text-ink tabular-nums px-1"
        aria-live="polite"
      >
        {monthLabel}
      </span>
      <button
        type="button"
        className="app-action app-action-secondary app-action-sm whitespace-nowrap"
        disabled={isCurrentMonth}
        onClick={() => selectMonth(shiftMonth(month, 1))}
      >
        <span className="sm:hidden">Next</span>
        <span className="hidden sm:inline">Next month</span>
      </button>
    </div>
  );

  return (
    <div className="app-content">
      <PageHeader
        title="Stats"
        description="Your visits, fees and patients by month."
        action={monthSwitcher}
      />

      {isLoading ? (
        <LoadingState label="Loading your stats" />
      ) : isError ? (
        <ErrorState
          title="We couldn't load your stats"
          description={apiErrorMessage(error, "Check your connection and try again.")}
          onRetry={() => refetch()}
        />
      ) : (
        <div className="space-y-6">
          {visits.notMarked > 0 && (
            <div className="app-notice app-notice-warning flex flex-wrap items-center justify-between gap-3">
              <span>
                {plural(visits.notMarked, "visit")} this month{" "}
                {visits.notMarked === 1 ? "was" : "were"} never marked as completed or no-show.
              </span>
              <Link
                to="/appointments"
                className="app-link whitespace-nowrap"
              >
                Review in appointments
              </Link>
            </div>
          )}

          <section
            aria-label="Monthly summary"
            className="grid grid-cols-2 lg:grid-cols-4 gap-4"
          >
            <div className="app-surface p-5 min-w-0 flex flex-col gap-1.5">
              <p className="text-[13px] font-medium text-muted">Patients seen</p>
              <p className="font-display text-3xl font-bold text-ink tabular-nums tracking-tight leading-tight">
                {patients.seen}
              </p>
              <p className="app-help tabular-nums">
                {patients.new} new, {patients.returning} returning
              </p>
            </div>

            <div className="app-surface p-5 min-w-0 flex flex-col gap-1.5">
              <p className="text-[13px] font-medium text-muted">
                Fees from completed visits
              </p>
              <p className="font-display text-3xl font-bold text-ink tabular-nums tracking-tight leading-tight">
                {formatTaka(fees.total ?? 0)}
              </p>
              <p className="app-help tabular-nums">
                {plural(fees.consultation?.count ?? 0, "consultation")},{" "}
                {plural(fees.reportReview?.count ?? 0, "report review")}
              </p>
            </div>

            <div className="app-surface p-5 min-w-0 flex flex-col gap-1.5">
              <p className="text-[13px] font-medium text-muted">No-show rate</p>
              <p
                className={`font-display font-bold text-ink tabular-nums tracking-tight leading-tight ${
                  data?.noShowRate == null ? "text-2xl sm:text-3xl" : "text-3xl"
                }`}
              >
                {data?.noShowRate == null ? "No data" : `${data.noShowRate}%`}
              </p>
              <p className="app-help tabular-nums">
                {visits.noShow} of {plural(closedVisits, "closed visit")}
              </p>
            </div>

            <div className="app-surface p-5 min-w-0 flex flex-col gap-1.5">
              <p className="text-[13px] font-medium text-muted">Rating</p>
              <p
                className={`font-display font-bold text-ink tabular-nums tracking-tight leading-tight ${
                  rating.average == null ? "text-xl sm:text-2xl" : "text-3xl"
                }`}
              >
                {rating.average == null
                  ? "No reviews yet"
                  : `${Number(rating.average).toFixed(1)} / 5`}
              </p>
              <p className="app-help tabular-nums">
                {plural(rating.count, "review")}, {rating.newThisMonth} new this month
              </p>
            </div>
          </section>

          <VisitsChart
            trend={data?.trend ?? []}
            days={days}
            month={month}
            today={dhakaToday()}
            onSelectMonth={selectMonth}
          />

          <DailyTrend days={days} month={month} today={dhakaToday()} />

          <div className={`grid gap-6 ${isCurrentMonth ? "lg:grid-cols-2" : ""}`}>
            <section className="app-surface p-5" aria-labelledby="other-numbers-heading">
              <h2 id="other-numbers-heading" className="app-section-title mb-4">
                Other numbers
              </h2>
              <dl className="divide-y divide-line">
                <div className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                  <dt className="text-sm text-muted">Prescriptions written</dt>
                  <dd className="text-base font-semibold text-ink tabular-nums">
                    {data?.prescriptionsWritten ?? 0}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                  <dt className="text-sm text-muted">Cancelled visits</dt>
                  <dd className="text-base font-semibold text-ink tabular-nums">
                    {visits.cancelled}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                  <dt className="text-sm text-muted">Visits still to come</dt>
                  <dd className="text-base font-semibold text-ink tabular-nums">
                    {visits.upcoming}
                  </dd>
                </div>
              </dl>
            </section>

            {isCurrentMonth && (
              <section className="app-surface p-5" aria-labelledby="bookings-ahead-heading">
                <h2 id="bookings-ahead-heading" className="app-section-title mb-4">
                  Bookings ahead
                </h2>
                {ahead.length === 0 ? (
                  <p className="app-help">No upcoming days in the booking window.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {ahead.map((day) => {
                      const booked = day.booked || 0;
                      const capacity = day.capacity || 0;
                      const pct =
                        capacity > 0 ? Math.min(100, (booked / capacity) * 100) : 0;
                      const dateLabel = formatLongDate(day.date);

                      return (
                        <li
                          key={day.date}
                          className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                        >
                          <span className="text-sm text-ink min-w-0">
                            {dateLabel}
                          </span>
                          {day.onLeave ? (
                            <StatusBadge tone="warning">Day off</StatusBadge>
                          ) : day.working === false ? (
                            <span className="text-sm text-muted whitespace-nowrap">
                              Off day
                            </span>
                          ) : (
                            <div className="flex items-center gap-3 w-full sm:w-44 shrink-0">
                              <span className="text-sm font-medium text-ink tabular-nums whitespace-nowrap min-w-[3.25rem] text-left sm:text-right">
                                {booked} / {capacity}
                              </span>
                              <div
                                className="h-2 flex-1 rounded-full overflow-hidden"
                                style={{ backgroundColor: "var(--line)" }}
                                role="progressbar"
                                aria-valuenow={booked}
                                aria-valuemin={0}
                                aria-valuemax={capacity}
                                aria-label={`Bookings for ${dateLabel}: ${booked} of ${capacity}`}
                              >
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{
                                    width: `${pct}%`,
                                    backgroundColor:
                                      capacity > 0 && booked >= capacity
                                        ? "var(--amber)"
                                        : "var(--teal)",
                                  }}
                                />
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Practice;
