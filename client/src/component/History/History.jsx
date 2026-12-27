import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import useT from "../../i18n/useT";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import useMe from "../Hooks/useMe";
import { HiOutlineCalendar } from "react-icons/hi";
import { MdVerified } from "react-icons/md";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from "../UI";
import DoctorHistory from "../Doctor/DoctorHistory";
import { formatDateLabel, formatTaka } from "../../utils/dhakaDate";
import { STATUS_LABEL, STATUS_TONE, displayStatus } from "../../utils/appointments";
import { formatSerial } from "../../utils/serial";

const DoctorIdentity = ({ doctor }) => {
  const { t } = useT();
  return (
  <div className="flex items-center gap-3.5 min-w-0">
    {doctor.photoUrl ? (
      <img
        src={doctor.photoUrl}
        alt={doctor.name}
        className="w-11 h-11 rounded-[12px] object-cover object-top border border-line bg-canvas shrink-0"
      />
    ) : (
      <div
        aria-hidden="true"
        className="w-11 h-11 rounded-[12px] bg-brand-soft border border-line text-brand-strong flex items-center justify-center font-display font-bold text-sm shrink-0"
      >
        {doctor.name?.charAt(0)}
      </div>
    )}
    <div className="min-w-0">
      <div className="flex items-center gap-1.5">
        <p className="font-semibold text-ink text-[15px] truncate">{doctor.name}</p>
        <MdVerified className="w-4 h-4 text-brand shrink-0" aria-label={t("Verified doctor")} />
      </div>
      <p className="text-[13px] font-medium text-brand truncate">{doctor.specialty || t("General")}</p>
    </div>
  </div>
  );
};

const PatientHistory = () => {
  const { t } = useT();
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
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title={t("My history")}
          description={t("A record of your completed appointments.")}
        />

        {isLoading ? (
          <LoadingState label={t("Loading your history")} />
        ) : isError ? (
          <ErrorState title={t("Failed to load your history")} onRetry={refetch} />
        ) : groups.length === 0 ? (
          <EmptyState title={t("No visit history yet")} description={t("Completed appointments will appear here once your visit is done.")} />
        ) : (
          <div className="space-y-8">
            {groups.map(([dateKey, list]) => (
              <section key={dateKey} className="space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="app-section-title flex items-center gap-2.5">
                    <span className="app-icon-chip" aria-hidden="true">
                      <HiOutlineCalendar className="w-[18px] h-[18px]" />
                    </span>
                    <span>{formatDateLabel(dateKey)}</span>
                  </h2>
                  <span className="text-[13px] text-muted font-medium whitespace-nowrap tabular-nums">
                    {list.length === 1
                      ? t("{n} appointment", { n: list.length })
                      : t("{n} appointments", { n: list.length })}
                  </span>
                </div>

                <div className="hidden md:block app-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>{t("Doctor")}</th>
                        <th>{t("Serial")}</th>
                        <th>{t("Fee")}</th>
                        <th>{t("Status")}</th>
                        <th className="text-right">{t("Action")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((apt) => (
                        <tr key={apt.id}>
                          <td>
                            <DoctorIdentity doctor={apt.doctor} />
                          </td>
                          <td className="font-semibold text-navy whitespace-nowrap tabular-nums">
                            {formatSerial(apt.serialNo)}
                          </td>
                          <td className="font-semibold text-ink whitespace-nowrap tabular-nums">
                            {formatTaka(apt.fee)}
                          </td>
                          <td>
                            <StatusBadge tone={STATUS_TONE[displayStatus(apt)]}>
                              {t(STATUS_LABEL[displayStatus(apt)] || apt.status)}
                            </StatusBadge>
                          </td>
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() => navigate(`/dashboard/history-details/${apt.id}`)}
                              className="app-action app-action-secondary app-action-sm"
                            >
                              {t("View details")}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <ul className="md:hidden app-surface divide-y divide-line">
                  {list.map((apt) => (
                    <li key={apt.id} className="p-5 space-y-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <DoctorIdentity doctor={apt.doctor} />
                        <StatusBadge tone={STATUS_TONE[displayStatus(apt)]}>
                          {t(STATUS_LABEL[displayStatus(apt)] || apt.status)}
                        </StatusBadge>
                      </div>
                      <dl className="app-panel-soft p-3 grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <dt className="text-xs text-muted font-medium">{t("Serial")}</dt>
                          <dd className="font-semibold text-navy tabular-nums mt-0.5">{formatSerial(apt.serialNo)}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted font-medium">{t("Fee")}</dt>
                          <dd className="font-semibold text-ink tabular-nums mt-0.5">{formatTaka(apt.fee)}</dd>
                        </div>
                      </dl>
                      <button
                        type="button"
                        onClick={() => navigate(`/dashboard/history-details/${apt.id}`)}
                        className="app-action app-action-secondary app-action-sm w-full"
                      >
                        {t("View details")}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const History = () => {
  const { t } = useT();
  const { me, isLoading } = useMe();
  if (isLoading) return <LoadingState label={t("Loading")} />;
  if (me?.role === "doctor") {
    return <DoctorHistory />;
  }
  return <PatientHistory />;
};

export default History;
