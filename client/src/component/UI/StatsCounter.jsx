// Count-up number for dashboard figures.
// Adapted from Vengeance UI "Stats Counter" (MIT, (c) Ashutoshx7,
// https://github.com/Ashutoshx11/VengeanceUI) without the framer-motion
// dependency: a requestAnimationFrame ease-out replaces the spring.
import { useEffect, useRef, useState } from "react";

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Fast start, soft landing: reads as "settling" rather than ticking.
const easeOutCubic = (t) => 1 - (1 - t) ** 3;

export default function StatsCounter({
  value,
  duration = 0.8,
  prefix = "",
  suffix = "",
  decimals = 0,
  className = "",
}) {
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [display, setDisplay] = useState(() => (prefersReducedMotion() ? target : 0));
  const fromRef = useRef(display);

  useEffect(() => {
    const from = fromRef.current;
    if (from === target || prefersReducedMotion()) {
      fromRef.current = target;
      setDisplay(target);
      return undefined;
    }
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / (duration * 1000));
      const next = from + (target - from) * easeOutCubic(t);
      fromRef.current = next;
      setDisplay(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  const shown = display.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  return (
    <span className={`tabular-nums ${className}`}>
      {/* Screen readers get the final value once, not every frame. */}
      <span aria-hidden="true">
        {prefix}
        {shown}
        {suffix}
      </span>
      <span className="sr-only">
        {prefix}
        {target.toLocaleString("en-US")}
        {suffix}
      </span>
    </span>
  );
}
