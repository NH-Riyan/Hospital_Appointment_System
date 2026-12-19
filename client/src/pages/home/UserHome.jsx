import React from "react";
import { FaArrowRight } from "react-icons/fa6";
import { HiOutlineCalendarDays, HiOutlineClock, HiOutlineDocumentText } from "react-icons/hi2";
import Banner from "../../component/Banner/Banner";
import Reviews from "../../component/Reviews/Reviews";
import { useNavigate } from "react-router";

const UserHome = () => {
  const navigate = useNavigate();

  return (
    <div className="app-content">
      {/* HERO & SPECIALTY DIRECTORY / RESULTS */}
      <Banner />

      {/* YOUR CARE */}
      <section className="mt-10 sm:mt-12 space-y-5">
        <div>
          <h2 className="app-section-title">
            Your care, in one place
          </h2>
          <p className="text-[15px] text-muted mt-1 max-w-2xl">
            Find a specialist, confirm your serial, and keep your lab reports organized.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
          {/* LEFT */}
          <div className="md:col-span-7 app-surface p-6 space-y-5">
            <h3 className="app-section-title">How clinic visits work</h3>

            <ul className="space-y-4">
              <li className="flex items-start gap-3.5">
                <span className="app-icon-chip mt-0.5" aria-hidden="true">
                  <HiOutlineCalendarDays className="w-[18px] h-[18px]" />
                </span>
                <div>
                  <p className="text-[15px] font-semibold text-ink">Choose a doctor and day</p>
                  <p className="text-sm text-muted mt-0.5">
                    Check open clinic days across the next 7 days and select the visit type you need.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3.5">
                <span className="app-icon-chip mt-0.5" aria-hidden="true">
                  <HiOutlineClock className="w-[18px] h-[18px]" />
                </span>
                <div>
                  <p className="text-[15px] font-semibold text-ink">Get your serial and estimated time</p>
                  <p className="text-sm text-muted mt-0.5">
                    Your serial number and estimated consultation window are assigned immediately upon booking.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3.5">
                <span className="app-icon-chip mt-0.5" aria-hidden="true">
                  <HiOutlineDocumentText className="w-[18px] h-[18px]" />
                </span>
                <div>
                  <p className="text-[15px] font-semibold text-ink">Share records and view lab reports</p>
                  <p className="text-sm text-muted mt-0.5">
                    Attach past prescriptions or test results to a visit and download completed hospital reports.
                  </p>
                </div>
              </li>
            </ul>
          </div>

          {/* RIGHT CTA */}
          <div className="md:col-span-5 app-surface p-6 flex flex-col justify-between">
            <div>
              <h3 className="app-section-title">Quick actions</h3>
              <p className="text-sm text-muted mt-1">
                Jump straight to your bookings, medical history, or personal details.
              </p>
            </div>

            <div className="space-y-3 mt-5">
              <button
                type="button"
                onClick={() => navigate("/appointments")}
                className="app-action w-full justify-between"
              >
                <span>View appointments</span>
                <FaArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => navigate("/dashboard/myhistory")}
                className="app-action app-action-secondary w-full justify-between"
              >
                <span>View visit history</span>
                <FaArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => navigate("/dashboard/profile")}
                className="app-action app-action-secondary w-full justify-between"
              >
                <span>Edit profile</span>
                <FaArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* REVIEWS */}
      <div className="mt-10 sm:mt-12">
        <Reviews />
      </div>
    </div>
  );
};

export default UserHome;
