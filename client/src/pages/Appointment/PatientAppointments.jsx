import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useFamily from "../../component/Family/useFamily";
import { EmptyState, ErrorState, PageHeader } from "../../component/UI";
import { AppointmentListSkeleton } from "../../component/Appointment/AppointmentSkeletons";
import NextUpCard from "../../component/Appointment/NextUpCard";
import MyWaitlist from "../../component/Waitlist/MyWaitlist";
import { apiErrorMessage } from "../../utils/dhakaDate";
import { isActiveToday } from "../../utils/appointments";
import { groupAppointmentsByMonth } from "../../utils/appointmentDisplay";

const TABS = [
  ["upcoming", "Upcoming"],
  ["completed", "Past"],
  ["cancelled", "Cancelled"],
];

const VALID_TABS = new Set(TABS.map(([v]) => v));

const EMPTY_COPY = {
  upcoming: [
    "No upcoming appointments",
    "Book a doctor to receive your serial number and estimated visit time.",
  ],
  completed: [
    "No past visits yet",
    "Completed appointments and visit summaries will appear here.",
  ],
  cancelled: [
    "No cancelled appointments",
    "Any booking you cancel will remain here for reference.",
  ],
};

const firstName = (fullName) => (fullName || "").trim().split(/\s+/)[0] || "";

const PatientAppointments = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const { self, members } = useFamily();
  const hasMembers = members.length > 0;
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab") || "";
  const tab = VALID_TABS.has(rawTab) ? rawTab : "upcoming";
  const setTab = (nextTab) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === "upcoming" || !VALID_TABS.has(nextTab)) {
      next.delete("tab");
    } else {
      next.set("tab", nextTab);
    }
    setSearchParams(next, { replace: true });
  };
  const [cancellingId, setCancellingId] = useState(null);

  const upcomingQuery = useQuery({
    queryKey: ["patientAppointments", "upcoming"],
    queryFn: async () =>
      (await axiosSecure.get("/appointments/mine", { params: { tab: "upcoming" } })).data,
    refetchInterval: (query) => {
      const items = query.state.data;
      if (!Array.isArray(items)) return false;
      const now = new Date();
      return items.some((apt) => isActiveToday(apt, now)) ? 60_000 : false;
    },
    refetchOnWindowFocus: true,
  });

  const completedQuery = useQuery({
    queryKey: ["patientAppointments", "completed"],
    queryFn: async () =>
      (await axiosSecure.get("/appointments/mine", { params: { tab: "completed" } })).data,
    refetchOnWindowFocus: true,
  });

  const cancelledQuery = useQuery({
    queryKey: ["patientAppointments", "cancelled"],
    queryFn: async () =>
      (await axiosSecure.get("/appointments/mine", { params: { tab: "cancelled" } })).data,
    refetchOnWindowFocus: true,
  });

  const queriesByTab = {
    upcoming: upcomingQuery,
    completed: completedQuery,
    cancelled: cancelledQuery,
  };

  const activeQuery = queriesByTab[tab];
  const appointments = activeQuery.data ?? [];

  const cancelMutation = useMutation({
    mutationFn: async (id) => (await axiosSecure.post(`/appointments/${id}/cancel`)).data,
    onMutate: (id) => setCancellingId(id),
    onSuccess: async (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ["patientAppointments"] });
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
      queryClient.invalidateQueries({ queryKey: ["records"] });
      queryClient.invalidateQueries({ queryKey: ["doctor"] });
      await Swal.fire({
        title: "Cancelled",
        text: "Your appointment has been cancelled.",
        icon: "success",
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err, id) => {
      queryClient.invalidateQueries({ queryKey: ["patientAppointments"] });
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
      Swal.fire({
        title: "Could not cancel",
        text: apiErrorMessage(err, "Failed to cancel the appointment."),
        icon: "error",
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setCancellingId(null),
  });

  const handleCancel = async (apt) => {
    if (cancelMutation.isPending) return;
    const result = await Swal.fire({
      title: "Cancel appointment?",
      text: "Are you sure you want to cancel this appointment? Your serial number will not be reused.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Yes, cancel it",
      cancelButtonText: "No, keep it",
    });
    if (result.isConfirmed) {
      cancelMutation.mutate(apt.id);
    }
  };

  const nextUpId = tab === "upcoming" && appointments.length > 0 ? appointments[0].id : null;
  const monthGroups = groupAppointmentsByMonth(appointments);

  const upcomingCount = upcomingQuery.data?.length ?? 0;

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="My appointments"
          description="Your visit tickets, queue status, and consultation history."
          action={
            <Link to="/" className="app-action">
              Book a doctor
            </Link>
          }
        />

        <MyWaitlist />

        <div>
          <div className="app-tabs w-full sm:w-auto" role="tablist" aria-label="Appointment filter">
            {TABS.map(([value, label]) => {
              const q = queriesByTab[value];
              const count = q.isSuccess ? q.data.length : null;
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={tab === value}
                  onClick={() => setTab(value)}
                  className="app-tab flex-1 sm:flex-initial"
                >
                  <span>{label}</span>
                  {count !== null && (
                    <span className="ml-1.5 text-muted tabular-nums">({count})</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {activeQuery.isLoading ? (
          <AppointmentListSkeleton />
        ) : activeQuery.isError ? (
          <ErrorState title="Failed to load your appointments" onRetry={activeQuery.refetch} />
        ) : appointments.length === 0 ? (
          <EmptyState
            title={EMPTY_COPY[tab][0]}
            description={EMPTY_COPY[tab][1]}
            action={
              tab === "cancelled" && upcomingCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setTab("upcoming")}
                  className="app-action app-action-secondary mt-2"
                >
                  View upcoming ({upcomingCount})
                </button>
              ) : (
                <Link
                  to="/"
                  className={`app-action mt-2 ${tab === "upcoming" ? "" : "app-action-secondary"}`}
                >
                  Book a doctor
                </Link>
              )
            }
          />
        ) : (
          <div className="space-y-6 max-w-5xl">
            {monthGroups.map((group) => (
              <section key={group.label} className="space-y-3" aria-label={group.label}>
                <h2 className="text-sm font-semibold text-muted px-0.5">{group.label}</h2>
                <ul className="space-y-3" role="list">
                  {group.items.map((apt) => {
                    const forName =
                      hasMembers && self && apt.patient?.id && apt.patient.id !== self.id
                        ? firstName(apt.patient.fullName)
                        : undefined;
                    return (
                      <li key={apt.id}>
                        <NextUpCard
                          appointment={apt}
                          isNextUp={apt.id === nextUpId}
                          forName={forName}
                          onCancel={handleCancel}
                          isCancelling={cancelMutation.isPending && cancellingId === apt.id}
                          disableCancel={cancelMutation.isPending}
                        />
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default PatientAppointments;
