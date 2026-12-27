import { useRef, useState } from "react";
import useScrollToColumn from "./useScrollToColumn";
import { DAY_BOX_HEIGHT_PX, axisMax, axisTicks } from "./chartScale";
import DayBox from "./DayBox";

const PLOT_HEIGHT_PX = 220;

const SERIES = [
  { key: "completed", label: "Completed", color: "#147d78" },
  { key: "noShow", label: "No-show", color: "#a75d16" },
  { key: "cancelled", label: "Cancelled", color: "#d29a96" },
];

const longMonth = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const longDay = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const asDate = (iso) => new Date(iso.length === 7 ? `${iso}-01T00:00:00Z` : `${iso}T00:00:00Z`);

/**
 * Completed, no-show and cancelled visits for each day of the chosen month as
 * three lines, so the rises and dips read at a glance. Each line can be hidden
 * from its legend chip. In the current month the lines stop at today.
 */
export default function DailyTrend({ days, month, today }) {
  const [hidden, setHidden] = useState([]);
  const [hovered, setHovered] = useState(null);
  const [pinned, setPinned] = useState(null);

  const n = days.length;
  const points = days.map((d, i) => {
    const day = Number(d.date.slice(8, 10));
    return {
      ...d,
      i,
      id: d.date,
      title: longDay.format(asDate(d.date)),
      tick: day === 1 || day % 5 === 0 ? String(day) : "",
      future: d.date > today,
    };
  });
  const shown = points.filter((p) => !p.future);
  const visible = SERIES.filter((s) => !hidden.includes(s.key));
  const totals = Object.fromEntries(
    // Whole-month totals, so the chips agree with the monthly chart above (it counts later days too).
    SERIES.map((s) => [s.key, points.reduce((sum, p) => sum + (p[s.key] || 0), 0)]),
  );

  const peak = Math.max(0, ...shown.flatMap((p) => visible.map((s) => p[s.key] || 0)));
  const max = axisMax(peak);
  const ticks = axisTicks(max);
  const y = (v) => 100 - ((v || 0) / max) * 100;
  const x = (i) => i + 0.5;

  const todayIndex = points.findIndex((p) => p.id === today);
  const scrollRef = useRef(null);
  useScrollToColumn(scrollRef, todayIndex, 22, month);
  const pinnedPoint = shown.find((p) => p.id === pinned) ?? null;
  const focus = (hovered != null ? points[hovered] : null) ?? pinnedPoint;

  const toggle = (key) =>
    setHidden((h) =>
      h.includes(key) ? h.filter((k) => k !== key) : visible.length > 1 ? [...h, key] : h,
    );

  return (
    <section aria-labelledby="daily-trend-heading" className="app-surface p-5 sm:p-6">
      <h2 id="daily-trend-heading" className="app-section-title">
        Ups and downs by day
      </h2>
      <p className="mt-0.5 text-sm text-muted">
        Completed, no-show and cancelled visits, each day of {longMonth.format(asDate(month))}
      </p>

      {/* legend chips: each one shows or hides its line; the numbers follow the day under the pointer */}
      <div className="mt-5 flex min-h-[2rem] flex-wrap items-center gap-x-3 gap-y-2">
        <p className="min-w-[8.5rem] text-sm font-semibold text-ink">
          {focus ? focus.title : longMonth.format(asDate(month))}
        </p>
        {SERIES.map((s) => {
          const on = !hidden.includes(s.key);
          const value = focus ? focus[s.key] || 0 : totals[s.key];
          return (
            <button
              key={s.key}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(s.key)}
              className={`trend-chip inline-flex items-center gap-2 rounded-[10px] border px-2.5 py-1 text-sm transition-colors duration-150 ${
                on ? "border-line bg-white text-muted" : "border-dashed border-line bg-transparent text-muted/60"
              }`}
            >
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: on ? s.color : "transparent", boxShadow: `inset 0 0 0 1.5px ${s.color}` }}
              />
              {s.label}
              <span className={`min-w-[1.5ch] text-right font-semibold tabular-nums ${on ? "text-ink" : ""}`}>
                {value}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex gap-3">
        <div
          aria-hidden="true"
          className="relative w-8 shrink-0 text-right text-[11px] text-muted tabular-nums"
          style={{ height: PLOT_HEIGHT_PX }}
        >
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2 leading-none" style={{ top: `${y(t)}%` }}>
              {t}
            </span>
          ))}
        </div>

        <div ref={scrollRef} className="min-w-0 flex-1 overflow-x-auto">
          <div style={{ minWidth: n * 22 }}>
            <div className="relative" style={{ height: PLOT_HEIGHT_PX }}>
              {ticks.map((t) => (
                <div
                  key={t}
                  aria-hidden="true"
                  className={`absolute inset-x-0 border-t ${
                    t === 0 ? "border-[var(--line-strong)]" : "border-dashed border-line"
                  }`}
                  style={{ top: `${y(t)}%` }}
                />
              ))}

              {peak === 0 && (
                <p className="absolute inset-x-0 top-1/3 text-center text-sm text-muted">No visits this month yet.</p>
              )}

              {/* a hairline down the day under the pointer or chosen */}
              {focus && !focus.future && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 border-l border-[rgb(16_42_46/0.18)]"
                  style={{ left: `${(x(focus.i) / n) * 100}%` }}
                />
              )}

              <svg
                key={month}
                aria-hidden="true"
                className="trend-svg absolute inset-0 h-full w-full overflow-visible"
                viewBox={`0 0 ${Math.max(n, 1)} 100`}
                preserveAspectRatio="none"
              >
                {shown.length > 1 &&
                  visible.map((s) => (
                    <polyline
                      key={s.key}
                      points={shown.map((p) => `${x(p.i)},${y(p[s.key])}`).join(" ")}
                      fill="none"
                      stroke={s.color}
                      strokeWidth={s.key === "noShow" ? 2.5 : 2}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
              </svg>

              {/* dots on the focused day, one per line */}
              {focus &&
                !focus.future &&
                visible.map((s) => (
                  <span
                    key={s.key}
                    aria-hidden="true"
                    className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-white"
                    style={{
                      left: `${(x(focus.i) / n) * 100}%`,
                      top: `${y(focus[s.key])}%`,
                      borderColor: s.color,
                    }}
                  />
                ))}

              {/* the days themselves: point at one to read it, click to keep its box open */}
              <div className="absolute inset-0 flex" onPointerLeave={() => setHovered(null)}>
                {points.map((p) => {
                  if (p.future) return <span key={p.id} className="flex-1" />;
                  const isPinned = pinned === p.id;
                  const highest = Math.max(...visible.map((s) => p[s.key] || 0));
                  const boxTop = Math.max(
                    0,
                    Math.min(
                      PLOT_HEIGHT_PX * (1 - highest / max) - 12,
                      PLOT_HEIGHT_PX - DAY_BOX_HEIGHT_PX,
                    ),
                  );
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-label={`${p.title}: ${p.completed || 0} completed, ${p.noShow || 0} no-show, ${p.cancelled || 0} cancelled`}
                      aria-pressed={isPinned}
                      className={`trend-col relative flex-1 rounded-[8px] transition-colors duration-150 ${
                        isPinned ? "bg-[rgb(20_125_120/0.08)]" : ""
                      }`}
                      onPointerEnter={(e) => {
                        if (e.pointerType === "mouse") setHovered(p.i);
                      }}
                      onFocus={() => setHovered(p.i)}
                      onBlur={() => setHovered(null)}
                      onClick={() => setPinned(isPinned ? null : p.id)}
                    >
                      {isPinned && (
                        <DayBox
                          title={p.title}
                          rows={SERIES.map((s) => ({ ...s, value: p[s.key] || 0 }))}
                          top={boxTop}
                          onLeft={p.i > n - 6}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div aria-hidden="true" className="mt-2.5 flex">
              {points.map((p) => (
                <span
                  key={p.id}
                  className={`flex-1 text-center text-xs tabular-nums ${
                    p.i === todayIndex ? "font-semibold text-ink" : "text-muted"
                  }`}
                >
                  {p.i === todayIndex ? "Today" : p.tick}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <p className="mt-4 text-xs text-muted">
        Click a day to see its numbers beside it. Click a name above to hide or show its line.
      </p>

      <style>{`
        @media (hover: hover) and (pointer: fine) {
          .trend-col:hover { background: rgb(20 125 120 / 0.05); }
          .trend-chip:hover { border-color: var(--line-strong); }
        }
        .trend-col:focus-visible, .trend-chip:focus-visible { outline: 2px solid #147d78; outline-offset: 2px; }
        /* the lines draw in from the first day to the last, once per month shown */
        .trend-svg { animation: trend-draw 560ms cubic-bezier(0.23, 1, 0.32, 1) both; }
        @keyframes trend-draw {
          from { clip-path: inset(-6px 100% -6px -6px); }
          to { clip-path: inset(-6px -6px -6px -6px); }
        }
        @media (prefers-reduced-motion: reduce) {
          .trend-svg { animation: none; }
        }
      `}</style>
    </section>
  );
}
