import { useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useFamily, { RELATION_LABELS } from "../../component/Family/useFamily";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from "../../component/UI";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import { apiErrorMessage, dhakaToday } from "../../utils/dhakaDate";
import { ACCEPT_ATTR, CATEGORIES, categoryLabel, formatSize, validateRecordFile } from "../../utils/records";
import { doctorDisplayName } from "../../utils/doctorName";

const UploadForm = ({ family, self, hasMembers }) => {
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
    },
    onError: (err) => setError(apiErrorMessage(err, "Upload failed. Please try again.")),
  });

  const submit = (e) => {
    e.preventDefault();
    if (upload.isPending) return;
    if (!title.trim()) return setError("Enter a title for this record.");
    if (testDate && testDate > dhakaToday()) return setError("Test date cannot be in the future.");
    const problem = validateRecordFile(file);
    if (problem) return setError(problem);
    setError("");
    upload.mutate();
  };

  return (
    <form onSubmit={submit} className="app-surface p-5 sm:p-6 grid gap-4 sm:grid-cols-2" aria-label="Upload a record" noValidate>
      <h2 className="app-section-title sm:col-span-2">Upload a record</h2>
      {hasMembers && (
        <div className="app-field sm:col-span-2">
          <label htmlFor="record-patient" className="app-label">Whose record is this?</label>
          <select
            id="record-patient"
            className="app-input app-select"
            value={selectedPatientId}
            onChange={(e) => setPatientId(e.target.value)}
          >
            {family.map((person) => (
              <option key={person.id} value={person.id}>
                {person.relation === "self"
                  ? `You (${person.fullName})`
                  : `${person.fullName} (${RELATION_LABELS[person.relation] || person.relation})`}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="app-field">
        <label htmlFor="record-category" className="app-label">Category</label>
        <select id="record-category" className="app-input app-select" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <div className="app-field">
        <label htmlFor="record-title" className="app-label">Title</label>
        <input id="record-title" className="app-input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. CBC report, March" />
      </div>
      <div className="app-field">
        <label htmlFor="record-test-date" className="app-label">Test date (optional)</label>
        <input id="record-test-date" type="date" className="app-input" value={testDate} max={dhakaToday()} onChange={(e) => setTestDate(e.target.value)} />
      </div>
      <div className="app-field">
        <label htmlFor="record-facility" className="app-label">Facility (optional)</label>
        <input id="record-facility" className="app-input" value={facility} maxLength={120} onChange={(e) => setFacility(e.target.value)} />
      </div>
      <div className="app-field sm:col-span-2">
        <label htmlFor="record-file" className="app-label">
          File <span className="font-normal text-muted ml-1">PDF, JPEG or PNG, up to 4 MB</span>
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
      <div className="sm:col-span-2 flex justify-end pt-1">
        <button type="submit" className="app-action" disabled={upload.isPending}>
          {upload.isPending ? "Uploading…" : "Upload record"}
        </button>
      </div>
    </form>
  );
};

const VALID_CATEGORIES = new Set(CATEGORIES.map(([v]) => v));

const RecordsLibrary = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawCategory = searchParams.get("category") || "";
  const category = VALID_CATEGORIES.has(rawCategory) ? rawCategory : "";
  const [deletingIds, setDeletingIds] = useState(() => new Set());
  const [filterPatientId, setFilterPatientId] = useState("");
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
      Swal.fire({ icon: "error", title: "Could not delete", text: apiErrorMessage(err, "The record could not be deleted."), confirmButtonColor: "#147d78" }),
    onSettled: (_data, _err, id) =>
      setDeletingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      }),
  });

  const confirmDelete = async (record) => {
    const result = await Swal.fire({
      title: "Delete this record?",
      text: `"${record.title}" will be permanently deleted. This cannot be undone.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Yes, delete it",
      cancelButtonText: "Keep it",
    });
    if (result.isConfirmed) remove.mutate(record.id);
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader title="My records" description="Upload and keep your test reports, scans and prescriptions in one private place." />
        <UploadForm family={family} self={self} hasMembers={hasMembers} />

        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h2 className="app-section-title">Library</h2>
            <div className="flex items-center gap-2.5">
              <label htmlFor="records-filter-category" className="app-label whitespace-nowrap">
                Category
              </label>
              <select
                id="records-filter-category"
                className="app-select w-auto min-w-[180px]"
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value)}
              >
                <option value="">All categories</option>
                {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          </div>

          {hasMembers && (
            <div>
              <div className="app-tabs w-full sm:w-auto" role="tablist" aria-label="Filter records by person">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeFilterPatientId === ""}
                  onClick={() => setFilterPatientId("")}
                  className="app-tab flex-1 sm:flex-initial"
                >
                  Everyone
                </button>
                {family.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    role="tab"
                    aria-selected={activeFilterPatientId === person.id}
                    onClick={() => setFilterPatientId(person.id)}
                    className="app-tab flex-1 sm:flex-initial"
                  >
                    {person.relation === "self" ? "You" : person.fullName}
                  </button>
                ))}
              </div>
            </div>
          )}

          {isLoading ? (
            <LoadingState label="Loading your records" />
          ) : isError ? (
            <ErrorState title="Failed to load your records" onRetry={refetch} />
          ) : records.length === 0 ? (
            <EmptyState
              title={
                category
                  ? "No records in this category"
                  : activeFilterPatientId
                    ? "No records for this person"
                    : "No records yet"
              }
              description={
                category || activeFilterPatientId
                  ? "Try another filter or upload a new record."
                  : "Upload your first record above."
              }
            />
          ) : (
            <>
              <div className="hidden md:block app-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Category</th>
                      <th>Details</th>
                      <th>Source</th>
                      <th>Size</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {records.map((r) => (
                      <tr key={r.id}>
                        <td className="font-semibold text-ink text-[15px] max-w-xs break-words">
                          {r.title}
                          {hasMembers && nameById.get(r.patientId) && (
                            <span className="block text-xs font-normal text-muted mt-0.5">
                              {nameById.get(r.patientId)}
                            </span>
                          )}
                        </td>
                        <td className="text-[15px] text-ink whitespace-nowrap">
                          {categoryLabel(r.category)}
                        </td>
                        <td className="text-sm text-muted">
                          {[r.testDate, r.facility, r.relatedDoctorName ? doctorDisplayName(r.relatedDoctorName) : null]
                            .filter(Boolean)
                            .join(" · ") || "—"}
                        </td>
                        <td>
                          <StatusBadge tone={r.source === "hospital" ? "success" : "neutral"}>
                            {r.source === "hospital" ? "Hospital" : "Uploaded by you"}
                          </StatusBadge>
                        </td>
                        <td className="text-sm text-muted whitespace-nowrap tabular-nums">
                          {formatSize(r.sizeBytes)}
                        </td>
                        <td className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <OpenRecordButton recordId={r.id} className="app-action app-action-secondary app-action-sm">
                              Download
                            </OpenRecordButton>
                            {r.source === "patient" && (
                              <button
                                type="button"
                                className="app-action app-action-danger app-action-sm"
                                disabled={deletingIds.has(r.id)}
                                onClick={() => confirmDelete(r)}
                              >
                                {deletingIds.has(r.id) ? "Deleting…" : "Delete"}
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
                        <StatusBadge tone={r.source === "hospital" ? "success" : "neutral"}>
                          {r.source === "hospital" ? "Hospital" : "Uploaded by you"}
                        </StatusBadge>
                      </div>
                      {hasMembers && nameById.get(r.patientId) && (
                        <p className="text-xs text-muted mt-0.5">{nameById.get(r.patientId)}</p>
                      )}
                      <p className="text-sm text-muted mt-1 tabular-nums">
                        {categoryLabel(r.category)}
                        {r.testDate ? ` · ${r.testDate}` : ""}
                        {r.facility ? ` · ${r.facility}` : ""}
                        {r.relatedDoctorName ? ` · ${doctorDisplayName(r.relatedDoctorName)}` : ""} · {formatSize(r.sizeBytes)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <OpenRecordButton recordId={r.id} className="app-action app-action-secondary app-action-sm">
                        Download
                      </OpenRecordButton>
                      {r.source === "patient" && (
                        <button
                          type="button"
                          className="app-action app-action-danger app-action-sm"
                          disabled={deletingIds.has(r.id)}
                          onClick={() => confirmDelete(r)}
                        >
                          {deletingIds.has(r.id) ? "Deleting…" : "Delete"}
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
