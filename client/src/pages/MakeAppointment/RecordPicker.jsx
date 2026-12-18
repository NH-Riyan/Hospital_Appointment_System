/* eslint-disable react/prop-types */
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HiOutlineDocumentText, HiOutlineUpload } from "react-icons/hi";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import { apiErrorMessage } from "../../utils/dhakaDate";
import { ACCEPT_ATTR, CATEGORIES, categoryLabel, formatSize, validateRecordFile } from "../../utils/records";

const MAX_RECORDS = 10;

const RecordPicker = ({ selectedIds, onChange }) => {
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
    queryKey: ["records", "mine"],
    queryFn: async () => (await axiosSecure.get("/records/mine")).data,
    staleTime: 1000 * 30,
  });

  const upload = useMutation({
    mutationFn: async () => {
      const form = new FormData();
      form.append("file", file);
      form.append("category", category);
      form.append("title", title.trim());
      return (await axiosSecure.post("/records", form)).data;
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["records", "mine"] });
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
    <section className="booking-section" aria-labelledby="record-picker-title">
      <h3 id="record-picker-title" className="booking-section-title">
        <HiOutlineDocumentText className="text-lg" />
        Attach records <span className="booking-section-hint">Optional · up to {MAX_RECORDS}</span>
      </h3>

      {isLoading && <p className="record-picker-note" role="status">Loading your records…</p>}
      {isError && (
        <p className="record-picker-note" role="alert">
          Your records couldn’t be loaded.{" "}
          <button type="button" className="record-picker-link" onClick={() => refetch()}>Try again</button>
        </p>
      )}
      {!isLoading && !isError && records.length === 0 && (
        <p className="record-picker-note">You have no saved records yet. Upload one below if you want the doctor to see it.</p>
      )}
      {records.length > 0 && (
        <ul className="record-picker-list">
          {records.map((r) => {
            const checked = selectedIds.includes(r.id);
            return (
              <li key={r.id}>
                <label className={`record-picker-item${checked ? " is-selected" : ""}`}>
                  <input
                    type="checkbox"
                    className="booking-radio"
                    checked={checked}
                    disabled={!checked && atLimit}
                    onChange={() => toggle(r.id)}
                  />
                  <span className="record-picker-text">
                    <strong>{r.title}</strong>
                    <small>
                      {categoryLabel(r.category)}
                      {r.testDate ? ` · ${r.testDate}` : ""} · {formatSize(r.sizeBytes)}
                    </small>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {notice && <p className="booking-field-help" role="status">{notice}</p>}
      {atLimit && <p className="booking-field-help">You can attach at most {MAX_RECORDS} records.</p>}

      {!showUpload ? (
        <button type="button" className="booking-secondary-action record-picker-toggle" onClick={() => setShowUpload(true)}>
          <HiOutlineUpload aria-hidden="true" /> Upload new record
        </button>
      ) : (
        <div className="record-picker-upload">
          <div className="booking-field">
            <label htmlFor="record-title" className="booking-field-label">Title</label>
            <input id="record-title" className="booking-input" value={title} maxLength={120}
              onChange={(e) => setTitle(e.target.value)} placeholder="e.g. CBC report, March" />
          </div>
          <div className="booking-field">
            <label htmlFor="record-category" className="booking-field-label">Category</label>
            <select id="record-category" className="booking-input" value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="booking-field">
            <label htmlFor="record-file" className="booking-field-label">File <span>PDF, JPEG or PNG, up to 10 MB</span></label>
            <input id="record-file" ref={fileRef} type="file" accept={ACCEPT_ATTR}
              className="booking-input" onChange={(e) => { setFile(e.target.files?.[0] || null); setFormError(""); }} />
          </div>
          {formError && <p className="record-picker-error" role="alert">{formError}</p>}
          <div className="record-picker-upload-actions">
            <button type="button" className="booking-secondary-action" disabled={upload.isPending}
              onClick={() => { setShowUpload(false); setFormError(""); }}>Cancel</button>
            <button type="button" className="booking-primary-action is-ready" disabled={upload.isPending} onClick={submitUpload}>
              {upload.isPending ? <span className="booking-submit-spinner" aria-hidden="true" /> : "Upload and attach"}
            </button>
          </div>
        </div>
      )}
      <style>{`
        .record-picker-note{margin:0 0 12px;color:#5d7079;font-size:.84rem;line-height:1.5}.record-picker-link{border:0;background:none;padding:0;color:#147d78;font-weight:650;cursor:pointer;text-decoration:underline}
        .record-picker-list{display:grid;gap:8px;margin:0 0 12px;padding:0;list-style:none}.record-picker-item{display:flex;align-items:center;gap:11px;padding:11px 13px;border:1px solid #d3dfe1;border-radius:5px;background:#fff;cursor:pointer}.record-picker-item:hover{border-color:#8bb2b2}.record-picker-item.is-selected{border-color:#147d78;background:#eef7f5}.record-picker-text{display:grid;gap:3px;min-width:0}.record-picker-text strong{color:#18303b;font-size:.86rem;font-weight:650;overflow-wrap:anywhere}.record-picker-text small{color:#62767e;font-size:.74rem}
        .record-picker-toggle{margin-top:4px}.record-picker-upload{display:grid;gap:13px;padding:14px;border:1px solid #d9e2e5;border-radius:5px;background:#f7f9f9}.record-picker-error{margin:0;color:#813737;font-size:.82rem}.record-picker-upload-actions{display:flex;justify-content:flex-end;gap:9px}.record-picker-upload-actions .booking-primary-action{min-width:150px}
      `}</style>
    </section>
  );
};

export default RecordPicker;
