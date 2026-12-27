import { useRef, useState } from "react";
import useScrollToColumn from "./useScrollToColumn";
import { DAY_BOX_HEIGHT_PX, axisMax, axisTicks } from "./chartScale";
import DayBox from "./DayBox";

const PLOT_HEIGHT_PX = 280;
// Room above the plot for the numbers over a chosen column's bars.
const LABEL_ROOM_PX = 22;

const SERIES = [
  { key: "completed", label: "Completed", color: "#147d78" },
  { key: "noShow", label: "No-show", color: "#a75d16" },
  { key: "cancelled", label: "Cancelled", color: "#d29a96" },
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const longMonth = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const longDay = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const asDate = (iso) => new Date(iso.length === 7 ? `${iso}-01T00:00:00Z` : `${iso}T00:00:00Z`);

function ScaleToggle({ scale, onChange }) {
  return (
    <div className="app-tabs" role="tablist" aria-label="Show visits by">
      {[
        ["months", "Months"],
        ["days", "Days"],
      ].map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={scale === id}
          className="app-tab"
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * Completed, no-show and cancelled visits as grouped bars, either for the six
 * months up to the chosen month or for each day of the chosen month. The
 * numbers of the column under the pointer show above the plot, so nothing
 * covers a bar. Clicking a column writes each bar's number on top of it.
 */
export default function VisitsChart({ trend, days, month, today, onSelectMonth }) {
  const [scale, setScale] = useState("months");
  const [hovered, setHovered] = useState(null);
  const [pinned, setPinned] = useState(null);

  const isMonths = scale === "months";
  const columns = isMonths
    ? trend.map((t) => ({
        id: t.month,
        tick: MONTHS[Number(t.month.slice(5, 7)) - 1],
        title: longMonth.format(asDate(t.month)),
        ...t,
      }))
    : days.map((d) => {
        const n = Number(d.date.slice(8, 10));
        return {
          id: d.date,
          tick: n === 1 || n % 5 === 0 ? String(n) : "",
          title: longDay.format(asDate(d.date)),
          ...d,
        };
      });

  // Bars stand side by side, so the tallest single bar sets the scale.
  const peak = Math.max(0, ...columns.flatMap((c) => SERIES.map((s) => c[s.key] || 0)));
  const max = axisMax(peak);
  const ticks = axisTicks(max);
  const pct = (v) => ((v || 0) / max) * 100;

  const markedIndex = isMonths
    ? columns.findIndex((c) => c.id === month)
    : columns.findIndex((c) => c.id === today);
  const scrollRef = useRef(null);
  useScrollToColumn(scrollRef, isMonths ? -1 : markedIndex, 36, `${scale}-${month}`);
  // Pinned by date or month, so it lets go by itself when the page moves to another month.
  const pinnedIndex = columns.findIndex((c) => c.id === pinned);
  const pinnedColumn = pinnedIndex >= 0 ? columns[pinnedIndex] : null;
  const focus = columns[hovered ?? (pinnedColumn ? pinnedIndex : markedIndex)] ?? null;
  const totals = Object.fromEntries(
    SERIES.map((s) => [s.key, columns.reduce((sum, c) => sum + (c[s.key] || 0), 0)]),
  );
  const readout = focus ?? { title: isMonths ? "Six months" : longMonth.format(asDate(month)), ...totals };

  const changeScale = (next) => {
    setHovered(null);
    setPinned(null);
    setScale(next);
  };

  return (
    <section aria-labelledby="visits-chart-heading" className="app-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="visits-chart-heading" className="app-section-title">
            Visits overview
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            {isMonths
              ? `Six months up to ${longMonth.format(asDate(month))}`
              : `Each day of ${longMonth.format(asDate(month))}`}
          </p>
        </div>
        <ScaleToggle scale={scale} onChange={changeScale} />
      </div>

      {/* readout: the column under the pointer, else this month or today */}
      <div className="mt-5 flex min-h-[1.5rem] flex-wrap items-center gap-x-6 gap-y-2">
        <p className="min-w-[8.5rem] text-sm font-semibold text-ink">{readout.title}</p>
        {SERIES.map((s) => (
          <p key={s.key} className="inline-flex items-center gap-2 text-sm text-muted">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
            {s.label}
            <span className="font-semibold text-ink tabular-nums">{readout[s.key] || 0}</span>
          </p>
        ))}
        {isMonths && pinnedColumn && pinnedColumn.id !== month && (
          <button
            type="button"
            className="app-action app-action-secondary app-action-sm ml-auto"
            onClick={() => onSelectMonth(pinnedColumn.id)}
          >
            Open {pinnedColumn.title}
          </button>
        )}
      </div>

      <div className="mt-4 flex gap-3">
        <div
          aria-hidden="true"
          className="relative w-8 shrink-0 text-right text-[11px] text-muted tabular-nums"
          style={{ height: PLOT_HEIGHT_PX, marginTop: LABEL_ROOM_PX }}
        >
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute right-0 -translate-y-1/2 leading-none"
              style={{ top: `${100 - pct(t)}%` }}
            >
              {Number.isInteger(t) ? t : t.toFixed(1)}
            </span>
          ))}
        </div>

        <div ref={scrollRef} className="min-w-0 flex-1 overflow-x-auto">
          <div style={{ minWidth: isMonths ? 0 : columns.length * 36, paddingTop: LABEL_ROOM_PX }}>
            <div className="relative" style={{ height: PLOT_HEIGHT_PX }}>
              {ticks.map((t) => (
                <div
                  key={t}
                  aria-hidden="true"
                  className={`absolute inset-x-0 border-t ${
                    t === 0 ? "border-[var(--line-strong)]" : "border-dashed border-line"
                  }`}
                  style={{ top: `${100 - pct(t)}%` }}
                />
              ))}

              {peak === 0 && (
                <p className="absolute inset-x-0 top-1/3 text-center text-sm text-muted">
                  {isMonths ? "No visits in these six months yet." : "No visits this month yet."}
                </p>
              )}

              <div
                key={scale}
                className="absolute inset-0 flex"
                onPointerLeave={() => setHovered(null)}
              >
                {columns.map((c, i) => {
                  const isMarked = i === markedIndex;
                  const isFocus = c === focus;
                  const isPinned = i === pinnedIndex;
                  const label = `${c.title}: ${c.completed || 0} completed, ${c.noShow || 0} no-show, ${c.cancelled || 0} cancelled`;
                  const common = {
                    "aria-label": label,
                    className: `visits-col relative flex flex-1 items-end justify-center rounded-[8px] transition-colors duration-150 ${
                      isMonths ? "gap-1.5 sm:gap-2" : "gap-[2px]"
                    } ${isPinned ? "bg-[rgb(20_125_120/0.1)]" : isFocus ? "bg-[rgb(20_125_120/0.06)]" : ""}`,
                    onPointerEnter: (e) => {
                      if (e.pointerType === "mouse") setHovered(i);
                    },
                    onFocus: () => setHovered(i),
                    onBlur: () => setHovered(null),
                  };
                  const grouped = SERIES.map((s) => (
                    <span
                      key={s.key}
                      aria-hidden="true"
                      className={`relative flex h-full items-end justify-center ${
                        isMonths ? "w-[24%] max-w-[40px]" : "w-[28%] max-w-[12px]"
                      }`}
                    >
                      <span
                        className={`visits-bar w-full ${isMonths ? "rounded-t-[7px]" : "rounded-t-[4px]"}`}
                        style={{
                          height: c[s.key] > 0 ? `${pct(c[s.key])}%` : 0,
                          minHeight: c[s.key] > 0 ? 3 : 0,
                          background: s.color,
                          animationDelay: `${Math.round((i / Math.max(columns.length - 1, 1)) * 180)}ms`,
                        }}
                      />
                      {isPinned && isMonths && (
                        <span
                          className={`visits-value absolute left-1/2 -translate-x-1/2 font-semibold leading-none tabular-nums text-ink ${
                            isMonths ? "text-[13px]" : "text-[11px]"
                          }`}
                          style={{ bottom: `calc(${pct(c[s.key])}% + 5px)` }}
                        >
                          {c[s.key] || 0}
                        </span>
                      )}
                    </span>
                  ));
                  // Days: the chosen day's numbers sit in a frosted box beside its bars, level
                  // with the tallest bar, on the left for the last few days so it stays inside.
                  const tallest = Math.max(...SERIES.map((s) => c[s.key] || 0));
                  const boxTop = Math.max(
                    0,
                    Math.min(PLOT_HEIGHT_PX * (1 - tallest / max) - 12, PLOT_HEIGHT_PX - DAY_BOX_HEIGHT_PX),
                  );
                  const onLeft = i > columns.length - 5;
                  const box = !isMonths && isPinned && (
                    <DayBox
                      title={c.title}
                      rows={SERIES.map((s) => ({ ...s, value: c[s.key] || 0 }))}
                      top={boxTop}
                      onLeft={onLeft}
                    />
                  );
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={isPinned}
                      aria-current={isMarked ? "true" : undefined}
                      onClick={() => setPinned(isPinned ? null : c.id)}
                      {...common}
                    >
                      {grouped}
                      {box}
                    </button>
                  );
                })}
              </div>
            </div>

            <div aria-hidden="true" className="mt-2.5 flex">
              {columns.map((c, i) => (
                <span
                  key={c.id}
                  className={`flex-1 text-center text-xs tabular-nums ${
                    i === markedIndex ? "font-semibold text-ink" : "text-muted"
                  }`}
                >
                  {i === markedIndex && !isMonths ? "Today" : c.tick}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <p className="mt-4 text-xs text-muted">
        {isMonths
          ? "Click a month to write its numbers on the bars. Click it again to hide them."
          : "Click a day to see its numbers beside the bars. Click it again to hide them."}
      </p>

      <style>{`
        @media (hover: hover) and (pointer: fine) {
          .visits-col:hover { background: rgb(20 125 120 / 0.06); }
        }
        .visits-col:focus-visible { outline: 2px solid #147d78; outline-offset: 2px; }
        .visits-bar {
          transform-origin: bottom;
          animation: visits-grow 260ms cubic-bezier(0.23, 1, 0.32, 1) both;
        }
        .visits-value { animation: visits-fade 160ms ease-out both; }
        @keyframes visits-fade {
          from { opacity: 0; transform: translate(-50%, 3px); }
          to { opacity: 1; transform: translate(-50%, 0); }
        }
        @keyframes visits-grow {
          from { transform: scaleY(0); }
          to { transform: scaleY(1); }
        }
        @media (prefers-reduced-motion: reduce) {
          .visits-bar, .visits-value { animation: none; }
        }
      `}</style>
    </section>
  );
}
