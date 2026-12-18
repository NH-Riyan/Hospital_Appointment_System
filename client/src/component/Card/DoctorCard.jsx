import React from "react";
import { FaBuilding, FaBriefcaseMedical } from "react-icons/fa6";
import { MdVerified } from "react-icons/md";
import { useNavigate } from "react-router";
import { formatTaka } from "../../utils/dhakaDate";

// `doctor` is a DoctorCardDto from GET /api/doctors. `date` (optional "YYYY-MM-DD") is carried into the booking link.
const DoctorCard = ({ doctor, date }) => {
  const navigate = useNavigate();
  const doctorName = doctor?.name ? `Dr. ${doctor.name}` : "Doctor profile";
  const bookUrl = `/makeappointment/${doctor.id}${date ? `?date=${date}` : ""}`;
  const experience =
    doctor?.experienceYears != null ? `${doctor.experienceYears} year${doctor.experienceYears === 1 ? "" : "s"}` : "Not listed";

  return <article className="doctor-card">
    <div className="doctor-card-main">
      <div className="doctor-card-avatar-wrap">
        <img src={doctor?.photoUrl || "/default-avatar.png"} alt={`${doctorName}${doctor?.specialty ? `, ${doctor.specialty}` : ""}`} className="doctor-card-avatar" loading="lazy" />
        <span className="doctor-card-verified" title="Verified doctor"><MdVerified aria-hidden="true" /><span className="sr-only">Verified doctor</span></span>
      </div>
      <div className="doctor-card-identity">
        <div className="doctor-card-titleline"><h3>{doctorName}</h3></div>
        <p className="doctor-card-specialty">{doctor?.specialty || "Specialty not listed"}</p>
        <p className="doctor-card-degrees">{doctor?.degrees || "Qualifications available on profile"}</p>
      </div>
    </div>

    <dl className="doctor-card-facts">
      <div><dt><FaBuilding aria-hidden="true" /> Department</dt><dd>{doctor?.departmentName || "Not listed"}</dd></div>
      <div><dt><FaBriefcaseMedical aria-hidden="true" /> Experience</dt><dd>{experience}</dd></div>
      <div className="doctor-card-fee-row is-first"><dt>Consultation fee</dt><dd className="doctor-card-fee">{formatTaka(doctor?.consultationFee)}</dd></div>
      <div className="doctor-card-fee-row"><dt>Report review fee</dt><dd className="doctor-card-fee">{formatTaka(doctor?.reportReviewFee)}</dd></div>
    </dl>

    <div className="doctor-card-actions">
      <button type="button" className="doctor-card-profile" onClick={() => navigate(`/doctor/${doctor.id}`)} aria-label={`View ${doctorName}'s profile`}>View profile</button>
      <button type="button" className="doctor-card-book" onClick={() => navigate(bookUrl)}>Book appointment</button>
    </div>

    <style>{`
      .doctor-card{height:100%;display:flex;flex-direction:column;background:#fff;border:1px solid #d9e2e5;border-radius:9px;overflow:hidden;box-shadow:0 2px 5px #173b4a0a;transition:border-color .16s ease,box-shadow .16s ease}
      .doctor-card:hover{border-color:#a9c6c8;box-shadow:0 8px 22px #173b4a12}
      .doctor-card-main{display:grid;grid-template-columns:68px minmax(0,1fr);gap:14px;padding:18px 18px 15px;position:relative}
      .doctor-card-avatar-wrap{position:relative;width:68px;height:76px}.doctor-card-avatar{width:68px;height:76px;border-radius:6px;object-fit:cover;background:#edf2f3;border:1px solid #d9e2e5}
      .doctor-card-verified{position:absolute;right:-7px;bottom:-7px;display:grid;place-items:center;width:23px;height:23px;border:2px solid white;border-radius:50%;background:#e4f2f0;color:#147d78;font-size:17px}
      .doctor-card-identity{min-width:0;padding-right:2px}.doctor-card-titleline{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}.doctor-card-titleline h3{min-width:0;margin:0;color:#18303b;font-size:1.02rem;line-height:1.35;font-weight:700;overflow-wrap:anywhere}
            .doctor-card-specialty{margin:4px 0 0;color:#14736f;font-size:.87rem;font-weight:600}.doctor-card-degrees{margin:7px 0 0;color:#657780;font-size:.76rem;line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
            .doctor-card-facts{display:grid;grid-template-columns:1fr 1.25fr;gap:0;padding:13px 18px;margin:0;border-top:1px solid #e4eaec;flex:1}
      .doctor-card-facts>div{min-width:0;padding:5px 8px 7px 0}.doctor-card-facts>.doctor-card-fee-row{grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;padding-top:8px}.doctor-card-facts>.doctor-card-fee-row.is-first{border-top:1px solid #edf1f2;margin-top:5px;padding-top:10px}
      .doctor-card-facts dt{display:flex;align-items:center;gap:6px;color:#74848a;font-size:.71rem}.doctor-card-facts dd{margin:5px 0 0;color:#263f49;font-size:.8rem;font-weight:600;line-height:1.45;overflow-wrap:anywhere}.doctor-card-facts>.doctor-card-fee-row dd{margin:0}.doctor-card-facts dt svg{color:#68828a}
      .doctor-card-facts .doctor-card-fee{font-size:.9rem;color:#173f4b}
      .doctor-card-actions{display:flex;gap:9px;padding:0 18px 18px}.doctor-card-actions button{min-height:40px;flex:1;border-radius:5px;padding:8px 10px;font-size:.8rem;font-weight:650;cursor:pointer;transition:background-color .16s ease,border-color .16s ease}.doctor-card-profile{border:1px solid #b8cbd0;background:#fff;color:#244954}.doctor-card-profile:hover{background:#f2f7f7;border-color:#8eaab1}.doctor-card-book{border:1px solid #147d78;background:#147d78;color:white}.doctor-card-book:hover:not(:disabled){background:#0d6864;border-color:#0d6864}.doctor-card-book:disabled{cursor:not-allowed;background:#eef1f2;border-color:#d7dfe1;color:#77858a}
      .doctor-card .sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
      @media(max-width:440px){.doctor-card-main{grid-template-columns:58px minmax(0,1fr);gap:12px;padding:15px}.doctor-card-avatar-wrap,.doctor-card-avatar{width:58px;height:66px}.doctor-card-facts{padding-inline:15px}.doctor-card-actions{padding:0 15px 15px}}
      @media(prefers-reduced-motion:reduce){.doctor-card,.doctor-card-actions button{transition:none}}
    `}</style>
  </article>;
};

export default DoctorCard;
