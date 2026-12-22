import { useEffect, useState } from "react";
import { MdVerified } from "react-icons/md";
import { formatDateLabel } from "../../utils/dhakaDate";
import { doctorDisplayName, getInitials } from "../../utils/doctorName";
import { formatTime12 } from "../../utils/time12";

export function formatFee(amount) {
  if (amount == null || amount === "") return "Not listed";
  const num = Number(amount);
  return Number.isFinite(num) ? `৳${num.toLocaleString("en-US")}` : `৳${amount}`;
}

export const BookingSummarySidebar = ({
  doctor,
  selectedDate,
  selectedDay,
  typeLabel,
  fee,
  notes,
  recordCount,
  patientName,
}) => {
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    setPhotoFailed(false);
  }, [doctor?.photoUrl]);

  const name = doctorDisplayName(doctor?.name);
  const initials = getInitials(doctor?.name, "D");

  return (
    <aside
      className="hidden lg:block lg:col-span-4 lg:sticky lg:top-24 app-surface p-5 space-y-4"
      aria-label="Booking summary"
    >
      <div className="flex items-center gap-3.5 pb-4 border-b border-line">
        {doctor?.photoUrl && !photoFailed ? (
          <img
            src={doctor.photoUrl}
            alt={name}
            onError={() => setPhotoFailed(true)}
            className="w-12 h-12 rounded-[12px] object-cover object-top border border-line bg-canvas shrink-0"
          />
        ) : (
          <div
            aria-hidden="true"
            className="w-12 h-12 rounded-[12px] border border-line bg-brand-soft text-navy flex items-center justify-center font-display text-sm font-bold shrink-0 select-none"
          >
            {initials}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 min-w-0">
            <p className="font-display text-[15px] font-semibold text-ink truncate">{name}</p>
            <MdVerified className="w-4 h-4 text-brand shrink-0" aria-label="Verified doctor" />
          </div>
          <p className="text-[13px] font-medium text-brand truncate">
            {doctor?.specialty || "Specialty not listed"}
          </p>
          {doctor?.departmentName && (
            <p className="text-xs text-muted truncate">{doctor.departmentName}</p>
          )}
        </div>
      </div>

      <h2 className="text-sm font-semibold text-ink">Booking summary</h2>

      <dl className="app-panel-soft p-3.5 space-y-2.5 text-sm">
        {patientName && (
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted font-medium">For</dt>
            <dd className="font-semibold text-ink text-right break-words">{patientName}</dd>
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted font-medium">Date</dt>
          <dd className="font-semibold text-ink text-right">
            {selectedDate ? formatDateLabel(selectedDate) : "Not selected"}
          </dd>
        </div>

        {selectedDay && (
          <>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted font-medium">Expected serial</dt>
              <dd className="font-semibold text-brand-strong tabular-nums">
                #{selectedDay.nextSerial ?? selectedDay.booked + 1}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted font-medium">Estimated time</dt>
              <dd className="font-semibold text-ink tabular-nums">
                {selectedDay.estimatedTime
                  ? `~${formatTime12(selectedDay.estimatedTime)}`
                  : "Depends on queue"}
              </dd>
            </div>
          </>
        )}

        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted font-medium">Visit type</dt>
          <dd className="font-semibold text-ink">{typeLabel}</dd>
        </div>

        {(notes?.trim() || recordCount > 0) && (
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted font-medium">Records &amp; notes</dt>
            <dd className="font-medium text-ink text-right tabular-nums">
              {recordCount > 0 ? `${recordCount} attached` : "Notes added"}
            </dd>
          </div>
        )}

        <div className="pt-2.5 border-t border-[rgb(20_125_120/0.16)] flex items-center justify-between gap-3">
          <dt className="text-ink font-semibold">Total fee</dt>
          <dd className="font-display text-lg font-bold text-ink tabular-nums">
            {formatFee(fee)}
          </dd>
        </div>
      </dl>
    </aside>
  );
};

export const MobileBookingBar = ({ doctorName, selectedDate, typeLabel, fee, patientName }) => {
  return (
    <div
      className="lg:hidden app-panel-soft px-3.5 py-3 flex items-center justify-between gap-3"
      aria-label="Booking summary"
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink truncate">{doctorName}</p>
        <p className="text-xs text-muted truncate mt-0.5">
          {patientName ? `For ${patientName} · ` : ""}
          {selectedDate ? formatDateLabel(selectedDate) : "No date picked"} · {typeLabel}
        </p>
      </div>
      <div className="text-right shrink-0">
        <span className="block text-[11px] font-medium text-muted leading-none">Total</span>
        <span className="block font-display text-base font-bold text-ink tabular-nums mt-0.5">
          {formatFee(fee)}
        </span>
      </div>
    </div>
  );
};
