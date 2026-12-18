/* eslint-disable react/prop-types */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { HiOutlineCalendar, HiOutlineClock, HiChevronRight } from "react-icons/hi2";
import { TbCurrencyTaka } from "react-icons/tb";
import { FaStethoscope } from "react-icons/fa";
import { EmptyState, ErrorState, LoadingState, StatusBadge } from "../../component/UI";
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

const AppointmentCard = ({ apt, navigate }) => (
  <div className="group bg-white/80 rounded-3xl border border-slate-100 shadow-sm hover:shadow-xl hover:border-sky-100 transition-all duration-300 overflow-hidden relative">
    <div className="h-1.5 w-full bg-gradient-to-r from-sky-500 via-teal-400 to-emerald-400" />
    <div className="p-6 md:p-8">
      <div className="flex flex-col lg:flex-row items-start lg:items-center gap-6 lg:gap-8">
        <div className="flex items-center gap-4 min-w-[240px]">
          {apt.doctor.photoUrl ? (
            <img
              src={apt.doctor.photoUrl}
              alt={apt.doctor.name}
              className="w-16 h-16 md:w-20 md:h-20 rounded-2xl object-cover border-2 border-white shadow-md"
            />
          ) : (
            <div className="w-16 h-16 md:w-20 md:h-20 rounded-2xl bg-gradient-to-br from-sky-100 to-teal-100 flex items-center justify-center text-sky-600 text-2xl font-bold shadow-sm border-2 border-white">
              {apt.doctor.name?.charAt(0)}
            </div>
          )}
          <div>
            <h3 className="font-bold text-slate-900 text-lg leading-tight">{apt.doctor.name}</h3>
            <div className="flex items-center gap-1.5 mt-1.5">
              <FaStethoscope className="text-teal-500 text-sm" />
              <span className="text-xs font-medium text-slate-500 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-100">
                {apt.doctor.specialty || "General"}
              </span>
            </div>
            <div className="mt-2">
              <StatusBadge tone={STATUS_TONE[apt.status]}>{STATUS_LABEL[apt.status] || apt.status}</StatusBadge>
            </div>
          </div>
        </div>

        <div className="hidden lg:block w-px h-16 bg-slate-100 mx-2" />

        <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="flex flex-col gap-1 p-3 rounded-2xl bg-slate-50 border border-slate-100 group-hover:bg-sky-50 group-hover:border-sky-100 transition-colors">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <HiOutlineCalendar className="text-sky-500" /> Date
            </span>
            <span className="font-semibold text-slate-700 text-sm">{formatDateLabel(apt.date)}</span>
          </div>
          <div className="flex flex-col gap-1 p-3 rounded-2xl bg-slate-50 border border-slate-100 group-hover:bg-teal-50 group-hover:border-teal-100 transition-colors">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <HiOutlineClock className="text-teal-500" /> Est. time
            </span>
            <span className="font-semibold text-slate-700 text-sm">{apt.estimatedTime || "To be announced"}</span>
          </div>
          <div className="flex flex-col gap-1 p-3 rounded-2xl bg-slate-50 border border-slate-100 group-hover:bg-emerald-50 group-hover:border-emerald-100 transition-colors">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <TbCurrencyTaka className="text-emerald-500" /> Fee
            </span>
            <span className="font-semibold text-slate-700 text-sm">{formatTaka(apt.fee)}</span>
          </div>
        </div>

        <div className="flex flex-col items-end gap-3 min-w-[160px] w-full lg:w-auto">
          <div className="flex flex-col items-center">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Your Serial</span>
            <div className="bg-gradient-to-r from-sky-600 to-blue-600 text-white px-5 py-2 rounded-xl shadow-lg shadow-sky-200 font-bold text-lg min-w-[80px] text-center">
              {apt.serialNo}
            </div>
          </div>
          <button
            onClick={() => navigate(`/appointment-details/${apt.id}`)}
            className="w-full lg:w-auto flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-600 font-semibold text-sm hover:bg-sky-600 hover:text-white hover:border-sky-200 transition-all"
          >
            View Details
            <HiChevronRight className="text-xs" />
          </button>
        </div>
      </div>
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
    <div className="min-h-screen bg-gradient-to-br from-teal-600 via-white to-teal-600 pb-20">
      <div className="bg-white border-b border-slate-100 backdrop-blur-md bg-white/80">
        <div className="max-w-6xl mx-auto px-6 py-8">
          <p className="text-xs font-bold text-sky-600 uppercase tracking-widest mb-1">Patient Portal</p>
          <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">My Appointments</h1>
          <p className="text-slate-500 mt-2 text-sm max-w-lg">Manage your consultations and review past visits.</p>
          <div className="flex gap-2 mt-6" role="tablist" aria-label="Appointment filter">
            {TABS.map(([value, label]) => (
              <button
                key={value}
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={`px-5 py-2 rounded-xl text-sm font-semibold border transition-all ${
                  tab === value
                    ? "bg-sky-600 text-white border-sky-600 shadow-sm"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 mt-8">
        {isLoading ? (
          <LoadingState label="Loading your appointments" />
        ) : isError ? (
          <ErrorState title="Failed to load your appointments" onRetry={refetch} />
        ) : appointments.length === 0 ? (
          <EmptyState title={EMPTY_TEXT[tab][0]} description={EMPTY_TEXT[tab][1]} />
        ) : (
          <div className="space-y-6">
            {appointments.map((apt) => (
              <AppointmentCard key={apt.id} apt={apt} navigate={navigate} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default PatientAppointments;
