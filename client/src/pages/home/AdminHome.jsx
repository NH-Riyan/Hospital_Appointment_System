import { useId, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  HiOutlineCalendar,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
} from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import {
  addDays,
  apiErrorMessage,
  dhakaToday,
  formatDateLabel,
  formatTaka,
} from "../../utils/dhakaDate";
import { STATUS_LABEL, STATUS_TONE } from "../../utils/appointments";

const AdminHome = () => {
  const axiosSecure = useAxiosSecure();
  const today = dhakaToday();
  const [date, setDate] = useState(today);
  const dateInputId = useId();

  const {
    data: stats,
    isLoading: statsLoading,
    isError: statsError,
    error: statsErrObj,
    refetch: refetchStats,
  } = useQuery({
    queryKey: ["adminStats"],
    queryFn: async () => (await axiosSecure.get("/admin/stats")).data,
  });

  const {
    data: appointments = [],
    isLoading: apptsLoading,
    isError: apptsError,
    isSuccess: apptsSuccess,
    error: apptsErrObj,
    refetch: refetchAppts,
  } = useQuery({
    queryKey: ["adminAppointments", date],
    queryFn: async () =>
      (await axiosSecure.get("/admin/appointments", { params: { date } })).data,
  });

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-8">
        <PageHeader
          title="Administrator workspace"
          description={`Hospital overview for ${formatDateLabel(stats?.today?.date || today)}`}
          action={
            <div className="flex flex-wrap gap-2">
              <Link to="/docList" className="app-action app-action-secondary">
                Doctors
              </Link>
              <Link to="/reports" className="app-action app-action-secondary">
                Lab queue
              </Link>
              <Link to="/admin/users" className="app-action">
                Search users
              </Link>
            </div>
          }
        />

        {/* Stats Section */}
        <section aria-label="Hospital statistics">
          {statsLoading ? (
            <LoadingState label="Loading hospital statistics" />
          ) : statsError ? (
            <ErrorState
              title="Failed to load hospital statistics"
              description={apiErrorMessage(
                statsErrObj,
                "Check your connection and try again.",
              )}
              onRetry={refetchStats}
            />
          ) : (
            <dl className="app-stats">
              <div className="app-stat">
                <dt>Total doctors</dt>
                <dd>
                  {stats?.doctors?.total ?? 0}
                  <span className="block mt-1 text-xs font-normal text-muted">
                    {stats?.doctors?.approved ?? 0} approved &middot;{" "}
                    <span className="text-warn font-medium">
                      {stats?.doctors?.pending ?? 0} pending review
                    </span>
                  </span>
                </dd>
              </div>

              <div className="app-stat">
                <dt>Total patients</dt>
                <dd>
                  {stats?.patients?.total ?? 0}
                  <span className="block mt-1 text-xs font-normal text-muted">
                    Registered patient accounts
                  </span>
                </dd>
              </div>

              <div className="app-stat">
                <dt>Active appointments</dt>
                <dd>
                  {stats?.today?.appointments ?? 0}
                  <span className="block mt-1 text-xs font-normal text-muted">
                    Excludes {stats?.today?.cancelled ?? 0} cancelled
                  </span>
                </dd>
              </div>

              <div className="app-stat">
                <dt>Completed today</dt>
                <dd>
                  {stats?.today?.completed ?? 0}
                  <span className="block mt-1 text-xs font-normal text-muted">
                    {stats?.today?.noShow ?? 0} no-show
                  </span>
                </dd>
              </div>
            </dl>
          )}
        </section>

        {/* Appointments Table */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="app-section-title">Appointments schedule</h2>
              <p className="text-sm text-muted mt-0.5">
                {formatDateLabel(date)}
                {apptsSuccess && (
                  <>
                    {" "}
                    &middot; {appointments.length} appointment
                    {appointments.length !== 1 ? "s" : ""}
                  </>
                )}
              </p>
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 bg-surface border border-line rounded-lg p-1 max-w-full">
              <button
                type="button"
                onClick={() => setDate((d) => addDays(d, -1))}
                aria-label="Previous day"
                className="p-2 rounded-md text-muted hover:text-ink hover:bg-slate-100 transition-colors"
              >
                <HiOutlineChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <label
                htmlFor={dateInputId}
                className="flex items-center gap-2 px-2 text-sm font-medium text-ink"
              >
                <HiOutlineCalendar
                  className="w-4 h-4 text-brand shrink-0"
                  aria-hidden="true"
                />
                <input
                  id={dateInputId}
                  type="date"
                  aria-label="Appointment date"
                  value={date}
                  onChange={(e) => {
                    if (e.target.value) setDate(e.target.value);
                  }}
                  className="bg-transparent text-ink font-semibold text-sm min-w-0"
                />
              </label>
              <button
                type="button"
                onClick={() => setDate((d) => addDays(d, 1))}
                aria-label="Next day"
                className="p-2 rounded-md text-muted hover:text-ink hover:bg-slate-100 transition-colors"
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
          </div>

          {apptsLoading ? (
            <LoadingState label="Loading appointments" />
          ) : apptsError ? (
            <ErrorState
              title="Failed to load appointments"
              description={apiErrorMessage(
                apptsErrObj,
                "Check your connection and try again.",
              )}
              onRetry={refetchAppts}
            />
          ) : appointments.length === 0 ? (
            <EmptyState
              title="No appointments for this date"
              description={`No bookings are scheduled on ${formatDateLabel(date)}.`}
            />
          ) : (
            <div className="app-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Serial</th>
                    <th>Patient</th>
                    <th>Doctor</th>
                    <th>Type</th>
                    <th>Est. time</th>
                    <th>Fee</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {appointments.map((apt) => (
                    <tr key={apt.id}>
                      <td>
                        <span className="inline-flex items-center justify-center w-8 h-8 rounded-md bg-brand-soft text-navy border border-line font-semibold text-sm">
                          {apt.serialNo}
                        </span>
                      </td>
                      <td>
                        <p className="font-semibold text-ink text-sm">
                          {apt.patient?.fullName}
                        </p>
                        <p className="text-xs font-mono text-muted">
                          {apt.patient?.patientCode}
                        </p>
                      </td>
                      <td>
                        <p className="font-semibold text-ink text-sm">
                          {apt.doctor?.name}
                        </p>
                        {apt.doctor?.specialty && (
                          <p className="text-xs text-muted">
                            {apt.doctor.specialty}
                          </p>
                        )}
                      </td>
                      <td>
                        <span className="text-sm text-ink whitespace-nowrap">
                          {apt.type === "report_review"
                            ? "Report review"
                            : "Consultation"}
                        </span>
                      </td>
                      <td>
                        <span className="text-sm text-ink whitespace-nowrap">
                          {apt.estimatedTime || "—"}
                        </span>
                      </td>
                      <td>
                        <span className="text-sm font-medium text-ink whitespace-nowrap">
                          {formatTaka(apt.fee)}
                        </span>
                      </td>
                      <td>
                        <StatusBadge tone={STATUS_TONE[apt.status]}>
                          {STATUS_LABEL[apt.status] || apt.status}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default AdminHome;
