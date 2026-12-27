import { useLayoutEffect, useRef, useState } from "react";

// Chart palette, validated with the dataviz validator on #ffffff (all-pairs):
// teal / amber / red pass lightness, chroma, CVD (worst ΔE 9.3) and normal-vision
// floors. Amber is under 3:1 contrast, so every chart ships a legend and a table view.
// Gray is context (no-show), never an identity hue.
export const SERIES = {
  completed: "#11968c",
  open: "#e0952b",
  cancelled: "#c8504f",
  context: "#94a3a8",
};
export const GRID = "#e6ecea";

/** Width of an element, kept current with a ResizeObserver. */
export function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/** Round axis ticks from 0 to at least max (about `count` steps). */
export function niceTicks(max, count = 4) {
  if (!max || max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const niceStep = step < 1 ? 1 : step;
  const top = Math.ceil(max / niceStep) * niceStep;
  const ticks = [];
  for (let v = 0; v <= top + 1e-9; v += niceStep) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Axis label for a bucket key ("2026-12-18" or "2026-12"). */
export function shortLabel(key) {
  const [y, m, d] = key.split("-").map(Number);
  if (d) return `${d} ${MONTHS[m - 1]}`;
  return m === 1 ? `${MONTHS[0]} ${String(y).slice(2)}` : MONTHS[m - 1];
}

/** Full label for tooltips and tables. */
export function longLabel(key) {
  const [y, m, d] = key.split("-").map(Number);
  if (d) {
    const wd = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
    return `${wd}, ${d} ${MONTHS[m - 1]} ${y}`;
  }
  return `${MONTHS[m - 1]} ${y}`;
}

/** Pointer x inside an SVG in its own units (survives CSS zoom/transform). */
export function localX(e) {
  const r = e.currentTarget.getBoundingClientRect();
  const w = Number(e.currentTarget.getAttribute("width")) || r.width;
  return ((e.clientX - r.left) * w) / (r.width || 1);
}

export const fmt = (n) => new Intl.NumberFormat("en-US").format(n);
export const pct = (n) => `${Math.round(n * 10) / 10}%`;
