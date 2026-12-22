import { Link } from "react-router";
import { HiOutlineDocumentText } from "react-icons/hi2";
import { StatusBadge } from "../UI";
import DoctorAvatar from "./DoctorAvatar";
import { STATUS_LABEL, STATUS_TONE, displayStatus, canCancelAppointment } from "../../utils/appointments";
import { dhakaToday } from "../../utils/dhakaDate";
import { doctorDisplayName } from "../../utils/doctorName";
import { formatTime12 } from "../../utils/time12";
import { relativeDay } from "../../utils/relativeDay";
import { visitTypeLabel } from "../../utils/appointmentDisplay";

function formatFee(amount) {
  if (amount == null || amount === "") return "";
  const num = Number(amount);
  return Number.isFinite(num) ? `৳${num.toLocaleString("en-US")}` : `৳${amount}`;
}

function shortDate(iso) {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

function queueInfo(appointment) {
  if (appointment.status === "in_progress") {
    return { text: "You're with the doctor now", isInProgress: true };
  }
  const q = appointment.queue;
  if (
    (appointment.status !== "booked" && appointment.status !== "checked_in") ||
    q == null ||
    typeof q.ahead !== "number"
  ) {
    return null;
  }
  const isToday = appointment.date === dhakaToday();
  if (isToday && q.nowServing != null) {
    const rest = q.ahead === 0 ? "You're next" : `${q.ahead} ahead of you`;
    return { text: `Now serving #${q.nowServing} · ${rest}`, isInProgress: false };
  }
  return {
    text: q.ahead === 0 ? "First in line" : `${q.ahead} ahead of you`,
    isInProgress: false,
  };
}

/** One labelled fact: small muted label above a semibold value. */
function Fact({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-muted leading-tight">{label}</dt>
      <dd className="text-[14px] font-semibold text-ink tabular-nums leading-snug truncate">{children}</dd>
    </div>
  );
}

/**
 * An appointment shown as a clinic serial slip: details on the left,
 * the serial number on a tear-off stub on the right.
 */
const NextUpCard = ({
  appointment,
  isNextUp = false,
  forName,
  onCancel,
  isCancelling = false,
  disableCancel = false,
}) => {
  const docName = doctorDisplayName(appointment.doctor?.name);
  const shownStatus = displayStatus(appointment);
  const isSkipped = shownStatus === "skipped";
  const isCancelled = appointment.status === "cancelled";
  const rel = relativeDay(appointment.date);
  const est = appointment.estimatedTime ? formatTime12(appointment.estimatedTime) : "";
  const fee = formatFee(appointment.fee);
  const queue = queueInfo(appointment);
  const isInProgress = Boolean(queue?.isInProgress);
  const showCancel = canCancelAppointment(appointment);
  const recordCount = appointment.records?.length ?? 0;

  return (
    <article
      className={`app-surface app-ticket-hero app-slip ${isInProgress ? "app-slip-active" : isCancelled ? "app-slip-muted" : ""}`}
      aria-label={`Appointment with ${docName}, serial ${appointment.serialNo}`}
    >
      {/* Details */}
      <div className="app-slip-body p-4 sm:p-5 space-y-3 min-w-0">
        <div className="flex items-start gap-3">
          <DoctorAvatar doctor={appointment.doctor} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-display text-[17px] font-semibold text-ink leading-snug truncate">
                {docName}
              </h3>
              {forName && <StatusBadge tone="neutral">For {forName}</StatusBadge>}
            </div>
            <p className="text-[13px] font-medium text-brand truncate">
              {appointment.doctor?.specialty || appointment.doctor?.departmentName || "General"}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isNextUp && !isCancelled && !isInProgress && !isSkipped && (
              <span className="hidden sm:inline text-[12px] font-semibold text-brand-strong">Next up</span>
            )}
            <StatusBadge tone={STATUS_TONE[shownStatus]}>
              {STATUS_LABEL[shownStatus] || appointment.status}
            </StatusBadge>
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-3 pt-3 border-t border-line">
          <Fact label={rel || "Date"}>{shortDate(appointment.date)}</Fact>
          <Fact label="Estimated time">{est ? `~${est}` : "By queue"}</Fact>
          <Fact label={visitTypeLabel(appointment.type)}>{fee || "—"}</Fact>
        </dl>

        {isSkipped && (
          <p role="status" className="app-notice app-notice-warning">
            Your turn passed while you were away. Tell the chamber when you arrive and the doctor can still see you.
          </p>
        )}

        {isCancelled && appointment.cancelReason && (
          <p className="text-[13px] text-muted break-words">
            Cancelled by the doctor: {appointment.cancelReason}
          </p>
        )}

        <div className="flex items-center gap-2 pt-1">
          <Link
            to={`/appointment-details/${appointment.id}`}
            className="app-action app-action-sm app-stretched-link"
          >
            View details
          </Link>
          {appointment.prescription && (
            <Link
              to={`/appointment-details/${appointment.id}#prescription`}
              className="app-action app-action-secondary app-action-sm relative z-10"
            >
              Prescription
            </Link>
          )}
          {showCancel && (
            <button
              type="button"
              disabled={disableCancel}
              onClick={() => onCancel(appointment)}
              className="app-action app-action-sm app-action-danger relative z-10"
            >
              {isCancelling ? "Cancelling…" : "Cancel"}
            </button>
          )}
          {recordCount > 0 && (
            <span className="ml-auto inline-flex items-center gap-1 text-[13px] text-muted tabular-nums">
              <HiOutlineDocumentText className="w-4 h-4" aria-hidden="true" />
              {recordCount} {recordCount === 1 ? "record" : "records"}
            </span>
          )}
        </div>
      </div>

      {/* Tear-off stub with the serial number */}
      <div className="app-slip-stub" aria-label={`Serial number ${appointment.serialNo}`}>
        <span className="text-[12px] font-medium text-muted">Serial</span>
        <span
          className={`font-display text-[36px] font-bold leading-none tabular-nums ${
            isCancelled ? "text-muted line-through" : "text-brand-strong"
          }`}
        >
          #{appointment.serialNo}
        </span>
        {queue && (
          <span
            className={`text-center leading-snug tabular-nums ${
              isInProgress
                ? "text-[13px] font-bold text-[#1b5e3f]"
                : "text-[12px] font-semibold text-brand-strong"
            }`}
          >
            {queue.text}
          </span>
        )}
      </div>
    </article>
  );
};

export default NextUpCard;
