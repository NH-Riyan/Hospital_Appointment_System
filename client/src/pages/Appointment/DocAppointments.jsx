import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import Swal from "sweetalert2";
import {
  HiOutlineCalendar,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
} from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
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
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Doctor appointment panel"
          description={
            <>
              {formatDateLabel(date)}
              {showStats && (
                <>
                  {" "}
                  &middot; {stats.total} appointment
                  {stats.total !== 1 ? "s" : ""}
                </>
              )}
            </>
          }
          action={
            <div className="flex flex-wrap items-center gap-1.5 bg-white border border-line rounded-lg p-1.5">
              <button
                type="button"
                onClick={() => setDate((d) => addDays(d, -1))}
                aria-label="Previous day"
                className="p-2 rounded-md text-muted hover:text-ink hover:bg-slate-100 transition"
              >
                <HiOutlineChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <div className="flex items-center gap-2 px-1.5">
                <label
                  htmlFor="doc-appointments-date"
                  className="flex items-center text-brand cursor-pointer"
                >
                  <HiOutlineCalendar className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="sr-only">Select appointment date</span>
                </label>
                <input
                  id="doc-appointments-date"
                  type="date"
                  value={date}
                  onChange={(e) => {
                    if (e.target.value) setDate(e.target.value);
                  }}
                  className="bg-transparent outline-none text-ink font-semibold text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => setDate((d) => addDays(d, 1))}
                aria-label="Next day"
                className="p-2 rounded-md text-muted hover:text-ink hover:bg-slate-100 transition"
              >
                <HiOutlineChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
              {date !== today && (
                <button
                  type="button"
                  onClick={() => setDate(today)}
                  className="app-action app-action-secondary app-action-sm"
                >
                  Today
                </button>
              )}
            </div>
          }
        />

        {showStats && (
          <dl className="app-stats">
            <div className="app-stat">
              <dt>Total appointments</dt>
              <dd>{stats.total}</dd>
            </div>
            <div className="app-stat">
              <dt>Completed</dt>
              <dd>
                {stats.completed} / {Math.max(0, (stats.total ?? 0) - (stats.cancelled ?? 0))}
              </dd>
            </div>
          </dl>
        )}

        {/* Day table */}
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
          <div className="app-table-wrap">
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
                    <tr key={apt.id}>
                      <td>
                        <span className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-brand-soft text-brand font-bold text-sm">
                          {apt.serialNo}
                        </span>
                      </td>
                      <td>
                        <div className="min-w-[140px]">
                          <p className="font-semibold text-ink text-sm">
                            {apt.patient?.fullName}
                          </p>
                          <p className="text-xs font-mono text-muted">
                            {apt.patient?.patientCode}
                          </p>
                        </div>
                      </td>
                      <td>
                        <span className="text-sm text-ink whitespace-nowrap">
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
                        <span className="text-sm text-ink whitespace-nowrap">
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
                                className="app-action app-action-secondary app-action-sm whitespace-nowrap"
                              >
                                {rec.title || "Open"}
                              </OpenRecordButton>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => navigate(`/appointment-details/${apt.id}`)}
                            className="app-action app-action-secondary app-action-sm whitespace-nowrap"
                          >
                            Details
                          </button>
                          {canComplete && (
                            <button
                              type="button"
                              onClick={() => handleMarkCompleted(apt)}
                              disabled={completeMutation.isPending}
                              className="app-action app-action-sm whitespace-nowrap"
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
