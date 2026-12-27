import { useParams, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import useT from "../../i18n/useT";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { HiOutlineCalendar, HiOutlineArrowLeft, HiOutlineDocumentText } from "react-icons/hi2";
import { RiStethoscopeLine } from "react-icons/ri";
import { ErrorState, LoadingState, PageHeader, StatusBadge } from "../UI";
import OpenRecordButton from "../Records/OpenRecordButton";
import { apiErrorMessage, formatDateLabel, formatTaka } from "../../utils/dhakaDate";
import { STATUS_LABEL, STATUS_TONE, displayStatus } from "../../utils/appointments";
import { categoryLabel } from "../../utils/records";
import { formatTime12 } from "../../utils/time12";
import { formatSerial } from "../../utils/serial";

const HistoryDetails = () => {
  const { t } = useT();
  const { id } = useParams();
  const navigate = useNavigate();
  const axiosSecure = useAxiosSecure();

  const { data: appointment, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["appointment", id],
    queryFn: async () => (await axiosSecure.get(`/appointments/${id}`)).data,
  });

  const back = (
    <button
      type="button"
      onClick={() => navigate("/dashboard/myhistory")}
      className="inline-flex items-center gap-2 min-h-[44px] px-1 text-sm font-semibold text-muted hover:text-brand transition-colors cursor-pointer mb-2"
    >
      <HiOutlineArrowLeft className="w-4 h-4" aria-hidden="true" />
      {t("Back to history")}
    </button>
  );

  if (isLoading) return <LoadingState label={t("Loading visit details")} />;

  if (isError || !appointment) {
    const missing = error?.response?.status === 404 || error?.response?.status === 403;
    return (
      <div className="bg-canvas min-h-screen">
        <div className="app-content">
          {back}
          <ErrorState
            title={missing ? t("Visit record not found") : t("Failed to load visit details")}
            description={apiErrorMessage(error, t("Check your connection and try again."))}
            onRetry={missing ? undefined : refetch}
          />
        </div>
      </div>
    );
  }

  const { date, status, notes, fee, estimatedTime, serialNo, doctor, records } = appointment;
  const shownStatus = displayStatus(appointment);

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <div>
          {back}
          <PageHeader
            title={t("History details")}
            description={t("Summary of your appointment.")}
            action={<StatusBadge tone={STATUS_TONE[shownStatus]}>{t(STATUS_LABEL[shownStatus] || status)}</StatusBadge>}
          />
        </div>

        <section className="app-surface p-5 sm:p-6 space-y-6">
          <div className="flex items-center gap-2.5">
            <span className="app-icon-chip" aria-hidden="true">
              <HiOutlineCalendar className="w-[18px] h-[18px]" />
            </span>
            <h2 className="app-section-title">{t("Visit summary")}</h2>
          </div>

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-[12px] border border-line bg-canvas/60 p-3.5">
              <dt className="text-[13px] font-medium text-muted">{t("Date")}</dt>
              <dd className="text-[15px] font-semibold text-ink mt-1">{formatDateLabel(date)}</dd>
            </div>
            <div className="rounded-[12px] border border-line bg-canvas/60 p-3.5">
              <dt className="text-[13px] font-medium text-muted">{t("Est. time")}</dt>
              <dd className="text-[15px] font-semibold text-ink tabular-nums mt-1">
                {estimatedTime ? formatTime12(estimatedTime) || estimatedTime : "—"}
              </dd>
            </div>
            <div className="app-panel-soft p-3.5">
              <dt className="text-[13px] font-medium text-muted">{t("Fee")}</dt>
              <dd className="font-display text-xl font-bold text-ink tabular-nums mt-1">{formatTaka(fee)}</dd>
            </div>
            <div className="app-panel-soft p-3.5">
              <dt className="text-[13px] font-medium text-muted">{t("Serial")}</dt>
              <dd className="font-display text-xl font-bold text-brand-strong tabular-nums mt-1">{formatSerial(serialNo)}</dd>
            </div>
          </dl>

          <div className="pt-5 border-t border-line flex items-center gap-3.5">
            <span className="app-icon-chip" aria-hidden="true">
              <RiStethoscopeLine className="w-[18px] h-[18px]" />
            </span>
            <div>
              <p className="text-[15px] font-semibold text-ink">{doctor.name}</p>
              <p className="text-sm font-medium text-brand">{doctor.specialty || t("General")}</p>
            </div>
          </div>

          {notes && (
            <div className="pt-5 border-t border-line space-y-2">
              <h3 className="text-sm font-semibold text-ink">{t("Notes")}</h3>
              <div className="app-notice app-notice-warning whitespace-pre-wrap">
                {notes}
              </div>
            </div>
          )}

          <div className="pt-5 border-t border-line space-y-3">
            <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
              <HiOutlineDocumentText className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
              {t("Attached records")}
            </h3>
            {records.length === 0 ? (
              <p className="text-[15px] text-muted">{t("No records were attached to this appointment.")}</p>
            ) : (
              <ul className="divide-y divide-line border border-line rounded-[12px] bg-white">
                {records.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3.5 flex-wrap">
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold text-ink break-words">{r.title}</p>
                      <p className="text-[13px] text-muted mt-0.5 tabular-nums">
                        {t(categoryLabel(r.category))}
                        {r.testDate ? ` · ${r.testDate}` : ""}
                      </p>
                    </div>
                    <OpenRecordButton recordId={r.id} className="app-action app-action-secondary app-action-sm">
                      {t("View")}
                    </OpenRecordButton>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default HistoryDetails;
