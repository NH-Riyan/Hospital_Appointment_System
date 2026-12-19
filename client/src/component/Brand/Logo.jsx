import React from "react";

/**
 * MediCare brand mark and wordmark.
 * Renders a geometric medical cross tile paired with Plus Jakarta Sans lettering.
 */
export default function Logo({ size = 32, withText = true, tone = "dark" }) {
  const isLight = tone === "light";
  const textSizeClass = size >= 36 ? "text-[1.3125rem]" : size <= 28 ? "text-[1.0625rem]" : "text-[1.1875rem]";

  return (
    <span
      className="inline-flex items-center gap-2.5 select-none shrink-0"
      aria-label="MediCare"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill="#147d78" />
        <rect x="13" y="6.5" width="6" height="19" rx="3" fill="#ffffff" />
        <rect x="6.5" y="13" width="19" height="6" rx="3" fill="#ffffff" />
      </svg>

      {withText && (
        <span
          className={`font-display font-bold tracking-[-0.02em] leading-none ${textSizeClass}`}
          aria-hidden="true"
        >
          <span className={isLight ? "text-white" : "text-ink"}>Medi</span>
          <span className={isLight ? "text-[#73d7d1]" : "text-brand"}>Care</span>
        </span>
      )}
    </span>
  );
}
