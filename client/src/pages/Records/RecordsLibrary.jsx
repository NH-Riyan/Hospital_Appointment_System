import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from "../../component/UI";
import OpenRecordButton from "../../component/Records/OpenRecordButton";
import { apiErrorMessage, dhakaToday } from "../../utils/dhakaDate";
import { ACCEPT_ATTR, CATEGORIES, categoryLabel, formatSize, validateRecordFile } from "../../utils/records";

const field = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100";

const UploadForm = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const fileRef = useRef(null);
  const [category, setCategory] = useState("blood_test");
  const [title, setTitle] = useState("");
  const [testDate, setTestDate] = useState("");
  const [facility, setFacility] = useState("");
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");

  const upload = useMutation({
    mutationFn: async () => {
      const form = new FormData();
      form.append("category", category);
      form.append("title", title.trim());
      if (testDate) form.append("testDate", testDate);
      if (facility.trim()) form.append("facility", facility.trim());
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
    <form onSubmit={submit} className="app-surface p-5 mb-6 grid gap-4 sm:grid-cols-2" aria-label="Upload a record" noValidate>
      <h2 className="app-section-title sm:col-span-2">Upload a record</h2>
      <label className="grid gap-1 text-sm font-medium text-slate-700">
        Category
        <select className={field} value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">
        Title
        <input className={field} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. CBC report, March" />
      </label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">
        Test date (optional)
        <input type="date" className={field} value={testDate} max={dhakaToday()} onChange={(e) => setTestDate(e.target.value)} />
      </label>
      <label className="grid gap-1 text-sm font-medium text-slate-700">
        Facility (optional)
        <input className={field} value={facility} maxLength={120} onChange={(e) => setFacility(e.target.value)} />
      </label>
      <label className="grid gap-1 text-sm font-medium text-slate-700 sm:col-span-2">
        File <span className="font-normal text-slate-500">PDF, JPEG or PNG, up to 10 MB</span>
        <input ref={fileRef} type="file" accept={ACCEPT_ATTR} className={field}
          onChange={(e) => { setFile(e.target.files?.[0] || null); setError(""); }} />
      </label>
      {error && <p role="alert" className="sm:col-span-2 text-sm text-red-700">{error}</p>}
      <div className="sm:col-span-2 flex justify-end">
        <button type="submit" className="app-action" disabled={upload.isPending}>
          {upload.isPending ? "Uploading…" : "Upload record"}
        </button>
      </div>
    </form>
  );
};

const RecordsLibrary = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [category, setCategory] = useState("");

  const { data: records = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["records", "mine", category],
    queryFn: async () => (await axiosSecure.get("/records/mine", { params: category ? { category } : {} })).data,
  });

  const remove = useMutation({
    mutationFn: async (id) => axiosSecure.delete(`/records/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["records"] }),
    onError: (err) =>
      Swal.fire({ icon: "error", title: "Could not delete", text: apiErrorMessage(err, "The record could not be deleted."), confirmButtonColor: "#147d78" }),
  });

  const confirmDelete = async (record) => {
    const result = await Swal.fire({
      title: "Delete this record?",
      text: `"${record.title}" will be permanently deleted. This cannot be undone.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "Yes, delete it",
      cancelButtonText: "Keep it",
    });
    if (result.isConfirmed) remove.mutate(record.id);
  };

  return (
    <div className="app-content">
      <PageHeader title="My records" description="Upload and keep your test reports, scans and prescriptions in one private place." />
      <UploadForm />

      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <h2 className="app-section-title">Library</h2>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          Category
          <select className={field} style={{ width: "auto" }} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>

      {isLoading ? (
        <LoadingState label="Loading your records" />
      ) : isError ? (
        <ErrorState title="Failed to load your records" onRetry={refetch} />
      ) : records.length === 0 ? (
        <EmptyState
          title={category ? "No records in this category" : "No records yet"}
          description={category ? "Try another category or upload a new record." : "Upload your first record above."}
        />
      ) : (
        <ul className="grid gap-3">
          {records.map((r) => (
            <li key={r.id} className="app-surface p-4 flex items-center justify-between gap-4 flex-wrap">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <strong className="text-slate-900 break-words">{r.title}</strong>
                  <StatusBadge tone={r.source === "hospital" ? "success" : "neutral"}>
                    {r.source === "hospital" ? "Hospital" : "Uploaded by you"}
                  </StatusBadge>
                </div>
                <p className="text-sm text-slate-500 mt-1">
                  {categoryLabel(r.category)}
                  {r.testDate ? ` · ${r.testDate}` : ""}
                  {r.facility ? ` · ${r.facility}` : ""}
                  {r.relatedDoctorName ? ` · Dr. ${r.relatedDoctorName}` : ""} · {formatSize(r.sizeBytes)}
                </p>
              </div>
              <div className="flex gap-2">
                <OpenRecordButton recordId={r.id}>Download</OpenRecordButton>
                {r.source === "patient" && (
                  <button
                    type="button"
                    className="app-action app-action-secondary"
                    style={{ color: "#963d3d" }}
                    disabled={remove.isPending}
                    onClick={() => confirmDelete(r)}
                  >
                    Delete
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default RecordsLibrary;
