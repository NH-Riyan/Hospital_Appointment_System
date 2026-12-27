import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import useT from "../../i18n/useT";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useFamily, { RELATION_LABELS } from "../../component/Family/useFamily";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from "../../component/UI";
import { apiErrorMessage, formatDateLabel } from "../../utils/dhakaDate";
import { doctorDisplayName } from "../../utils/doctorName";
import { rxWords } from "../../utils/rxWords";

const GROUPS = [
  { key: "current", title: "Taking now" },
  { key: "unknown", title: "No end date given" },
  { key: "past", title: "Finished" },
];

const FREQUENCY_SLOTS = ["morning", "noon", "night"];

function formatFrequencyHint(frequency, t) {
  const trimmed = typeof frequency === "string" ? frequency.trim() : "";
  if (!/^\d+\+\d+\+\d+$/.test(trimmed)) return "";
  return trimmed
    .split("+")
    .map(Number)
    .map((count, index) => (count > 0 ? t("{n} " + FREQUENCY_SLOTS[index], { n: count }) : ""))
    .filter(Boolean)
    .join(", ");
}

function safeDateLabel(dateStr) {
  return dateStr ? formatDateLabel(dateStr) : "";
}

function getFirstName(fullName) {
  const trimmed = typeof fullName === "string" ? fullName.trim() : "";
  return trimmed ? trimmed.split(/\s+/)[0] : "";
}

function renderStatusBadge(status, endsOn, t) {
  if (status === "current") {
    return (
      <StatusBadge tone="success">
        {endsOn ? t("Until {date}", { date: safeDateLabel(endsOn) }) : t("Ongoing")}
      </StatusBadge>
    );
  }
  if (status === "past") {
    return (
      <StatusBadge tone="neutral">
        {endsOn ? t("Ended {date}", { date: safeDateLabel(endsOn) }) : t("Finished")}
      </StatusBadge>
    );
  }
  return <StatusBadge tone="neutral">{t("No end date")}</StatusBadge>;
}

const MedicineRow = ({ medicine, panelId, isExpanded, onToggle }) => {
  const { t } = useT();
  const latest = medicine.latest || {};
  const frequency = typeof latest.frequency === "string" ? latest.frequency.trim() : "";
  const frequencyHint = formatFrequencyHint(frequency, t);
  const detailsLine = [latest.duration, latest.instructions]
    .map((part) => rxWords(part, t))
    .filter(Boolean)
    .join(" · ");

  const lastDateLabel = safeDateLabel(medicine.lastDate || latest.date);
  const doctorLabel = latest.doctor?.name ? doctorDisplayName(latest.doctor.name) : "";
  const prescribedMeta = lastDateLabel && doctorLabel
    ? t("Last prescribed {date} by {doctor}", { date: lastDateLabel, doctor: doctorLabel })
    : lastDateLabel
      ? t("Last prescribed {date}", { date: lastDateLabel })
      : doctorLabel
        ? t("Prescribed by {doctor}", { doctor: doctorLabel })
        : "";
  const timesCount = Number(medicine.timesPrescribed) || 0;
  const hasMultiple = timesCount > 1;
  const history = Array.isArray(medicine.history) ? medicine.history : [];

  return (
    <li className="px-4 py-4 sm:px-5 space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h3 className="text-[15px] font-semibold text-ink break-words">
              {medicine.name}
            </h3>
            {latest.dose && (
              <span className="text-sm text-muted break-words">{latest.dose}</span>
            )}
          </div>

          {frequency && (
            <p className="text-sm text-ink break-words">
              <span>{frequency}</span>
              {frequencyHint && (
                <span className="text-muted"> ({frequencyHint})</span>
              )}
            </p>
          )}

          {detailsLine && (
            <p className="text-sm text-muted break-words">{detailsLine}</p>
          )}

          <div className="pt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
            {renderStatusBadge(medicine.status, medicine.endsOn, t)}
            {(prescribedMeta || hasMultiple) && (
              <p className="app-help break-words">
                {prescribedMeta}
                {prescribedMeta && hasMultiple ? " · " : ""}
                {hasMultiple ? t("prescribed {n} times", { n: timesCount }) : ""}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end shrink-0">
          {hasMultiple && (
            <button
              type="button"
              aria-expanded={isExpanded}
              aria-controls={panelId}
              onClick={onToggle}
              className="app-action app-action-secondary app-action-sm min-h-[40px]"
            >
              {isExpanded ? t("Hide history") : t("Show all {n}", { n: timesCount })}
            </button>
          )}
          {latest.appointmentId && (
            <Link
              to={`/appointment-details/${latest.appointmentId}`}
              className="app-action app-action-secondary app-action-sm min-h-[40px]"
            >
              {t("View visit")}
            </Link>
          )}
        </div>
      </div>

      {hasMultiple && isExpanded && (
        <div id={panelId} className="app-panel-soft p-3 sm:p-4">
          <p className="app-help font-semibold text-ink mb-2">{t("Prescription history")}</p>
          <ul className="divide-y divide-line">
            {history.map((entry, idx) => {
              const entryDate = safeDateLabel(entry.date);
              const entryDoctor = entry.doctor?.name ? doctorDisplayName(entry.doctor.name) : "";
              const entryFreq = typeof entry.frequency === "string" ? entry.frequency.trim() : "";
              const entryFreqHint = formatFrequencyHint(entryFreq, t);
              const entrySummary = [
                entry.dose,
                entryFreq ? (entryFreqHint ? `${entryFreq} (${entryFreqHint})` : entryFreq) : "",
                rxWords(entry.duration, t),
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <li
                  key={`${entry.appointmentId || "visit"}-${entry.date || idx}-${idx}`}
                  className="py-2.5 first:pt-0 last:pb-0 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm text-ink break-words">
                      <span className="font-medium">{entryDate || t("Visit")}</span>
                      {entryDoctor && <span className="text-muted"> · {entryDoctor}</span>}
                    </p>
                    {entrySummary && (
                      <p className="text-sm text-muted break-words">{entrySummary}</p>
                    )}
                  </div>
                  {entry.appointmentId && (
                    <Link
                      to={`/appointment-details/${entry.appointmentId}`}
                      className="inline-flex items-center min-h-[40px] px-2 -mx-2 sm:mx-0 text-sm font-semibold text-brand-strong underline underline-offset-3 decoration-brand/45 hover:decoration-brand whitespace-nowrap self-start sm:self-center shrink-0"
                    >
                      {t("View visit")}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </li>
  );
};

const MedicineHistory = () => {
  const { t } = useT();
  const axiosSecure = useAxiosSecure();
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedKeys, setExpandedKeys] = useState(() => new Set());
  const { family, self, members } = useFamily();

  const hasMembers = members.length > 0;
  const activeMember = hasMembers
    ? members.find((person) => person.id === selectedPatientId) || null
    : null;
  const activePatientId = activeMember ? activeMember.id : "";

  const params = activePatientId ? { patientId: activePatientId } : undefined;

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["medicines", "mine", activePatientId],
    queryFn: async () => (await axiosSecure.get("/medicines/mine", { params })).data,
  });

  const medicines = Array.isArray(data?.medicines) ? data.medicines : [];
  const showSearch = medicines.length > 6;
  const trimmedSearch = showSearch ? searchQuery.trim().toLowerCase() : "";
  const filteredMedicines = trimmedSearch
    ? medicines.filter((item) => (item.name || "").toLowerCase().includes(trimmedSearch))
    : medicines;

  const grouped = {
    current: [],
    unknown: [],
    past: [],
  };
  for (const item of filteredMedicines) {
    if (item.status === "current") grouped.current.push(item);
    else if (item.status === "past") grouped.past.push(item);
    else grouped.unknown.push(item);
  }

  const firstName = activeMember ? getFirstName(activeMember.fullName) : "";
  const pageTitle = firstName ? t("{name}'s medicines", { name: firstName }) : t("My medicines");

  const errorCode = error?.response?.data?.error?.code;
  const errorStatus = error?.response?.status;
  const isProfileRequired = errorStatus === 409 && errorCode === "profile_required";

  const handleSelectPerson = (patientId) => {
    setSelectedPatientId(patientId);
    setSearchQuery("");
  };

  const toggleExpanded = (rowKey) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title={pageTitle}
          description={t("Every medicine from your prescriptions, in one place. Always follow your doctor's latest advice.")}
        />

        {hasMembers && (
          <div className="flex items-center gap-2.5">
            <label htmlFor="medicines-person" className="app-label whitespace-nowrap mb-0">
              {t("Medicines for")}
            </label>
            <div className="w-full max-w-[260px]">
            <select
              id="medicines-person"
              className="app-select"
              value={activePatientId}
              onChange={(e) => handleSelectPerson(e.target.value)}
            >
              {family.map((person) => {
                const isSelf = person.relation === "self";
                const relationLabel = RELATION_LABELS[person.relation] || person.relation;
                return (
                  <option key={person.id} value={isSelf ? "" : person.id}>
                    {isSelf
                      ? t("{name} (You)", { name: person.fullName })
                      : `${person.fullName}${relationLabel ? ` (${t(relationLabel)})` : ""}`}
                  </option>
                );
              })}
            </select>
            </div>
          </div>
        )}

        {isLoading ? (
          <LoadingState label={t("Loading medicines")} />
        ) : isError ? (
          isProfileRequired ? (
            <div className="app-surface app-state" role="alert">
              <strong>{t("Complete your profile first")}</strong>
              <span className="max-w-md text-[15px] text-muted">
                {apiErrorMessage(error, t("Add your profile details to view prescribed medicines."))}
              </span>
              <Link to="/dashboard/profile" className="app-action mt-2">
                {t("Go to profile")}
              </Link>
            </div>
          ) : (
            <ErrorState
              title={t("Failed to load medicines")}
              description={apiErrorMessage(error, t("Check your connection and try again."))}
              onRetry={refetch}
            />
          )
        ) : medicines.length === 0 ? (
          <EmptyState
            title={t("No medicines yet")}
            description={t("Medicines appear here after a doctor writes you a prescription.")}
          />
        ) : (
          <div className="space-y-6">
            {showSearch && (
              <div className="max-w-sm">
                <label htmlFor="medicine-search" className="sr-only">
                  {t("Search medicines")}
                </label>
                <input
                  id="medicine-search"
                  type="search"
                  className="app-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t("Search medicines")}
                />
              </div>
            )}

            {filteredMedicines.length === 0 ? (
              <EmptyState
                title={t("No matching medicines")}
                description={t("No medicine matches \"{query}\".", { query: searchQuery.trim() })}
                action={
                  <button
                    type="button"
                    className="app-action app-action-secondary app-action-sm"
                    onClick={() => setSearchQuery("")}
                  >
                    {t("Clear search")}
                  </button>
                }
              />
            ) : (
              GROUPS.map(({ key, title }) => {
                const items = grouped[key];
                if (items.length === 0) return null;

                return (
                  <section key={key} className="space-y-3" aria-labelledby={`medicines-group-${key}`}>
                    <div className="flex items-baseline gap-2">
                      <h2 id={`medicines-group-${key}`} className="app-section-title">
                        {t(title)}
                      </h2>
                      <span className="text-sm text-muted tabular-nums">{items.length}</span>
                    </div>
                    <ul className="app-surface divide-y divide-line">
                      {items.map((medicine, index) => {
                        const rowKey = `${activePatientId || self?.id || "self"}::${medicine.key || medicine.name || index}`;
                        const panelId = `medicine-history-${key}-${index}`;
                        return (
                          <MedicineRow
                            key={rowKey}
                            medicine={medicine}
                            panelId={panelId}
                            isExpanded={expandedKeys.has(rowKey)}
                            onToggle={() => toggleExpanded(rowKey)}
                          />
                        );
                      })}
                    </ul>
                  </section>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default MedicineHistory;
