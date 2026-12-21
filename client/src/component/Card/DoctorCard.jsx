import { useEffect, useState } from "react";
import { MdVerified } from "react-icons/md";
import { Link } from "react-router";
import { doctorDisplayName, getInitials } from "../../utils/doctorName";
import { RatingSummary } from "../Rating/Stars";

function formatFee(amount) {
  if (amount == null || amount === "") return "Not listed";
  const num = Number(amount);
  return Number.isFinite(num) ? `৳${num.toLocaleString("en-US")}` : `৳${amount}`;
}

// `doctor` is a DoctorCardDto from GET /api/doctors (no availability fields in DTO).
const DoctorCard = ({ doctor }) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [doctor?.photoUrl]);

  const doctorName = doctor?.name ? doctorDisplayName(doctor.name) : "Doctor profile";
  const initials = getInitials(doctor?.name, "D");
  const experience =
    doctor?.experienceYears != null
      ? `${doctor.experienceYears} yr${doctor.experienceYears === 1 ? "" : "s"}`
      : "Not listed";

  return (
    <article className="app-surface h-full flex flex-col justify-between p-5 sm:p-6 transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-[rgb(20_125_120/0.28)] hover:shadow-[0_2px_4px_rgb(16_42_46/0.06),0_10px_24px_rgb(16_42_46/0.1)]">
      <div>
        <div className="flex items-start gap-4">
          {doctor?.photoUrl && !imgError ? (
            <img
              src={doctor.photoUrl}
              alt={`${doctorName}${doctor?.specialty ? `, ${doctor.specialty}` : ""}`}
              loading="lazy"
              onError={() => setImgError(true)}
              className="w-[88px] h-[88px] rounded-[16px] object-cover object-top border border-line bg-canvas shrink-0"
            />
          ) : (
            <div
              aria-hidden="true"
              className="w-[88px] h-[88px] rounded-[16px] border border-line bg-brand-soft text-navy flex items-center justify-center font-display font-bold text-xl shrink-0 select-none"
            >
              {initials}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3 className="font-display text-[18px] font-semibold text-ink leading-snug truncate">
                {doctorName}
              </h3>
              <span title="Verified doctor" className="inline-flex shrink-0 text-brand">
                <MdVerified className="w-[18px] h-[18px]" aria-hidden="true" />
                <span className="sr-only">Verified doctor</span>
              </span>
            </div>

            <p className="text-sm font-semibold text-brand mt-0.5 truncate">
              {doctor?.specialty || "Specialty not listed"}
            </p>

            {doctor?.departmentName && (
              <p className="text-[13px] text-muted mt-0.5 truncate">
                {doctor.departmentName}
              </p>
            )}

            <p
              className="text-[13px] text-muted mt-1 truncate"
              title={doctor?.degrees || undefined}
            >
              {doctor?.degrees || "Qualifications on profile"}
            </p>

            <RatingSummary
              average={doctor?.ratingAverage}
              count={doctor?.ratingCount}
              className="mt-1.5"
            />
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-2 divide-x divide-line rounded-[12px] border border-line bg-canvas/70">
          <div className="px-3.5 py-2.5 min-w-0">
            <dt className="text-[12px] font-medium text-muted leading-tight">Experience</dt>
            <dd className="text-[15px] font-semibold text-ink tabular-nums truncate mt-0.5">
              {experience}
            </dd>
          </div>

          <div className="px-3.5 py-2.5 min-w-0">
            <dt className="text-[12px] font-medium text-muted leading-tight">Consultation fee</dt>
            <dd className="text-[15px] font-semibold text-ink tabular-nums truncate mt-0.5">
              {formatFee(doctor?.consultationFee)}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-5 pt-4 border-t border-line grid grid-cols-2 gap-2.5">
        <Link
          to={doctor?.id ? `/doctor/${doctor.id}` : "#"}
          aria-label={`View ${doctorName}'s profile`}
          className="app-action app-action-secondary app-action-sm w-full px-3 whitespace-nowrap"
        >
          View profile
        </Link>
        <Link
          to={doctor?.id ? `/makeappointment/${doctor.id}` : "#"}
          aria-label={`Book appointment with ${doctorName}`}
          className="app-action app-action-sm w-full px-3 whitespace-nowrap"
        >
          Book appointment
        </Link>
      </div>
    </article>
  );
};

export default DoctorCard;
