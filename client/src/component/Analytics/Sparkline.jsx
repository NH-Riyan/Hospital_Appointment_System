import { useId } from "react";

/**
 * A tiny trend line for a stat tile: no axes, no labels, just the shape.
 * The SVG stretches to its box; strokes keep their width (non-scaling-stroke).
 * values: numbers, oldest first. The last point is today.
 */
export default function Sparkline({ values, color = "#11968c", label, height = 28 }) {
  const gradId = useId().replace(/:/g, "");
  const n = values.length;
  if (n < 2) return null;

  const max = Math.max(1, ...values);
  const W = 100;
  const pad = 3; // keeps the line off the top and bottom edges
  const x = (i) => (i / (n - 1)) * W;
  const y = (v) => pad + (height - pad * 2) * (1 - v / max);
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join("");
  const lastX = (x(n - 1) / W) * 100;
  const lastY = (y(values[n - 1]) / height) * 100;

  return (
    <div className="relative" style={{ height }} role="img" aria-label={label}>
      <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="block h-full w-full overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.18" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${line}L${W},${height}L0,${height}Z`} fill={`url(#${gradId})`} />
        <path
          d={line}
          fill="none"
          stroke={color}
          strokeWidth="1.75"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {/* Today's point, drawn in HTML so it stays round when the SVG stretches */}
      <span
        className="absolute h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
        style={{ left: `${lastX}%`, top: `${lastY}%`, background: color }}
        aria-hidden="true"
      />
    </div>
  );
}
