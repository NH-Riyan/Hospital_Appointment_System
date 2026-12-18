/* eslint-disable react/prop-types */
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { apiErrorMessage } from "../../utils/dhakaDate";
import { ACCEPT_ATTR, validateRecordFile } from "../../utils/records";
import { MAX_DOCUMENTS } from "./doctorProfileUtils";

const MIME_LABEL = {
  "application/pdf": "PDF",
  "image/jpeg": "JPEG",
  "image/png": "PNG",
};

const inputCls =
  "w-full px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-slate-700 focus:ring-2 focus:ring-teal-400 outline-none";

const DoctorDocumentsSection = ({ documents = [] }) => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const fileRef = useRef(null);
  const [label, setLabel] = useState("");
  const [file, setFile] = useState(null);
  const [uploadError, setUploadError] = useState("");
  const [deletingId, setDeletingId] = useState(null);

  const uploadMutation = useMutation({
    mutationFn: async () => {
      const form = new FormData();
      form.append("label", label.trim());
      form.append("file", file);
      return (await axiosSecure.post("/doctor/me/documents", form)).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctorProfile"] });
      setLabel("");
      setFile(null);
      setUploadError("");
      if (fileRef.current) fileRef.current.value = "";
    },
    onError: (err) => {
      setUploadError(apiErrorMessage(err, "Upload failed. Please try again."));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (docId) => {
      await axiosSecure.delete(`/doctor/me/documents/${docId}`);
    },
    onMutate: (docId) => setDeletingId(docId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctorProfile"] });
    },
    onError: (err) => {
      Swal.fire({
        icon: "error",
        title: "Could not delete",
        text: apiErrorMessage(err, "The document could not be deleted."),
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setDeletingId(null),
  });

  const handleUpload = (e) => {
    e.preventDefault();
    if (uploadMutation.isPending) return;
    if (documents.length >= MAX_DOCUMENTS) {
      setUploadError(`At most ${MAX_DOCUMENTS} documents are allowed.`);
      return;
    }
    const trimmed = label.trim();
    if (!trimmed) {
      setUploadError("Enter a label for this certificate or document.");
      return;
    }
    if (trimmed.length > 120) {
      setUploadError("Label must be 120 characters or fewer.");
      return;
    }
    const fileProblem = validateRecordFile(file);
    if (fileProblem) {
      setUploadError(fileProblem);
      return;
    }
    setUploadError("");
    uploadMutation.mutate();
  };

  const confirmDelete = async (doc) => {
    const result = await Swal.fire({
      title: "Delete document?",
      text: `"${doc.label}" will be permanently removed.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "Yes, delete it",
      cancelButtonText: "Keep it",
    });
    if (result.isConfirmed) {
      deleteMutation.mutate(doc.id);
    }
  };

  const atLimit = documents.length >= MAX_DOCUMENTS;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white/80 p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold text-slate-800">
            Certificates &amp; Documents
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload your medical degree, BMDC certificate, or supporting credentials (PDF, JPEG, PNG; max 10 MB; up to {MAX_DOCUMENTS} files).
          </p>
        </div>
        <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
          {documents.length} / {MAX_DOCUMENTS}
        </span>
      </div>

      <form
        onSubmit={handleUpload}
        className="grid gap-4 sm:grid-cols-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
        noValidate
      >
        <label className="grid gap-1 text-sm font-medium text-slate-700">
          Document label
          <input
            type="text"
            maxLength={120}
            className={inputCls}
            placeholder="e.g. BMDC Certificate"
            value={label}
            disabled={uploadMutation.isPending || atLimit}
            onChange={(e) => {
              setLabel(e.target.value);
              setUploadError("");
            }}
          />
        </label>

        <label className="grid gap-1 text-sm font-medium text-slate-700">
          File (PDF, JPEG, PNG &middot; max 10 MB)
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT_ATTR}
            className={inputCls}
            disabled={uploadMutation.isPending || atLimit}
            onChange={(e) => {
              setFile(e.target.files?.[0] || null);
              setUploadError("");
            }}
          />
        </label>

        {uploadError && (
          <p role="alert" className="sm:col-span-2 text-sm text-red-700">
            {uploadError}
          </p>
        )}

        <div className="sm:col-span-2 flex justify-end">
          <button
            type="submit"
            disabled={uploadMutation.isPending || atLimit}
            className="px-5 py-2 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {uploadMutation.isPending ? "Uploading…" : "Upload Document"}
          </button>
        </div>
      </form>

      {documents.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
          No certificates or documents uploaded yet. Upload at least one document before submitting for review.
        </div>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {documents.map((doc) => {
            const isDeleting = deleteMutation.isPending && deletingId === doc.id;
            return (
              <li
                key={doc.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800 break-words">
                    {doc.label}
                  </p>
                  <span className="inline-block mt-0.5 text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                    {MIME_LABEL[doc.mimeType] || doc.mimeType}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => confirmDelete(doc)}
                  disabled={deleteMutation.isPending}
                  className="px-3 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-600 hover:text-white transition disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                >
                  {isDeleting ? "Deleting…" : "Delete"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default DoctorDocumentsSection;
