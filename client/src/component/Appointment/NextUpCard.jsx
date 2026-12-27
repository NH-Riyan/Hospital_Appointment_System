import { Link } from "react-router";
import {
  HiOutlineClipboardDocumentList,
  HiOutlineDocumentCheck,
  HiOutlineDocumentText,
} from "react-icons/hi2";
import useT from "../../i18n/useT";
import { StatusBadge } from "../UI";
import DoctorAvatar from "./DoctorAvatar";
import { STATUS_LABEL, STATUS_TONE, displayStatus, canCancelAppointment } from "../../utils/appointments";
import { dhakaToday, formatTaka } from "../../utils/dhakaDate";
import { doctorDisplayName } from "../../utils/doctorName";
import { formatTime12 } from "../../utils/time12";
import { relativeDay } from "../../utils/relativeDay";
import { parseDateBlock, visitTypeLabel } from "../../utils/appointmentDisplay";
import { formatSerial } from "../../utils/serial";

function translateRelativeDay(rel, t) {
  if (!rel) return "";
  let m = rel.match(/^In (\d+) days$/);
  if (m) return t("In {n} days", { n: m[1] });
  m = rel.match(/^(\d+) days ago$/);
  if (m) return t("{n} days ago", { n: m[1] });
  m = rel.match(/^(\d+) weeks ago$/);
  if (m) return t("{n} weeks ago", { n: m[1] });
  return t(rel);
}

function queueInfo(appointment, t) {
  if (appointment.status === "in_progress") {
    return { text: t("You're with the doctor now"), isInProgress: true };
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
    return {
      text:
        q.ahead === 0
          ? t("Now serving {n} · You're next", { n: formatSerial(q.nowServing) })
          : t("Now serving {n} · {ahead} ahead of you", { n: formatSerial(q.nowServing), ahead: q.ahead }),
      isInProgress: false,
    };
  }
  return {
    text: q.ahead === 0 ? t("First in line") : t("{ahead} ahead of you", { ahead: q.ahead }),
    isInProgress: false,
  };
}

/**
 * A full-width appointment row card: date block left, visit details middle, actions right.
 */
const NextUpCard = ({
  appointment,
  isNextUp = false,
  forName,
  onCancel,
  isCancelling = false,
  disableCancel = false,
}) => {
  const { t } = useT();
  const docName = doctorDisplayName(appointment.doctor?.name);
  const shownStatus = displayStatus(appointment);
  const isSkipped = shownStatus === "skipped";
  const isCancelled = appointment.status === "cancelled";
  const dateParts = parseDateBlock(appointment.date);
  const rel = translateRelativeDay(relativeDay(appointment.date), t);
  const est = appointment.estimatedTime ? formatTime12(appointment.estimatedTime) : "";
  const fee =
    appointment.fee != null && appointment.fee !== "" ? formatTaka(appointment.fee) : "";
  const queue = queueInfo(appointment, t);
  const isInProgress = Boolean(queue?.isInProgress);
  const showCancel = canCancelAppointment(appointment);
  const recordCount = appointment.records?.length ?? 0;

  const showNextUp = isNextUp && !isCancelled && !isInProgress && !isSkipped;

  return (
    <article
      className="app-surface app-ticket-hero p-4 sm:p-5"
      aria-label={t("Appointment with {name}, serial {serial}", {
        name: docName,
        serial: appointment.serialNo,
      })}
    >
      <div className="grid grid-cols-[84px_minmax(0,1fr)] gap-x-3.5 gap-y-3 sm:grid-cols-[88px_minmax(0,1fr)_auto] lg:grid-cols-[88px_minmax(0,1fr)_minmax(0,1fr)_auto] sm:gap-x-5 sm:gap-y-2.5 sm:items-center">
        {/* LEFT: Date block */}
        <div
          className={`sm:row-span-3 lg:row-span-2 rounded-[12px] text-center py-3 px-1.5 flex flex-col justify-center self-start sm:self-center ${
            showNextUp ? "bg-brand text-white" : "bg-[#e8f3f2]"
          }`}
        >
          {showNextUp && <span className="sr-only">{t("Next up")}</span>}
          {dateParts.weekday && (
            <span className={`text-[12px] font-medium leading-tight ${showNextUp ? "text-white/80" : "text-muted"}`}>
              {t(dateParts.weekday)}
            </span>
          )}
          <span className={`font-display text-[28px] font-bold leading-tight tabular-nums mt-0.5 ${showNextUp ? "text-white" : "text-ink"}`}>
            {dateParts.day}
          </span>
          {dateParts.month && (
            <span className={`text-[13px] font-semibold leading-tight ${showNextUp ? "text-white" : "text-brand"}`}>
              {dateParts.month}
            </span>
          )}
          {rel && (
            <span
              className={`text-[12px] leading-tight mt-1.5 ${
                showNextUp ? "text-white font-semibold" : isCancelled ? "text-muted" : "text-brand-strong font-medium"
              }`}
            >
              {rel}
            </span>
          )}
        </div>

        {/* MIDDLE top: Doctor header */}
        <div className="min-w-0 flex items-start sm:items-center gap-3 sm:col-start-2 sm:row-start-1 self-end">
          <DoctorAvatar doctor={appointment.doctor} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-x-2 gap-y-1 flex-wrap min-w-0">
              <h3 className="font-display text-[16px] sm:text-[17px] font-semibold text-ink leading-snug truncate max-w-full">
                {docName}
              </h3>
              <StatusBadge tone={STATUS_TONE[shownStatus]}>
                {t(STATUS_LABEL[shownStatus] || appointment.status)}
              </StatusBadge>
              {forName && (
                <StatusBadge tone="neutral">{t("For {name}", { name: forName })}</StatusBadge>
              )}
            </div>
            <p className="text-[13px] font-medium text-brand truncate mt-0.5">
              {appointment.doctor?.specialty || appointment.doctor?.departmentName || t("General")}
            </p>
          </div>
        </div>

        {/* Key numbers: serial (largest), time, fee */}
        <dl className="col-span-2 sm:col-span-1 sm:col-start-2 sm:row-start-2 lg:col-start-3 lg:row-start-1 lg:row-span-2 lg:self-center lg:justify-self-start lg:pl-4 flex items-start gap-8 sm:gap-10">
          <div>
            <dt className="text-[12px] font-medium text-muted leading-tight">{t("Serial")}</dt>
            <dd
              className={`font-display text-[30px] font-bold leading-none tabular-nums mt-1.5 ${
                isCancelled ? "text-muted line-through" : "text-brand-strong"
              }`}
            >
              {formatSerial(appointment.serialNo)}
            </dd>
          </div>
          <div>
            <dt className="text-[12px] font-medium text-muted leading-tight">{t("Est. time")}</dt>
            <dd className="text-[17px] font-semibold text-ink tabular-nums leading-tight mt-2.5 whitespace-nowrap">
              {est ? `~${est}` : t("By queue")}
            </dd>
          </div>
          {fee && (
            <div>
              <dt className="text-[12px] font-medium text-muted leading-tight">{t("Fee")}</dt>
              <dd className="text-[17px] font-semibold text-ink tabular-nums leading-tight mt-2.5 whitespace-nowrap">
                {fee}
              </dd>
            </div>
          )}
        </dl>

        {/* MIDDLE bottom: visit type, queue, indicators, notices */}
        <div className="col-span-2 sm:col-span-1 sm:col-start-2 sm:row-start-3 lg:row-start-2 space-y-2 min-w-0 self-start">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
            <span className="inline-flex items-center gap-1.5 text-muted">
              <HiOutlineClipboardDocumentList className="w-4 h-4 shrink-0" aria-hidden="true" />
              {t(visitTypeLabel(appointment.type))}
            </span>
          {(queue || appointment.prescription || recordCount > 0) && (
            <>
              {queue && (
                <span
                  className={`tabular-nums ${
                    isInProgress
                      ? "font-semibold text-[#1b5e3f]"
                      : "font-medium text-brand-strong"
                  }`}
                >
                  {queue.text}
                </span>
              )}
              {appointment.prescription && (
                <Link
                  to={`/appointment-details/${appointment.id}#prescription`}
                  className="relative z-10 inline-flex items-center gap-1 font-medium text-brand hover:text-brand-strong hover:underline"
                >
                  <HiOutlineDocumentCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {t("Prescription")}
                </Link>
              )}
              {recordCount > 0 && (
                <span className="inline-flex items-center gap-1 text-muted tabular-nums">
                  <HiOutlineDocumentText className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {recordCount === 1
                    ? t("{n} record", { n: recordCount })
                    : t("{n} records", { n: recordCount })}
                </span>
              )}
            </>
          )}
          </div>

          {isSkipped && (
            <p role="status" className="app-notice app-notice-warning">
              {t("Your turn passed while you were away. Tell the chamber when you arrive and the doctor can still see you.")}
            </p>
          )}

          {isCancelled && appointment.cancelReason && (
            <p className="text-[13px] text-muted break-words">
              {t("Cancelled by the doctor: {reason}", { reason: appointment.cancelReason })}
            </p>
          )}
        </div>

        {/* RIGHT: Action buttons */}
        <div className="col-span-2 sm:col-span-1 sm:col-start-3 lg:col-start-4 sm:row-start-1 sm:row-span-3 lg:row-span-2 flex flex-row sm:flex-col gap-2 sm:min-w-[140px] pt-1 sm:pt-0">
          <Link
            to={`/appointment-details/${appointment.id}`}
            className="app-action app-action-sm app-stretched-link flex-1 sm:flex-none w-full"
          >
            {t("View details")}
          </Link>
          {showCancel && (
            <button
              type="button"
              disabled={disableCancel}
              onClick={() => onCancel(appointment)}
              className="app-action app-action-sm app-action-danger relative z-10 flex-1 sm:flex-none w-full"
            >
              {isCancelling ? t("Cancelling…") : t("Cancel")}
            </button>
          )}
        </div>
      </div>
    </article>
  );
};

export default NextUpCard;
