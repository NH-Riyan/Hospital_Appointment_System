import { useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import {
  HiOutlineDocumentText,
  HiOutlineExclamationTriangle,
  HiOutlineInformationCircle,
} from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useMe from "../../component/Hooks/useMe";
import PatientSlipCard, {
  isWaitingAppointment,
} from "../../component/Doctor/PatientSlipCard";
import { countMissingChecklist } from "../../component/Doctor/doctorProfileUtils";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import { STATUS_LABEL, STATUS_TONE, displayStatus } from "../../utils/appointments";
import {
  formatLongDate,
  visitTypeLabel,
} from "../../utils/appointmentDisplay";
import { apiErrorMessage, dhakaToday } from "../../utils/dhakaDate";
import { doctorDisplayName } from "../../utils/doctorName";
import { formatTime12 } from "../../utils/time12";
import { formatSerial } from "../../utils/serial";

function DoctorStatusBanner({ profile, fallbackStatus }) {
  const status = profile?.status || fallbackStatus;
  if (!status || status === "approved") return null;

  if (status === "suspended") {
    return (
      <div role="status" className="app-notice app-notice-danger flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <HiOutlineExclamationTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="font-semibold">Account suspended</p>
            <p className="text-sm">
              Your profile is hidden from patient search and booking-related actions are disabled. Contact an administrator for assistance.
            </p>
          </div>
        </div>
        <Link to="/dashboard/profile" className="app-action app-action-secondary app-action-sm shrink-0">
          View profile
        </Link>
      </div>
    );
  }

  if (status === "rejected") {
    return (
      <div role="status" className="app-notice app-notice-danger flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <HiOutlineExclamationTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">Verification rejected</p>
            {profile?.rejectionReason ? (
              <p className="text-sm">
                <span className="font-semibold">Reason:</span> {profile.rejectionReason}
              </p>
            ) : (
              <p className="text-sm">
                Update your details and resubmit your profile for verification.
              </p>
            )}
          </div>
        </div>
        <Link to="/dashboard/profile" className="app-action app-action-secondary app-action-sm shrink-0">
          Update and resubmit
        </Link>
      </div>
    );
  }

  if (status === "pending") {
    return (
      <div role="status" className="app-notice app-notice-warning flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <HiOutlineInformationCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="font-semibold">Verification under review</p>
            <p className="text-sm">
              An administrator is reviewing your credentials. Patients can book with you once your profile is approved.
            </p>
          </div>
        </div>
        <Link to="/dashboard/profile" className="app-action app-action-secondary app-action-sm shrink-0">
          View profile
        </Link>
      </div>
    );
  }

  const missingCount = countMissingChecklist(profile?.missing);
  return (
    <div role="status" className="app-notice app-notice-warning flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3">
        <HiOutlineInformationCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-0.5">
          <p className="font-semibold">Profile draft — not yet listed</p>
          <p className="text-sm">
            {missingCount > 0
              ? `Complete ${missingCount} remaining ${missingCount === 1 ? "item" : "items"} and submit your profile for verification.`
              : "All required items are saved. Submit your profile for administrator review."}
          </p>
        </div>
      </div>
      <Link to="/dashboard/profile" className="app-action app-action-sm shrink-0">
        Complete profile
      </Link>
    </div>
  );
}

const DocHome = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const { me } = useMe();
  const today = dhakaToday();
  const [completingId, setCompletingId] = useState(null);
  const [completeError, setCompleteError] = useState("");

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["doctorDay", today],
    queryFn: async () =>
      (await axiosSecure.get("/doctor/me/day", { params: { date: today } })).data,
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

  if (isLoading) {
    return (
      <div className="bg-canvas min-h-screen">
        <div className="app-content">
          <LoadingState label="Loading today's overview" />
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="bg-canvas min-h-screen">
        <div className="app-content">
          <ErrorState
            title="Failed to load today's overview"
            description={apiErrorMessage(error, "Check your connection and try again.")}
            onRetry={refetch}
          />
        </div>
      </div>
    );
  }

  const effectiveStatus = profile?.status || me?.doctorStatus;
  const isSuspended = effectiveStatus === "suspended";
  const displayDate = data?.date || today;
  const stats = data?.stats ?? {
    total: 0,
    completed: 0,
    waiting: 0,
    reportReviews: 0,
    cancelled: 0,
    noShow: 0,
  };

  const items = data?.items ?? [];
  const waitingItems = items.filter(isWaitingAppointment);
  const otherItems = items.filter((a) => !isWaitingAppointment(a));
  const upNext = waitingItems[0] ?? null;
  const restQueue = upNext ? [...waitingItems.slice(1), ...otherItems] : items;

  const statTiles = [
    { label: "Booked", value: stats.total },
    { label: "Completed", value: stats.completed },
    { label: "Waiting", value: stats.waiting },
    { label: "Report reviews", value: stats.reportReviews },
    { label: "Cancelled", value: stats.cancelled },
  ];

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title={doctorDisplayName(me?.name)}
          description={formatLongDate(displayDate)}
          action={
            isSuspended ? (
              <Link to="/dashboard/profile" className="app-action app-action-secondary">
                View profile
              </Link>
            ) : undefined
          }
        />

        <DoctorStatusBanner profile={profile} fallbackStatus={me?.doctorStatus} />

        {/* 5 compact stat tiles; a row of zeros says nothing the empty state doesn't. */}
        {items.length > 0 && (
        <section aria-label="Today's summary">
          <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2">
            {statTiles.map((tile) => (
              <div key={tile.label} className="app-stat-tile">
                <dt>{tile.label}</dt>
                <dd>{tile.value}</dd>
              </div>
            ))}
          </dl>
        </section>
        )}

        {completeError && (
          <div role="alert" className="app-notice app-notice-danger">
            {completeError}
          </div>
        )}

        {!isSuspended && (
          <>
            {items.length === 0 ? (
              <EmptyState
                title="No appointments today"
                description="You have no patients scheduled for today. Other dates are in the daily queue."
                action={
                  <Link to="/appointments" className="app-action app-action-secondary app-action-sm">
                    View daily queue
                  </Link>
                }
              />
            ) : (
              <div className="space-y-6">
                {/* Up next */}
                <section className="space-y-3" aria-labelledby="doc-up-next-heading">
                  <div className="flex items-center justify-between gap-3">
                    <h2 id="doc-up-next-heading" className="app-section-title">
                      Up next
                    </h2>
                    {waitingItems.length > 0 && (
                      <span className="text-sm text-muted tabular-nums">
                        {waitingItems.length} waiting today
                      </span>
                    )}
                  </div>

                  {upNext ? (
                    <PatientSlipCard
                      appointment={upNext}
                      isNextUp
                      allowComplete
                      isSuspended={false}
                      onComplete={handleMarkCompleted}
                      isCompleting={completeMutation.isPending && completingId === upNext.id}
                      disableComplete={completeMutation.isPending}
                      showRecordsDisclosure
                    />
                  ) : (
                    <div className="app-surface p-5 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="font-semibold text-ink">
                          All appointments for today are wrapped up
                        </p>
                        <p className="text-sm text-muted mt-0.5 tabular-nums">
                          {[`${stats.completed} completed`, stats.noShow > 0 && `${stats.noShow} no-show`, stats.cancelled > 0 && `${stats.cancelled} cancelled`].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <Link to="/appointments" className="app-action app-action-secondary app-action-sm">
                        View daily queue
                      </Link>
                    </div>
                  )}
                </section>

                {/* Rest of today's queue */}
                {restQueue.length > 0 && (
                  <section className="space-y-3" aria-labelledby="doc-rest-queue-heading">
                    <div className="flex items-center justify-between gap-3">
                      <h2 id="doc-rest-queue-heading" className="app-section-title">
                        {upNext ? "Rest of today's queue" : "Today's appointments"}
                      </h2>
                      <Link to="/appointments" className="app-link text-sm">
                        Manage queue
                      </Link>
                    </div>

                    <ul className="app-surface divide-y divide-line" role="list">
                      {restQueue.map((apt) => {
                        const isCancelled = apt.status === "cancelled";
                        const isMuted = !isWaitingAppointment(apt);
                        const shownStatus = displayStatus(apt);
                        const est = apt.estimatedTime ? formatTime12(apt.estimatedTime) : "";
                        const recCount = apt.records?.length ?? 0;

                        return (
                          <li
                            key={apt.id}
                            className={`px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                              isMuted ? "bg-[#fafcfb]" : ""
                            }`}
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <span
                                className={`inline-flex items-center justify-center min-w-[42px] h-9 px-2 rounded-[10px] font-display text-sm font-bold tabular-nums shrink-0 ${
                                  isMuted
                                    ? "bg-canvas border border-line text-muted"
                                    : "bg-brand-soft border border-[rgb(20_125_120/0.2)] text-brand-strong"
                                } ${isCancelled ? "line-through" : ""}`}
                              >
                                {formatSerial(apt.serialNo)}
                              </span>

                              <div className="min-w-0">
                                <p
                                  className={`text-[15px] font-semibold truncate ${
                                    isMuted ? "text-muted" : "text-ink"
                                  }`}
                                >
                                  {apt.patient?.fullName || "Patient"}
                                </p>
                                <p className="text-[13px] text-muted flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums">
                                  {apt.patient?.patientCode && (
                                    <span className="tabular-nums">{apt.patient.patientCode}</span>
                                  )}
                                  <span>{visitTypeLabel(apt.type)}</span>
                                  {est && <span>~{est}</span>}
                                  {recCount > 0 && (
                                    <span className="inline-flex items-center gap-1">
                                      <HiOutlineDocumentText className="w-3.5 h-3.5" aria-hidden="true" />
                                      {recCount}
                                    </span>
                                  )}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                              <StatusBadge tone={STATUS_TONE[shownStatus]}>
                                {STATUS_LABEL[shownStatus] || apt.status}
                              </StatusBadge>
                              <Link
                                to={`/appointment-details/${apt.id}`}
                                className="app-action app-action-secondary app-action-sm"
                              >
                                View details
                              </Link>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default DocHome;
