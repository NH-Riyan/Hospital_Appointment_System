/**
 * The frosted box that holds a chosen day's numbers beside it in the visit
 * charts. It sits level with `top` (px) and opens on the left near the end of
 * the month so it stays inside the chart. Clicks pass through it.
 */
export default function DayBox({ title, rows, top, onLeft }) {
  return (
    <span
      aria-hidden="true"
      className={`day-box pointer-events-none absolute z-[2] w-[9.5rem] rounded-[12px] border border-white/70 px-3 py-2.5 text-left ${
        onLeft ? "right-[calc(100%+6px)]" : "left-[calc(100%+6px)]"
      }`}
      style={{ top, "--box-from": onLeft ? "4px" : "-4px" }}
    >
      <span className="block text-xs font-semibold text-ink">{title}</span>
      {rows.map((r) => (
        <span
          key={r.key}
          className={`mt-1.5 flex items-center justify-between gap-2 text-xs leading-none ${
            r.value ? "text-ink" : "text-muted"
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: r.color }} />
            {r.label}
          </span>
          <span className="font-semibold tabular-nums">{r.value}</span>
        </span>
      ))}
      <style>{`
        /* frosted: the chart shows softly through it */
        .day-box {
          background: rgb(255 255 255 / 0.72);
          -webkit-backdrop-filter: blur(8px) saturate(1.2);
          backdrop-filter: blur(8px) saturate(1.2);
          box-shadow: 0 0 0 1px rgb(16 42 46 / 0.08), 0 6px 18px rgb(16 42 46 / 0.1);
          animation: day-box 170ms cubic-bezier(0.23, 1, 0.32, 1) both;
        }
        @keyframes day-box {
          from { opacity: 0; transform: translateX(var(--box-from)); }
          to { opacity: 1; transform: none; }
        }
        @media (prefers-reduced-motion: reduce) { .day-box { animation: none; } }
      `}</style>
    </span>
  );
}
