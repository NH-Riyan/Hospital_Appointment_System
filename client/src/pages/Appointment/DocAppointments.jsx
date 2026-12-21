import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import {
  HiOutlineCalendar,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
  HiOutlineExclamationTriangle,
} from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useMe from "../../component/Hooks/useMe";
import PatientSlipCard, {
  isWaitingAppointment,
} from "../../component/Doctor/PatientSlipCard";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "../../component/UI";
import { formatLongDate } from "../../utils/appointmentDisplay";
import {
  addDays,
  apiErrorMessage,
  dhakaToday,
  formatDateLabel,
} from "../../utils/dhakaDate";

const FILTERS = [
  ["all", "All"],
  ["waiting", "Waiting"],
  ["completed", "Completed"],
  ["cancelled", "Cancelled"],
];

const DocAppointments = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const { me } = useMe();
  const today = dhakaToday();
  const [date, setDate] = useState(today);
  const [filter, setFilter] = useState("all");
  const [completingId, setCompletingId] = useState(null);
  const [completeError, setCompleteError] = useState("");

  const { data, isLoading, isError, isSuccess, error, refetch } = useQuery({
    queryKey: ["doctorDay", date],
    queryFn: async () =>
      (await axiosSecure.get("/doctor/me/day", { params: { date } })).data,
  });

  const { data: profile } = useQuery({
    queryKey: ["doctorProfile"],
    queryFn: async () => (await axiosSecure.get("/doctor/me/profile")).data,
  });

  const completeMutation = useMutation({
    mutationFn: async (id) =>
      (await axiosSecure.post(`/doctor/appointments/${id}/complete`)).data,
    onMutate: (id) => {
      setCompletingId(id);
      setCompleteError("");
    },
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
      const msg = apiErrorMessage(err, "Failed to complete the appointment.");
      setCompleteError(msg);
      Swal.fire({
        title: "Could not complete",
        text: msg,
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
      cancelButtonColor: "#52686d",
      confirmButtonText: "Yes, mark completed",
      cancelButtonText: "Cancel",
    });
    if (result.isConfirmed) {
      completeMutation.mutate(apt.id);
    }
  };

  const effectiveStatus = profile?.status || me?.doctorStatus;
  const isSuspended = effectiveStatus === "suspended";
  const items = useMemo(() => data?.items ?? [], [data]);
  const stats = data?.stats;
  const showStats = isSuccess && Boolean(stats);
  const canCompleteForDate = date <= today;

  const grouped = useMemo(() => {
    const waiting = [];
    const completed = [];
    const cancelled = [];

    for (const apt of items) {
      if (isWaitingAppointment(apt)) {
        waiting.push(apt);
      } else if (apt.status === "completed") {
        completed.push(apt);
      } else {
        cancelled.push(apt);
      }
    }

    const bySerial = (a, b) => a.serialNo - b.serialNo;
    waiting.sort(bySerial);
    completed.sort(bySerial);
    cancelled.sort(bySerial);

    const allSorted = [
      ...waiting,
      ...[...completed, ...cancelled].sort(bySerial),
    ];

    return {
      all: allSorted,
      waiting,
      completed,
      cancelled,
    };
  }, [items]);

  const counts = {
    all: grouped.all.length,
    waiting: grouped.waiting.length,
    completed: grouped.completed.length,
    cancelled: grouped.cancelled.length,
  };

  const visibleItems = grouped[filter] ?? grouped.all;

  const handleDateChange = (nextDate) => {
    setCompleteError("");
    setDate(nextDate);
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Daily queue"
          description={
            <>
              {formatLongDate(date)}
              {showStats && (
                <>
                  {" "}
                  &middot;{" "}
                  <span className="tabular-nums">
                    {stats.total} {stats.total === 1 ? "appointment" : "appointments"}
                  </span>
                </>
              )}
            </>
          }
          action={
            <div className="flex flex-wrap items-center gap-1.5 bg-white border border-[rgb(16_42_46/0.1)] rounded-[12px] p-1 shadow-[0_1px_2px_rgb(16_42_46/0.04)]">
              <button
                type="button"
                onClick={() => handleDateChange(addDays(date, -1))}
                aria-label="Previous day"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-[9px] text-muted hover:text-ink hover:bg-canvas transition-colors cursor-pointer"
              >
                <HiOutlineChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>

              <div className="flex items-center gap-2 px-2 min-h-[44px]">
                <label
                  htmlFor="doc-appointments-date"
                  className="inline-flex items-center gap-1.5 text-brand cursor-pointer"
                >
                  <HiOutlineCalendar className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="sr-only">Select appointment date</span>
                </label>
                <span className="hidden sm:inline text-sm font-semibold text-ink whitespace-nowrap">
                  {formatDateLabel(date)}
                </span>
                <input
                  id="doc-appointments-date"
                  type="date"
                  value={date}
                  onChange={(e) => {
                    if (e.target.value) handleDateChange(e.target.value);
                  }}
                  className="bg-transparent outline-none text-ink font-medium text-sm tabular-nums cursor-pointer"
                />
              </div>

              <button
                type="button"
                onClick={() => handleDateChange(addDays(date, 1))}
                aria-label="Next day"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-[9px] text-muted hover:text-ink hover:bg-canvas transition-colors cursor-pointer"
              >
                <HiOutlineChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                disabled={date === today}
                onClick={() => handleDateChange(today)}
                className="app-action app-action-secondary app-action-sm"
              >
                Today
              </button>
            </div>
          }
        />

        {isSuspended && (
          <div role="status" className="app-notice app-notice-danger flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <HiOutlineExclamationTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold">Account suspended</p>
                <p className="text-sm">
                  Your profile is suspended. New patient bookings and queue completion actions are disabled.
                </p>
              </div>
            </div>
            <Link to="/dashboard/profile" className="app-action app-action-secondary app-action-sm shrink-0">
              View profile
            </Link>
          </div>
        )}

        {completeError && (
          <div role="alert" className="app-notice app-notice-danger">
            {completeError}
          </div>
        )}

        {/* Segmented filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="app-tabs w-full sm:w-auto" role="tablist" aria-label="Queue filter">
            {FILTERS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={filter === value}
                onClick={() => setFilter(value)}
                className="app-tab flex-1 sm:flex-initial"
              >
                <span>{label}</span>
                {showStats && (
                  <span className="ml-1.5 text-muted tabular-nums">({counts[value]})</span>
                )}
              </button>
            ))}
          </div>

          {date > today && (
            <p className="text-sm text-muted">
              Future date — visits can be marked completed on or after {formatDateLabel(date)}.
            </p>
          )}
        </div>

        {/* Queue list */}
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
            description={`No appointments are scheduled for ${formatLongDate(date)}.`}
            action={
              date !== today ? (
                <button
                  type="button"
                  onClick={() => handleDateChange(today)}
                  className="app-action app-action-secondary mt-2"
                >
                  Jump to today
                </button>
              ) : undefined
            }
          />
        ) : visibleItems.length === 0 ? (
          <EmptyState
            title={`No ${filter} appointments`}
            description={`There are no ${filter} appointments on ${formatDateLabel(date)}.`}
            action={
              <button
                type="button"
                onClick={() => setFilter("all")}
                className="app-action app-action-secondary mt-2"
              >
                Show all ({counts.all})
              </button>
            }
          />
        ) : (
          <ul className="space-y-3 max-w-5xl" role="list">
            {visibleItems.map((apt) => {
              const isMuted = !isWaitingAppointment(apt);
              const isBusy = completeMutation.isPending && completingId === apt.id;

              return (
                <li key={apt.id}>
                  <PatientSlipCard
                    appointment={apt}
                    isMuted={isMuted}
                    allowComplete={canCompleteForDate && apt.date <= today}
                    isSuspended={isSuspended}
                    onComplete={handleMarkCompleted}
                    isCompleting={isBusy}
                    disableComplete={completeMutation.isPending}
                    showRecordsDisclosure
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};

export default DocAppointments;
