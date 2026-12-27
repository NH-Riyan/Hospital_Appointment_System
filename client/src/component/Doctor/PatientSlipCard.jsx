import { useState } from "react";
import { Link } from "react-router";
import {
  HiOutlineChevronDown,
  HiOutlineCheckCircle,
  HiOutlineClock,
  HiOutlineDocumentText,
} from "react-icons/hi2";
import { StatusBadge } from "../UI";
import OpenRecordButton from "../Records/OpenRecordButton";
import { STATUS_LABEL, STATUS_TONE, displayStatus } from "../../utils/appointments";
import { visitTypeLabel } from "../../utils/appointmentDisplay";
import { categoryLabel, formatSize } from "../../utils/records";
import { formatTime12 } from "../../utils/time12";
import { formatSerial } from "../../utils/serial";

const WAITING_STATUSES = new Set(["booked", "checked_in", "in_progress"]);

export function isWaitingAppointment(apt) {
  return Boolean(apt && WAITING_STATUSES.has(apt.status));
}

/**
 * Doctor-side queue row: serial block, patient and status, actions at the right end;
 * notes and attached records sit in a quiet strip below, only when there are any.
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

  const statusText = arrivedTime
    ? `Arrived ${arrivedTime}`
    : STATUS_LABEL[shownStatus] || appointment.status;
  const hasExtras = Boolean(appointment.notes) || recordCount > 0;

  return (
    <article
      className={`app-surface overflow-hidden transition-colors ${
        isActiveLive
          ? "border-brand ring-2 ring-brand/25 bg-[#f4faf9]"
          : isMuted || isCancelled
            ? "bg-[#fafcfb]"
            : ""
      }`}
      aria-label={`Serial ${appointment.serialNo}, ${patientName}`}
    >
      {/* One row: serial · patient · status column · actions. Status gets its own
          column so it lines up down the queue instead of drifting with name length. */}
      <div className="grid grid-cols-[52px_minmax(0,1fr)_auto] lg:grid-cols-[56px_minmax(0,1fr)_132px_auto] items-center gap-x-4 gap-y-3 p-4 sm:px-5">
        <div
          className={`flex flex-col items-center justify-center rounded-[12px] h-[52px] lg:h-14 ${
            isActiveLive
              ? "bg-brand text-white"
              : isMuted || isCancelled
                ? "bg-canvas text-muted"
                : "bg-brand-soft text-brand-strong"
          }`}
          aria-label={`Serial number ${appointment.serialNo}`}
        >
          <span className={`text-[10.5px] font-medium leading-none ${isActiveLive ? "text-white/80" : "text-muted"}`}>
            Serial
          </span>
          <span className="mt-1 font-display text-[22px] font-bold leading-none tabular-nums">
            {formatSerial(appointment.serialNo)}
          </span>
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <h3
              className={`font-display text-[17px] font-semibold leading-[22px] truncate ${
                isMuted || isCancelled ? "text-ink/65" : "text-ink"
              }`}
            >
              {patientName}
            </h3>
            {isActiveLive && (
              <span className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[8px] bg-brand text-white text-[12px] font-semibold whitespace-nowrap">
                <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-white" />
                With you now
              </span>
            )}
            {!isActiveLive && isNextUp && (
              <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-[8px] bg-brand-soft text-brand-strong text-[12px] font-semibold">
                Up next
              </span>
            )}
          </div>

          {/* Plain text, no chips: ID · visit type · time */}
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[13px] leading-5 text-muted">
            {patientCode && <span className="tabular-nums">{patientCode}</span>}
            {patientCode && <span aria-hidden="true">·</span>}
            <span className={isReportReview && !isMuted && !isCancelled ? "font-medium text-brand-strong" : ""}>
              {visitTypeLabel(appointment.type)}
            </span>
            {/* A cancelled visit has no time to keep. */}
            {est && !isCancelled && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <HiOutlineClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />~{est}
                </span>
              </>
            )}
            {appointment.prescription && !isInProgress && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-success">
                  <HiOutlineCheckCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Prescription added
                </span>
              </>
            )}
          </p>
        </div>

        <div className="justify-self-end lg:justify-self-start">
          {/* The live visit says so beside the name instead. */}
          {!isActiveLive && <StatusBadge tone={STATUS_TONE[shownStatus]}>{statusText}</StatusBadge>}
        </div>

        {/* Actions: under the row on small screens, at its right end on wide ones */}
        <div className="col-span-3 lg:col-span-1 flex flex-wrap items-center gap-2 lg:justify-end">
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
          <Link
            to={`/appointment-details/${appointment.id}`}
            className="app-action app-action-secondary app-action-sm"
          >
            View details
          </Link>
        </div>
      </div>

      {/* What the patient brought: only when there is something */}
      {hasExtras && (
        <div className="border-t border-line bg-canvas/50 px-4 sm:px-5 py-2.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            {appointment.notes ? (
              <p className="min-w-0 flex-1 text-[13px] text-muted truncate" title={appointment.notes}>
                <span className="font-medium text-ink">Note:</span> {appointment.notes}
              </p>
            ) : (
              <span />
            )}
            {recordCount > 0 && (
              showRecordsDisclosure ? (
                <button
                  type="button"
                  aria-expanded={recordsOpen}
                  onClick={() => setRecordsOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 -my-2 rounded-[8px] text-[13px] font-semibold text-brand-strong hover:bg-brand-soft transition-colors cursor-pointer shrink-0"
                >
                  <HiOutlineDocumentText className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">
                    {recordCount} {recordCount === 1 ? "record" : "records"}
                  </span>
                  <HiOutlineChevronDown
                    className={`w-4 h-4 transition-transform ${recordsOpen ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted tabular-nums shrink-0">
                  <HiOutlineDocumentText className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {recordCount} {recordCount === 1 ? "record" : "records"}
                </span>
              )
            )}
          </div>

          {showRecordsDisclosure && recordsOpen && recordCount > 0 && (
            <ul className="divide-y divide-line border border-line rounded-[10px] bg-white">
              {records.map((rec) => {
                const meta = [
                  categoryLabel(rec.category),
                  rec.testDate || null,
                  rec.sizeBytes ? formatSize(rec.sizeBytes) : null,
                ]
                  .filter(Boolean)
                  .join(" · ");

                return (
                  <li key={rec.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-ink truncate">
                        {rec.title || "Medical record"}
                      </p>
                      {meta && <p className="text-[12px] text-muted tabular-nums truncate">{meta}</p>}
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
      )}
    </article>
  );
};

export default PatientSlipCard;
