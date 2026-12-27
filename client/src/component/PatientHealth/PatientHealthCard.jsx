import { HiOutlineExclamationTriangle, HiOutlineHeart } from "react-icons/hi2";
import { apiErrorMessage } from "../../utils/dhakaDate";
import usePatientHealth from "./usePatientHealth";

const GENDER = { male: "Male", female: "Female", other: "Other" };

// Doctor-only: what the patient wrote about their own health, so it's seen before prescribing.
const splitAllergies = (text) =>
  text
    .split(/[,;\n]+/)
    .map((a) => a.trim())
    .filter(Boolean);

const PatientHealthCard = ({ appointment }) => {
  const { data: h, isLoading, isError, error, refetch } = usePatientHealth(appointment.id);

  const facts = h
    ? [
        { label: "Age", value: h.age != null ? `${h.age} ${h.age === 1 ? "year" : "years"}` : null },
        { label: "Gender", value: GENDER[h.gender] ?? null },
        { label: "Blood group", value: h.bloodGroup },
      ]
    : [];
  const nothing = h && !h.allergies && !h.medicalHistory && facts.every((f) => !f.value);

  return (
    <section className="app-surface p-5 sm:p-6 space-y-4" aria-labelledby="patient-health-title">
      <div className="flex items-center gap-2.5">
        <span className="app-icon-chip" aria-hidden="true">
          <HiOutlineHeart className="w-[18px] h-[18px]" />
        </span>
        <h2 id="patient-health-title" className="app-section-title">
          Health information
        </h2>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted">Loading health information…</p>
      ) : isError ? (
        <div className="app-notice app-notice-danger text-sm flex flex-wrap items-center justify-between gap-2">
          <span>{apiErrorMessage(error, "Health information could not be loaded.")}</span>
          <button type="button" className="app-action app-action-secondary app-action-sm" onClick={() => refetch()}>
            Try again
          </button>
        </div>
      ) : nothing ? (
        <p className="text-[15px] text-muted">
          The patient hasn&apos;t added any health information. Ask about allergies before prescribing.
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-3 divide-x divide-line rounded-[12px] border border-line bg-canvas/70">
            {facts.map((f) => (
              <div key={f.label} className="px-3.5 py-2.5 min-w-0">
                <dt className="text-[12px] font-medium text-muted">{f.label}</dt>
                <dd className={`text-[15px] font-semibold tabular-nums mt-0.5 ${f.value ? "text-ink" : "text-muted"}`}>
                  {f.value || "Not given"}
                </dd>
              </div>
            ))}
          </dl>

          {h.allergies ? (
            <div className="app-notice app-notice-danger space-y-1" role="note">
              <p className="text-sm font-semibold inline-flex items-center gap-1.5">
                <HiOutlineExclamationTriangle className="w-4 h-4" aria-hidden="true" />
                Allergies
              </p>
              {/* Patients type these freely ("dust , cold ,Penicillin"); one chip per allergy reads cleanly. */}
              <ul className="flex flex-wrap gap-1.5 pt-0.5">
                {splitAllergies(h.allergies).map((a, i) => (
                  <li
                    key={`${a}-${i}`}
                    className="rounded-full border border-danger/25 bg-white/70 px-2.5 py-0.5 text-sm font-medium break-words"
                  >
                    {a}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-muted">No allergies listed by the patient. Confirm before prescribing.</p>
          )}

          {h.medicalHistory && (
            <div className="space-y-1">
              <p className="text-sm font-semibold text-ink">Medical history</p>
              <p className="text-[15px] text-ink leading-relaxed whitespace-pre-line break-words">{h.medicalHistory}</p>
            </div>
          )}
        </>
      )}
    </section>
  );
};

export default PatientHealthCard;
