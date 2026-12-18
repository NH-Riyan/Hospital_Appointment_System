import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import {
  FaStethoscope,
  FaClipboardList,
  FaAward,
  FaArrowRight,
  FaClock,
  FaCheckCircle,
  FaBan,
} from "react-icons/fa";
import { FaUsers } from "react-icons/fa6";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { ErrorState, LoadingState } from "../../component/UI";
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

  if (isLoading) return <LoadingState label="Loading today's overview" />;
  if (isError) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 md:p-10">
        <div className="max-w-7xl mx-auto">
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
    <div className="min-h-screen bg-slate-50 p-6 md:p-10">
      <div className="max-w-7xl mx-auto">
        {/* 🔷 HERO SECTION */}
        <div className="mb-12">
          <div
            className="rounded-lg p-8 md:p-10 text-white shadow-sm bg-[#163d4b] relative overflow-hidden"
          >
            <div className="absolute inset-y-0 right-0 w-2 bg-[#45aaa0]" />

            <div className="relative z-10">
              <h1 className="text-4xl md:text-5xl font-bold mb-3 tracking-wide">
                Smart Tools for Modern Doctors
              </h1>
              <p className="text-lg opacity-90 font-medium">
                Manage appointments, patients &amp; your practice efficiently
              </p>
            </div>
          </div>
        </div>

        {/* 🔷 STATS SECTION */}
        <section className="mb-12">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                Today&apos;s Overview
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                {formatDateLabel(data?.date || today)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("/appointments")}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 text-sm font-semibold hover:border-teal-300 hover:text-teal-700 transition shadow-sm"
            >
              <span>View Today&apos;s Schedule</span>
              <FaArrowRight className="text-xs" />
            </button>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-5">
            {/* TOTAL TODAY */}
            <div className="group bg-white/50 backdrop-blur-xl rounded-3xl p-6 border border-indigo-100 shadow-md hover:shadow-2xl hover:-translate-y-1 transition">
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-sky-100 rounded-xl group-hover:scale-110 transition">
                  <FaStethoscope className="text-2xl text-sky-600" />
                </div>
                <span className="text-xs bg-sky-100 text-sky-700 px-3 py-1 rounded-full font-semibold">
                  Total
                </span>
              </div>
              <h3 className="text-4xl font-bold text-slate-800 mb-1">
                {stats.total}
              </h3>
              <p className="text-slate-600 font-medium">Appointments Today</p>
              <p className="text-xs text-slate-500 mt-2">
                All bookings for today
              </p>
            </div>

            {/* WAITING */}
            <div className="group bg-white/50 backdrop-blur-xl rounded-3xl p-6 border border-indigo-100 shadow-md hover:shadow-2xl hover:-translate-y-1 transition">
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-amber-100 rounded-xl group-hover:scale-110 transition">
                  <FaClock className="text-2xl text-amber-600" />
                </div>
                <span className="text-xs bg-amber-100 text-amber-700 px-3 py-1 rounded-full font-semibold">
                  Waiting
                </span>
              </div>
              <h3 className="text-4xl font-bold text-slate-800 mb-1">
                {stats.waiting}
              </h3>
              <p className="text-slate-600 font-medium">Waiting Queue</p>
              <p className="text-xs text-slate-500 mt-2">
                Booked, checked in &amp; active
              </p>
            </div>

            {/* COMPLETED */}
            <div className="group bg-white/50 backdrop-blur-xl rounded-3xl p-6 border border-indigo-100 shadow-md hover:shadow-2xl hover:-translate-y-1 transition">
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-emerald-100 rounded-xl group-hover:scale-110 transition">
                  <FaCheckCircle className="text-2xl text-emerald-600" />
                </div>
                <span className="text-xs bg-green-100 text-green-700 px-3 py-1 rounded-full font-semibold">
                  Completed
                </span>
              </div>
              <h3 className="text-4xl font-bold text-slate-800 mb-1">
                {stats.completed}
              </h3>
              <p className="text-slate-600 font-medium">Completed Today</p>
              <p className="text-xs text-slate-500 mt-2">
                Visits marked completed
              </p>
            </div>

            {/* REPORT REVIEWS */}
            <div className="group bg-white/50 backdrop-blur-xl rounded-3xl p-6 border border-indigo-100 shadow-md hover:shadow-2xl hover:-translate-y-1 transition">
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-teal-100 rounded-xl group-hover:scale-110 transition">
                  <FaClipboardList className="text-2xl text-teal-600" />
                </div>
                <span className="text-xs bg-teal-100 text-teal-700 px-3 py-1 rounded-full font-semibold">
                  Reviews
                </span>
              </div>
              <h3 className="text-4xl font-bold text-slate-800 mb-1">
                {stats.reportReviews}
              </h3>
              <p className="text-slate-600 font-medium">Report Reviews</p>
              <p className="text-xs text-slate-500 mt-2">
                Active report review visits
              </p>
            </div>

            {/* CANCELLED */}
            <div className="group bg-white/50 backdrop-blur-xl rounded-3xl p-6 border border-indigo-100 shadow-md hover:shadow-2xl hover:-translate-y-1 transition">
              <div className="flex items-center justify-between mb-4">
                <div className="p-3 bg-rose-100 rounded-xl group-hover:scale-110 transition">
                  <FaBan className="text-2xl text-rose-600" />
                </div>
                <span className="text-xs bg-rose-100 text-rose-700 px-3 py-1 rounded-full font-semibold">
                  Cancelled
                </span>
              </div>
              <h3 className="text-4xl font-bold text-slate-800 mb-1">
                {stats.cancelled}
              </h3>
              <p className="text-slate-600 font-medium">Cancelled Today</p>
              <p className="text-xs text-slate-500 mt-2">
                Cancelled appointments
              </p>
            </div>
          </div>
        </section>

        {/* 🔷 QUICK ACTIONS & TOOLKIT */}
        <section className="grid md:grid-cols-2 gap-6">
          {/* QUICK ACTIONS */}
          <div className="group bg-white/50 backdrop-blur-xl rounded-3xl p-8 border border-indigo-100 shadow-md hover:shadow-2xl hover:-translate-y-1 transition">
            <h3 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
              <FaArrowRight className="text-sky-600" /> Quick Actions
            </h3>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => navigate("/appointments")}
                className="w-full px-6 py-3 rounded-lg bg-gradient-to-r from-sky-600 to-sky-500 text-white font-semibold hover:shadow-lg transition text-left flex items-center justify-between group"
              >
                <span>View Appointment List</span>
                <FaArrowRight className="group-hover:translate-x-1 transition" />
              </button>

              <button
                type="button"
                onClick={() => navigate("/dashboard/myhistory")}
                className="w-full px-6 py-3 rounded-lg bg-gradient-to-r from-teal-600 to-teal-500 text-white font-semibold hover:shadow-lg transition text-left flex items-center justify-between group"
              >
                <span>View Recent History</span>
                <FaArrowRight className="group-hover:translate-x-1 transition" />
              </button>

              <button
                type="button"
                onClick={() => navigate("/dashboard/profile")}
                className="w-full px-6 py-3 rounded-lg bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-semibold hover:shadow-lg transition text-left flex items-center justify-between group"
              >
                <span>Edit Your Profile</span>
                <FaArrowRight className="group-hover:translate-x-1 transition" />
              </button>
            </div>
          </div>

          {/* YOUR TOOLKIT */}
          <div className="group bg-white/50 backdrop-blur-xl rounded-3xl p-8 border border-indigo-100 shadow-md hover:shadow-2xl hover:-translate-y-1 transition">
            <h3 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
              <FaClipboardList className="text-amber-500" /> Your Toolkit
            </h3>

            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="p-2 bg-sky-100 rounded-lg mt-0.5">
                  <FaUsers className="text-sky-600 text-sm" />
                </div>
                <div>
                  <p className="font-semibold text-slate-800 text-sm">
                    Manage Your Profile
                  </p>
                  <p className="text-slate-500 text-xs mt-0.5">
                    Keep your specialty, fees, weekly schedule, and credentials current so patients always see the right details.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="p-2 bg-teal-100 rounded-lg mt-0.5">
                  <FaClipboardList className="text-teal-600 text-sm" />
                </div>
                <div>
                  <p className="font-semibold text-slate-800 text-sm">
                    Attached Records
                  </p>
                  <p className="text-slate-500 text-xs mt-0.5">
                    Open patient lab reports and scans directly from the day schedule or appointment details.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="p-2 bg-emerald-100 rounded-lg mt-0.5">
                  <FaStethoscope className="text-emerald-600 text-sm" />
                </div>
                <div>
                  <p className="font-semibold text-slate-800 text-sm">
                    Daily Queue
                  </p>
                  <p className="text-slate-500 text-xs mt-0.5">
                    Track serial numbers, estimated times, and complete visits as you go.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="p-2 bg-amber-100 rounded-lg mt-0.5">
                  <FaAward className="text-amber-600 text-sm" />
                </div>
                <div>
                  <p className="font-semibold text-slate-800 text-sm">
                    Appointment Details
                  </p>
                  <p className="text-slate-500 text-xs mt-0.5">
                    Open any booking to see patient notes, fee breakdown, and visit type before they arrive.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

export default DocHome;
