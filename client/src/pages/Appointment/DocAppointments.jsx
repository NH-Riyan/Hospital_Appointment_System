import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import Swal from "sweetalert2";
import {
  HiOutlineCalendar,
  HiOutlineCheckCircle,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
} from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import { EmptyState, ErrorState, LoadingState, StatusBadge } from "../../component/UI";
import { addDays, apiErrorMessage, dhakaToday, formatDateLabel } from "../../utils/dhakaDate";
import { STATUS_LABEL, STATUS_TONE } from "../../utils/appointments";

const DocAppointments = () => {
  const axiosSecure = useAxiosSecure();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const today = dhakaToday();
  const [date, setDate] = useState(today);
  const [completingId, setCompletingId] = useState(null);

  const { data, isLoading, isError, isSuccess, error, refetch } = useQuery({
    queryKey: ["doctorDay", date],
    queryFn: async () =>
      (await axiosSecure.get("/doctor/me/day", { params: { date } })).data,
  });

  const completeMutation = useMutation({
    mutationFn: async (id) =>
      (await axiosSecure.post(`/doctor/appointments/${id}/complete`)).data,
    onMutate: (id) => setCompletingId(id),
    onSuccess: async (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ["doctorDay"] });
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
      await Swal.fire({
        title: "Completed",
        text: "Appointment marked as completed.",
        icon: "success",
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err, id) => {
      queryClient.invalidateQueries({ queryKey: ["doctorDay"] });
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
      Swal.fire({
        title: "Could not complete",
        text: apiErrorMessage(err, "Failed to complete the appointment."),
        icon: "error",
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setCompletingId(null),
  });

  const handleMarkCompleted = async (apt) => {
    const result = await Swal.fire({
      title: "Mark as completed?",
      text: `Mark ${apt.patient?.fullName || "this patient"}'s appointment (Serial #${apt.serialNo}) as completed?`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#147d78",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "Yes, mark completed",
      cancelButtonText: "Cancel",
    });
    if (result.isConfirmed) {
      completeMutation.mutate(apt.id);
    }
  };

  const items = data?.items ?? [];
  const stats = data?.stats;
  const showStats = isSuccess && Boolean(stats);

  return (
    <div className="min-h-screen bg-gradient-to-b from-cyan-600 via-white/60 to-cyan-600 p-4 md:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* ───────── HEADER ───────── */}
        <div className="flex flex-wrap justify-between items-center gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-slate-900">
              Doctor Appointment Panel
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              {formatDateLabel(date)}
              {showStats && (
                <>
                  {" "}
                  &middot; {stats.total} appointment
                  {stats.total !== 1 ? "s" : ""}
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Date navigation */}
            <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1.5 shadow-sm">
              <button
                type="button"
                onClick={() => setDate((d) => addDays(d, -1))}
                aria-label="Previous day"
                className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition"
              >
                <HiOutlineChevronLeft className="text-lg" />
              </button>
              <label className="flex items-center gap-2 px-2 text-sm font-medium text-slate-700">
                <HiOutlineCalendar className="text-teal-600 text-base shrink-0" />
                <input
                  type="date"
                  aria-label="Select appointment date"
                  value={date}
                  onChange={(e) => {
                    if (e.target.value) setDate(e.target.value);
                  }}
                  className="bg-transparent outline-none text-slate-800 font-semibold text-sm"
                />
              </label>
              <button
                type="button"
                onClick={() => setDate((d) => addDays(d, 1))}
                aria-label="Next day"
                className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition"
              >
                <HiOutlineChevronRight className="text-lg" />
              </button>
              {date !== today && (
                <button
                  type="button"
                  onClick={() => setDate(today)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-teal-50 text-teal-700 hover:bg-teal-100 transition"
                >
                  Today
                </button>
              )}
            </div>

            {showStats && (
              <div className="flex items-center gap-3 bg-white border border-slate-200 rounded-xl px-4 py-2.5 shadow-sm">
                <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-500 flex items-center justify-center text-white shadow-sm">
                  <HiOutlineCheckCircle className="text-lg" />
                </div>
                <div>
                  <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide leading-none">
                    Completed
                  </p>
                  <p className="text-lg font-bold text-slate-900 leading-tight mt-0.5">
                    {stats.completed}
                    <span className="text-sm font-medium text-slate-400">
                      {" "}
                      / {stats.total}
                    </span>
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ───────── DAY TABLE ───────── */}
        {isLoading ? (
          <LoadingState label="Loading day schedule" />
        ) : isError ? (
          <ErrorState
            title="Failed to load appointments"
            description={apiErrorMessage(error, "Check your connection and try again.")}
            onRetry={refetch}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title="No patients for this day"
            description={`No appointments are scheduled for ${formatDateLabel(date)}.`}
          />
        ) : (
          <div className="app-table-wrap shadow-sm">
            <table>
              <thead>
                <tr>
                  <th>Serial</th>
                  <th>Patient</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Est. time</th>
                  <th>Records</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {items.map((apt) => {
                  const canComplete =
                    apt.status !== "completed" && apt.status !== "cancelled";
                  const isBusy = completeMutation.isPending && completingId === apt.id;

                  return (
                    <tr key={apt.id} className="hover:bg-slate-50/80 transition-colors">
                      <td>
                        <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-teal-50 text-teal-800 border border-teal-100 font-bold text-sm">
                          {apt.serialNo}
                        </span>
                      </td>
                      <td>
                        <div className="min-w-[140px]">
                          <p className="font-semibold text-slate-900 text-sm">
                            {apt.patient?.fullName}
                          </p>
                          <p className="text-xs font-mono text-slate-500">
                            {apt.patient?.patientCode}
                          </p>
                        </div>
                      </td>
                      <td>
                        <span className="text-sm text-slate-700 whitespace-nowrap">
                          {apt.type === "report_review"
                            ? "Report review"
                            : "Consultation"}
                        </span>
                      </td>
                      <td>
                        <StatusBadge tone={STATUS_TONE[apt.status]}>
                          {STATUS_LABEL[apt.status] || apt.status}
                        </StatusBadge>
                      </td>
                      <td>
                        <span className="text-sm text-slate-700 whitespace-nowrap">
                          {apt.estimatedTime || "—"}
                        </span>
                      </td>
                      <td>
                        {apt.records && apt.records.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {apt.records.map((rec) => (
                              <OpenRecordButton
                                key={rec.id}
                                recordId={rec.id}
                                className="px-2.5 py-1 text-xs font-semibold rounded-md bg-white border border-blue-200 text-blue-700 hover:bg-blue-600 hover:text-white transition-colors"
                              >
                                {rec.title || "Open"}
                              </OpenRecordButton>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => navigate(`/appointment-details/${apt.id}`)}
                            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 text-slate-700 hover:border-blue-300 hover:bg-blue-600 hover:text-white transition-colors whitespace-nowrap"
                          >
                            Details
                          </button>
                          {canComplete && (
                            <button
                              type="button"
                              onClick={() => handleMarkCompleted(apt)}
                              disabled={completeMutation.isPending}
                              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-gradient-to-r from-teal-600 to-emerald-600 text-white hover:from-teal-700 hover:to-emerald-700 shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                            >
                              {isBusy ? "Completing…" : "Mark completed"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default DocAppointments;
