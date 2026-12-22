import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HiOutlineDocumentText, HiOutlineUpload } from "react-icons/hi";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { apiErrorMessage } from "../../utils/dhakaDate";
import { ACCEPT_ATTR, CATEGORIES, categoryLabel, formatSize, validateRecordFile } from "../../utils/records";

const MAX_RECORDS = 10;

const RecordPicker = ({ selectedIds, onChange, patientId }) => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const fileRef = useRef(null);
  const [showUpload, setShowUpload] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("other");
  const [file, setFile] = useState(null);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const { data: records = [], isLoading, isError, refetch } = useQuery({
    queryKey: patientId ? ["records", "picker", patientId] : ["records", "picker"],
    queryFn: async () =>
      (await axiosSecure.get("/records/mine", { params: patientId ? { patientId } : {} })).data,
    staleTime: 1000 * 30,
  });

  const upload = useMutation({
    mutationFn: async () => {
      const form = new FormData();
      form.append("file", file);
      form.append("category", category);
      form.append("title", title.trim());
      if (patientId) form.append("patientId", patientId);
      return (await axiosSecure.post("/records", form)).data;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["records"] });
      if (selectedIds.length < MAX_RECORDS) {
        onChange([...selectedIds, created.id]);
        setNotice("");
      } else {
        setNotice(`Saved to your library but not attached to this booking (limit ${MAX_RECORDS}).`);
      }
      setTitle("");
      setCategory("other");
      setFile(null);
      setFormError("");
      if (fileRef.current) fileRef.current.value = "";
      setShowUpload(false);
    },
    onError: (err) => setFormError(apiErrorMessage(err, "Upload failed. Please try again.")),
  });

  const toggle = (recordId) => {
    if (selectedIds.includes(recordId)) onChange(selectedIds.filter((x) => x !== recordId));
    else if (selectedIds.length < MAX_RECORDS) onChange([...selectedIds, recordId]);
  };

  const submitUpload = () => {
    if (upload.isPending) return;
    if (!title.trim()) return setFormError("Enter a title for this record.");
    const problem = validateRecordFile(file);
    if (problem) return setFormError(problem);
    setFormError("");
    upload.mutate();
  };

  const atLimit = selectedIds.length >= MAX_RECORDS;

  return (
    <div className="space-y-3" aria-labelledby="record-picker-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="record-picker-title" className="text-[15px] font-semibold text-ink flex items-center gap-2">
          <HiOutlineDocumentText className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
          <span>Attach records</span>
        </h3>
        <span className="text-[13px] text-muted">Optional · up to {MAX_RECORDS}</span>
      </div>

      {isLoading && <p className="text-sm text-muted" role="status">Loading your records…</p>}
      {isError && (
        <p className="text-sm text-muted" role="alert">
          Your records couldn’t be loaded.{" "}
          <button type="button" className="app-link cursor-pointer bg-transparent border-0 p-0" onClick={() => refetch()}>
            Try again
          </button>
        </p>
      )}
      {!isLoading && !isError && records.length === 0 && (
        <p className="text-sm text-muted">You have no saved records yet. Upload one below if you want the doctor to see it.</p>
      )}
      {records.length > 0 && (
        <ul className="space-y-2">
          {records.map((r) => {
            const checked = selectedIds.includes(r.id);
            return (
              <li key={r.id}>
                <label
                  className={`flex items-center gap-3 min-h-[44px] px-3.5 py-2.5 rounded-[10px] border cursor-pointer transition-colors ${
                    checked
                      ? "border-brand bg-[rgb(20_125_120/0.07)]"
                      : "border-line bg-white hover:bg-canvas"
                  }`}
                >
                  <input
                    type="checkbox"
                    className="app-checkbox"
                    checked={checked}
                    disabled={!checked && atLimit}
                    onChange={() => toggle(r.id)}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink break-words">{r.title}</span>
                    <span className="block text-xs text-muted mt-0.5 tabular-nums">
                      {categoryLabel(r.category)}
                      {r.testDate ? ` · ${r.testDate}` : ""} · {formatSize(r.sizeBytes)}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {notice && <p className="app-help" role="status">{notice}</p>}
      {atLimit && <p className="app-help">You can attach at most {MAX_RECORDS} records.</p>}

      {!showUpload ? (
        <button
          type="button"
          className="app-action app-action-secondary app-action-sm"
          onClick={() => setShowUpload(true)}
        >
          <HiOutlineUpload className="w-4 h-4" aria-hidden="true" />
          Upload new record
        </button>
      ) : (
        <div className="app-panel-soft p-4 space-y-3.5">
          <div className="app-field">
            <label htmlFor="record-title" className="app-label">Title</label>
            <input
              id="record-title"
              className="app-input"
              value={title}
              maxLength={120}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. CBC report, March"
            />
          </div>
          <div className="app-field">
            <label htmlFor="record-category" className="app-label">Category</label>
            <select
              id="record-category"
              className="app-input app-select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="app-field">
            <label htmlFor="record-file" className="app-label">
              File <span className="font-normal text-muted ml-1">PDF, JPEG or PNG, up to 4 MB</span>
            </label>
            <input
              id="record-file"
              ref={fileRef}
              type="file"
              accept={ACCEPT_ATTR}
              className="app-input"
              onChange={(e) => { setFile(e.target.files?.[0] || null); setFormError(""); }}
            />
          </div>
          {formError && <p className="app-notice app-notice-danger" role="alert">{formError}</p>}
          <div className="flex flex-wrap justify-end gap-2.5 pt-1">
            <button
              type="button"
              className="app-action app-action-secondary app-action-sm"
              disabled={upload.isPending}
              onClick={() => { setShowUpload(false); setFormError(""); }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="app-action app-action-sm"
              disabled={upload.isPending}
              onClick={submitUpload}
            >
              {upload.isPending ? "Uploading…" : "Upload and attach"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default RecordPicker;
