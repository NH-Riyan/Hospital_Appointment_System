import { useId, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import Swal from "sweetalert2";
import { FaCheckCircle, FaSearch, FaUserCheck } from "react-icons/fa";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import RecordUploadFields, {
  buildRecordFormData,
  validateRecordForm,
} from "../../component/Admin/RecordUploadFields";
import { PageHeader } from "../../component/UI";
import { apiErrorMessage, formatDateLabel } from "../../utils/dhakaDate";

const CODE_RE = /^P-\d{6}$/;

const DirectReportUpload = () => {
  const axiosSecure = useAxiosSecure();
  const fileRef = useRef(null);
  const codeInputId = useId();
  const confirmId = useId();

  const [codeInput, setCodeInput] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [patient, setPatient] = useState(null);
  const [confirmed, setConfirmed] = useState(false);

  const [category, setCategory] = useState("blood_test");
  const [title, setTitle] = useState("");
  const [testDate, setTestDate] = useState("");
  const [file, setFile] = useState(null);
  const [uploadError, setUploadError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const lookupMutation = useMutation({
    mutationFn: async (code) =>
      (await axiosSecure.get("/admin/patients/lookup", { params: { code } }))
        .data,
    onSuccess: (data) => {
      setPatient(data);
      setConfirmed(false);
      setLookupError("");
    },
    onError: (err) => {
      setPatient(null);
      setConfirmed(false);
      if (err?.response?.status === 404) {
        setLookupError("No patient with this code.");
        return;
      }
      setLookupError(apiErrorMessage(err, "Could not look up patient."));
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async (formData) =>
      (await axiosSecure.post("/admin/records", formData)).data,
    onSuccess: async (created) => {
      setCodeInput("");
      setPatient(null);
      setConfirmed(false);
      setLookupError("");
      setCategory("blood_test");
      setTitle("");
      setTestDate("");
      setFile(null);
      setUploadError("");
      if (fileRef.current) fileRef.current.value = "";
      setSuccessMsg(
        `Uploaded "${created.title}" to the patient's medical records.`,
      );
      await Swal.fire({
        icon: "success",
        title: "Report uploaded",
        text: "The medical record has been saved for this patient.",
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err) => {
      setUploadError(apiErrorMessage(err, "Failed to upload record."));
    },
  });

  const handleCodeChange = (value) => {
    setCodeInput(value);
    setPatient(null);
    setConfirmed(false);
    setLookupError("");
    setUploadError("");
    setSuccessMsg("");
  };

  const handleLookup = (e) => {
    e.preventDefault();
    if (lookupMutation.isPending) return;
    const normalized = codeInput.trim().toUpperCase();
    if (!CODE_RE.test(normalized)) {
      setPatient(null);
      setConfirmed(false);
      setLookupError("Enter a valid patient code like P-000123.");
      return;
    }
    setLookupError("");
    setSuccessMsg("");
    lookupMutation.mutate(normalized);
  };

  const handleUpload = (e) => {
    e.preventDefault();
    if (uploadMutation.isPending || !patient || !confirmed) return;
    const problem = validateRecordForm({ category, title, testDate, file });
    if (problem) {
      setUploadError(problem);
      return;
    }
    setUploadError("");
    const formData = buildRecordFormData({
      patientId: patient.id,
      category,
      title,
      testDate,
      file,
    });
    uploadMutation.mutate(formData);
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Direct report upload"
          description="Look up a patient by their code, confirm identity, and upload a hospital record."
        />

        {successMsg && (
          <div
            role="status"
            className="app-notice app-notice-success flex items-center gap-2 font-medium max-w-4xl"
          >
            <FaCheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Step 1: Lookup */}
        <section className="app-surface p-5 sm:p-6 space-y-4 max-w-4xl">
          <h2 className="app-section-title">Step 1: Look up patient by code</h2>
          <form onSubmit={handleLookup} className="flex flex-wrap items-end gap-3" noValidate>
            <div className="app-field flex-1 min-w-[200px]">
              <label htmlFor={codeInputId} className="app-label">
                Patient code
              </label>
              <input
                id={codeInputId}
                type="text"
                placeholder="e.g. P-000123"
                maxLength={12}
                value={codeInput}
                disabled={lookupMutation.isPending || uploadMutation.isPending}
                aria-invalid={Boolean(lookupError)}
                onChange={(e) => handleCodeChange(e.target.value)}
                className="app-input font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={lookupMutation.isPending || uploadMutation.isPending}
              className="app-action"
            >
              <FaSearch className="w-3.5 h-3.5" aria-hidden="true" />
              {lookupMutation.isPending ? "Looking up…" : "Find patient"}
            </button>
          </form>

          {lookupError && (
            <p role="alert" className="app-error-text">
              {lookupError}
            </p>
          )}

          {patient && (
            <div className="rounded-lg border border-line bg-brand-soft p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-navy font-semibold text-sm">
                  <FaUserCheck className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
                  <span>Patient found</span>
                </div>
                <span className="font-mono text-xs font-semibold bg-surface border border-line text-ink px-2.5 py-1 rounded-md">
                  {patient.patientCode}
                </span>
              </div>
              <dl className="grid sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs font-semibold text-muted">Full name</dt>
                  <dd className="font-semibold text-ink">{patient.fullName}</dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-muted">
                    Date of birth
                  </dt>
                  <dd className="font-medium text-ink">
                    {patient.dob
                      ? `${formatDateLabel(patient.dob)} (${patient.dob})`
                      : "Not provided"}
                  </dd>
                </div>
              </dl>

              {/* Step 2: Confirmation */}
              <label
                htmlFor={confirmId}
                className="flex items-center gap-2.5 pt-3 border-t border-line text-sm font-semibold text-ink cursor-pointer"
              >
                <input
                  id={confirmId}
                  type="checkbox"
                  checked={confirmed}
                  disabled={uploadMutation.isPending}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="w-4 h-4 rounded accent-brand"
                />
                <span>I confirmed this is the correct patient</span>
              </label>
            </div>
          )}
        </section>

        {/* Step 3: Record upload */}
        <section className="app-surface p-5 sm:p-6 space-y-5 max-w-4xl">
          <div>
            <h2 className="app-section-title">Step 3: Upload report details</h2>
            <p className="text-sm text-muted mt-0.5">
              Complete the patient lookup and confirmation checkbox above before uploading.
            </p>
          </div>

          <form onSubmit={handleUpload} className="space-y-5" noValidate>
            <RecordUploadFields
              category={category}
              onCategoryChange={(v) => {
                setCategory(v);
                setUploadError("");
              }}
              title={title}
              onTitleChange={(v) => {
                setTitle(v);
                setUploadError("");
              }}
              testDate={testDate}
              onTestDateChange={(v) => {
                setTestDate(v);
                setUploadError("");
              }}
              file={file}
              onFileChange={(f) => {
                setFile(f);
                setUploadError("");
              }}
              fileInputRef={fileRef}
              disabled={uploadMutation.isPending || !patient}
            />

            {uploadError && (
              <div role="alert" className="app-notice app-notice-danger">
                {uploadError}
              </div>
            )}

            <div className="flex justify-end pt-3 border-t border-line">
              <button
                type="submit"
                disabled={!patient || !confirmed || uploadMutation.isPending}
                className="app-action"
              >
                {uploadMutation.isPending ? "Uploading…" : "Upload record"}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};

export default DirectReportUpload;
