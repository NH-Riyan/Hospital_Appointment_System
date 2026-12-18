import { useParams, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { HiOutlineCalendar, HiOutlineArrowLeft, HiOutlineDocumentText } from "react-icons/hi2";
import { RiStethoscopeLine } from "react-icons/ri";
import { ErrorState, LoadingState, StatusBadge } from "../UI";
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
      onClick={() => navigate("/dashboard/myhistory")}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-teal-700 transition-colors mb-3"
    >
      <HiOutlineArrowLeft className="text-sm" />
      Back to History
    </button>
  );

  if (isLoading) return <LoadingState label="Loading visit details" />;

  if (isError || !appointment) {
    const missing = error?.response?.status === 404 || error?.response?.status === 403;
    return (
      <div className="max-w-6xl mx-auto p-5">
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
    <div className="max-w-6xl mx-auto space-y-6 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {back}
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900">History Details</h1>
          <p className="text-slate-500 text-sm mt-1">Summary of your appointment</p>
        </div>
        <StatusBadge tone={STATUS_TONE[status]}>{STATUS_LABEL[status] || status}</StatusBadge>
      </div>

      <div className="bg-white/60 backdrop-blur-xl rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="h-1 w-full bg-gradient-to-r from-blue-500 via-teal-500 to-emerald-500" />
        <div className="p-6 md:p-8">
          <h2 className="text-base font-semibold text-slate-800 mb-6 flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-teal-50 flex items-center justify-center">
              <HiOutlineCalendar className="text-teal-600 text-base" />
            </div>
            Visit Summary
          </h2>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-gradient-to-br from-blue-500 to-blue-700 rounded-xl p-4 shadow-sm">
              <p className="text-[10px] font-semibold text-blue-100 uppercase tracking-widest mb-1.5">Date</p>
              <p className="text-sm font-bold text-white leading-tight">{formatDateLabel(date)}</p>
            </div>
            <div className="bg-gradient-to-br from-teal-500 to-teal-700 rounded-xl p-4 shadow-sm">
              <p className="text-[10px] font-semibold text-teal-100 uppercase tracking-widest mb-1.5">Est. time</p>
              <p className="text-sm font-bold text-white">{estimatedTime || "-"}</p>
            </div>
            <div className="bg-gradient-to-br from-emerald-500 to-emerald-700 rounded-xl p-4 shadow-sm">
              <p className="text-[10px] font-semibold text-emerald-100 uppercase tracking-widest mb-1.5">Fee</p>
              <p className="text-sm font-bold text-white">{formatTaka(fee)}</p>
            </div>
            <div className="bg-gradient-to-br from-slate-500 to-slate-700 rounded-xl p-4 shadow-sm">
              <p className="text-[10px] font-semibold text-slate-200 uppercase tracking-widest mb-1.5">Serial</p>
              <p className="text-sm font-bold text-white">{serialNo}</p>
            </div>
          </div>

          <div className="mt-6 flex items-center gap-3 bg-gradient-to-r from-teal-50 to-emerald-50 rounded-xl p-4 border border-teal-100">
            <RiStethoscopeLine className="text-teal-500 text-lg flex-shrink-0" />
            <div>
              <p className="text-sm font-bold text-teal-900">{doctor.name}</p>
              <p className="text-xs text-teal-700">{doctor.specialty || "General"}</p>
            </div>
          </div>

          {notes && (
            <div className="mt-6 bg-amber-50 border border-amber-100 rounded-xl p-5">
              <p className="text-[10px] font-semibold text-amber-600 uppercase tracking-widest mb-1">Notes</p>
              <p className="text-amber-900 text-sm italic whitespace-pre-wrap">{notes}</p>
            </div>
          )}

          <div className="mt-8 pt-6 border-t border-slate-100">
            <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
              <HiOutlineDocumentText className="text-blue-500" />
              Attached Records
            </h3>
            {records.length === 0 ? (
              <p className="text-sm text-slate-500">No records were attached to this appointment.</p>
            ) : (
              <ul className="grid gap-2">
                {records.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 bg-blue-50 border border-blue-100 rounded-xl px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 break-words">{r.title}</p>
                      <p className="text-xs text-slate-500">
                        {categoryLabel(r.category)}
                        {r.testDate ? ` · ${r.testDate}` : ""}
                      </p>
                    </div>
                    <OpenRecordButton recordId={r.id} className="px-4 py-2 text-xs font-semibold rounded-lg bg-white border border-blue-200 text-blue-700 hover:bg-blue-600 hover:text-white transition-colors">
                      View
                    </OpenRecordButton>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default HistoryDetails;
