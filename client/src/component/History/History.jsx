/* eslint-disable react/prop-types */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import useMe from "../Hooks/useMe";
import { HiOutlineCalendar, HiOutlineClock, HiOutlineClipboardList } from "react-icons/hi";
import { TbCurrencyTaka } from "react-icons/tb";
import { MdVerified } from "react-icons/md";
import { EmptyState, ErrorState, LoadingState, StatusBadge } from "../UI";
import { formatDateLabel, formatTaka } from "../../utils/dhakaDate";
import { STATUS_LABEL, STATUS_TONE } from "../../utils/appointments";

const HistoryCard = ({ apt, navigate }) => (
  <div className="group bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-xl hover:border-teal-200 hover:-translate-y-0.5 transition-all duration-300 overflow-hidden">
    <div className="h-1 w-full bg-gradient-to-r from-blue-500 via-teal-500 to-emerald-500" />
    <div className="p-5 flex flex-col md:flex-row md:items-center gap-5 md:gap-6">
      <div className="flex items-center gap-4 min-w-[240px] w-full md:w-auto">
        {apt.doctor.photoUrl ? (
          <img src={apt.doctor.photoUrl} alt={apt.doctor.name} className="w-14 h-14 rounded-xl object-cover border border-slate-200 shadow-sm" />
        ) : (
          <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-blue-100 to-teal-100 flex items-center justify-center text-blue-700 font-bold text-lg border border-slate-200">
            {apt.doctor.name?.charAt(0)}
          </div>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <h3 className="font-semibold text-slate-900 text-sm truncate">{apt.doctor.name}</h3>
            <MdVerified className="text-blue-500 text-sm flex-shrink-0" />
          </div>
          <p className="text-xs text-slate-500 mt-0.5 truncate">{apt.doctor.specialty || "General"}</p>
        </div>
      </div>

      <div className="hidden md:block w-px h-12 bg-slate-100" />

      <div className="flex-1 grid grid-cols-2 gap-3 w-full">
        <div className="bg-slate-50 rounded-xl p-3 text-center border border-slate-100 group-hover:border-blue-100 group-hover:bg-blue-50/40 transition-colors">
          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide mb-1.5">Serial</p>
          <div className="flex items-center justify-center gap-1.5 text-slate-700">
            <HiOutlineClock className="text-base text-blue-500" />
            <p className="text-xs font-bold">{apt.serialNo}</p>
          </div>
        </div>
        <div className="bg-slate-50 rounded-xl p-3 text-center border border-slate-100 group-hover:border-teal-100 group-hover:bg-teal-50/40 transition-colors">
          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide mb-1.5">Fee</p>
          <div className="flex items-center justify-center gap-1.5 text-slate-700">
            <TbCurrencyTaka className="text-base text-teal-600" />
            <p className="text-xs font-bold">{formatTaka(apt.fee)}</p>
          </div>
        </div>
      </div>

      <div className="hidden md:block w-px h-12 bg-slate-100" />

      <div className="flex flex-row md:flex-col items-center md:items-end justify-between md:justify-center gap-3 min-w-[140px] w-full md:w-auto">
        <StatusBadge tone={STATUS_TONE[apt.status]}>{STATUS_LABEL[apt.status] || apt.status}</StatusBadge>
        <button
          onClick={() => navigate(`/dashboard/history-details/${apt.id}`)}
          className="px-5 py-2 text-xs font-semibold rounded-lg bg-gradient-to-r from-blue-600 to-teal-600 text-white shadow-sm hover:shadow-md hover:from-blue-700 hover:to-teal-700 transition-all whitespace-nowrap"
        >
          View Details
        </button>
      </div>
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
    <div className="max-w-6xl p-8 mx-auto">
      <div className="mb-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl md:text-3xl font-bold text-black">My History</h1>
            <p className="text-slate-500 text-sm mt-1">A record of your completed appointments</p>
          </div>
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-4 py-2.5 shadow-sm">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-teal-500 to-emerald-500 flex items-center justify-center text-white">
              <HiOutlineClipboardList className="text-base" />
            </div>
            <div>
              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide leading-none">Total Visits</p>
              <p className="text-lg font-bold text-slate-900 leading-tight">{appointments.length}</p>
            </div>
          </div>
        </div>
      </div>

      {isLoading ? (
        <LoadingState label="Loading your history" />
      ) : isError ? (
        <ErrorState title="Failed to load your history" onRetry={refetch} />
      ) : groups.length === 0 ? (
        <EmptyState title="No visit history yet" description="Completed appointments will appear here once your visit is done." />
      ) : (
        <div className="space-y-8">
          {groups.map(([dateKey, list]) => (
            <section key={dateKey}>
              <div className="flex items-center gap-3 mb-4">
                <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-4 py-2 shadow-sm">
                  <HiOutlineCalendar className="text-teal-500 text-lg" />
                  <h2 className="text-base font-bold text-slate-800">{formatDateLabel(dateKey)}</h2>
                </div>
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-xs text-slate-500 font-medium whitespace-nowrap">
                  {list.length} appointment{list.length !== 1 ? "s" : ""}
                </span>
              </div>
              <div className="grid gap-4">
                {list.map((apt) => (
                  <HistoryCard key={apt.id} apt={apt} navigate={navigate} />
                ))}
              </div>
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
      <div className="max-w-6xl p-8 mx-auto">
        <EmptyState title="Visit history" description="Your patient visit history will be available here soon." />
      </div>
    );
  }
  return <PatientHistory />;
};

export default History;
