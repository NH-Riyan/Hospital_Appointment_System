/* eslint-disable react/prop-types */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import useMe from "../Hooks/useMe";
import { HiOutlineCalendar } from "react-icons/hi";
import { MdVerified } from "react-icons/md";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from "../UI";
import { formatDateLabel, formatTaka } from "../../utils/dhakaDate";
import { STATUS_LABEL, STATUS_TONE } from "../../utils/appointments";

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
        className="w-10 h-10 rounded-full bg-brand-soft text-brand flex items-center justify-center font-bold text-sm shrink-0"
      >
        {doctor.name?.charAt(0)}
      </div>
    )}
    <div className="min-w-0">
      <div className="flex items-center gap-1.5">
        <p className="font-semibold text-ink text-sm truncate">{doctor.name}</p>
        <MdVerified className="w-4 h-4 text-brand shrink-0" aria-label="Verified doctor" />
      </div>
      <p className="text-xs text-muted truncate">{doctor.specialty || "General"}</p>
    </div>
  </div>
);

const PatientHistory = () => {
  const axiosSecure = useAxiosSecure();
  const navigate = useNavigate();

  // Reuses the "completed" tab (completed + no-show visits), newest first.
  const { data: appointments = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["patientAppointments", "completed"],
    queryFn: async () => (await axiosSecure.get("/appointments/mine", { params: { tab: "completed" } })).data,
  });

  const groups = useMemo(() => {
    const byDate = new Map();
    for (const apt of appointments) {
      if (!byDate.has(apt.date)) byDate.set(apt.date, []);
      byDate.get(apt.date).push(apt);
    }
    return [...byDate.entries()].sort(([a], [b]) => b.localeCompare(a));
  }, [appointments]);

  return (
    <div className="app-content">
      <PageHeader
        title="My history"
        description="A record of your completed appointments."
      />

      <dl className="app-stats mb-6 max-w-xs">
        <div className="app-stat">
          <dt>Total visits</dt>
          <dd>{appointments.length}</dd>
        </div>
      </dl>

      {isLoading ? (
        <LoadingState label="Loading your history" />
      ) : isError ? (
        <ErrorState title="Failed to load your history" onRetry={refetch} />
      ) : groups.length === 0 ? (
        <EmptyState title="No visit history yet" description="Completed appointments will appear here once your visit is done." />
      ) : (
        <div className="space-y-8">
          {groups.map(([dateKey, list]) => (
            <section key={dateKey} className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="app-section-title flex items-center gap-2">
                  <HiOutlineCalendar className="w-5 h-5 text-brand shrink-0" aria-hidden="true" />
                  {formatDateLabel(dateKey)}
                </h2>
                <span className="text-xs text-muted font-medium whitespace-nowrap">
                  {list.length} appointment{list.length !== 1 ? "s" : ""}
                </span>
              </div>

              <div className="hidden md:block app-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Doctor</th>
                      <th>Serial</th>
                      <th>Fee</th>
                      <th>Status</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((apt) => (
                      <tr key={apt.id}>
                        <td>
                          <DoctorIdentity doctor={apt.doctor} />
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
                            onClick={() => navigate(`/dashboard/history-details/${apt.id}`)}
                            className="app-action app-action-secondary app-action-sm"
                          >
                            View details
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="md:hidden app-surface divide-y divide-line">
                {list.map((apt) => (
                  <li key={apt.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <DoctorIdentity doctor={apt.doctor} />
                      <StatusBadge tone={STATUS_TONE[apt.status]}>
                        {STATUS_LABEL[apt.status] || apt.status}
                      </StatusBadge>
                    </div>
                    <dl className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <dt className="text-xs text-muted">Serial</dt>
                        <dd className="font-bold text-navy tabular-nums">{apt.serialNo}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">Fee</dt>
                        <dd className="font-semibold text-ink tabular-nums">{formatTaka(apt.fee)}</dd>
                      </div>
                    </dl>
                    <button
                      type="button"
                      onClick={() => navigate(`/dashboard/history-details/${apt.id}`)}
                      className="app-action app-action-secondary app-action-sm w-full"
                    >
                      View details
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};

const History = () => {
  const { me, isLoading } = useMe();
  if (isLoading) return <LoadingState label="Loading" />;
  if (me?.role === "doctor") {
    // The doctor's visit history is built in Task 21.
    return (
      <div className="app-content">
        <EmptyState title="Visit history" description="Your patient visit history will be available here soon." />
      </div>
    );
  }
  return <PatientHistory />;
};

export default History;
