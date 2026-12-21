import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import DoctorAvatar from "../Appointment/DoctorAvatar";
import { EmptyState, ErrorState, LoadingState, StatusBadge } from "../UI";
import { apiErrorMessage, formatDateLabel, formatTaka } from "../../utils/dhakaDate";
import { STATUS_LABEL, STATUS_TONE, displayStatus } from "../../utils/appointments";
import { visitTypeLabel } from "../../utils/appointmentDisplay";
import { doctorDisplayName } from "../../utils/doctorName";
import { formatTime12 } from "../../utils/time12";

/**
 * Single-day schedule grouped by doctor using GET /admin/appointments?date=.
 */
const DayScheduleSection = ({ date }) => {
  const axiosSecure = useAxiosSecure();

  const {
    data: appointments = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["adminAppointments", date],
    enabled: Boolean(date),
    queryFn: async () =>
      (await axiosSecure.get("/admin/appointments", { params: { date } })).data,
  });

  const groupedByDoctor = useMemo(() => {
    const groups = [];
    const map = new Map();
    for (const apt of appointments) {
      const docId = apt.doctor?.id || "unknown";
      let group = map.get(docId);
      if (!group) {
        group = { doctor: apt.doctor, items: [] };
        map.set(docId, group);
        groups.push(group);
      }
      group.items.push(apt);
    }
    return groups;
  }, [appointments]);

  return (
    <section className="space-y-4" aria-labelledby="day-schedule-heading">
      <div>
        <h2 id="day-schedule-heading" className="app-section-title">
          Day schedule
        </h2>
        <p className="text-sm text-muted mt-0.5 tabular-nums">
          {formatDateLabel(date)}
          {!isLoading && !isError && (
            <>
              {" "}
              &middot; {appointments.length} appointment
              {appointments.length !== 1 ? "s" : ""}
            </>
          )}
        </p>
      </div>

      {isLoading ? (
        <LoadingState label="Loading day schedule" />
      ) : isError ? (
        <ErrorState
          title="Failed to load day schedule"
          description={apiErrorMessage(error, "Check your connection and try again.")}
          onRetry={refetch}
        />
      ) : appointments.length === 0 ? (
        <EmptyState
          title="No appointments for this date"
          description={`No bookings are scheduled on ${formatDateLabel(date)}.`}
        />
      ) : (
        <div className="space-y-4">
          {groupedByDoctor.map((group) => (
            <div key={group.doctor?.id || "unknown"} className="app-surface overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-line bg-[#f5f8f7] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <DoctorAvatar doctor={group.doctor} size="md" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-ink truncate">
                      {doctorDisplayName(group.doctor?.name)}
                    </h3>
                    {group.doctor?.specialty && (
                      <p className="text-xs text-muted truncate">{group.doctor.specialty}</p>
                    )}
                  </div>
                </div>
                <span className="text-xs font-semibold text-muted tabular-nums">
                  {group.items.length} serial{group.items.length !== 1 ? "s" : ""}
                </span>
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-b border-line text-left text-[13px] font-semibold text-muted bg-white">
                      <th className="py-3 px-4">Serial</th>
                      <th className="py-3 px-4">Patient</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Est. time</th>
                      <th className="py-3 px-4 text-right">Fee</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {group.items.map((apt) => {
                      const estTime = apt.estimatedTime ? formatTime12(apt.estimatedTime) : "";
                      return (
                        <tr key={apt.id} className="hover:bg-[#f8fbfa]">
                          <td className="py-3 px-4">
                            <span className="inline-flex items-center justify-center min-w-[36px] h-8 px-2 rounded-[8px] bg-brand-soft text-brand-strong font-semibold text-sm tabular-nums">
                              #{apt.serialNo}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-ink text-sm">{apt.patient?.fullName}</p>
                            <p className="text-xs text-muted tabular-nums">{apt.patient?.patientCode}</p>
                          </td>
                          <td className="py-3 px-4 text-sm text-ink whitespace-nowrap">
                            {visitTypeLabel(apt.type)}
                          </td>
                          <td className="py-3 px-4 text-sm text-ink whitespace-nowrap tabular-nums">
                            {estTime || "—"}
                          </td>
                          <td className="py-3 px-4 text-right text-sm font-semibold text-ink whitespace-nowrap tabular-nums">
                            {formatTaka(apt.fee)}
                          </td>
                          <td className="py-3 px-4">
                            <StatusBadge tone={STATUS_TONE[displayStatus(apt)]}>
                              {STATUS_LABEL[displayStatus(apt)] || apt.status}
                            </StatusBadge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <ul className="md:hidden divide-y divide-line" role="list">
                {group.items.map((apt) => {
                  const estTime = apt.estimatedTime ? formatTime12(apt.estimatedTime) : "";
                  return (
                    <li key={apt.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="inline-flex items-center justify-center min-w-[36px] h-8 px-2 rounded-[8px] bg-brand-soft text-brand-strong font-semibold text-sm tabular-nums shrink-0">
                            #{apt.serialNo}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-ink text-sm truncate">
                              {apt.patient?.fullName}
                            </p>
                            {apt.patient?.patientCode && (
                              <p className="text-xs text-muted tabular-nums">
                                {apt.patient.patientCode}
                              </p>
                            )}
                          </div>
                        </div>
                        <StatusBadge tone={STATUS_TONE[displayStatus(apt)]}>
                          {STATUS_LABEL[displayStatus(apt)] || apt.status}
                        </StatusBadge>
                      </div>
                      <p className="text-[13px] text-muted tabular-nums">
                        {visitTypeLabel(apt.type)}
                        {estTime ? ` · ${estTime}` : ""} · {formatTaka(apt.fee)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default DayScheduleSection;
