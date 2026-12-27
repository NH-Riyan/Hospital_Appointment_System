import { useId, useState } from "react";
import { useSearchParams } from "react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { HiArrowDownRight, HiArrowUpRight } from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { ErrorState, LoadingState, PageHeader } from "../../component/UI";
import TrendLines from "../../component/Analytics/TrendLines";
import { SERIES, fmt, longLabel, pct } from "../../component/Analytics/chartUtils";

const RANGES = [
  ["7d", "7 days", "previous 7 days"],
  ["30d", "30 days", "previous 30 days"],
  ["90d", "90 days", "previous 90 days"],
  ["6m", "6 months", "previous 6 months"],
  ["12m", "12 months", "previous 12 months"],
];

const DEFAULT_RANGE = "6m";

// Outcomes only: bookings not seen yet are left out of the graphs.
const APPT_SERIES = [
  { key: "completed", label: "Completed", color: SERIES.completed },
  { key: "cancelled", label: "Cancelled", color: SERIES.cancelled },
  { key: "noShow", label: "No-show", color: SERIES.open },
];
const LAB_SERIES = [
  { key: "completed", label: "Report uploaded", color: SERIES.completed },
  { key: "cancelled", label: "Cancelled", color: SERIES.cancelled },
];

const rate = (part, whole) => (whole ? (part / whole) * 100 : null);

/* ---------- Pieces ---------- */

function RangePicker({ value, onChange }) {
  return (
    <div role="radiogroup" aria-label="Time range" className="inline-flex flex-wrap gap-1 rounded-xl border border-line bg-white p-1">
      {RANGES.map(([key, label]) => {
        const on = key === value;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(key)}
            className={`min-h-[36px] rounded-lg px-3.5 text-sm font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97] ${
              on ? "bg-brand text-white shadow-sm" : "text-muted hover:bg-canvas hover:text-ink"
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

// Signed change vs the previous period; colour = direction × whether up is good.
function Delta({ now, before, upIsGood, period }) {
  if (!before) {
    return <p className="mt-2 text-xs text-muted">{now ? `None in the ${period}` : `No change from the ${period}`}</p>;
  }
  const change = ((now - before) / before) * 100;
  const flat = Math.abs(change) < 0.5;
  const good = flat ? null : change > 0 === upIsGood;
  const Icon = change > 0 ? HiArrowUpRight : HiArrowDownRight;
  return (
    <p className="mt-2 flex items-center gap-1 text-xs text-muted">
      {!flat && (
        <span
          className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold ${
            good ? "bg-[#e6f4ec] text-[#1f6f4a]" : "bg-danger-soft text-danger"
          }`}
        >
          <Icon className="h-3 w-3" aria-hidden="true" />
          {Math.abs(Math.round(change))}%
        </span>
      )}
      <span>{flat ? "Same as the" : "vs the"} {period}</span>
    </p>
  );
}

function StatTile({ label, value, sub, delta }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4 sm:p-5 min-w-0">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="font-display text-[2rem] font-semibold leading-none text-ink">{value}</span>
        {sub && <span className="text-sm text-muted">{sub}</span>}
      </p>
      {delta}
    </div>
  );
}

// Closely related choices that change one view: a segmented control.
function Segmented({ label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} className={`${options.length === 4 ? "grid grid-cols-2 sm:inline-flex" : "inline-flex flex-wrap"} max-w-full rounded-lg bg-canvas p-0.5 ring-1 ring-line`}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.key)}
            className={`flex min-h-[32px] items-center justify-center gap-1.5 rounded-md px-2.5 sm:px-3 text-[13px] whitespace-nowrap font-medium transition-[background-color,color,box-shadow] duration-150 ${
              on ? "bg-white text-ink shadow-[0_1px_2px_rgb(16_42_46/0.12)]" : "text-muted hover:text-ink"
            }`}
          >
            {o.color && <span className="h-2 w-2 rounded-full" style={{ background: o.color }} aria-hidden="true" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const round1 = (n) => Math.round(n * 10) / 10;

/** One trend chart with its own series filter. */
function TrendCard({ title, series, buckets, perWord, fetching }) {
  const [pick, setPick] = useState("all");
  const headingId = useId();

  const shown = pick === "all" ? series : series.filter((s) => s.key === pick);
  const single = shown.length === 1 ? shown[0] : null;
  const avg = single && buckets.length ? buckets.reduce((t, b) => t + (b.values[single.key] || 0), 0) / buckets.length : 0;

  return (
    <section aria-labelledby={headingId} className="rounded-2xl border border-line bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={headingId} className="app-section-title">
          {title}
        </h2>
        <Segmented
          label={`${title}: series to show`}
          options={[{ key: "all", label: "All" }, ...series]}
          value={pick}
          onChange={setPick}
        />
      </div>

      <div className={`mt-5 transition-opacity duration-200 ${fetching ? "opacity-50" : ""}`}>
        <TrendLines
          ariaLabel={`${title}: ${shown.map((s) => s.label).join(", ")} per ${perWord}`}
          series={shown}
          buckets={buckets}
          reference={single ? { value: avg, label: `Avg ${round1(avg)}` } : null}
        />
      </div>
    </section>
  );
}

/* ---------- Page ---------- */

const Analytics = () => {
  const axiosSecure = useAxiosSecure();
  const [params, setParams] = useSearchParams();
  const range = RANGES.some(([k]) => k === params.get("range")) ? params.get("range") : DEFAULT_RANGE;
  const period = RANGES.find(([k]) => k === range)[2];

  const { data, isLoading, isError, error, refetch, isFetching, isPlaceholderData } = useQuery({
    queryKey: ["adminAnalytics", range],
    queryFn: async () => (await axiosSecure.get("/admin/analytics", { params: { range } })).data,
    placeholderData: keepPreviousData,
  });

  const setRange = (key) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (key === DEFAULT_RANGE) next.delete("range");
        else next.set("range", key);
        return next;
      },
      { replace: true },
    );

  const perWord = data?.range.granularity === "month" ? "month" : "day";
  const buckets = data?.buckets ?? [];
  const t = data?.totals;
  const p = data?.previous;

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Analytics"
          description="Appointments, lab orders and cancellations over time."
        />

        {/* Filters: one row, above everything they scope */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <RangePicker value={range} onChange={setRange} />
          {data && (
            <p className="text-sm text-muted">
              {longLabel(data.range.from)} – {longLabel(data.range.to)}
            </p>
          )}
        </div>

        {isLoading ? (
          <LoadingState label="Loading analytics" />
        ) : isError ? (
          <ErrorState title="Could not load analytics" description={error?.message} onRetry={refetch} />
        ) : (
          <>
            <div
              className={`grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4 transition-opacity duration-200 ${
                isPlaceholderData ? "opacity-50" : ""
              }`}
            >
              <StatTile
                label="Appointments"
                value={fmt(t.appointments.total)}
                sub={`${fmt(t.appointments.completed)} completed`}
                delta={<Delta now={t.appointments.total} before={p.appointments.total} upIsGood period={period} />}
              />
              <StatTile
                label="Cancelled appointments"
                value={fmt(t.appointments.cancelled)}
                sub={t.appointments.total ? `${pct(rate(t.appointments.cancelled, t.appointments.total))} of all` : null}
                delta={<Delta now={t.appointments.cancelled} before={p.appointments.cancelled} upIsGood={false} period={period} />}
              />
              <StatTile
                label="Lab orders"
                value={fmt(t.lab.total)}
                sub={`${fmt(t.lab.completed)} with report`}
                delta={<Delta now={t.lab.total} before={p.lab.total} upIsGood period={period} />}
              />
              <StatTile
                label="Cancelled lab orders"
                value={fmt(t.lab.cancelled)}
                sub={t.lab.total ? `${pct(rate(t.lab.cancelled, t.lab.total))} of all` : null}
                delta={<Delta now={t.lab.cancelled} before={p.lab.cancelled} upIsGood={false} period={period} />}
              />
            </div>

            <TrendCard
              title="Appointments"
              series={APPT_SERIES}
              buckets={buckets.map((b) => ({ key: b.key, values: b.appointments }))}
              perWord={perWord}
              fetching={isFetching && isPlaceholderData}
            />
            <TrendCard
              title="Lab orders"
              series={LAB_SERIES}
              buckets={buckets.map((b) => ({ key: b.key, values: b.lab }))}
              perWord={perWord}
              fetching={isFetching && isPlaceholderData}
            />
          </>
        )}
      </div>
    </div>
  );
};

export default Analytics;
