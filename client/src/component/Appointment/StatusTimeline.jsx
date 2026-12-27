import useT from "../../i18n/useT";
import { formatLongDate, formatTimestamp12 } from "../../utils/appointmentDisplay";
import { formatTime12 } from "../../utils/time12";

function buildTimelineSteps(appointment, t) {
  const { status, date, estimatedTime, createdAt, completedAt, cancelledAt, cancelReason } = appointment;
  const estLabel = estimatedTime ? t("Est. ~{time}", { time: formatTime12(estimatedTime) }) : "";
  const visitDetail = [formatLongDate(date), estLabel].filter(Boolean).join(" · ");

  let terminalStep = null;
  if (status === "completed" && completedAt) {
    terminalStep = {
      key: "completed",
      label: t("Completed"),
      detail: formatTimestamp12(completedAt),
      tone: "success",
    };
  } else if (status === "cancelled" && (cancelledAt || cancelReason)) {
    terminalStep = {
      key: "cancelled",
      label: t("Cancelled"),
      detail: cancelledAt ? formatTimestamp12(cancelledAt) : null,
      extra: cancelReason ? t("Cancelled by the doctor: {reason}", { reason: cancelReason }) : null,
      tone: "danger",
    };
  } else if (["booked", "checked_in", "in_progress"].includes(status)) {
    const label =
      status === "checked_in"
        ? t("Checked in")
        : status === "in_progress"
          ? t("In progress")
          : t("Waiting");
    terminalStep = {
      key: "waiting",
      label,
      detail: null,
      tone: "brand",
    };
  }

  const steps = [
    {
      key: "booked",
      label: t("Booked"),
      detail: formatTimestamp12(createdAt) || null,
      state: "done",
      tone: "brand",
    },
    {
      key: "visit",
      label: t("Visit day"),
      detail: visitDetail || null,
      state: terminalStep ? "done" : "current",
      tone: status === "no_show" ? "neutral" : "brand",
    },
  ];

  if (terminalStep) {
    steps.push({ ...terminalStep, state: "current" });
  }

  return steps;
}

const DOT_STYLES = {
  done: "bg-brand border-brand",
  current_brand: "bg-brand border-brand ring-4 ring-brand-soft",
  current_success: "bg-[#1f6f4a] border-[#1f6f4a] ring-4 ring-[#e6f4ec]",
  current_danger: "bg-danger border-danger ring-4 ring-danger-soft",
  current_neutral: "bg-muted border-muted ring-4 ring-[#edf1f0]",
};

const StatusTimeline = ({ appointment }) => {
  const { t } = useT();
  const steps = buildTimelineSteps(appointment, t);

  return (
    <ol className="space-y-0" aria-label={t("Appointment status timeline")}>
      {steps.map((step, index) => {
        const isLast = index === steps.length - 1;
        const isCurrent = step.state === "current";
        const dotClass = isCurrent
          ? DOT_STYLES[`current_${step.tone}`] || DOT_STYLES.current_brand
          : DOT_STYLES.done;

        return (
          <li key={step.key} className="relative flex gap-3.5 pb-6 last:pb-0">
            {!isLast && (
              <span
                aria-hidden="true"
                className="absolute left-[7px] top-4 bottom-0 w-px bg-line"
              />
            )}
            <span
              aria-hidden="true"
              className={`relative z-10 mt-1.5 w-3.5 h-3.5 rounded-full border-2 shrink-0 ${dotClass}`}
            />
            <div className="min-w-0 flex-1">
              <p className={`text-[15px] leading-snug ${isCurrent ? "font-semibold text-ink" : "font-medium text-ink"}`}>
                {step.label}
              </p>
              {step.detail && (
                <p className="text-sm text-muted tabular-nums mt-0.5">{step.detail}</p>
              )}
              {step.extra && (
                <p className="text-sm text-muted mt-0.5 break-words">{step.extra}</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
};

export default StatusTimeline;
