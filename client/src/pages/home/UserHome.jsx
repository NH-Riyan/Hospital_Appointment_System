import React from "react";

import {
  FaStethoscope,
  FaClock,
  FaCircleCheck,
  FaAward,
  FaHeartPulse,
  FaArrowRight,
} from "react-icons/fa6";

import Banner from "../../component/Banner/Banner";
import Reviews from "../../component/Reviews/Reviews";
import { useDoctorSearch } from "../../component/Hooks/useDoctorSearch";
import { useNavigate } from "react-router";

const UserHome = () => {
  const navigate = useNavigate();

  // The public doctors API reports the approved-doctor total; there is no public patient count.
  const { data: doctorStats } = useDoctorSearch({ pageSize: 1 });
  const doctors = doctorStats?.total;

  return (
    <div className="min-h-screen bg-slate-50 relative overflow-hidden p-4 md:p-8">

      {/* HERO */}
      <div className="relative mb-10">
        <Banner />
      </div>

      {/* STATS */}
      <section className="max-w-7xl mx-auto px-6 py-14">
        <div className="text-left mb-8 border-b border-slate-200 pb-6">
          <h2 className="text-3xl font-bold text-slate-900">
            Your care, in one place
          </h2>

          <p className="text-slate-500 mt-3 max-w-xl">
            Find a doctor, manage upcoming visits, and keep track of your reports.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {/* CARD 1 */}
          <div className="group bg-white/50 backdrop-blur-xl rounded-3xl p-8 border border-sky-100 shadow-md hover:shadow-2xl hover:-translate-y-1 transition">
            <div className="text-5xl font-bold text-sky-600 mb-3">
              {doctors != null ? `${doctors}+` : "—"}
            </div>
            <div className="flex items-center gap-2 mb-2">
              <FaStethoscope className="text-2xl text-sky-500" />
              <h3 className="font-semibold text-slate-800">Expert Doctors</h3>
            </div>
            <p className="text-sm text-slate-500">
              Certified specialists available
            </p>
          </div>

          {/* CARD 2 */}
          <div className="group bg-white/50 backdrop-blur-xl rounded-3xl p-8 border border-teal-100 shadow-md hover:shadow-2xl hover:-translate-y-1 transition">
            <div className="text-5xl font-bold text-teal-600 mb-3">50+</div>
            <div className="flex items-center gap-2 mb-2">
              <FaHeartPulse className="text-2xl text-teal-500" />
              <h3 className="font-semibold text-slate-800">Support Staff</h3>
            </div>
            <p className="text-sm text-slate-500">24/7 care & assistance</p>
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section className="max-w-7xl mx-auto px-6 py-14 grid md:grid-cols-2 gap-8">
        {/* LEFT */}
        <div className="bg-white/50 backdrop-blur-xl rounded-3xl p-8 border border-indigo-100 shadow-lg">
          <div className="flex items-center gap-2 mb-6">
            <FaAward className="text-3xl text-indigo-600" />
            <h3 className="text-2xl font-bold text-slate-900">
              Why Choose Us?
            </h3>
          </div>

          <ul className="space-y-4">
            {[
              "24/7 Emergency Support",
              "Certified Doctors",
              "Modern Equipment",
              "Patient-Centered Care",
            ].map((item, i) => (
              <li key={i} className="flex gap-3 items-start">
                <FaCircleCheck className="text-indigo-600 mt-1" />
                <p className="text-slate-700 text-sm font-medium">{item}</p>
              </li>
            ))}
          </ul>
        </div>

        {/* RIGHT CTA */}
        <div className="group bg-white/50 backdrop-blur-xl rounded-3xl p-8 border border-indigo-100 shadow-md hover:shadow-2xl hover:-translate-y-1">
          <h3 className="text-xl font-bold text-slate-900 mb-6 flex items-center gap-2">
            <FaArrowRight className="text-sky-600" /> Quick Actions
          </h3>

          <div className="space-y-3">
            <button
              onClick={() => navigate("/appointments")}
              className="w-full px-6 py-3 rounded-lg bg-gradient-to-r from-sky-600 to-sky-500 text-white font-semibold hover:shadow-lg transition text-left flex items-center justify-between group"
            >
              <span>View Appointment List</span>
              <FaArrowRight className="group-hover:translate-x-1 transition" />
            </button>

            <button
              onClick={() => navigate("/dashboard/myhistory")}
              className="w-full px-6 py-3 rounded-lg bg-gradient-to-r from-teal-600 to-teal-500 text-white font-semibold hover:shadow-lg transition text-left flex items-center justify-between group"
            >
              <span>View Recent History</span>
              <FaArrowRight className="group-hover:translate-x-1 transition" />
            </button>

            <button
              onClick={() => navigate("/dashboard/profile")}
              className="w-full px-6 py-3 rounded-lg bg-gradient-to-r from-emerald-600 to-emerald-500 text-white font-semibold hover:shadow-lg transition text-left flex items-center justify-between group"
            >
              <span>Edit Your Profile</span>
              <FaArrowRight className="group-hover:translate-x-1 transition" />
            </button>
          </div>
        </div>
      </section>

      {/* REVIEWS */}
      <div className="mt-16">
        <Reviews />
      </div>
    </div>
  );
};

export default UserHome;
