import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import {
  FaStethoscope,
  FaClipboardList,
  FaAward,
  FaArrowRight,
  FaUsers,
} from "react-icons/fa";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { ErrorState, LoadingState, PageHeader } from "../../component/UI";
import { apiErrorMessage, dhakaToday, formatDateLabel } from "../../utils/dhakaDate";

const DocHome = () => {
  const axiosSecure = useAxiosSecure();
  const navigate = useNavigate();
  const today = dhakaToday();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["doctorDay", today],
    queryFn: async () =>
      (await axiosSecure.get("/doctor/me/day", { params: { date: today } })).data,
  });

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

  const stats = data?.stats ?? {
    total: 0,
    waiting: 0,
    completed: 0,
    reportReviews: 0,
    cancelled: 0,
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-8">
        <PageHeader
          title="Smart tools for modern doctors"
          description="Manage appointments, patients & your practice efficiently"
        />

        {/* Stats section */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="app-section-title">Today&apos;s overview</h2>
              <p className="text-sm text-muted mt-0.5">
                {formatDateLabel(data?.date || today)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("/appointments")}
              className="app-action app-action-secondary"
            >
              <span>View today&apos;s schedule</span>
              <FaArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </button>
          </div>

          <dl className="app-stats">
            <div className="app-stat">
              <dt>Appointments today</dt>
              <dd>{stats.total}</dd>
              <p className="text-xs text-muted mt-1">All bookings for today</p>
            </div>

            <div className="app-stat">
              <dt>Waiting queue</dt>
              <dd>{stats.waiting}</dd>
              <p className="text-xs text-muted mt-1">Booked, checked in &amp; active</p>
            </div>

            <div className="app-stat">
              <dt>Completed today</dt>
              <dd>{stats.completed}</dd>
              <p className="text-xs text-muted mt-1">Visits marked completed</p>
            </div>

            <div className="app-stat">
              <dt>Report reviews</dt>
              <dd>{stats.reportReviews}</dd>
              <p className="text-xs text-muted mt-1">Active report review visits</p>
            </div>

            <div className="app-stat">
              <dt>Cancelled today</dt>
              <dd>{stats.cancelled}</dd>
              <p className="text-xs text-muted mt-1">Cancelled appointments</p>
            </div>
          </dl>
        </section>

        {/* Quick actions & toolkit */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="app-surface p-5 sm:p-6 space-y-4">
            <h3 className="app-section-title">Quick actions</h3>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => navigate("/appointments")}
                className="app-action w-full justify-between"
              >
                <span>View appointment list</span>
                <FaArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => navigate("/dashboard/myhistory")}
                className="app-action app-action-secondary w-full justify-between"
              >
                <span>View recent history</span>
                <FaArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => navigate("/dashboard/profile")}
                className="app-action app-action-secondary w-full justify-between"
              >
                <span>Edit your profile</span>
                <FaArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="app-surface p-5 sm:p-6 space-y-4">
            <h3 className="app-section-title">Your toolkit</h3>

            <ul className="divide-y divide-line">
              <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <FaUsers className="w-4 h-4 text-muted mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-ink text-sm">
                    Manage your profile
                  </p>
                  <p className="text-muted text-xs mt-0.5 leading-relaxed">
                    Keep your specialty, fees, weekly schedule, and credentials current so patients always see the right details.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <FaClipboardList className="w-4 h-4 text-muted mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-ink text-sm">
                    Attached records
                  </p>
                  <p className="text-muted text-xs mt-0.5 leading-relaxed">
                    Open patient lab reports and scans directly from the day schedule or appointment details.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <FaStethoscope className="w-4 h-4 text-muted mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-ink text-sm">
                    Daily queue
                  </p>
                  <p className="text-muted text-xs mt-0.5 leading-relaxed">
                    Track serial numbers, estimated times, and complete visits as you go.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <FaAward className="w-4 h-4 text-muted mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-ink text-sm">
                    Appointment details
                  </p>
                  <p className="text-muted text-xs mt-0.5 leading-relaxed">
                    Open any booking to see patient notes, fee breakdown, and visit type before they arrive.
                  </p>
                </div>
              </li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
};

export default DocHome;
