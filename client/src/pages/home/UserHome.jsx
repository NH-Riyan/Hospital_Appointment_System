import React from "react";
import { FaCircleCheck, FaArrowRight } from "react-icons/fa6";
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
    <div className="app-content">
      {/* HERO */}
      <Banner />

      {/* STATS */}
      <section className="mt-10">
        <div className="mb-5">
          <h2 className="app-section-title text-xl sm:text-2xl font-bold text-ink">
            Your care, in one place
          </h2>
          <p className="text-sm text-muted mt-1 max-w-xl">
            Find a doctor, manage upcoming visits, and keep track of your reports.
          </p>
        </div>

        <dl className="app-stats">
          <div className="app-stat">
            <dt>Expert Doctors</dt>
            <dd>
              {doctors != null ? `${doctors}+` : "—"}
              <span className="block text-xs font-normal text-muted mt-1">
                Certified specialists available
              </span>
            </dd>
          </div>
          <div className="app-stat">
            <dt>Support Staff</dt>
            <dd>
              50+
              <span className="block text-xs font-normal text-muted mt-1">
                24/7 care &amp; assistance
              </span>
            </dd>
          </div>
        </dl>
      </section>

      {/* FEATURES */}
      <section className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* LEFT */}
        <div className="app-surface p-6">
          <h3 className="app-section-title mb-4">Why Choose Us?</h3>

          <ul className="space-y-3">
            {[
              "24/7 Emergency Support",
              "Certified Doctors",
              "Modern Equipment",
              "Patient-Centered Care",
            ].map((item, i) => (
              <li key={i} className="flex gap-3 items-start">
                <FaCircleCheck className="text-brand mt-0.5 shrink-0" aria-hidden="true" />
                <span className="text-ink text-sm font-medium">{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* RIGHT CTA */}
        <div className="app-surface p-6">
          <h3 className="app-section-title mb-4">Quick Actions</h3>

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => navigate("/appointments")}
              className="app-action w-full justify-between"
            >
              <span>View Appointment List</span>
              <FaArrowRight aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => navigate("/dashboard/myhistory")}
              className="app-action app-action-secondary w-full justify-between"
            >
              <span>View Recent History</span>
              <FaArrowRight aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => navigate("/dashboard/profile")}
              className="app-action app-action-secondary w-full justify-between"
            >
              <span>Edit Your Profile</span>
              <FaArrowRight aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* REVIEWS */}
      <div className="mt-10">
        <Reviews />
      </div>
    </div>
  );
};

export default UserHome;
