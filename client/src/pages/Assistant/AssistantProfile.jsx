import { useState } from "react";
import { Link } from "react-router";
import { HiOutlineArrowRight } from "react-icons/hi2";
import useMe from "../../component/Hooks/useMe";
import { useAssistedDoctors } from "../../component/Assistant/useAssistant";
import { EmptyState, ErrorState, LoadingState } from "../../component/UI";
import { apiErrorMessage } from "../../utils/dhakaDate";
import { doctorDisplayName, getInitials } from "../../utils/doctorName";

// Matches the server: one assistant works for at most 3 doctors.
const MAX_DOCTORS = 3;

// Doctor photo, falling back to initials when there is none or it fails to load.
function DoctorPhoto({ name, photoUrl }) {
  const [failed, setFailed] = useState(false);
  if (photoUrl && !failed) {
    return (
      <img src={photoUrl} alt="" onError={() => setFailed(true)} className="h-12 w-12 shrink-0 rounded-xl object-cover" />
    );
  }
  return (
    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-brand-soft font-semibold text-brand" aria-hidden="true">
      {getInitials(name)}
    </span>
  );
}

const AssistantProfile = () => {
  const { me } = useMe();
  const doctorsQuery = useAssistedDoctors();
  const doctors = doctorsQuery.data || [];

  return (
    <div className="app-content mx-auto max-w-3xl space-y-5 py-6">
      <section className="app-surface flex flex-wrap items-center gap-4 p-5 sm:p-6">
        <span
          className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-brand-soft font-display text-xl font-semibold text-brand"
          aria-hidden="true"
        >
          {getInitials(me?.name)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1 className="font-display text-2xl font-semibold text-ink">{me?.name || "Assistant"}</h1>
            <span className="rounded-full border border-line bg-canvas px-3 py-0.5 text-[13px] font-semibold text-ink">
              Assistant
            </span>
          </div>
          <p className="truncate text-sm text-muted" title={me?.email}>{me?.email}</p>
        </div>
      </section>

      <section className="app-surface p-5 sm:p-6" aria-labelledby="assisted-doctors-title">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="assisted-doctors-title" className="app-section-title">
            Doctors you assist
          </h2>
          {!doctorsQuery.isLoading && !doctorsQuery.isError && (
            <span className="text-sm tabular-nums text-muted">
              {doctors.length} of {MAX_DOCTORS}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-muted">
          You can check patients in and call them for these doctors. The hospital admin or the doctor can change this
          list.
        </p>

        <div className="mt-4">
          {doctorsQuery.isLoading ? (
            <LoadingState label="Loading your doctors…" />
          ) : doctorsQuery.isError ? (
            <ErrorState
              title="Could not load your doctors"
              description={apiErrorMessage(doctorsQuery.error, "Check your connection and try again.")}
              onRetry={() => doctorsQuery.refetch()}
            />
          ) : doctors.length === 0 ? (
            <EmptyState
              title="No doctors yet"
              description="Ask the hospital admin or a doctor to add your email as their assistant."
            />
          ) : (
            <ul className="grid gap-3 sm:grid-cols-3">
              {doctors.map((d) => (
                <li key={d.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3.5 sm:flex-col sm:items-start sm:gap-3 sm:p-4">
                  <DoctorPhoto name={d.name} photoUrl={d.photoUrl} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink">{doctorDisplayName(d.name)}</span>
                    <span className="block truncate text-sm text-muted">{d.specialty || "General"}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {doctors.length > 0 && (
          <Link to="/" className="app-action app-action-secondary app-action-sm mt-5 inline-flex">
            Open today&apos;s patients
            <HiOutlineArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </section>
    </div>
  );
};

export default AssistantProfile;
