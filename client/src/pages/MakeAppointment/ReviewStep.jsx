import { MdVerified } from "react-icons/md";
import { formatDateLabel } from "../../utils/dhakaDate";
import { doctorDisplayName } from "../../utils/doctorName";
import { formatRange12, formatTime12 } from "../../utils/time12";
import { formatFee } from "./BookingSummary";
import useT from "../../i18n/useT";
import { formatSerial } from "../../utils/serial";

const EditStepButton = ({ label, onClick, disabled }) => {
  const { t } = useT();
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      className="app-link inline-flex items-center min-h-[44px] px-2 -mr-2 text-sm bg-transparent border-0 cursor-pointer shrink-0 disabled:opacity-50"
    >
      {t("Edit")}
    </button>
  );
};

const ReviewStep = ({
  doctor,
  selectedDate,
  selectedDay,
  typeLabel,
  fee,
  notes,
  recordCount,
  patientName,
  onEditStep,
  disabled,
}) => {
  const { t } = useT();
  const doctorName = doctorDisplayName(doctor?.name);
  const trimmedNotes = notes.trim();
  const serialText = selectedDay ? `${formatSerial(selectedDay.nextSerial ?? selectedDay.booked + 1)}` : "—";
  const estText = selectedDay?.estimatedTime
    ? `~${formatTime12(selectedDay.estimatedTime)}`
    : t("Depends on queue");
  const sessionText = selectedDay?.startTime
    ? formatRange12(selectedDay.startTime, selectedDay.endTime)
    : "";

  return (
    <div className="space-y-4">
      <div className="app-panel-soft p-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted">{t("Doctor")}</p>
          <div className="flex items-center gap-1.5 mt-0.5">
            <p className="font-display text-base font-semibold text-ink truncate">{doctorName}</p>
            <MdVerified className="w-4 h-4 text-brand shrink-0" aria-label={t("Verified doctor")} />
          </div>
          <p className="text-sm text-brand font-medium truncate">
            {doctor?.specialty || t("Specialty not listed")}
          </p>
        </div>
      </div>

      <dl className="divide-y divide-line border border-line rounded-[12px] bg-white px-4">
        {patientName && (
          <div className="py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <dt className="text-xs font-medium text-muted">{t("For")}</dt>
              <dd className="text-[15px] font-semibold text-ink mt-0.5 break-words">
                {patientName}
              </dd>
            </div>
            <EditStepButton
              label={t("Change person")}
              disabled={disabled}
              onClick={() => onEditStep(1)}
            />
          </div>
        )}

        <div className="py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <dt className="text-xs font-medium text-muted">{t("Date & serial")}</dt>
            <dd className="text-[15px] font-semibold text-ink mt-0.5">
              {selectedDate ? formatDateLabel(selectedDate) : t("Not selected")}
              <span className="text-brand-strong tabular-nums"> · {t("Serial {serial}", { serial: serialText })}</span>
            </dd>
            <dd className="text-xs text-muted tabular-nums mt-0.5">
              {sessionText
                ? t("Est. time: {time} · Session {session}", { time: estText, session: sessionText })
                : t("Est. time: {time}", { time: estText })}
            </dd>
          </div>
          <EditStepButton
            label={t("Edit date")}
            disabled={disabled}
            onClick={() => onEditStep(1)}
          />
        </div>

        <div className="py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <dt className="text-xs font-medium text-muted">{t("Appointment type & fee")}</dt>
            <dd className="text-[15px] font-semibold text-ink mt-0.5 tabular-nums">
              {typeLabel} · {fee == null || fee === "" ? t("Not listed") : formatFee(fee)}
            </dd>
          </div>
          <EditStepButton
            label={t("Edit appointment type")}
            disabled={disabled}
            onClick={() => onEditStep(2)}
          />
        </div>

        <div className="py-2.5 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <dt className="text-xs font-medium text-muted">{t("Notes & attached records")}</dt>
            <dd className="text-sm text-ink mt-1 break-words">
              {trimmedNotes ? (
                <span className="block whitespace-pre-wrap">{trimmedNotes}</span>
              ) : (
                <span className="text-muted">{t("No notes added")}</span>
              )}
            </dd>
            <dd className="text-xs font-medium text-muted tabular-nums mt-1">
              {recordCount > 0
                ? t(recordCount === 1 ? "{n} medical record attached" : "{n} medical records attached", { n: recordCount })
                : t("No records attached")}
            </dd>
          </div>
          <EditStepButton
            label={t("Edit notes and records")}
            disabled={disabled}
            onClick={() => onEditStep(3)}
          />
        </div>
      </dl>
    </div>
  );
};

export default ReviewStep;
