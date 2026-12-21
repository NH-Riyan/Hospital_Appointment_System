import { useContext, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { AuthContext } from "../../Context/AuthContext";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import {
  HiOutlineArrowLeft,
  HiOutlineBuildingOffice2,
  HiOutlineCalendarDays,
  HiOutlineClock,
} from "react-icons/hi2";
import { MdVerified } from "react-icons/md";
import { RiStethoscopeLine } from "react-icons/ri";
import { ErrorState, LoadingState, StatusBadge } from "../../component/UI";
import { WEEKDAYS, apiErrorMessage } from "../../utils/dhakaDate";
import { formatLongDate } from "../../utils/appointmentDisplay";
import { doctorDisplayName, getInitials } from "../../utils/doctorName";
import { formatRange12 } from "../../utils/time12";
import DoctorReviews from "../../component/Rating/DoctorReviews";

// Bangladesh week: Saturday (6) through Friday (5).
const BANGLADESH_WEEK = [6, 0, 1, 2, 3, 4, 5];

function formatFee(amount) {
  if (amount == null || amount === "") return "Not listed";
  const num = Number(amount);
  return Number.isFinite(num) ? `৳${num.toLocaleString("en-US")}` : `৳${amount}`;
}

const DocDetails = () => {
  const { id } = useParams();
  const { user } = useContext(AuthContext);
  const axiosSecure = useAxiosSecure();
  const navigate = useNavigate();
  const location = useLocation();
  const [photoFailed, setPhotoFailed] = useState(false);

  const { data: doctor, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["doctor", id],
    queryFn: async () => {
      const res = await axiosSecure.get(`/doctors/${id}`);
      return res.data;
    },
    staleTime: 1000 * 30,
    retry: (count, err) => err?.response?.status !== 404 && count < 2,
  });

  useEffect(() => {
    setPhotoFailed(false);
  }, [id, doctor?.photoUrl]);

  if (isLoading) return <LoadingState label="Loading doctor profile" />;

  if (isError || !doctor) {
    const notFound = error?.response?.status === 404;
    return (
      <div className="bg-canvas min-h-screen">
        <div className="app-content max-w-2xl space-y-4">
          <ErrorState
            title={notFound ? "Doctor not found" : "Doctor profile unavailable"}
            description={
              notFound
                ? "This doctor profile may have been removed or is no longer available."
                : apiErrorMessage(error, "We couldn't load this profile. Check your connection and try again.")
            }
            onRetry={notFound ? undefined : refetch}
          />
          <div>
            <button type="button" className="app-action app-action-secondary" onClick={() => navigate(-1)}>
              <HiOutlineArrowLeft className="w-4 h-4" aria-hidden="true" />
              Go back
            </button>
          </div>
        </div>
      </div>
    );
  }

  const availability = doctor.availability || [];
  const canBook = availability.some((d) => d.open);

  const name = doctorDisplayName(doctor.name);
  const initials = getInitials(doctor.name, "D");
  const schedules = doctor.schedules || [];
  const scheduleByDay = new Map(schedules.map((s) => [s.weekday, s]));
  const upcomingSchedule = doctor.upcomingSchedule;
  const upcomingScheduleByDay = new Map(
    (upcomingSchedule?.schedules || []).map((s) => [s.weekday, s]),
  );

  const uniqueRanges = [
    ...new Set(schedules.map((s) => formatRange12(s.startTime, s.endTime)).filter(Boolean)),
  ];
  const sessionSummary =
    uniqueRanges.length === 1
      ? uniqueRanges[0]
      : uniqueRanges.length > 1
        ? "Varies by day"
        : "Not listed";

  const uniqueAvg = [...new Set(schedules.map((s) => s.avgMinutes).filter((m) => m != null))];
  const avgMinutesText =
    uniqueAvg.length === 1
      ? `${uniqueAvg[0]} min`
      : uniqueAvg.length > 1
        ? `${Math.min(...uniqueAvg)}–${Math.max(...uniqueAvg)} min`
        : "Not listed";

  const degreeList = doctor.degrees
    ? doctor.degrees.split(",").map((d) => d.trim()).filter(Boolean)
    : [];

  const workingDays = BANGLADESH_WEEK
    .filter((wd) => scheduleByDay.has(wd))
    .map((wd) => WEEKDAYS[wd].slice(0, 3));

  const handleBookClick = () => {
    if (!user) {
      navigate("/auth/login", { state: `${location.pathname}${location.search}` });
      return;
    }
    navigate(`/makeappointment/${id}`);
  };

  const keyFacts = [
    doctor.experienceYears != null && {
      label: doctor.experienceYears === 1 ? "Year experience" : "Years experience",
      value: `${doctor.experienceYears}`,
      sub: "Clinical practice",
    },
    {
      label: "Consultation",
      value: formatFee(doctor.consultationFee),
      sub: "Per visit",
    },
    {
      label: "Report review",
      value: formatFee(doctor.reportReviewFee),
      sub: "Follow-up review",
    },
    {
      label: "Patient rating",
      value: doctor.ratingCount ? `${Number(doctor.ratingAverage).toFixed(1)} / 5` : "New",
      sub: doctor.ratingCount
        ? `${doctor.ratingCount} ${doctor.ratingCount === 1 ? "review" : "reviews"}`
        : "No reviews yet",
    },
    workingDays.length > 0 && {
      label: "Working days",
      value: `${workingDays.length} ${workingDays.length === 1 ? "day" : "days"}`,
      sub: workingDays.join(", "),
    },
  ].filter(Boolean);

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <div>
          <button
            type="button"
            className="inline-flex items-center gap-2 min-h-[44px] px-1 text-sm font-semibold text-muted hover:text-brand transition-colors cursor-pointer"
            onClick={() => navigate(-1)}
          >
            <HiOutlineArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to doctors
          </button>
        </div>

        {/* Profile header */}
        <section className="app-panel-soft p-5 sm:p-8 space-y-6" aria-labelledby="doctor-name">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex flex-col sm:flex-row gap-5 sm:gap-6 items-start sm:items-center min-w-0 flex-1">
              {doctor.photoUrl && !photoFailed ? (
                <img
                  src={doctor.photoUrl}
                  alt={`${name}${doctor.specialty ? `, ${doctor.specialty}` : ""}`}
                  onError={() => setPhotoFailed(true)}
                  className="w-24 h-24 sm:w-[152px] sm:h-[152px] rounded-[20px] object-cover object-top border border-[rgb(20_125_120/0.22)] bg-white shrink-0"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="w-24 h-24 sm:w-[152px] sm:h-[152px] rounded-[20px] border border-[rgb(20_125_120/0.22)] bg-white text-navy flex items-center justify-center font-display text-3xl sm:text-4xl font-bold shrink-0 select-none"
                >
                  {initials}
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 min-h-[28px] px-2.5 py-1 rounded-[8px] border border-[rgb(20_125_120/0.22)] bg-white text-brand-strong text-[13px] font-semibold">
                    <MdVerified className="w-4 h-4 text-brand" aria-hidden="true" />
                    Verified doctor
                  </span>
                  <StatusBadge tone={canBook ? "success" : "neutral"}>
                    {canBook ? "Accepting appointments" : "No open days right now"}
                  </StatusBadge>
                </div>

                <div>
                  <h1
                    id="doctor-name"
                    className="font-display text-[32px] sm:text-[36px] font-bold text-ink leading-[1.12] tracking-[-0.025em]"
                  >
                    {name}
                  </h1>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <span className="inline-flex items-center gap-2 text-[18px] font-semibold text-brand">
                      <RiStethoscopeLine className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                      {doctor.specialty || "Specialty not listed"}
                    </span>
                    {doctor.departmentName && (
                      <span className="inline-flex items-center gap-1.5 text-[15px] font-medium text-muted">
                        <HiOutlineBuildingOffice2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        {doctor.departmentName}
                      </span>
                    )}
                  </div>
                </div>

                {degreeList.length > 0 && (
                  <ul className="flex flex-wrap gap-2 pt-0.5" aria-label="Qualifications">
                    {degreeList.map((deg) => (
                      <li
                        key={deg}
                        className="px-3 py-1 rounded-[8px] border border-[rgb(20_125_120/0.2)] bg-white text-ink text-[13px] font-medium"
                      >
                        {deg}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="w-full lg:w-auto lg:shrink-0">
              <button
                type="button"
                className="app-action w-full lg:w-auto px-6"
                disabled={!canBook}
                onClick={handleBookClick}
              >
                {canBook ? "Book appointment" : "Booking unavailable"}
              </button>
            </div>
          </div>

          <dl className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {keyFacts.map((fact) => (
              <div
                key={fact.label}
                className="rounded-[12px] border border-[rgb(20_125_120/0.16)] bg-white px-4 py-3.5 min-w-0"
              >
                <dt className="text-[13px] font-medium text-muted">{fact.label}</dt>
                <dd className="font-display text-2xl sm:text-[26px] font-bold text-ink tabular-nums leading-tight mt-1">
                  {fact.value}
                </dd>
                {fact.sub && (
                  <dd className="text-[13px] text-muted mt-0.5 truncate" title={fact.sub}>
                    {fact.sub}
                  </dd>
                )}
              </div>
            ))}
          </dl>
        </section>

        {/* Main 2-column content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-6">
            {/* About */}
            <section className="app-surface p-5 sm:p-6 space-y-3">
              <h2 className="app-section-title">About</h2>
              <p className="text-[15px] sm:text-base text-ink leading-relaxed whitespace-pre-line">
                {doctor.bio?.trim() || "This doctor hasn’t added a biography yet."}
              </p>
            </section>

            {/* Weekly schedule (Bangladesh week: Saturday first) */}
            <section className="app-surface p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="app-icon-chip" aria-hidden="true">
                  <HiOutlineCalendarDays className="w-[18px] h-[18px]" />
                </span>
                <h2 className="app-section-title">Weekly schedule</h2>
              </div>

              <dl className="space-y-2">
                {BANGLADESH_WEEK.map((wd) => {
                  const sched = scheduleByDay.get(wd);
                  return (
                    <div
                      key={wd}
                      className={`px-4 py-3 rounded-[10px] border flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4 ${
                        sched
                          ? "bg-[rgb(20_125_120/0.06)] border-[rgb(20_125_120/0.16)]"
                          : "bg-canvas/70 border-line/70"
                      }`}
                    >
                      <dt className={`text-[15px] font-semibold ${sched ? "text-ink" : "text-muted"}`}>
                        {WEEKDAYS[wd]}
                      </dt>
                      <dd className="sm:text-right">
                        {sched ? (
                          <div className="flex flex-wrap items-baseline sm:justify-end gap-x-3 gap-y-0.5">
                            <span className="text-[15px] font-semibold text-ink tabular-nums">
                              {formatRange12(sched.startTime, sched.endTime)}
                            </span>
                            <span className="text-[13px] text-muted tabular-nums">
                              up to {sched.maxPatients} {sched.maxPatients === 1 ? "patient" : "patients"} · ~{sched.avgMinutes} min each
                            </span>
                          </div>
                        ) : (
                          <span className="text-sm font-medium text-muted">Closed</span>
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>

              {upcomingSchedule?.effectiveFrom && (
                <div className="pt-4 border-t border-line space-y-2.5">
                  <p className="text-sm font-semibold text-ink">
                    New schedule from {formatLongDate(upcomingSchedule.effectiveFrom)}
                  </p>
                  <dl className="space-y-1.5">
                    {BANGLADESH_WEEK.map((wd) => {
                      const sched = upcomingScheduleByDay.get(wd);
                      return (
                        <div
                          key={wd}
                          className={`px-3.5 py-2 rounded-[10px] border flex flex-col sm:flex-row sm:items-center justify-between gap-0.5 sm:gap-4 text-sm ${
                            sched
                              ? "bg-canvas/70 border-line"
                              : "bg-canvas/40 border-line/60"
                          }`}
                        >
                          <dt className={`font-semibold ${sched ? "text-ink" : "text-muted"}`}>
                            {WEEKDAYS[wd]}
                          </dt>
                          <dd className="sm:text-right">
                            {sched ? (
                              <div className="flex flex-wrap items-baseline sm:justify-end gap-x-3 gap-y-0.5">
                                <span className="font-semibold text-ink tabular-nums">
                                  {formatRange12(sched.startTime, sched.endTime)}
                                </span>
                                <span className="text-[13px] text-muted tabular-nums">
                                  up to {sched.maxPatients} {sched.maxPatients === 1 ? "patient" : "patients"} · ~{sched.avgMinutes} min each
                                </span>
                              </div>
                            ) : (
                              <span className="text-[13px] font-medium text-muted">Closed</span>
                            )}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>
              )}
            </section>

            <DoctorReviews doctorId={doctor.id} average={doctor.ratingAverage} count={doctor.ratingCount} />
          </div>

          {/* Consultation card */}
          <aside className="lg:col-span-4 app-surface p-5 sm:p-6 space-y-5 lg:sticky lg:top-24" aria-label="Consultation information">
            <h2 className="app-section-title">Consultation</h2>

            <dl className="app-panel-soft p-4 space-y-3 text-[15px]">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-sm font-medium text-muted">Consultation fee</dt>
                <dd className="text-base font-semibold text-ink tabular-nums">
                  {formatFee(doctor.consultationFee)}
                </dd>
              </div>
              <div className="pt-3 border-t border-[rgb(20_125_120/0.14)] flex items-center justify-between gap-3">
                <dt className="text-sm font-medium text-muted">Report review fee</dt>
                <dd className="text-base font-semibold text-ink tabular-nums">
                  {formatFee(doctor.reportReviewFee)}
                </dd>
              </div>
            </dl>

            <dl className="divide-y divide-line text-[15px]">
              <div className="py-3 first:pt-0 flex items-center justify-between gap-3">
                <dt className="text-sm font-medium text-muted inline-flex items-center gap-1.5">
                  <HiOutlineClock className="w-4 h-4 text-brand" aria-hidden="true" />
                  Session time
                </dt>
                <dd className="text-sm font-semibold text-ink tabular-nums text-right">
                  {sessionSummary}
                </dd>
              </div>
              <div className="py-3 last:pb-0 flex items-center justify-between gap-3">
                <dt className="text-sm font-medium text-muted">Avg. consultation</dt>
                <dd className="text-sm font-semibold text-ink tabular-nums">
                  {avgMinutesText}
                </dd>
              </div>
            </dl>

            {!canBook && (
              <p className="app-notice text-[13px] font-medium">
                {availability.length === 0
                  ? "This doctor has no open days available."
                  : availability.length === 1
                    ? "This doctor has no open days today."
                    : `This doctor has no open days in the next ${availability.length} days.`}
              </p>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                className="app-action w-full"
                disabled={!canBook}
                onClick={handleBookClick}
              >
                {canBook ? "Book appointment" : "Booking unavailable"}
              </button>
              <Link className="app-action app-action-secondary w-full" to="/">
                Browse other doctors
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default DocDetails;
