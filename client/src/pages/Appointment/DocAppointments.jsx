import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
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
import { formatTime12 } from "../../utils/time12";
import { formatSerial } from "../../utils/serial";

const FILTERS = [
  ["all", "All"],
  ["waiting", "Waiting"],
  ["completed", "Completed"],
  ["no_show", "No-show"],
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
  const [callingId, setCallingId] = useState(null);
  const [skippingId, setSkippingId] = useState(null);
  const [returningId, setReturningId] = useState(null);
  const [completeError, setCompleteError] = useState("");

  const { data, isLoading, isError, isSuccess, error, refetch } = useQuery({
    queryKey: ["doctorDay", date],
    queryFn: async () =>
      (await axiosSecure.get("/doctor/me/day", { params: { date } })).data,
    // On today, poll every 30s so patient cancellations appear live.
    // Otherwise, while waiting for a session to end, check each minute so the
    // end-of-session no-show button unlocks without a manual reload.
    refetchInterval: (query) => {
      if (query.queryKey[1] === dhakaToday()) return 30_000;
      const ns = query.state.data?.noShow;
      return ns && !ns.available && ns.sessionEnd && ns.remaining > 0 ? 60_000 : false;
    },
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
      queryClient.invalidateQueries({ queryKey: ["doctorHistory"] });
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
      queryClient.invalidateQueries({ queryKey: ["doctorHistory"] });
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

  const startMutation = useMutation({
    mutationFn: async ({ id }) =>
      (await axiosSecure.post(`/doctor/appointments/${id}/start`)).data,
    onMutate: ({ id }) => {
      setCallingId(id);
      setCompleteError("");
    },
    onSuccess: (_data, { id, targetDate }) => {
      queryClient.invalidateQueries({ queryKey: ["doctorDay", targetDate] });
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
    },
    onError: (err, { id, targetDate }) => {
      queryClient.invalidateQueries({ queryKey: ["doctorDay", targetDate] });
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
      const code = err?.response?.data?.error?.code;
      const msg = apiErrorMessage(err, "Could not call this patient in.");
      setCompleteError(msg);
      Swal.fire({
        title: code === "visit_in_progress" ? "Finish current visit first" : "Could not call in",
        text: msg,
        icon: code === "visit_in_progress" ? "info" : "error",
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setCallingId(null),
  });

  const returnMutation = useMutation({
    mutationFn: async ({ id }) =>
      (await axiosSecure.post(`/doctor/appointments/${id}/return`)).data,
    onMutate: ({ id }) => {
      setReturningId(id);
      setCompleteError("");
    },
    onSuccess: (_data, { id, targetDate }) => {
      queryClient.invalidateQueries({ queryKey: ["doctorDay", targetDate] });
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
    },
    onError: (err, { id, targetDate }) => {
      queryClient.invalidateQueries({ queryKey: ["doctorDay", targetDate] });
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
      const msg = apiErrorMessage(err, "Could not return this patient to the queue.");
      setCompleteError(msg);
      Swal.fire({
        title: "Could not return to queue",
        text: msg,
        icon: "error",
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setReturningId(null),
  });

  const skipMutation = useMutation({
    mutationFn: async ({ id }) =>
      (await axiosSecure.post(`/doctor/appointments/${id}/skip`)).data,
    onMutate: ({ id }) => {
      setSkippingId(id);
      setCompleteError("");
    },
    onSuccess: (_data, { id, targetDate }) => {
      queryClient.invalidateQueries({ queryKey: ["doctorDay", targetDate] });
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
    },
    onError: (err, { id, targetDate }) => {
      queryClient.invalidateQueries({ queryKey: ["doctorDay", targetDate] });
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
      const msg = apiErrorMessage(err, "Could not skip this patient.");
      setCompleteError(msg);
      Swal.fire({
        title: "Could not skip",
        text: msg,
        icon: "error",
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setSkippingId(null),
  });

  const handleCallIn = (apt) => {
    startMutation.mutate({ id: apt.id, targetDate: date });
  };

  const handleSkip = (apt) => {
    skipMutation.mutate({ id: apt.id, targetDate: date });
  };

  const handleReturnToQueue = (apt) => {
    returnMutation.mutate({ id: apt.id, targetDate: date });
  };

  const dayNoShowMutation = useMutation({
    mutationFn: async (targetDate) =>
      (await axiosSecure.post("/doctor/me/day/no-show", { date: targetDate })).data,
    onMutate: () => setCompleteError(""),
    onSuccess: async (resData) => {
      queryClient.invalidateQueries({ queryKey: ["doctorDay"] });
      queryClient.invalidateQueries({ queryKey: ["doctorHistory"] });
      queryClient.invalidateQueries({ queryKey: ["appointment"] });
      const marked = resData?.marked ?? 0;
      await Swal.fire({
        title: `Marked ${marked} as no-show`,
        icon: "success",
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: ["doctorDay"] });
      const msg = apiErrorMessage(err, "Could not mark no-shows.");
      setCompleteError(msg);
      Swal.fire({
        title: "Could not mark no-shows",
        text: msg,
        icon: "error",
        confirmButtonColor: "#147d78",
      });
    },
  });

  const handleMarkCompleted = async (apt) => {
    const result = await Swal.fire({
      title: "Mark as completed?",
      text: `Mark ${apt.patient?.fullName || "this patient"}'s appointment (Serial ${formatSerial(apt.serialNo)}) as completed?`,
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
  const isToday = date === today;
  const noShowLabel =
    isToday && isSuccess && data?.noShow?.available === false ? "Skipped" : "No-show";
  const emptyFilterWord =
    filter === "no_show" ? noShowLabel.toLowerCase() : filter;
  const canCallIn = isToday && !isSuspended;
  const showNowServing = isSuccess && canCallIn;
  const inProgressApt = useMemo(
    () => items.find((apt) => apt.status === "in_progress") ?? null,
    [items],
  );
  const nextWaitingId = useMemo(() => {
    const candidates = items.filter(
      (apt) => apt.status === "booked" || apt.status === "checked_in",
    );
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.serialNo - b.serialNo);
    return candidates[0].id;
  }, [items]);
  const canCompleteForDate = date <= today;
  const noShowInfo = isSuccess ? data?.noShow : null;
  const noShowRemaining = noShowInfo?.remaining ?? 0;
  const showNoShowPanel =
    Boolean(noShowInfo) &&
    canCompleteForDate &&
    noShowRemaining > 0 &&
    (noShowInfo.available || Boolean(noShowInfo.sessionEnd));

  const handleMarkDayNoShow = async () => {
    const remaining = noShowRemaining;
    const patientWord = remaining === 1 ? "patient" : "patients";
    const targetDate = date;
    const result = await Swal.fire({
      title: "Mark absent patients as no-show?",
      text: `${remaining} ${patientWord} still waiting for ${formatDateLabel(targetDate)} will be marked as no-show. If someone arrives late you can still mark them completed.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Yes, mark no-show",
      cancelButtonText: "Cancel",
    });
    if (result.isConfirmed) {
      dayNoShowMutation.mutate(targetDate);
    }
  };

  const grouped = useMemo(() => {
    const waiting = [];
    const completed = [];
    const noShow = [];
    const cancelled = [];

    for (const apt of items) {
      if (isWaitingAppointment(apt)) {
        waiting.push(apt);
      } else if (apt.status === "completed") {
        completed.push(apt);
      } else if (apt.status === "no_show") {
        noShow.push(apt);
      } else {
        cancelled.push(apt);
      }
    }

    const bySerial = (a, b) => a.serialNo - b.serialNo;
    waiting.sort(bySerial);
    completed.sort(bySerial);
    noShow.sort(bySerial);
    cancelled.sort(bySerial);

    const allSorted = [
      ...waiting,
      ...[...completed, ...noShow, ...cancelled].sort(bySerial),
    ];

    return {
      all: allSorted,
      waiting,
      completed,
      no_show: noShow,
      cancelled,
    };
  }, [items]);

  const counts = {
    all: grouped.all.length,
    waiting: grouped.waiting.length,
    completed: grouped.completed.length,
    no_show: grouped.no_show.length,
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
              {showNowServing && (
                <>
                  {" "}
                  &middot;{" "}
                  <span
                    className={`inline-flex items-center gap-1.5 tabular-nums ${
                      inProgressApt ? "font-semibold text-brand-strong" : "text-muted"
                    }`}
                  >
                    {inProgressApt && (
                      <span
                        aria-hidden="true"
                        className="inline-block w-2 h-2 rounded-full bg-brand"
                      />
                    )}
                    {inProgressApt
                      ? `Now serving serial ${formatSerial(inProgressApt.serialNo)}`
                      : "Nobody with you right now"}
                  </span>
                </>
              )}
            </>
          }
          action={
            <div className="flex items-center gap-1.5 bg-white border border-[rgb(16_42_46/0.1)] rounded-[12px] p-1 shadow-[0_1px_2px_rgb(16_42_46/0.04)]">
              <button
                type="button"
                onClick={() => handleDateChange(addDays(date, -1))}
                aria-label="Previous day"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-[9px] text-muted hover:text-ink hover:bg-canvas transition-colors cursor-pointer"
              >
                <HiOutlineChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>

              <div className="flex flex-1 sm:flex-initial min-w-0 items-center gap-2 px-2 min-h-[44px]">
                <label
                  htmlFor="doc-appointments-date"
                  className="inline-flex items-center gap-1.5 text-brand cursor-pointer"
                >
                  <HiOutlineCalendar className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="sr-only">Select appointment date</span>
                </label>
                {/* The heading already spells the date out; the picker shows it once here. */}
                <input
                  id="doc-appointments-date"
                  type="date"
                  value={date}
                  onChange={(e) => {
                    if (e.target.value) handleDateChange(e.target.value);
                  }}
                  className="w-full min-w-0 bg-transparent outline-none text-ink font-medium text-sm tabular-nums cursor-pointer"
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
                className="app-action app-action-secondary app-action-sm shrink-0"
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
                <span>{value === "no_show" ? noShowLabel : label}</span>
                {showStats && (
                  <span className="ml-1.5 tabular-nums">({counts[value]})</span>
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

        {showNoShowPanel && (
          <div
            role="region"
            aria-label="End-of-session no-show action"
            className="app-surface px-4 py-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-semibold text-ink tabular-nums">
                {noShowRemaining} {noShowRemaining === 1 ? "patient" : "patients"}{" "}
                {noShowInfo.available ? "did not come" : "still waiting"}
              </p>
              {!noShowInfo.available && noShowInfo.sessionEnd && (
                <p className="text-xs text-muted">
                  Available after your session ends at {formatTime12(noShowInfo.sessionEnd)}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={handleMarkDayNoShow}
              disabled={
                !noShowInfo.available ||
                isSuspended ||
                dayNoShowMutation.isPending ||
                completeMutation.isPending ||
                startMutation.isPending ||
                skipMutation.isPending ||
                returnMutation.isPending
              }
              className="app-action app-action-danger app-action-sm w-full sm:w-auto shrink-0"
            >
              {dayNoShowMutation.isPending
                ? "Marking…"
                : `Mark ${noShowRemaining} as no-show`}
            </button>
          </div>
        )}

        {data?.leave && (
          <div role="status" className="app-notice">
            You marked this day as a day off
            {data.leave.reason ? `: ${data.leave.reason}` : ""}. Patients cannot book it.
          </div>
        )}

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
            title={`No ${emptyFilterWord} appointments`}
            description={`There are no ${emptyFilterWord} appointments on ${formatDateLabel(date)}.`}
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
          <ul className="space-y-3" role="list">
            {visibleItems.map((apt) => {
              const isMuted = !isWaitingAppointment(apt);
              const isActionPending =
                completeMutation.isPending ||
                startMutation.isPending ||
                skipMutation.isPending ||
                returnMutation.isPending ||
                dayNoShowMutation.isPending;
              const isBusy = completeMutation.isPending && completingId === apt.id;
              const isCalling = startMutation.isPending && callingId === apt.id;
              const isSkipping = skipMutation.isPending && skippingId === apt.id;
              const isReturning = returnMutation.isPending && returningId === apt.id;

              return (
                <li key={apt.id}>
                  <PatientSlipCard
                    appointment={apt}
                    isMuted={isMuted}
                    allowComplete={canCompleteForDate && apt.date <= today}
                    isSuspended={isSuspended}
                    canCallIn={canCallIn}
                    isNextToCall={apt.id === nextWaitingId}
                    hasActiveVisit={Boolean(inProgressApt)}
                    onCallIn={handleCallIn}
                    isCalling={isCalling}
                    onSkip={handleSkip}
                    isSkipping={isSkipping}
                    onReturnToQueue={handleReturnToQueue}
                    isReturning={isReturning}
                    onComplete={handleMarkCompleted}
                    isCompleting={isBusy}
                    disableComplete={isActionPending}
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
