import { useEffect, useState } from "react";
import { MdVerified } from "react-icons/md";
import { Link } from "react-router";
import { doctorDisplayName, getInitials } from "../../utils/doctorName";
import { RatingSummary } from "../Rating/Stars";
import useT from "../../i18n/useT";

function formatFee(amount, notListedLabel) {
  if (amount == null || amount === "") return notListedLabel;
  const num = Number(amount);
  return Number.isFinite(num) ? `৳${num.toLocaleString("en-US")}` : `৳${amount}`;
}

// `doctor` is a DoctorCardDto from GET /api/doctors (no availability fields in DTO).
const DoctorCard = ({ doctor }) => {
  const { t } = useT();
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [doctor?.photoUrl]);

  const doctorName = doctor?.name ? doctorDisplayName(doctor.name) : t("Doctor profile");
  const initials = getInitials(doctor?.name, "D");
  const years = doctor?.experienceYears;
  const experience =
    years != null
      ? years === 1
        ? t("{n} yr experience", { n: years })
        : t("{n} yrs experience", { n: years })
      : null;
  const specialty = doctor?.specialty || "";
  const profileUrl = doctor?.id ? `/doctor/${doctor.id}` : "#";
  const underReview = Boolean(doctor?.underReview);
  const noteId = `doctor-card-note-${doctor?.id ?? "x"}`;

  return (
    <article className="app-surface app-ticket-hero h-full flex flex-col p-5">
      <div className="flex items-start gap-4">
        {doctor?.photoUrl && !imgError ? (
          <img
            src={doctor.photoUrl}
            alt=""
            loading="lazy"
            onError={() => setImgError(true)}
            className="w-[76px] h-[76px] rounded-[14px] object-cover object-top bg-canvas shrink-0"
          />
        ) : (
          <div
            aria-hidden="true"
            className="w-[76px] h-[76px] rounded-[14px] bg-brand-soft text-navy flex items-center justify-center font-display font-bold text-xl shrink-0 select-none"
          >
            {initials}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-1.5 min-w-0">
            <Link
              to={profileUrl}
              aria-label={t("View {name}'s profile", { name: doctorName })}
              className="app-stretched-link font-display text-[18px] font-semibold text-ink leading-snug truncate hover:text-brand-strong focus-visible:outline-none"
            >
              {doctorName}
            </Link>
            <span title={t("Verified doctor")} className="inline-flex shrink-0 text-brand">
              <MdVerified className="w-[18px] h-[18px]" aria-hidden="true" />
              <span className="sr-only">{t("Verified doctor")}</span>
            </span>
          </h3>

          <p className="text-[14px] font-semibold text-brand mt-0.5 truncate">
            {specialty || t("Specialty not listed")}
          </p>

          {(experience || doctor?.ratingCount > 0) && (
            <p className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px]">
              {doctor?.ratingCount > 0 && (
                <RatingSummary average={doctor.ratingAverage} count={doctor.ratingCount} />
              )}
              {experience && doctor?.ratingCount > 0 && (
                <span aria-hidden="true" className="text-line">|</span>
              )}
              {experience && <span className="font-medium text-ink tabular-nums">{experience}</span>}
            </p>
          )}
        </div>
      </div>

      <div className="mt-auto pt-5">
        <div className="pt-4 border-t border-line flex items-baseline justify-between gap-3">
          <span className="text-[13px] font-medium text-muted">{t("Consultation fee")}</span>
          <span className="font-display text-[20px] font-bold text-ink tabular-nums leading-tight">
            {formatFee(doctor?.consultationFee, t("Not listed"))}
          </span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Link
            to={profileUrl}
            aria-label={t("View {name}'s profile", { name: doctorName })}
            className="app-action app-action-secondary app-action-sm relative z-10 px-3"
          >
            {t("View details")}
          </Link>
          {underReview ? (
            <button
              type="button"
              disabled
              aria-describedby={noteId}
              className="app-action app-action-sm relative z-10 px-3"
            >
              {t("Booking paused")}
            </button>
          ) : (
            <Link
              to={doctor?.id ? `/makeappointment/${doctor.id}` : "#"}
              aria-label={t("Book appointment with {name}", { name: doctorName })}
              className="app-action app-action-sm relative z-10 px-3"
            >
              {t("Book appointment")}
            </Link>
          )}
        </div>
        {underReview && (
          <p id={noteId} className="mt-2.5 text-[12.5px] leading-snug text-muted">
            {t("Profile update under review. Booking opens again once it is approved.")}
          </p>
        )}
      </div>
    </article>
  );
};

export default DoctorCard;
