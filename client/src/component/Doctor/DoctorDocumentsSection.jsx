/* eslint-disable react/prop-types */
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { StatusBadge } from "../UI";
import { apiErrorMessage } from "../../utils/dhakaDate";
import { ACCEPT_ATTR, validateRecordFile } from "../../utils/records";
import { MAX_DOCUMENTS } from "./doctorProfileUtils";

const MIME_LABEL = {
  "application/pdf": "PDF",
  "image/jpeg": "JPEG",
  "image/png": "PNG",
};

const DoctorDocumentsSection = ({ documents = [], id = "section-certificates" }) => {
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
      confirmButtonColor: "#a33d3d",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Yes, delete it",
      cancelButtonText: "Keep it",
    });
    if (result.isConfirmed) {
      deleteMutation.mutate(doc.id);
    }
  };

  const atLimit = documents.length >= MAX_DOCUMENTS;

  return (
    <section id={id} className="app-surface p-5 sm:p-6 space-y-5 scroll-mt-24">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="app-section-title">
            Certificates
          </h2>
          <p className="text-sm text-muted mt-0.5">
            Upload your medical degree, BMDC certificate, or supporting credentials (PDF, JPEG, PNG; max 10 MB; up to {MAX_DOCUMENTS} files).
          </p>
        </div>
        <StatusBadge tone="neutral">
          {documents.length} / {MAX_DOCUMENTS}
        </StatusBadge>
      </div>

      <form
        onSubmit={handleUpload}
        className="grid gap-4 sm:grid-cols-2 border-t border-line pt-4"
        noValidate
      >
        <div className="app-field">
          <label htmlFor="doc-upload-label" className="app-label">
            Document label
          </label>
          <input
            id="doc-upload-label"
            type="text"
            maxLength={120}
            className="app-input"
            placeholder="e.g. BMDC Certificate"
            value={label}
            disabled={uploadMutation.isPending || atLimit}
            onChange={(e) => {
              setLabel(e.target.value);
              setUploadError("");
            }}
          />
        </div>

        <div className="app-field">
          <label htmlFor="doc-upload-file" className="app-label">
            File (PDF, JPEG, PNG &middot; max 10 MB)
          </label>
          <input
            id="doc-upload-file"
            ref={fileRef}
            type="file"
            accept={ACCEPT_ATTR}
            className="app-input"
            disabled={uploadMutation.isPending || atLimit}
            onChange={(e) => {
              setFile(e.target.files?.[0] || null);
              setUploadError("");
            }}
          />
        </div>

        {uploadError && (
          <div role="alert" className="sm:col-span-2 app-notice app-notice-danger">
            {uploadError}
          </div>
        )}

        <div className="sm:col-span-2 flex justify-end">
          <button
            type="submit"
            disabled={uploadMutation.isPending || atLimit}
            className="app-action"
          >
            {uploadMutation.isPending ? "Uploading…" : "Upload document"}
          </button>
        </div>
      </form>

      {documents.length === 0 ? (
        <div className="border-t border-line pt-5 text-center text-sm text-muted">
          No certificates or documents uploaded yet. Upload at least one document before submitting for review.
        </div>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {documents.map((doc) => {
            const isDeleting = deleteMutation.isPending && deletingId === doc.id;
            return (
              <li
                key={doc.id}
                className="flex items-center justify-between gap-3 py-3 first:pt-4 last:pb-0"
              >
                <div className="min-w-0 flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-ink break-words">
                    {doc.label}
                  </p>
                  <StatusBadge tone="neutral">
                    {MIME_LABEL[doc.mimeType] || doc.mimeType}
                  </StatusBadge>
                </div>
                <button
                  type="button"
                  onClick={() => confirmDelete(doc)}
                  disabled={deleteMutation.isPending}
                  className="app-action app-action-danger app-action-sm shrink-0"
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
