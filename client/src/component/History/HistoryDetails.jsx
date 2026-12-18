import { useParams, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { HiOutlineCalendar, HiOutlineArrowLeft, HiOutlineDocumentText } from "react-icons/hi2";
import { RiStethoscopeLine } from "react-icons/ri";
import { ErrorState, LoadingState, PageHeader, StatusBadge } from "../UI";
import OpenRecordButton from "../Records/OpenRecordButton";
import { apiErrorMessage, formatDateLabel, formatTaka } from "../../utils/dhakaDate";
import { STATUS_LABEL, STATUS_TONE } from "../../utils/appointments";
import { categoryLabel } from "../../utils/records";

const HistoryDetails = () => {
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
      className="app-action app-action-secondary app-action-sm mb-4"
    >
      <HiOutlineArrowLeft className="w-4 h-4" aria-hidden="true" />
      Back to history
    </button>
  );

  if (isLoading) return <LoadingState label="Loading visit details" />;

  if (isError || !appointment) {
    const missing = error?.response?.status === 404 || error?.response?.status === 403;
    return (
      <div className="app-content">
        {back}
        <ErrorState
          title={missing ? "Visit record not found" : "Failed to load visit details"}
          description={apiErrorMessage(error, "Check your connection and try again.")}
          onRetry={missing ? undefined : refetch}
        />
      </div>
    );
  }

  const { date, status, notes, fee, estimatedTime, serialNo, doctor, records } = appointment;

  return (
    <div className="app-content space-y-6">
      <div>
        {back}
        <PageHeader
          title="History details"
          description="Summary of your appointment."
          action={<StatusBadge tone={STATUS_TONE[status]}>{STATUS_LABEL[status] || status}</StatusBadge>}
        />
      </div>

      <section className="app-surface p-5 sm:p-6 space-y-6">
        <h2 className="app-section-title flex items-center gap-2">
          <HiOutlineCalendar className="w-5 h-5 text-brand shrink-0" aria-hidden="true" />
          Visit summary
        </h2>

        <dl className="app-stats">
          <div className="app-stat">
            <dt>Date</dt>
            <dd style={{ fontSize: "1rem", fontWeight: 600 }}>{formatDateLabel(date)}</dd>
          </div>
          <div className="app-stat">
            <dt>Est. time</dt>
            <dd style={{ fontSize: "1rem", fontWeight: 600 }}>{estimatedTime || "-"}</dd>
          </div>
          <div className="app-stat">
            <dt>Fee</dt>
            <dd>{formatTaka(fee)}</dd>
          </div>
          <div className="app-stat">
            <dt>Serial</dt>
            <dd>{serialNo}</dd>
          </div>
        </dl>

        <div className="pt-5 border-t border-line flex items-center gap-3">
          <RiStethoscopeLine className="w-5 h-5 text-brand shrink-0" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold text-ink">{doctor.name}</p>
            <p className="text-xs text-muted">{doctor.specialty || "General"}</p>
          </div>
        </div>

        {notes && (
          <div className="pt-5 border-t border-line space-y-2">
            <h3 className="text-sm font-semibold text-ink">Notes</h3>
            <div className="app-notice app-notice-warning whitespace-pre-wrap">
              {notes}
            </div>
          </div>
        )}

        <div className="pt-5 border-t border-line space-y-3">
          <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
            <HiOutlineDocumentText className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
            Attached records
          </h3>
          {records.length === 0 ? (
            <p className="text-sm text-muted">No records were attached to this appointment.</p>
          ) : (
            <ul className="divide-y divide-line border border-line rounded-lg bg-white">
              {records.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3 flex-wrap">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink break-words">{r.title}</p>
                    <p className="text-xs text-muted mt-0.5">
                      {categoryLabel(r.category)}
                      {r.testDate ? ` · ${r.testDate}` : ""}
                    </p>
                  </div>
                  <OpenRecordButton recordId={r.id} className="app-action app-action-secondary app-action-sm">
                    View
                  </OpenRecordButton>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
};

export default HistoryDetails;
