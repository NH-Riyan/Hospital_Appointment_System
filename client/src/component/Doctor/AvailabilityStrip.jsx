import { HiOutlineCalendar, HiOutlineClock, HiOutlineUsers } from "react-icons/hi2";
import { WEEKDAYS, formatDateLabel } from "../../utils/dhakaDate";
import { formatRange12, formatTime12 } from "../../utils/time12";

const weekdayShort = (dateStr) => WEEKDAYS[new Date(`${dateStr}T00:00:00Z`).getUTCDay()].slice(0, 3);

/**
 * Shared availability strip and selected-day serial/time summary
 * used on MakeAppointment.
 */
const AvailabilityStrip = ({ availability = [], selectedDate = "", onSelect, disabled = false }) => {
  if (availability.length === 0) {
    return <p className="text-sm text-muted">No availability information.</p>;
  }

  const selectedDay = availability.find((d) => d.date === selectedDate && d.open) || null;
  const anyOpen = availability.some((d) => d.open);

  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2" role="list">
        {availability.map((day) => {
          const isSelected = day.open && !day.onLeave && day.date === selectedDate;
          const statusLabel = day.onLeave
            ? "Unavailable"
            : !day.working
              ? "Off day"
              : !day.open
                ? "Closed"
                : `${day.remaining} of ${day.capacity} left`;

          return (
            <li key={day.date}>
              <button
                type="button"
                disabled={!day.open || day.onLeave || disabled}
                aria-pressed={isSelected}
                onClick={() => onSelect?.(day.date)}
                className={`w-full h-full min-h-[82px] flex flex-col items-center justify-center gap-1 px-2 py-2.5 rounded-[10px] border text-center transition-[transform,background-color,border-color] duration-150 ease-out ${
                  !day.open || day.onLeave
                    ? "bg-slate-50 border-line text-muted/75 cursor-not-allowed"
                    : isSelected
                      ? "bg-brand-soft border-brand text-navy ring-1 ring-brand cursor-pointer active:scale-[0.98]"
                      : "bg-white border-line text-ink hover:bg-slate-50 hover:border-slate-300 cursor-pointer active:scale-[0.98]"
                }`}
              >
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  {weekdayShort(day.date)}
                </span>
                <span className="text-sm font-bold text-ink leading-tight">
                  {formatDateLabel(day.date).replace(/^[A-Za-z]+,\s*/, "")}
                </span>
                <span
                  className={`text-[11px] font-semibold leading-tight mt-0.5 tabular-nums ${
                    !day.open || day.onLeave ? "text-muted" : isSelected ? "text-brand-strong" : "text-brand"
                  }`}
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
              {selectedDay.booked} already booked · {selectedDay.remaining} of {selectedDay.capacity} left
            </span>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-line text-sm">
            <div>
              <dt className="text-xs text-muted">Expected serial</dt>
              <dd className="text-[15px] font-bold text-navy tabular-nums mt-0.5">
                #{selectedDay.nextSerial ?? selectedDay.booked + 1}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted flex items-center gap-1">
                <HiOutlineClock className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
                Estimated time
              </dt>
              <dd className="text-[15px] font-semibold text-ink tabular-nums mt-0.5">
                {selectedDay.estimatedTime
                  ? `~${formatTime12(selectedDay.estimatedTime)}`
                  : "Time depends on queue"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted flex items-center gap-1">
                <HiOutlineCalendar className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
                Clinic session
              </dt>
              <dd className="text-[15px] font-semibold text-ink tabular-nums mt-0.5">
                {formatRange12(selectedDay.startTime, selectedDay.endTime)}
              </dd>
            </div>
          </dl>

          {selectedDay.avgMinutes != null && (
            <div className="flex items-center gap-1.5 text-xs text-muted tabular-nums">
              <HiOutlineUsers className="w-3.5 h-3.5 text-brand shrink-0" aria-hidden="true" />
              <span>Approx. {selectedDay.avgMinutes} min per patient</span>
            </div>
          )}
        </div>
      ) : (
        !anyOpen && (
          <p className="app-notice app-notice-warning" role="status">
            {availability.length === 1
              ? "This doctor has no open days today."
              : `This doctor has no open days in the next ${availability.length} days.`}
          </p>
        )
      )}
    </div>
  );
};

export default AvailabilityStrip;
