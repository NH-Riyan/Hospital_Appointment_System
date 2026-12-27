import { useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import useT from "../../i18n/useT";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useFamily, { RELATION_LABELS } from "../../component/Family/useFamily";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from "../../component/UI";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import { apiErrorMessage, dhakaToday } from "../../utils/dhakaDate";
import { ACCEPT_ATTR, CATEGORIES, categoryLabel, formatSize, validateRecordFile } from "../../utils/records";
import { doctorDisplayName } from "../../utils/doctorName";

const UploadForm = ({ family, self, hasMembers, onClose }) => {
  const { t } = useT();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const fileRef = useRef(null);
  const [category, setCategory] = useState("blood_test");
  const [title, setTitle] = useState("");
  const [testDate, setTestDate] = useState("");
  const [facility, setFacility] = useState("");
  const [patientId, setPatientId] = useState("");
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");

  const selectedPatientId = patientId || self?.id || "";

  const upload = useMutation({
    mutationFn: async () => {
      const form = new FormData();
      form.append("category", category);
      form.append("title", title.trim());
      if (testDate) form.append("testDate", testDate);
      if (facility.trim()) form.append("facility", facility.trim());
      if (self && selectedPatientId && selectedPatientId !== self.id) {
        form.append("patientId", selectedPatientId);
      }
      form.append("file", file);
      return (await axiosSecure.post("/records", form)).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["records"] });
      setTitle("");
      setTestDate("");
      setFacility("");
      setFile(null);
      setError("");
      if (fileRef.current) fileRef.current.value = "";
      onClose?.();
    },
    onError: (err) => setError(apiErrorMessage(err, t("Upload failed. Please try again."))),
  });

  const submit = (e) => {
    e.preventDefault();
    if (upload.isPending) return;
    if (!title.trim()) return setError(t("Enter a title for this record."));
    if (testDate && testDate > dhakaToday()) return setError(t("Test date cannot be in the future."));
    const problem = validateRecordFile(file);
    if (problem) return setError(t(problem));
    setError("");
    upload.mutate();
  };

  return (
    <form onSubmit={submit} className="app-surface p-5 sm:p-6 grid gap-4 sm:grid-cols-2" aria-label={t("Upload a record")} noValidate>
      <h2 className="app-section-title sm:col-span-2">{t("Upload a record")}</h2>
      {hasMembers && (
        <div className="app-field sm:col-span-2">
          <label htmlFor="record-patient" className="app-label">{t("Whose record is this?")}</label>
          <select
            id="record-patient"
            className="app-input app-select"
            value={selectedPatientId}
            onChange={(e) => setPatientId(e.target.value)}
          >
            {family.map((person) => (
              <option key={person.id} value={person.id}>
                {person.relation === "self"
                  ? t("You ({name})", { name: person.fullName })
                  : `${person.fullName} (${t(RELATION_LABELS[person.relation] || person.relation)})`}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="app-field">
        <label htmlFor="record-category" className="app-label">{t("Category")}</label>
        <select id="record-category" className="app-input app-select" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
        </select>
      </div>
      <div className="app-field">
        <label htmlFor="record-title" className="app-label">{t("Title")}</label>
        <input id="record-title" className="app-input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder={t("e.g. CBC report, March")} />
      </div>
      <div className="app-field">
        <label htmlFor="record-test-date" className="app-label">{t("Test date (optional)")}</label>
        <input id="record-test-date" type="date" className="app-input" value={testDate} max={dhakaToday()} onChange={(e) => setTestDate(e.target.value)} />
      </div>
      <div className="app-field">
        <label htmlFor="record-facility" className="app-label">{t("Facility (optional)")}</label>
        <input id="record-facility" className="app-input" value={facility} maxLength={120} onChange={(e) => setFacility(e.target.value)} />
      </div>
      <div className="app-field sm:col-span-2">
        <label htmlFor="record-file" className="app-label">
          {t("File")} <span className="font-normal text-muted ml-1">{t("PDF, JPEG or PNG, up to 4 MB")}</span>
        </label>
        <input
          id="record-file"
          ref={fileRef}
          type="file"
          accept={ACCEPT_ATTR}
          className="app-input"
          onChange={(e) => { setFile(e.target.files?.[0] || null); setError(""); }}
        />
      </div>
      {error && <p role="alert" className="sm:col-span-2 app-notice app-notice-danger">{error}</p>}
      <div className="sm:col-span-2 flex justify-end gap-2.5 pt-1">
        <button type="button" className="app-action app-action-secondary" onClick={onClose} disabled={upload.isPending}>
          {t("Cancel")}
        </button>
        <button type="submit" className="app-action" disabled={upload.isPending}>
          {upload.isPending ? t("Uploading…") : t("Upload record")}
        </button>
      </div>
    </form>
  );
};

const VALID_CATEGORIES = new Set(CATEGORIES.map(([v]) => v));

// A report the hospital added in the last 7 days gets a "New" badge.
const NEW_FOR_MS = 7 * 24 * 60 * 60 * 1000;
const isNewHospitalRecord = (r) =>
  r.source === "hospital" && r.createdAt && Date.now() - new Date(r.createdAt).getTime() < NEW_FOR_MS;

const NewBadge = () => {
  const { t } = useT();
  return (
    <span className="ml-2 inline-flex items-center rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold leading-none text-white align-middle">
      {t("New")}
    </span>
  );
};

const RecordsLibrary = () => {
  const { t } = useT();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawCategory = searchParams.get("category") || "";
  const category = VALID_CATEGORIES.has(rawCategory) ? rawCategory : "";
  const [deletingIds, setDeletingIds] = useState(() => new Set());
  const [filterPatientId, setFilterPatientId] = useState("");
  const [showUpload, setShowUpload] = useState(false);
  const { family, self, members } = useFamily();
  const hasMembers = members.length > 0;
  const activeFilterPatientId =
    hasMembers && family.some((p) => p.id === filterPatientId) ? filterPatientId : "";
  const nameById = new Map(family.map((p) => [p.id, p.fullName]));

  const handleCategoryChange = (nextCategory) => {
    const next = new URLSearchParams(searchParams);
    if (nextCategory && VALID_CATEGORIES.has(nextCategory)) {
      next.set("category", nextCategory);
    } else {
      next.delete("category");
    }
    setSearchParams(next, { replace: true });
  };

  const params = {};
  if (category) params.category = category;
  if (activeFilterPatientId) params.patientId = activeFilterPatientId;

  const { data: records = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["records", "mine", category, activeFilterPatientId],
    queryFn: async () => (await axiosSecure.get("/records/mine", { params })).data,
  });

  const remove = useMutation({
    mutationFn: async (id) => axiosSecure.delete(`/records/${id}`),
    onMutate: (id) =>
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        return next;
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["records"] }),
    onError: (err) =>
      Swal.fire({ icon: "error", title: t("Could not delete"), text: apiErrorMessage(err, t("The record could not be deleted.")), confirmButtonColor: "#147d78" }),
    onSettled: (_data, _err, id) =>
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      }),
  });

  const confirmDelete = async (record) => {
    const result = await Swal.fire({
      title: t("Delete this record?"),
      text: t("\"{title}\" will be permanently deleted. This cannot be undone.", { title: record.title }),
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: t("Yes, delete it"),
      cancelButtonText: t("Keep it"),
    });
    if (result.isConfirmed) remove.mutate(record.id);
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title={t("My records")}
          description={t("Upload and keep your test reports, scans and prescriptions in one private place.")}
          action={
            !showUpload && (
              <button type="button" className="app-action" onClick={() => setShowUpload(true)}>
                {t("Upload a record")}
              </button>
            )
          }
        />
        {showUpload && (
          <UploadForm family={family} self={self} hasMembers={hasMembers} onClose={() => setShowUpload(false)} />
        )}

        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h2 className="app-section-title">{t("Library")}</h2>
            <div className="flex flex-wrap items-center gap-2.5">
              {hasMembers && (
                <>
                  <label htmlFor="records-filter-person" className="sr-only">
                    {t("Filter records by person")}
                  </label>
                  <div className="w-[200px]">
                  <select
                    id="records-filter-person"
                    className="app-select"
                    value={activeFilterPatientId}
                    onChange={(e) => setFilterPatientId(e.target.value)}
                  >
                    <option value="">{t("Everyone")}</option>
                    {family.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.relation === "self"
                          ? t("{name} (You)", { name: person.fullName })
                          : `${person.fullName}${RELATION_LABELS[person.relation] ? ` (${t(RELATION_LABELS[person.relation])})` : ""}`}
                      </option>
                    ))}
                  </select>
                  </div>
                </>
              )}
              <label htmlFor="records-filter-category" className="sr-only">
                {t("Category")}
              </label>
              <div className="w-[180px]">
              <select
                id="records-filter-category"
                className="app-select"
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value)}
              >
                <option value="">{t("All categories")}</option>
                {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
              </select>
              </div>
            </div>
          </div>

          {isLoading ? (
            <LoadingState label={t("Loading your records")} />
          ) : isError ? (
            <ErrorState title={t("Failed to load your records")} onRetry={refetch} />
          ) : records.length === 0 ? (
            <EmptyState
              title={
                category
                  ? t("No records in this category")
                  : activeFilterPatientId
                    ? t("No records for this person")
                    : t("No records yet")
              }
              description={
                category || activeFilterPatientId
                  ? t("Try another filter or upload a new record.")
                  : t("Keep test reports, scans and prescriptions here so doctors can see them.")
              }
              action={
                !category && !activeFilterPatientId && !showUpload ? (
                  <button type="button" className="app-action" onClick={() => setShowUpload(true)}>
                    {t("Upload a record")}
                  </button>
                ) : null
              }
            />
          ) : (
            <>
              <div className="hidden md:block app-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t("Title")}</th>
                      <th>{t("Category")}</th>
                      <th>{t("Details")}</th>
                      <th>{t("Source")}</th>
                      <th>{t("Size")}</th>
                      <th className="text-right">{t("Actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {records.map((r) => (
                      <tr key={r.id}>
                        <td className="font-semibold text-ink text-[15px] max-w-xs break-words">
                          {r.title}
                          {isNewHospitalRecord(r) && <NewBadge />}
                          {hasMembers && nameById.get(r.patientId) && (
                            <span className="block text-xs font-normal text-muted mt-0.5">
                              {nameById.get(r.patientId)}
                            </span>
                          )}
                        </td>
                        <td className="text-[15px] text-ink whitespace-nowrap">
                          {t(categoryLabel(r.category))}
                        </td>
                        <td className="text-sm text-muted">
                          {[r.testDate, r.facility, r.relatedDoctorName ? doctorDisplayName(r.relatedDoctorName) : null]
                            .filter(Boolean)
                            .join(" · ") || "—"}
                        </td>
                        <td>
                          <StatusBadge tone={r.source === "hospital" ? "success" : "neutral"}>
                            {r.source === "hospital" ? t("Hospital") : t("Uploaded by you")}
                          </StatusBadge>
                        </td>
                        <td className="text-sm text-muted whitespace-nowrap tabular-nums">
                          {formatSize(r.sizeBytes)}
                        </td>
                        <td className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <OpenRecordButton recordId={r.id} className="app-action app-action-secondary app-action-sm">
                              {t("Download")}
                            </OpenRecordButton>
                            {r.source === "patient" && (
                              <button
                                type="button"
                                className="app-action app-action-danger app-action-sm"
                                disabled={deletingIds.has(r.id)}
                                onClick={() => confirmDelete(r)}
                              >
                                {deletingIds.has(r.id) ? t("Deleting…") : t("Delete")}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="md:hidden app-surface divide-y divide-line">
                {records.map((r) => (
                  <li key={r.id} className="p-5 space-y-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <strong className="text-ink text-[15px] break-words">{r.title}</strong>
                        {isNewHospitalRecord(r) && <NewBadge />}
                        <StatusBadge tone={r.source === "hospital" ? "success" : "neutral"}>
                          {r.source === "hospital" ? t("Hospital") : t("Uploaded by you")}
                        </StatusBadge>
                      </div>
                      {hasMembers && nameById.get(r.patientId) && (
                        <p className="text-xs text-muted mt-0.5">{nameById.get(r.patientId)}</p>
                      )}
                      <p className="text-sm text-muted mt-1 tabular-nums">
                        {t(categoryLabel(r.category))}
                        {r.testDate ? ` · ${r.testDate}` : ""}
                        {r.facility ? ` · ${r.facility}` : ""}
                        {r.relatedDoctorName ? ` · ${doctorDisplayName(r.relatedDoctorName)}` : ""} · {formatSize(r.sizeBytes)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <OpenRecordButton recordId={r.id} className="app-action app-action-secondary app-action-sm">
                        {t("Download")}
                      </OpenRecordButton>
                      {r.source === "patient" && (
                        <button
                          type="button"
                          className="app-action app-action-danger app-action-sm"
                          disabled={deletingIds.has(r.id)}
                          onClick={() => confirmDelete(r)}
                        >
                          {deletingIds.has(r.id) ? t("Deleting…") : t("Delete")}
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default RecordsLibrary;
