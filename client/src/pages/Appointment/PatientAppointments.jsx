/* eslint-disable react/prop-types */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { HiChevronRight } from "react-icons/hi2";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from "../../component/UI";
import { formatDateLabel, formatTaka } from "../../utils/dhakaDate";
import { STATUS_LABEL, STATUS_TONE } from "../../utils/appointments";

const TABS = [
  ["upcoming", "Upcoming"],
  ["completed", "Completed"],
  ["cancelled", "Cancelled"],
];

const EMPTY_TEXT = {
  upcoming: ["No upcoming appointments", "You don't have any scheduled visits at the moment."],
  completed: ["No completed visits yet", "Visits you have attended will appear here."],
  cancelled: ["No cancelled appointments", "Appointments you cancel will appear here."],
};

const DoctorIdentity = ({ doctor }) => (
  <div className="flex items-center gap-3 min-w-0">
    {doctor.photoUrl ? (
      <img
        src={doctor.photoUrl}
        alt={doctor.name}
        className="w-10 h-10 rounded-full object-cover border border-line shrink-0"
      />
    ) : (
      <div
        aria-hidden="true"
        className="w-10 h-10 rounded-full bg-brand-soft text-brand flex items-center justify-center text-sm font-bold shrink-0"
      >
        {doctor.name?.charAt(0)}
      </div>
    )}
    <div className="min-w-0">
      <p className="font-semibold text-ink text-sm truncate">{doctor.name}</p>
      <p className="text-xs text-muted truncate">{doctor.specialty || "General"}</p>
    </div>
  </div>
);

const PatientAppointments = () => {
  const axiosSecure = useAxiosSecure();
  const navigate = useNavigate();
  const [tab, setTab] = useState("upcoming");

  const { data: appointments = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["patientAppointments", tab],
    queryFn: async () => (await axiosSecure.get("/appointments/mine", { params: { tab } })).data,
    refetchOnWindowFocus: true,
  });

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content">
        <PageHeader
          title="My appointments"
          description="Manage your consultations and review past visits."
        />

        <div className="mb-6">
          <div className="app-tabs" role="tablist" aria-label="Appointment filter">
            {TABS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className="app-tab"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <LoadingState label="Loading your appointments" />
        ) : isError ? (
          <ErrorState title="Failed to load your appointments" onRetry={refetch} />
        ) : appointments.length === 0 ? (
          <EmptyState title={EMPTY_TEXT[tab][0]} description={EMPTY_TEXT[tab][1]} />
        ) : (
          <>
            <div className="hidden md:block app-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Doctor</th>
                    <th>Date</th>
                    <th>Est. time</th>
                    <th>Serial</th>
                    <th>Fee</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {appointments.map((apt) => (
                    <tr key={apt.id}>
                      <td>
                        <DoctorIdentity doctor={apt.doctor} />
                      </td>
                      <td className="text-sm text-ink whitespace-nowrap">
                        {formatDateLabel(apt.date)}
                      </td>
                      <td className="text-sm text-muted whitespace-nowrap">
                        {apt.estimatedTime || "To be announced"}
                      </td>
                      <td className="text-sm font-bold text-navy whitespace-nowrap">
                        {apt.serialNo}
                      </td>
                      <td className="text-sm font-medium text-ink whitespace-nowrap">
                        {formatTaka(apt.fee)}
                      </td>
                      <td>
                        <StatusBadge tone={STATUS_TONE[apt.status]}>
                          {STATUS_LABEL[apt.status] || apt.status}
                        </StatusBadge>
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => navigate(`/appointment-details/${apt.id}`)}
                          className="app-action app-action-secondary app-action-sm"
                        >
                          View details
                          <HiChevronRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="md:hidden app-surface divide-y divide-line">
              {appointments.map((apt) => (
                <li key={apt.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <DoctorIdentity doctor={apt.doctor} />
                    <StatusBadge tone={STATUS_TONE[apt.status]}>
                      {STATUS_LABEL[apt.status] || apt.status}
                    </StatusBadge>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted">Serial</dt>
                      <dd className="font-bold text-navy tabular-nums">{apt.serialNo}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Fee</dt>
                      <dd className="font-semibold text-ink tabular-nums">{formatTaka(apt.fee)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Date</dt>
                      <dd className="font-medium text-ink">{formatDateLabel(apt.date)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted">Est. time</dt>
                      <dd className="text-ink">{apt.estimatedTime || "To be announced"}</dd>
                    </div>
                  </dl>
                  <button
                    type="button"
                    onClick={() => navigate(`/appointment-details/${apt.id}`)}
                    className="app-action app-action-secondary app-action-sm w-full"
                  >
                    View details
                    <HiChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
};

export default PatientAppointments;
