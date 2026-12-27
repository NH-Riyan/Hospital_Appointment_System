import { useEffect, useId, useState } from "react";
import { GRID, fmt, localX, longLabel, niceTicks, shortLabel, useWidth } from "./chartUtils";

// Y ticks sit on the right, as in Health and Stocks, so the plot starts at the card edge.
const M = { top: 16, right: 40, bottom: 28, left: 4 };

// Monotone cubic through the points (Fritsch–Carlson): smooth, but never
// overshoots, so a curve never dips below zero or invents a peak.
function smoothPath(pts) {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const dx = [];
  const slope = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    slope.push((pts[i + 1][1] - pts[i][1]) / dx[i]);
  }
  const t = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    t.push(
      slope[i - 1] * slope[i] <= 0
        ? 0
        : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / slope[i - 1] + (dx[i] + 2 * dx[i - 1]) / slope[i]),
    );
  }
  t.push(slope[n - 2]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${pts[i][0] + h},${pts[i][1] + h * t[i]} ${pts[i + 1][0] - h},${pts[i + 1][1] - h * t[i + 1]} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
}

/**
 * Counts over time as smooth lines. Hovering previews a date; clicking pins it.
 * The chosen date's values show in a small translucent box at the top of the
 * plot, beside the crosshair on whichever side has room.
 * series: [{ key, label, color }]; buckets: [{ key, values }]
 * reference: optional { value, label } drawn as a dashed line (e.g. the average).
 */
export default function TrendLines({ buckets, series, ariaLabel, reference, height = 260 }) {
  const [ref, width] = useWidth();
  const clipId = useId().replace(/:/g, "");
  const gradId = `${clipId}g`;

  // Replay the left-to-right reveal whenever the shown series change.
  const seriesKey = series.map((s) => s.key).join(",");
  const [revealKey, setRevealKey] = useState(0);
  useEffect(() => setRevealKey((k) => k + 1), [seriesKey]);

  const n = buckets.length;
  const single = series.length === 1;
  const max = Math.max(0, ...buckets.flatMap((b) => series.map((s) => b.values[s.key] || 0)));
  const ticks = niceTicks(max, 3);
  const top = ticks[ticks.length - 1];
  const plotW = Math.max(0, width - M.left - M.right);
  const plotH = height - M.top - M.bottom;
  const step = n > 1 ? plotW / (n - 1) : 0;
  const x = (i) => M.left + (n > 1 ? i * step : plotW / 2);
  const y = (v) => M.top + plotH - (v / top) * plotH;
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(plotW / 60))));
  const showDots = n <= 12;

  const [hover, setHover] = useState(null);
  const [pinned, setPinned] = useState(null);
  // A pin from a longer range must not point past the new data.
  const pin = pinned != null && pinned < n ? pinned : null;
  const active = hover ?? pin;
  const indexAt = (e) => Math.min(n - 1, Math.max(0, Math.round((localX(e) - M.left) / (step || 1))));

  const onKey = (e) => {
    if (e.key === "ArrowRight") setPinned(Math.min(n - 1, (pin ?? -1) + 1));
    else if (e.key === "ArrowLeft") setPinned(Math.max(0, (pin ?? n) - 1));
    else if (e.key === "Home") setPinned(0);
    else if (e.key === "End") setPinned(n - 1);
    else if (e.key === "Escape") setPinned(null);
    else return;
    e.preventDefault();
  };

  // Box sits right of the crosshair, or left of it past the middle.
  const onRight = active != null && x(active) < width / 2;

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${ariaLabel}. Click a date, or use the left and right arrow keys, to read its values.`}
          tabIndex={0}
          className="block cursor-pointer touch-pan-y outline-none focus-visible:rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
          onPointerMove={(e) => e.pointerType === "mouse" && setHover(indexAt(e))}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => {
            const i = indexAt(e);
            setPinned((p) => (p === i ? null : i));
          }}
          onKeyDown={onKey}
        >
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`${gradId}-${s.key}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={single ? 0.24 : 0.1} />
                <stop offset="100%" stopColor={s.color} stopOpacity="0" />
              </linearGradient>
            ))}
            <clipPath id={clipId}>
              <rect key={revealKey} x="0" y="0" width={width} height={height} className="trend-reveal" />
            </clipPath>
          </defs>

          {/* Grid + right-hand ticks */}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#c9d4d1" : GRID} strokeWidth="1" />
              <text x={width - M.right + 8} y={y(t)} dy="0.32em" className="fill-muted text-[11px] tabular-nums">
                {fmt(t)}
              </text>
            </g>
          ))}

          <g clipPath={`url(#${clipId})`}>
            {series.map((s) => {
              const pts = buckets.map((b, i) => [x(i), y(b.values[s.key] || 0)]);
              return (
                <path
                  key={`wash-${s.key}`}
                  d={`${smoothPath(pts)}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z`}
                  fill={`url(#${gradId}-${s.key})`}
                />
              );
            })}
            {series.map((s) => {
              const pts = buckets.map((b, i) => [x(i), y(b.values[s.key] || 0)]);
              return (
                <g key={s.key}>
                  {/* Surface casing keeps crossings readable */}
                  <path d={smoothPath(pts)} fill="none" stroke="#fff" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
                  <path d={smoothPath(pts)} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                  {pts.map(([px, py], i) =>
                    showDots || i === n - 1 ? (
                      <circle key={i} cx={px} cy={py} r="3.5" fill={s.color} stroke="#fff" strokeWidth="2" />
                    ) : null,
                  )}
                </g>
              );
            })}
          </g>

          {/* Reference line: dashed, secondary ink, named with its number */}
          {reference && reference.value > 0 && (
            <g>
              <line
                x1={M.left}
                x2={width - M.right}
                y1={y(reference.value)}
                y2={y(reference.value)}
                stroke="#52686d"
                strokeWidth="1.5"
                strokeDasharray="6 4"
                opacity="0.7"
              />
              <text x={M.left + 4} y={y(reference.value) - 6} className="fill-muted text-[11px] font-medium">
                {reference.label}
              </text>
            </g>
          )}

          {/* Scrub: crosshair + enlarged points */}
          {active != null && (
            <g>
              <line x1={x(active)} x2={x(active)} y1={M.top - 6} y2={y(0)} stroke="#102a2e" strokeOpacity={active === pin ? 0.5 : 0.3} strokeWidth="1" />
              {series.map((s) => (
                <circle
                  key={s.key}
                  cx={x(active)}
                  cy={y(buckets[active].values[s.key] || 0)}
                  r="6"
                  fill={s.color}
                  stroke="#fff"
                  strokeWidth="2.5"
                />
              ))}
            </g>
          )}

          {buckets.map((b, i) =>
            (i % labelEvery === 0 && n - 1 - i >= labelEvery) || i === n - 1 ? (
              <text
                key={b.key}
                x={x(i)}
                y={height - 8}
                textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
                className={`text-[11px] ${active === i ? "fill-ink font-semibold" : "fill-muted"}`}
              >
                {shortLabel(b.key)}
              </text>
            ) : null,
          )}
        </svg>
      )}

      {/* Values for the chosen date: small translucent box at the top */}
      <div aria-live="polite" className="sr-only">
        {active != null && `${longLabel(buckets[active].key)}: ${series.map((s) => `${s.label} ${buckets[active].values[s.key] || 0}`).join(", ")}`}
      </div>
      {active != null && width > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute min-w-[150px] rounded-xl border border-line/80 bg-white/75 px-3 py-2 shadow-[0_4px_16px_rgb(16_42_46/0.10)] backdrop-blur-md"
          style={{
            top: M.top,
            left: x(active),
            transform: onRight ? "translateX(12px)" : "translateX(calc(-100% - 12px))",
          }}
        >
          <p className="text-xs font-semibold text-ink">{longLabel(buckets[active].key)}</p>
          <dl className="mt-1.5 space-y-1">
            {series.map((s) => (
              <div key={s.key} className="flex items-center justify-between gap-4 text-xs">
                <dt className="flex items-center gap-1.5 text-muted">
                  <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                  {s.label}
                </dt>
                <dd className="font-semibold tabular-nums text-ink">{fmt(buckets[active].values[s.key] || 0)}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <style>{`
        .trend-reveal { animation: trend-reveal 600ms cubic-bezier(0.23, 1, 0.32, 1) both; }
        @keyframes trend-reveal { from { width: 0; } }
        @media (prefers-reduced-motion: reduce) { .trend-reveal { animation: none; } }
      `}</style>
    </div>
  );
}
