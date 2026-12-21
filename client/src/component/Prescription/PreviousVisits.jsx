import { useState } from "react";
import { HiOutlineChevronDown, HiOutlineClock } from "react-icons/hi2";
import PrescriptionView from "./PrescriptionView";
import usePreviousVisits from "./usePreviousVisits";
import { formatLongDate, visitTypeLabel } from "../../utils/appointmentDisplay";

const Visit = ({ visit }) => {
  const [open, setOpen] = useState(false);
  const rx = visit.prescription;
  const summary = rx?.diagnosis || (rx ? `${rx.medicines.length} ${rx.medicines.length === 1 ? "medicine" : "medicines"}` : "No prescription");

  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-ink">{formatLongDate(visit.date)}</p>
          <p className="text-sm text-muted break-words">
            {visitTypeLabel(visit.type)} · {summary}
          </p>
        </div>
        {rx && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-[8px] text-[13px] font-semibold text-brand-strong hover:bg-brand-soft"
          >
            {open ? "Hide prescription" : "Show prescription"}
            <HiOutlineChevronDown className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
        )}
      </div>
      {open && rx && (
        <div className="mt-3">
          <PrescriptionView appointment={visit} printable={false} />
        </div>
      )}
    </li>
  );
};

/** For the doctor: this patient's earlier visits with them, each with its prescription. */
const PreviousVisits = ({ appointment }) => {
  const { data: visits, isLoading, isError } = usePreviousVisits(appointment.id, true);

  return (
    <section className="app-surface p-5 sm:p-6 space-y-4" aria-labelledby="previous-visits-heading">
      <div className="flex items-center gap-2.5">
        <span className="app-icon-chip" aria-hidden="true">
          <HiOutlineClock className="w-[18px] h-[18px]" />
        </span>
        <h2 id="previous-visits-heading" className="app-section-title">
          Previous visits with you
        </h2>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted">Loading earlier visits…</p>
      ) : isError ? (
        <p className="text-sm text-muted">Earlier visits could not be loaded.</p>
      ) : visits.length === 0 ? (
        <p className="text-sm text-muted">This is the patient&apos;s first visit with you.</p>
      ) : (
        <ul className="divide-y divide-line">
          {visits.map((v) => (
            <Visit key={v.id} visit={v} />
          ))}
        </ul>
      )}
    </section>
  );
};

export default PreviousVisits;
