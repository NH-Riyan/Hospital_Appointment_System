import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import useT from "../../i18n/useT";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useFamily, { RELATION_LABELS } from "../../component/Family/useFamily";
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
  const { t } = useT();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const { self, members } = useFamily();
  const hasMembers = members.length > 0;
  const orderedPeople = self ? [self, ...members] : members;
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab") || "";
  const tab = VALID_TABS.has(rawTab) ? rawTab : "upcoming";
  const rawFor = searchParams.get("for") || "";
  const selectedPerson = hasMembers ? orderedPeople.find((p) => p.id === rawFor) || null : null;
  const selectedFor = selectedPerson ? selectedPerson.id : "";
  const setTab = (nextTab) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === "upcoming" || !VALID_TABS.has(nextTab)) {
      next.delete("tab");
    } else {
      next.set("tab", nextTab);
    }
    setSearchParams(next, { replace: true });
  };
  const setFor = (nextFor) => {
    const next = new URLSearchParams(searchParams);
    if (!nextFor) {
      next.delete("for");
    } else {
      next.set("for", nextFor);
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

  const filterByPerson = (items) => {
    if (!Array.isArray(items)) return [];
    if (!selectedFor) return items;
    return items.filter((apt) => apt.patient?.id === selectedFor);
  };

  const activeQuery = queriesByTab[tab];
  const appointments = filterByPerson(activeQuery.data);

  const cancelMutation = useMutation({
    mutationFn: async (id) => (await axiosSecure.post(`/appointments/${id}/cancel`)).data,
    onMutate: (id) => setCancellingId(id),
    onSuccess: async (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ["patientAppointments"] });
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
      queryClient.invalidateQueries({ queryKey: ["records"] });
      queryClient.invalidateQueries({ queryKey: ["doctor"] });
      await Swal.fire({
        title: t("Cancelled"),
        text: t("Your appointment has been cancelled."),
        icon: "success",
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err, id) => {
      queryClient.invalidateQueries({ queryKey: ["patientAppointments"] });
      queryClient.invalidateQueries({ queryKey: ["appointment", id] });
      Swal.fire({
        title: t("Could not cancel"),
        text: apiErrorMessage(err, t("Failed to cancel the appointment.")),
        icon: "error",
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setCancellingId(null),
  });

  const handleCancel = async (apt) => {
    if (cancelMutation.isPending) return;
    const result = await Swal.fire({
      title: t("Cancel appointment?"),
      text: t("Are you sure you want to cancel this appointment? Your serial number will not be reused."),
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: t("Yes, cancel it"),
      cancelButtonText: t("No, keep it"),
    });
    if (result.isConfirmed) {
      cancelMutation.mutate(apt.id);
    }
  };

  const nextUpId = tab === "upcoming" && appointments.length > 0 ? appointments[0].id : null;
  const monthGroups = groupAppointmentsByMonth(appointments);

  const upcomingCount = filterByPerson(upcomingQuery.data).length;

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title={t("My appointments")}
          description={t("Your visit tickets, queue status, and consultation history.")}
          action={
            <Link to="/" className="app-action">
              {t("Book a doctor")}
            </Link>
          }
        />

        <MyWaitlist />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="app-tabs w-full sm:w-auto" role="tablist" aria-label={t("Appointment filter")}>
            {TABS.map(([value, label]) => {
              const q = queriesByTab[value];
              const count = q.isSuccess ? filterByPerson(q.data).length : null;
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={tab === value}
                  onClick={() => setTab(value)}
                  className="app-tab flex-1 sm:flex-initial"
                >
                  <span>{t(label)}</span>
                  {count !== null && (
                    <span className="ml-1.5 text-muted tabular-nums">({count})</span>
                  )}
                </button>
              );
            })}
          </div>

          {hasMembers && (
            <div className="flex w-full sm:w-auto items-center gap-2.5">
              <label htmlFor="appointments-for-filter" className="sr-only">
                {t("Showing")}
              </label>
              <select
                id="appointments-for-filter"
                className="app-select flex-1 min-w-0 sm:flex-initial sm:w-auto sm:min-w-[180px]"
                value={selectedFor}
                onChange={(e) => setFor(e.target.value)}
              >
                <option value="">{t("Everyone")}</option>
                {orderedPeople.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.relation === "self"
                      ? t("{name} (You)", { name: person.fullName })
                      : `${person.fullName} (${t(RELATION_LABELS[person.relation] || person.relation)})`}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {activeQuery.isLoading ? (
          <AppointmentListSkeleton />
        ) : activeQuery.isError ? (
          <ErrorState title={t("Failed to load your appointments")} onRetry={activeQuery.refetch} />
        ) : appointments.length === 0 ? (
          <EmptyState
            title={t(EMPTY_COPY[tab][0])}
            description={
              selectedPerson
                ? t("No items for {name}.", { name: selectedPerson.fullName })
                : t(EMPTY_COPY[tab][1])
            }
            action={
              selectedPerson ? (
                <button
                  type="button"
                  onClick={() => setFor("")}
                  className="app-action app-action-secondary mt-2"
                >
                  {t("Show everyone")}
                </button>
              ) : tab === "cancelled" && upcomingCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setTab("upcoming")}
                  className="app-action app-action-secondary mt-2"
                >
                  {t("View upcoming ({count})", { count: upcomingCount })}
                </button>
              ) : (
                <Link
                  to="/"
                  className={`app-action mt-2 ${tab === "upcoming" ? "" : "app-action-secondary"}`}
                >
                  {t("Book a doctor")}
                </Link>
              )
            }
          />
        ) : (
          <div className="space-y-6">
            {monthGroups.map((group) => (
              <section key={group.label} className="space-y-3" aria-label={group.label}>
                <h2 className="text-sm font-semibold text-muted px-0.5">{group.label}</h2>
                <ul className="space-y-3" role="list">
                  {group.items.map((apt) => {
                    const forName =
                      !selectedFor && hasMembers && self && apt.patient?.id && apt.patient.id !== self.id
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
