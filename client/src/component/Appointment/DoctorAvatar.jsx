/* eslint-disable react/prop-types */
import { useEffect, useState } from "react";
import { doctorDisplayName, getInitials } from "../../utils/doctorName";

const SIZE_CLASS = {
  md: "w-12 h-12 text-sm",
  lg: "w-16 h-16 text-xl",
  xl: "w-[72px] h-[72px] text-xl",
};

const DoctorAvatar = ({ doctor, size = "md" }) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [doctor?.photoUrl]);

  const name = doctorDisplayName(doctor?.name);
  const initials = getInitials(doctor?.name, "D");
  const dims = SIZE_CLASS[size] || SIZE_CLASS.md;

  if (doctor?.photoUrl && !imgError) {
    return (
      <img
        src={doctor.photoUrl}
        alt={name}
        onError={() => setImgError(true)}
        className={`${dims} rounded-[12px] object-cover object-top border border-line bg-canvas shrink-0`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${dims} rounded-[12px] bg-brand-soft border border-line text-brand-strong flex items-center justify-center font-display font-bold shrink-0 select-none`}
    >
      {initials}
    </div>
  );
};

export default DoctorAvatar;
