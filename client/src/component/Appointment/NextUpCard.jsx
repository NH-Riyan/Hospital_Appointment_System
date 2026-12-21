import { Link } from "react-router";
import { HiOutlineDocumentText } from "react-icons/hi2";
import { StatusBadge } from "../UI";
import DoctorAvatar from "./DoctorAvatar";
import { STATUS_LABEL, STATUS_TONE, displayStatus, canCancelAppointment } from "../../utils/appointments";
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

function queueLine(appointment) {
  const q = appointment.queue;
  if (appointment.status !== "booked" || q == null || typeof q.ahead !== "number") return "";
  if (q.ahead === 0) return "First in line";
  return `${q.ahead} ahead of you`;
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
  onCancel,
  isCancelling = false,
  disableCancel = false,
}) => {
  const docName = doctorDisplayName(appointment.doctor?.name);
  const isCancelled = appointment.status === "cancelled";
  const rel = relativeDay(appointment.date);
  const est = appointment.estimatedTime ? formatTime12(appointment.estimatedTime) : "";
  const fee = formatFee(appointment.fee);
  const queue = queueLine(appointment);
  const showCancel = canCancelAppointment(appointment);
  const recordCount = appointment.records?.length ?? 0;

  return (
    <article
      className={`app-surface app-ticket-hero app-slip ${isCancelled ? "app-slip-muted" : ""}`}
      aria-label={`Appointment with ${docName}, serial ${appointment.serialNo}`}
    >
      {/* Details */}
      <div className="app-slip-body p-4 sm:p-5 space-y-3 min-w-0">
        <div className="flex items-start gap-3">
          <DoctorAvatar doctor={appointment.doctor} size="md" />
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-[17px] font-semibold text-ink leading-snug truncate">
              {docName}
            </h3>
            <p className="text-[13px] font-medium text-brand truncate">
              {appointment.doctor?.specialty || appointment.doctor?.departmentName || "General"}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isNextUp && !isCancelled && (
              <span className="hidden sm:inline text-[12px] font-semibold text-brand-strong">Next up</span>
            )}
            <StatusBadge tone={STATUS_TONE[displayStatus(appointment)]}>
              {STATUS_LABEL[displayStatus(appointment)] || appointment.status}
            </StatusBadge>
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-3 pt-3 border-t border-line">
          <Fact label={rel || "Date"}>{shortDate(appointment.date)}</Fact>
          <Fact label="Estimated time">{est ? `~${est}` : "By queue"}</Fact>
          <Fact label={visitTypeLabel(appointment.type)}>{fee || "—"}</Fact>
        </dl>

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
        {queue && <span className="text-[12px] font-semibold text-brand-strong text-center">{queue}</span>}
      </div>
    </article>
  );
};

export default NextUpCard;
