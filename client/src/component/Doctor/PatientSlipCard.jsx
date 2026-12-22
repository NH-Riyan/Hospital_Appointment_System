import { useState } from "react";
import { Link } from "react-router";
import {
  HiOutlineChevronDown,
  HiOutlineClock,
  HiOutlineDocumentText,
} from "react-icons/hi2";
import { StatusBadge } from "../UI";
import OpenRecordButton from "../Records/OpenRecordButton";
import { STATUS_LABEL, STATUS_TONE, displayStatus } from "../../utils/appointments";
import { visitTypeLabel } from "../../utils/appointmentDisplay";
import { getInitials } from "../../utils/doctorName";
import { categoryLabel, formatSize } from "../../utils/records";
import { formatTime12 } from "../../utils/time12";

const WAITING_STATUSES = new Set(["booked", "checked_in", "in_progress"]);

export function isWaitingAppointment(apt) {
  return Boolean(apt && WAITING_STATUSES.has(apt.status));
}

/**
 * Doctor-side appointment card rendered as a clinic serial slip:
 * patient details, notes preview, attached records disclosure, and actions on the left;
 * the #serial tear-off stub and status on the right.
 */
const PatientSlipCard = ({
  appointment,
  isNextUp = false,
  isMuted = false,
  allowComplete = true,
  isSuspended = false,
  canCallIn = false,
  isNextToCall = false,
  hasActiveVisit = false,
  onCallIn,
  isCalling = false,
  onSkip,
  isSkipping = false,
  onReturnToQueue,
  isReturning = false,
  onComplete,
  isCompleting = false,
  disableComplete = false,
  showRecordsDisclosure = true,
  defaultRecordsOpen = false,
}) => {
  const [recordsOpen, setRecordsOpen] = useState(defaultRecordsOpen);

  const patientName = appointment.patient?.fullName || "Patient";
  const patientCode = appointment.patient?.patientCode || "";
  const initials = getInitials(patientName, "P");
  const isCancelled = appointment.status === "cancelled";
  const isInProgress = appointment.status === "in_progress";
  const isActiveLive = isInProgress && canCallIn;
  const isWaiting = isWaitingAppointment(appointment);
  const est = appointment.estimatedTime ? formatTime12(appointment.estimatedTime) : "";
  const records = appointment.records ?? [];
  const recordCount = records.length;
  const isReportReview = appointment.type === "report_review";
  const shownStatus = displayStatus(appointment);
  const arrivedTime =
    shownStatus === "checked_in" && appointment.checkedInAt
      ? (() => {
          const dt = new Date(appointment.checkedInAt);
          return Number.isNaN(dt.getTime())
            ? ""
            : dt.toLocaleTimeString("en-US", {
                timeZone: "Asia/Dhaka",
                hour: "numeric",
                minute: "2-digit",
              });
        })()
      : "";
  const canComplete = (isWaiting || appointment.status === "no_show") && allowComplete && !isSuspended;
  const showCallIn =
    canCallIn &&
    Boolean(onCallIn) &&
    (appointment.status === "booked" ||
      appointment.status === "checked_in" ||
      appointment.status === "no_show");
  const showSkip =
    canCallIn &&
    Boolean(onSkip) &&
    (appointment.status === "booked" ||
      appointment.status === "checked_in" ||
      appointment.status === "in_progress");
  const showReturnToQueue = isActiveLive && Boolean(onReturnToQueue);
  const callInIsPrimary = showCallIn && isNextToCall && !hasActiveVisit;
  const completeIsSecondary = showCallIn;

  return (
    <article
      className={`app-surface app-slip ${isActiveLive ? "app-slip-active" : isMuted ? "app-slip-muted" : ""}`}
      aria-label={`Serial ${appointment.serialNo}, ${patientName}`}
    >
      {/* Left body */}
      <div className="app-slip-body p-4 sm:p-5 space-y-3 min-w-0">
        <div className="flex items-start gap-3">
          <div
            aria-hidden="true"
            className={`w-11 h-11 rounded-[10px] border flex items-center justify-center font-display text-sm font-bold shrink-0 select-none ${
              isMuted
                ? "bg-canvas border-line text-muted"
                : "bg-brand-soft border-[rgb(20_125_120/0.2)] text-brand-strong"
            }`}
          >
            {initials}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-[17px] font-semibold text-ink leading-snug truncate">
                {patientName}
              </h3>
              {isActiveLive && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[8px] bg-brand text-white text-[12px] font-semibold">
                  <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-white" />
                  With you now
                </span>
              )}
              {!isActiveLive && isNextUp && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-[8px] bg-brand-soft text-brand-strong text-[12px] font-semibold">
                  Up next
                </span>
              )}
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              {patientCode && (
                <span className="text-[13px] font-mono text-muted tabular-nums">
                  {patientCode}
                </span>
              )}
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-[8px] border text-[12px] font-semibold ${
                  isReportReview && !isMuted
                    ? "bg-brand-soft border-[rgb(20_125_120/0.22)] text-brand-strong"
                    : "bg-canvas border-line text-ink"
                }`}
              >
                {visitTypeLabel(appointment.type)}
              </span>
              {est && (
                <span className="inline-flex items-center gap-1 text-[13px] text-muted tabular-nums">
                  <HiOutlineClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ~{est}
                </span>
              )}
            </div>
          </div>
        </div>

        {appointment.notes && (
          <p
            className="text-[13px] text-muted truncate rounded-[8px] bg-canvas/70 border border-line/70 px-3 py-1.5"
            title={appointment.notes}
          >
            <span className="font-medium text-ink">Note:</span> {appointment.notes}
          </p>
        )}

        {/* Records summary + disclosure */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-line">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted tabular-nums">
              <HiOutlineDocumentText className="w-4 h-4 shrink-0" aria-hidden="true" />
              {recordCount === 0
                ? "No records attached"
                : `${recordCount} attached ${recordCount === 1 ? "record" : "records"}`}
            </span>

            {showRecordsDisclosure && recordCount > 0 && (
              <button
                type="button"
                aria-expanded={recordsOpen}
                onClick={() => setRecordsOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 -my-2 rounded-[8px] text-[13px] font-semibold text-brand-strong hover:bg-brand-soft transition-colors cursor-pointer"
              >
                <span>{recordsOpen ? "Hide records" : "Open records"}</span>
                <HiOutlineChevronDown
                  className={`w-4 h-4 transition-transform ${recordsOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>
            )}
          </div>

          {showRecordsDisclosure && recordsOpen && recordCount > 0 && (
            <ul className="divide-y divide-line border border-line rounded-[10px] bg-canvas/50">
              {records.map((rec) => {
                const meta = [
                  categoryLabel(rec.category),
                  rec.testDate || null,
                  rec.sizeBytes ? formatSize(rec.sizeBytes) : null,
                ]
                  .filter(Boolean)
                  .join(" · ");

                return (
                  <li
                    key={rec.id}
                    className="flex items-center justify-between gap-3 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-ink truncate">
                        {rec.title || "Medical record"}
                      </p>
                      {meta && (
                        <p className="text-[12px] text-muted tabular-nums truncate">{meta}</p>
                      )}
                    </div>
                    <OpenRecordButton
                      recordId={rec.id}
                      className="app-action app-action-secondary app-action-sm shrink-0"
                    >
                      Open
                    </OpenRecordButton>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {showCallIn && (
            <button
              type="button"
              disabled={disableComplete || hasActiveVisit}
              title={hasActiveVisit ? "Finish the current visit first" : undefined}
              onClick={() => onCallIn(appointment)}
              className={
                callInIsPrimary
                  ? "app-action app-action-sm"
                  : "app-action app-action-secondary app-action-sm"
              }
            >
              {isCalling ? "Calling…" : "Call in"}
            </button>
          )}
          {showSkip && !isInProgress && (
            <button
              type="button"
              disabled={disableComplete}
              title="Not here when their turn came"
              onClick={() => onSkip(appointment)}
              className="app-action app-action-secondary app-action-sm"
            >
              {isSkipping ? "Skipping…" : "Skip"}
            </button>
          )}
          {canComplete && onComplete && (
            <button
              type="button"
              disabled={disableComplete}
              onClick={() => onComplete(appointment)}
              className={
                completeIsSecondary
                  ? "app-action app-action-secondary app-action-sm"
                  : "app-action app-action-sm"
              }
            >
              {isCompleting ? "Completing…" : "Mark completed"}
            </button>
          )}
          {showReturnToQueue && (
            <button
              type="button"
              disabled={disableComplete}
              onClick={() => onReturnToQueue(appointment)}
              className="app-action app-action-secondary app-action-sm"
            >
              {isReturning ? "Returning…" : "Back to queue"}
            </button>
          )}
          {showSkip && isInProgress && (
            <button
              type="button"
              disabled={disableComplete}
              title="Not here when their turn came"
              onClick={() => onSkip(appointment)}
              className="app-action app-action-secondary app-action-sm"
            >
              {isSkipping ? "Skipping…" : "Skip"}
            </button>
          )}
          {isInProgress && (
            <Link
              to={`/appointment-details/${appointment.id}#prescription`}
              className="app-action app-action-sm"
            >
              {appointment.prescription ? "Edit prescription" : "Write prescription"}
            </Link>
          )}
          {appointment.prescription && !isInProgress && (
            <StatusBadge tone="success">Prescription added</StatusBadge>
          )}
          <Link
            to={`/appointment-details/${appointment.id}`}
            className="app-action app-action-secondary app-action-sm"
          >
            View details
          </Link>
        </div>
      </div>

      {/* Right tear-off stub */}
      <div className="app-slip-stub" aria-label={`Serial number ${appointment.serialNo}`}>
        <span className="text-[12px] font-medium text-muted">Serial</span>
        <span
          className={`font-display text-[36px] font-bold leading-none tabular-nums ${
            isCancelled
              ? "text-muted line-through"
              : isMuted
                ? "text-muted"
                : "text-brand-strong"
          }`}
        >
          #{appointment.serialNo}
        </span>
        <StatusBadge tone={STATUS_TONE[shownStatus]}>
          {arrivedTime
            ? `Arrived ${arrivedTime}`
            : STATUS_LABEL[shownStatus] || appointment.status}
        </StatusBadge>
      </div>
    </article>
  );
};

export default PatientSlipCard;
