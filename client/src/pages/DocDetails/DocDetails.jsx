import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { FaClock, FaCalendarDays, FaArrowLeft, FaStethoscope } from "react-icons/fa6";
import { MdVerified } from "react-icons/md";
import { LoadingState } from "../../component/UI";
import { WEEKDAYS, apiErrorMessage, formatDateLabel, formatTaka } from "../../utils/dhakaDate";

const DocDetails = () => {
  const { id } = useParams();
  const axiosSecure = useAxiosSecure();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedDate = searchParams.get("date") || "";
  const [pickedDate, setPickedDate] = useState("");

  const { data: doctor, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["doctor", id],
    queryFn: async () => {
      const res = await axiosSecure.get(`/doctors/${id}`);
      return res.data;
    },
    staleTime: 1000 * 30,
    retry: (count, err) => err?.response?.status !== 404 && count < 2,
  });

  const availability = doctor?.availability || [];
  // Selected day: the user's pick, else ?date= if still open, else the first open day.
  const firstOpen = availability.find((d) => d.open)?.date || "";
  const requestedOpen = availability.find((d) => d.date === requestedDate && d.open)?.date || "";
  const selectedDate = availability.find((d) => d.date === pickedDate && d.open)?.date || requestedOpen || firstOpen;

  useEffect(() => {
    setPickedDate("");
  }, [id]);

  if (isLoading) return <LoadingState label="Loading doctor profile" />;
  if (isError || !doctor) {
    const notFound = error?.response?.status === 404;
    return <main className="doctor-detail-page"><div className="doctor-detail-wrap"><section className="doctor-detail-state" role="alert">
      <h1>{notFound ? "Doctor not found" : "Doctor profile unavailable"}</h1>
      <p>{notFound ? "This doctor profile may have been removed or is no longer available." : apiErrorMessage(error, "We couldn't load this profile. Check your connection and try again.")}</p>
      {!notFound && <button type="button" className="doctor-detail-secondary" onClick={() => refetch()}>Try again</button>}
      <button type="button" className="doctor-detail-secondary" onClick={() => navigate(-1)}><FaArrowLeft aria-hidden="true" /> Go back</button>
    </section></div><DoctorDetailStyles /></main>;
  }

  const name = doctor.name ? `Dr. ${doctor.name}` : "Doctor";
  const schedules = doctor.schedules || [];
  const canBook = Boolean(selectedDate);

  return <main className="doctor-detail-page">
    <div className="doctor-detail-wrap">
      <button type="button" className="doctor-back-link" onClick={() => navigate(-1)}><FaArrowLeft aria-hidden="true" /> Back to doctors</button>

      <section className="doctor-profile-head" aria-labelledby="doctor-name">
        <img className="doctor-profile-photo" src={doctor.photoUrl || "/default-avatar.png"} alt={`${name}${doctor.specialty ? `, ${doctor.specialty}` : ""}`} />
        <div className="doctor-profile-main">
          <div className="doctor-profile-badges">
            <span className="doctor-verified"><MdVerified aria-hidden="true" /> Verified profile</span>
            <span className={`doctor-availability ${canBook ? "available" : "unavailable"}`}><span aria-hidden="true" />{canBook ? "Accepting appointments" : "No open days this week"}</span>
          </div>
          <h1 id="doctor-name">{name}</h1>
          <p className="doctor-profile-specialty"><FaStethoscope aria-hidden="true" />{doctor.specialty || "Specialty not listed"}{doctor.departmentName ? ` · ${doctor.departmentName}` : ""}</p>
          {doctor.degrees && <ul className="doctor-qualifications" aria-label="Qualifications"><li>{doctor.degrees}</li></ul>}
          <div className="doctor-profile-meta">
            {doctor.experienceYears != null && <span>{doctor.experienceYears} years of experience</span>}
          </div>
        </div>
      </section>

      <div className="doctor-detail-columns">
        <div className="doctor-detail-primary">
          <section className="doctor-detail-section">
            <h2>About</h2>
            <p>{doctor.bio?.trim() || "This doctor hasn’t added a biography yet."}</p>
          </section>
          <section className="doctor-detail-section">
            <h2>Next 7 days</h2>
            {availability.length === 0 ? <p>No availability information.</p> : <ul className="doctor-day-strip">
              {availability.map((day) => {
                const isSelected = day.open && day.date === selectedDate;
                return <li key={day.date}>
                  <button type="button" disabled={!day.open} aria-pressed={isSelected}
                    className={`doctor-day${isSelected ? " is-selected" : ""}${!day.open ? " is-closed" : ""}`}
                    onClick={() => setPickedDate(day.date)}>
                    <span className="doctor-day-date">{formatDateLabel(day.date)}</span>
                    <span className="doctor-day-left">{!day.working ? "Off day" : day.open ? `${day.remaining}/${day.capacity} left` : day.remaining === 0 ? "Full" : "Closed"}</span>
                  </button>
                </li>;
              })}
            </ul>}
          </section>
          <section className="doctor-detail-section">
            <h2>Weekly schedule</h2>
            {schedules.length === 0 ? <p>No clinic days have been set yet.</p> : <dl className="doctor-schedule-list">
              {schedules.map((s) => <div key={s.weekday}>
                <dt><FaCalendarDays aria-hidden="true" /> {WEEKDAYS[s.weekday]}</dt>
                <dd><FaClock aria-hidden="true" className="doctor-schedule-clock" /> {s.startTime} – {s.endTime} · up to {s.maxPatients} patients</dd>
              </div>)}
            </dl>}
          </section>
        </div>

        <aside className="doctor-booking-panel" aria-label="Appointment details">
          <h2>Appointment</h2>
          <div className="doctor-fee-row"><span>Consultation fee</span><strong>{formatTaka(doctor.consultationFee)}</strong></div>
          <div className="doctor-fee-row doctor-fee-row-second"><span>Report review fee</span><strong>{formatTaka(doctor.reportReviewFee)}</strong></div>
          <p className="doctor-booking-note">{canBook ? `Selected day: ${formatDateLabel(selectedDate)}. Book your consultation.` : "This doctor has no open days in the next 7 days."}</p>
          <button type="button" className="doctor-book-button" disabled={!canBook} onClick={() => navigate(`/makeappointment/${id}?date=${selectedDate}`)}>{canBook ? "Book appointment" : "Booking unavailable"}</button>
          <Link className="doctor-all-link" to="/">Browse other doctors</Link>
        </aside>
      </div>
    </div>
    <DoctorDetailStyles />
  </main>;
};

function DoctorDetailStyles() {
  return <style>{`
    .doctor-detail-page{min-height:70vh;background:#f3f6f7;padding:26px 24px 64px;color:#18303b}
    .doctor-detail-wrap{width:min(100%,1100px);margin:0 auto}.doctor-back-link{display:inline-flex;align-items:center;gap:8px;margin:0 0 18px;padding:7px 0;border:0;background:none;color:#49616a;font-size:.85rem;font-weight:600;cursor:pointer}.doctor-back-link:hover{color:#147d78}
    .doctor-profile-head{display:grid;grid-template-columns:190px minmax(0,1fr);gap:26px;align-items:center;padding:24px;background:#fff;border:1px solid #d9e2e5;border-radius:9px;box-shadow:0 2px 5px #173b4a0a}
    .doctor-profile-photo{display:block;width:190px;height:205px;object-fit:cover;object-position:center 30%;background:#e8eef0;border:1px solid #d9e2e5;border-radius:6px}
    .doctor-profile-badges{display:flex;align-items:center;flex-wrap:wrap;gap:9px;margin-bottom:12px}.doctor-verified,.doctor-availability{display:inline-flex;align-items:center;gap:6px;min-height:27px;padding:4px 8px;border-radius:4px;font-size:.75rem;font-weight:650}.doctor-verified{color:#176e69;background:#e7f3f1;border:1px solid #cce5e2}.doctor-availability>span{width:7px;height:7px;border-radius:50%;background:currentColor}.doctor-availability.available{color:#286b45;background:#e8f4ed;border:1px solid #cce5d5}.doctor-availability.unavailable{color:#596c73;background:#edf2f3;border:1px solid #dae3e5}
    .doctor-profile-main h1{margin:0;color:#18303b;font-size:clamp(1.8rem,4vw,2.5rem);line-height:1.17;letter-spacing:-.035em;font-weight:700}.doctor-profile-specialty{display:flex;align-items:center;gap:8px;margin:8px 0 0;color:#14736f;font-size:1rem;font-weight:600}.doctor-qualifications{display:flex;flex-wrap:wrap;gap:7px;margin:15px 0 0;padding:0;list-style:none}.doctor-qualifications li{padding:6px 9px;border:1px solid #d9e2e5;border-radius:4px;background:#f7f9f9;color:#4b626b;font-size:.78rem}.doctor-profile-meta{display:flex;flex-wrap:wrap;gap:15px;margin-top:14px;color:#5d7079;font-size:.82rem}.doctor-rating{display:inline-flex;align-items:center;gap:5px;color:#855514}.doctor-rating svg{font-size:.77rem}
    .doctor-detail-columns{display:grid;grid-template-columns:minmax(0,1fr) 300px;align-items:start;gap:18px;margin-top:18px}.doctor-detail-primary{display:grid;gap:14px}.doctor-detail-section,.doctor-booking-panel{padding:20px;background:#fff;border:1px solid #d9e2e5;border-radius:8px}.doctor-detail-section h2,.doctor-booking-panel h2{margin:0 0 12px;color:#18303b;font-size:1rem;font-weight:700}.doctor-detail-section>p{margin:0;color:#536a73;font-size:.9rem;line-height:1.75;white-space:pre-line}
    .doctor-schedule-list{margin:0}.doctor-schedule-list>div{display:grid;grid-template-columns:160px 1fr;gap:12px;padding:12px 0;border-top:1px solid #e8edef}.doctor-schedule-list>div:first-child{border-top:0;padding-top:3px}.doctor-schedule-list dt{display:flex;align-items:center;gap:8px;color:#60757d;font-size:.82rem}.doctor-schedule-list dt svg{color:#147d78}.doctor-schedule-list dd{margin:0;color:#263f49;font-size:.85rem;font-weight:600}
    .doctor-contact-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.doctor-contact-list a,.doctor-contact-list p{display:flex;align-items:flex-start;gap:11px;min-width:0;margin:0;padding:12px;border:1px solid #e1e8ea;border-radius:5px;color:#244954;text-decoration:none;font-size:.82rem;overflow-wrap:anywhere}.doctor-contact-list a:hover{background:#f5f9f9;border-color:#b8cbd0}.doctor-contact-list>*>svg{margin-top:3px;flex:none;color:#147d78}.doctor-contact-list span{display:grid;gap:4px}.doctor-contact-list small{color:#74848a;font-size:.72rem}
    .doctor-booking-panel{position:sticky;top:88px}.doctor-fee-row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:13px 0;border-block:1px solid #e5ebed;color:#5d7079;font-size:.82rem}.doctor-fee-row strong{color:#18303b;font-size:1.1rem}.doctor-booking-note{margin:13px 0;color:#60747c;font-size:.82rem;line-height:1.6}.doctor-book-button{width:100%;min-height:44px;border:1px solid #147d78;border-radius:5px;background:#147d78;color:#fff;font-weight:650;cursor:pointer}.doctor-book-button:hover:not(:disabled){background:#0d6864}.doctor-book-button:disabled{border-color:#d7dfe1;background:#eef1f2;color:#77858a;cursor:not-allowed}.doctor-all-link{display:block;margin-top:13px;text-align:center;color:#32616a;font-size:.8rem;font-weight:600;text-decoration:none}.doctor-all-link:hover{text-decoration:underline}
    .doctor-detail-state{display:grid;justify-items:start;gap:12px;max-width:560px;margin:70px auto;padding:28px;background:#fff;border:1px solid #d9e2e5;border-radius:8px}.doctor-detail-state h1{margin:0;color:#18303b;font-size:1.35rem}.doctor-detail-state p{margin:0 0 4px;color:#60747c;line-height:1.6}.doctor-detail-secondary{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:8px 12px;border:1px solid #b8cbd0;border-radius:5px;background:#fff;color:#244954;font-weight:600;cursor:pointer}.doctor-detail-secondary:hover{background:#f2f7f7}
    .doctor-day-strip{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px;margin:0;padding:0;list-style:none}.doctor-day{width:100%;display:grid;gap:4px;padding:10px 8px;text-align:center;border:1px solid #b8cbd0;border-radius:6px;background:#fff;color:#244954;cursor:pointer;transition:border-color .16s ease,background-color .16s ease}.doctor-day:hover:not(:disabled){background:#f2f7f7;border-color:#8eaab1}.doctor-day.is-selected{border-color:#147d78;background:#e7f3f1;box-shadow:inset 0 0 0 1px #147d78}.doctor-day.is-closed{background:#eef1f2;border-color:#dae3e5;color:#8a979c;cursor:not-allowed}.doctor-day-date{font-size:.8rem;font-weight:650}.doctor-day-left{font-size:.74rem}
    .doctor-fee-row-second{border-top:0;padding-top:0}.doctor-schedule-clock{display:inline;margin-right:4px;color:#147d78}
    @media(max-width:760px){.doctor-detail-columns{grid-template-columns:1fr}.doctor-booking-panel{position:static;grid-row:1}.doctor-profile-head{grid-template-columns:140px minmax(0,1fr);gap:18px}.doctor-profile-photo{width:140px;height:166px}}
    @media(max-width:520px){.doctor-detail-page{padding:18px 14px 40px}.doctor-profile-head{grid-template-columns:1fr;padding:17px}.doctor-profile-photo{width:100%;height:240px;object-position:center 28%}.doctor-detail-section,.doctor-booking-panel{padding:17px}.doctor-contact-list{grid-template-columns:1fr}.doctor-schedule-list>div{grid-template-columns:130px 1fr}.doctor-profile-meta{gap:9px}}
    @media(prefers-reduced-motion:reduce){.doctor-back-link,.doctor-detail-secondary,.doctor-book-button{scroll-behavior:auto}}
  `}</style>;
}

export default DocDetails;
