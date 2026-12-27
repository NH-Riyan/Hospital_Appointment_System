import useT from "../../i18n/useT";
import { doctorDisplayName } from "../../utils/doctorName";
import { formatLongDate, formatTimestamp12 } from "../../utils/appointmentDisplay";
import { rxWords } from "../../utils/rxWords";

/** Read-only prescription laid out like the printed slip; prints on its own via `.app-print-area`. */
/** `printable` false: a compact read-only copy (e.g. an earlier visit) that never prints and has no actions. */
const PrescriptionView = ({ appointment, actions = null, printable = true }) => {
  const { t } = useT();
  const rx = appointment?.prescription;
  if (!rx) return null;
  const { doctor, patient, date } = appointment;

  return (
    <div className="space-y-4">
      <article className={`${printable ? "app-print-area " : ""}rounded-[12px] border border-line bg-white p-5 sm:p-6 space-y-5`}>
        <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 pb-4 border-b border-line">
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-brand-strong">MediCare</p>
            <p className="text-base font-semibold text-ink mt-1">{doctorDisplayName(doctor?.name)}</p>
            {doctor?.degrees && <p className="text-sm text-muted">{doctor.degrees}</p>}
            {doctor?.specialty && <p className="text-sm text-muted">{doctor.specialty}</p>}
          </div>
          <div className="sm:text-right text-sm">
            <p className="font-semibold text-ink">{patient?.fullName}</p>
            <p className="text-muted tabular-nums">{patient?.patientCode}</p>
            <p className="text-muted mt-1">{formatLongDate(date)}</p>
          </div>
        </header>

        {rx.diagnosis && (
          <div>
            <h3 className="text-xs font-medium text-muted">{t("Diagnosis")}</h3>
            <p className="text-[15px] font-semibold text-ink mt-1 break-words">{rx.diagnosis}</p>
          </div>
        )}

        {rx.medicines.length > 0 && (
          <div>
            <h3 className="font-display text-lg font-bold text-ink" aria-label={t("Medicines")}>
              Rx
            </h3>
            <ol className="mt-2 space-y-3 list-decimal pl-5 marker:text-muted marker:font-semibold">
              {rx.medicines.map((m, i) => {
                const detail = [m.frequency, rxWords(m.duration, t), rxWords(m.instructions, t)].filter(Boolean).join(" · ");
                return (
                  <li key={`${m.name}-${i}`} className="pl-1">
                    <p className="text-[15px] font-semibold text-ink break-words">
                      {m.name}
                      {m.dose ? <span className="font-medium text-muted"> {m.dose}</span> : null}
                    </p>
                    {detail && <p className="text-sm text-muted tabular-nums mt-0.5">{detail}</p>}
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {rx.tests.length > 0 && (
          <div>
            <h3 className="text-xs font-medium text-muted">{t("Tests advised")}</h3>
            <ul className="mt-1.5 list-disc pl-5 space-y-0.5 text-sm text-ink">
              {rx.tests.map((test, i) => (
                <li key={`${test}-${i}`} className="break-words">
                  {test}
                </li>
              ))}
            </ul>
          </div>
        )}

        {rx.advice && (
          <div>
            <h3 className="text-xs font-medium text-muted">{t("Advice")}</h3>
            <p className="text-sm text-ink leading-relaxed mt-1 whitespace-pre-line break-words">{rx.advice}</p>
          </div>
        )}

        {rx.followUpDate && (
          <p className="text-sm text-ink">
            <span className="font-medium text-muted">{t("Follow-up:")} </span>
            {t("Come back on {date}", { date: formatLongDate(rx.followUpDate) })}
          </p>
        )}

        <p className="pt-3 border-t border-line text-xs text-muted">
          {t("Last updated {date}", { date: formatTimestamp12(rx.updatedAt) })}
        </p>
      </article>

      {printable && (
      <div className="app-no-print flex flex-wrap items-center gap-2">
        {actions}
        <button
          type="button"
          onClick={() => window.print()}
          className="app-action app-action-secondary app-action-sm"
        >
          {t("Print")}
        </button>
      </div>
      )}
    </div>
  );
};

export default PrescriptionView;
