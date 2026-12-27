import { useId, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import {
  HiOutlineArrowUpTray,
  HiOutlineCheck,
  HiOutlineCheckCircle,
  HiOutlineMagnifyingGlass,
  HiOutlineXMark,
} from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import RecordUploadFields, {
  buildRecordFormData,
  validateRecordForm,
} from "../../component/Admin/RecordUploadFields";
import { PageHeader } from "../../component/UI";
import { apiErrorMessage, formatDateLabel } from "../../utils/dhakaDate";

const CODE_RE = /^P-\d{6}$/;

// Step marker: the number, or a tick once the step is done.
function StepHeading({ id, step, title, done = false, muted = false, children }) {
  return (
    <div className="flex items-start gap-4">
      <span
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-semibold tabular-nums ${
          done ? "bg-brand text-white" : muted ? "bg-[#eef2f1] text-muted" : "bg-brand-soft text-brand"
        }`}
        aria-hidden="true"
      >
        {done ? <HiOutlineCheck className="h-[18px] w-[18px]" /> : step}
      </span>
      <div className="min-w-0 pt-0.5">
        <h2 id={id} className="font-display text-[18px] font-semibold text-ink">
          <span className="sr-only">Step {step}{done ? ", done" : ""}: </span>
          {title}
        </h2>
        <p className="mt-0.5 text-sm text-muted">{children}</p>
      </div>
    </div>
  );
}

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

  const patientReady = Boolean(patient && confirmed);
  const initials = (patient?.fullName || "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content">
        <div className="mx-auto max-w-6xl space-y-5">
          <PageHeader
            title="Upload report"
            description="Find the patient by code, check it's the right person, then attach the report."
          />

          {successMsg && (
            <div role="status" className="app-notice app-notice-success flex items-center gap-2 font-medium">
              <HiOutlineCheckCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="grid items-start gap-5 lg:grid-cols-2">
          {/* Step 1 (left): find and confirm the patient */}
          <section aria-labelledby="step-patient" className="app-surface p-5 sm:p-7">
            <StepHeading id="step-patient" step={1} done={patientReady} title="Find the patient">
              Enter the code printed on the patient&apos;s card or slip.
            </StepHeading>

            <form onSubmit={handleLookup} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
              <div className="app-field flex-1">
                <label htmlFor={codeInputId} className="app-label">
                  Patient code
                </label>
                <div className="relative">
                  <input
                    id={codeInputId}
                    type="text"
                    placeholder="P-000123"
                    maxLength={12}
                    value={codeInput}
                    disabled={lookupMutation.isPending || uploadMutation.isPending}
                    aria-invalid={Boolean(lookupError)}
                    onChange={(e) => handleCodeChange(e.target.value)}
                    className="app-input font-mono pr-11 tracking-wide"
                  />
                  {codeInput && !lookupMutation.isPending && !uploadMutation.isPending && (
                    <button
                      type="button"
                      onClick={() => handleCodeChange("")}
                      aria-label="Clear patient code"
                      className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 inline-flex items-center justify-center rounded-[10px] text-muted hover:text-ink transition-colors cursor-pointer"
                    >
                      <HiOutlineXMark className="w-[18px] h-[18px]" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
              <button
                type="submit"
                disabled={lookupMutation.isPending || uploadMutation.isPending}
                className={`app-action ${patient ? "app-action-secondary" : ""}`}
              >
                <HiOutlineMagnifyingGlass className="w-4 h-4 shrink-0" aria-hidden="true" />
                {lookupMutation.isPending ? "Looking up…" : "Find patient"}
              </button>
            </form>

            {lookupError && (
              <p role="alert" className="app-error-text mt-2">
                {lookupError}
              </p>
            )}

            {patient && (
              <div className="mt-5 overflow-hidden rounded-2xl border border-line">
                <div className="flex items-center gap-4 bg-[#f7faf9] px-4 py-4 sm:px-5">
                  <span
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-soft font-display text-[17px] font-semibold text-brand"
                    aria-hidden="true"
                  >
                    {initials || "?"}
                  </span>
                  <dl className="min-w-0 flex-1">
                    <dt className="sr-only">Full name</dt>
                    <dd className="truncate text-[17px] font-semibold text-ink">{patient.fullName}</dd>
                    <dt className="sr-only">Date of birth</dt>
                    <dd className="text-[13px] tabular-nums text-muted">
                      Born {patient.dob ? `${formatDateLabel(patient.dob)} (${patient.dob})` : "— not provided"}
                    </dd>
                  </dl>
                  <span className="shrink-0 rounded-[8px] border border-line bg-surface px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-ink">
                    {patient.patientCode}
                  </span>
                </div>

                <label
                  htmlFor={confirmId}
                  className={`flex min-h-[52px] cursor-pointer items-center gap-3 border-t border-line px-4 py-3 text-sm font-semibold transition-colors sm:px-5 ${
                    confirmed ? "bg-brand-soft text-brand-strong" : "bg-surface text-ink hover:bg-[#f7faf9]"
                  }`}
                >
                  <input
                    id={confirmId}
                    type="checkbox"
                    checked={confirmed}
                    disabled={uploadMutation.isPending}
                    onChange={(e) => setConfirmed(e.target.checked)}
                    className="app-checkbox"
                  />
                  <span>I checked the name and date of birth. This is the right patient.</span>
                </label>
              </div>
            )}
          </section>

          {/* Step 2 (right): the report itself */}
          <section aria-labelledby="step-report" className="app-surface p-5 sm:p-7">
            <StepHeading id="step-report" step={2} muted={!patientReady} title="Attach the report">
              {patientReady
                ? `This report goes to ${patient.fullName}'s medical records.`
                : "Find and confirm the patient first."}
            </StepHeading>

            <form
              onSubmit={handleUpload}
              className={`mt-5 space-y-5 transition-opacity duration-200 ${patientReady ? "" : "opacity-60"}`}
              noValidate
            >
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
                disabled={uploadMutation.isPending || !patientReady}
              />

              {uploadError && (
                <div role="alert" className="app-notice app-notice-danger">
                  {uploadError}
                </div>
              )}

              <button
                type="submit"
                disabled={!patientReady || uploadMutation.isPending}
                className="app-action w-full justify-center"
              >
                <HiOutlineArrowUpTray className="w-4 h-4 shrink-0" aria-hidden="true" />
                {uploadMutation.isPending ? "Uploading…" : "Upload report"}
              </button>
            </form>
          </section>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DirectReportUpload;
