import { HiOutlineCalendar, HiOutlineClock, HiOutlineUsers } from "react-icons/hi2";
import { WEEKDAYS, formatDateLabel } from "../../utils/dhakaDate";
import { formatRange12, formatTime12 } from "../../utils/time12";
import useT from "../../i18n/useT";
import { formatSerial } from "../../utils/serial";

const weekdayShort = (dateStr) => WEEKDAYS[new Date(`${dateStr}T00:00:00Z`).getUTCDay()].slice(0, 3);

/**
 * Shared availability strip and selected-day serial/time summary
 * used on MakeAppointment.
 */
const AvailabilityStrip = ({
  availability = [],
  selectedDate = "",
  heldDates,
  onSelect,
  onSelectFull,
  disabled = false,
}) => {
  const { t } = useT();

  if (availability.length === 0) {
    return <p className="text-sm text-muted">{t("No availability information.")}</p>;
  }

  const isHeldDate = (date) => Boolean(heldDates?.has(date));
  const selectedDay =
    availability.find(
      (d) => d.date === selectedDate && (d.open || isHeldDate(d.date)) && !d.onLeave,
    ) || null;
  const selectedIsHeld = Boolean(selectedDay && isHeldDate(selectedDay.date));
  const selectedIsWaitlist = Boolean(
    onSelectFull &&
      availability.some(
        (d) => d.date === selectedDate && d.full && !d.onLeave && !isHeldDate(d.date),
      ),
  );
  const anyOpen = availability.some((d) => (d.open || isHeldDate(d.date)) && !d.onLeave);
  const anyWaitlist = Boolean(
    onSelectFull && availability.some((d) => d.full && !d.onLeave && !isHeldDate(d.date)),
  );

  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2" role="list">
        {availability.map((day) => {
          const isHeld = isHeldDate(day.date);
          const isBookable = (day.open || isHeld) && !day.onLeave;
          const isWaitlist = Boolean(day.full && !isHeld && !day.onLeave && onSelectFull);
          const isInteractive = isBookable || isWaitlist;
          const isSelected = isInteractive && day.date === selectedDate;
          const isFullSelected = isWaitlist && isSelected;

          const statusLabel = day.onLeave
            ? t("Unavailable")
            : !day.working
              ? t("Off day")
              : isHeld
                ? t("Held for you")
                : isWaitlist
                  ? t("Full · waitlist")
                  : !day.open
                    ? t("Closed")
                    : t("{remaining} of {capacity} left", {
                        remaining: day.remaining,
                        capacity: day.capacity,
                      });

          const buttonClass = !isInteractive
            ? "bg-slate-50 border-line text-muted/75 cursor-not-allowed"
            : isFullSelected
              ? "bg-warn-soft border-warn text-ink cursor-pointer active:scale-[0.98]"
              : isWaitlist
                ? "bg-white border-line text-ink hover:bg-warn-soft/50 hover:border-warn/60 cursor-pointer active:scale-[0.98]"
                : isSelected
                  ? "bg-brand-soft border-brand text-navy ring-1 ring-brand cursor-pointer active:scale-[0.98]"
                  : "bg-white border-line text-ink hover:bg-slate-50 hover:border-slate-300 cursor-pointer active:scale-[0.98]";

          const labelColorClass = isWaitlist
            ? "text-warn"
            : !isBookable
              ? "text-muted"
              : isSelected
                ? "text-brand-strong"
                : "text-brand";

          return (
            <li key={day.date}>
              <button
                type="button"
                disabled={!isInteractive || disabled}
                aria-pressed={isSelected}
                onClick={() => {
                  if (isWaitlist) {
                    onSelectFull?.(day.date);
                  } else if (isBookable) {
                    onSelect?.(day.date);
                  }
                }}
                style={
                  isFullSelected
                    ? {
                        backgroundColor: "#fdf2e0",
                        borderColor: "#a75d16",
                        boxShadow: "inset 0 0 0 1px #a75d16",
                      }
                    : undefined
                }
                className={`w-full h-full min-h-[82px] flex flex-col items-center justify-center gap-1 px-2 py-2.5 rounded-[10px] border text-center transition-[transform,background-color,border-color] duration-150 ease-out ${buttonClass}`}
              >
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  {t(weekdayShort(day.date))}
                </span>
                <span className="text-sm font-bold text-ink leading-tight">
                  {formatDateLabel(day.date).replace(/^[A-Za-z]+,?\s+/, "")}
                </span>
                <span
                  className={`text-[11px] font-semibold leading-tight mt-0.5 tabular-nums ${labelColorClass}`}
                >
                  {statusLabel}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {selectedDay ? (
        <div
          className="app-panel-soft p-4 space-y-4"
          aria-live="polite"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[15px] font-semibold text-ink">
              {formatDateLabel(selectedDay.date)}
            </p>
            <span className="text-xs font-medium text-muted tabular-nums">
              {selectedIsHeld
                ? t("Serial held for you")
                : t("{booked} already booked · {remaining} of {capacity} left", {
                    booked: selectedDay.booked,
                    remaining: selectedDay.remaining,
                    capacity: selectedDay.capacity,
                  })}
            </span>
          </div>

          {/* Serial and time also sit in the booking summary beside this panel on large screens. */}
          <dl className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-4 pt-3 border-t border-line text-sm">
            <div className="lg:hidden">
              <dt className="text-xs text-muted">{t("Expected serial")}</dt>
              <dd className="text-[15px] font-bold text-navy tabular-nums mt-0.5">
                {formatSerial(selectedDay.nextSerial ?? selectedDay.booked + 1)}
              </dd>
            </div>
            <div className="lg:hidden">
              <dt className="text-xs text-muted flex items-center gap-1">
                <HiOutlineClock className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
                {t("Estimated time")}
              </dt>
              <dd className="text-[15px] font-semibold text-ink tabular-nums mt-0.5">
                {selectedDay.estimatedTime
                  ? `~${formatTime12(selectedDay.estimatedTime)}`
                  : t("Time depends on queue")}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted flex items-center gap-1">
                <HiOutlineCalendar className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
                {t("Clinic session")}
              </dt>
              <dd className="text-[15px] font-semibold text-ink tabular-nums mt-0.5">
                {formatRange12(selectedDay.startTime, selectedDay.endTime)}
              </dd>
            </div>
          </dl>

          {selectedDay.avgMinutes != null && (
            <div className="flex items-center gap-1.5 text-xs text-muted tabular-nums">
              <HiOutlineUsers className="w-3.5 h-3.5 text-brand shrink-0" aria-hidden="true" />
              <span>{t("Approx. {n} min per patient", { n: selectedDay.avgMinutes })}</span>
            </div>
          )}
        </div>
      ) : (
        !selectedIsWaitlist &&
        !anyOpen &&
        !anyWaitlist && (
          <p className="app-notice app-notice-warning" role="status">
            {availability.length === 1
              ? t("This doctor has no open days today.")
              : t("This doctor has no open days in the next {n} days.", { n: availability.length })}
          </p>
        )
      )}
    </div>
  );
};

export default AvailabilityStrip;
