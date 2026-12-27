import { HiOutlineStar, HiStar } from "react-icons/hi2";

import useT from "../../i18n/useT";
// Star colour: warm amber that passes 3:1 against white for a non-text graphic.
const STAR_ON = "text-[#c27c0e]";
const STAR_OFF = "text-[var(--line-strong)]";

// Read-only stars. `value` may be fractional; it is rounded to the nearest whole star.
export const StarDisplay = ({ value = 0, size = "w-4 h-4" }) => {
  const filled = Math.round(Number(value) || 0);
  return (
    <span className="inline-flex items-center gap-0.5" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) =>
        n <= filled ? (
          <HiStar key={n} className={`${size} ${STAR_ON}`} />
        ) : (
          <HiOutlineStar key={n} className={`${size} ${STAR_OFF}`} />
        ),
      )}
    </span>
  );
};

// "★ 4.5 (12 reviews)" or "No reviews yet".
export const RatingSummary = ({ average, count, className = "" }) => {
  const { t } = useT();
  if (!count) {
    return <span className={`text-[13px] text-muted ${className}`}>{t("No reviews yet")}</span>;
  }
  const label = count === 1 ? t("1 review") : t("{n} reviews", { n: count });
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[13px] ${className}`}
      aria-label={`Rated ${average} out of 5 from ${label}`}
    >
      <HiStar className={`w-4 h-4 ${STAR_ON}`} aria-hidden="true" />
      <span className="font-semibold text-ink tabular-nums" aria-hidden="true">
        {Number(average).toFixed(1)}
      </span>
      <span className="text-muted" aria-hidden="true">({label})</span>
    </span>
  );
};

const RATING_WORDS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

// Accessible 1–5 picker built as a radio group.
export const StarInput = ({ value, onChange, disabled = false, name = "rating" }) => (
  <fieldset disabled={disabled} className="space-y-1.5">
    <legend className="app-label">Your rating</legend>
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <label
          key={n}
          className="cursor-pointer rounded-[8px] p-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-[var(--teal)]"
          title={RATING_WORDS[n]}
        >
          <input
            type="radio"
            name={name}
            value={n}
            checked={value === n}
            onChange={() => onChange(n)}
            className="sr-only"
          />
          <span className="sr-only">
            {n} {n === 1 ? "star" : "stars"}, {RATING_WORDS[n]}
          </span>
          {n <= (value || 0) ? (
            <HiStar className={`w-8 h-8 ${STAR_ON}`} aria-hidden="true" />
          ) : (
            <HiOutlineStar className={`w-8 h-8 ${STAR_OFF}`} aria-hidden="true" />
          )}
        </label>
      ))}
      <span className="ml-2 text-sm font-semibold text-ink min-w-[5rem]" aria-hidden="true">
        {RATING_WORDS[value || 0]}
      </span>
    </div>
  </fieldset>
);
