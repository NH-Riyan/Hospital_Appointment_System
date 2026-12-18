/* eslint-disable react/prop-types */
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import useMe from "../Hooks/useMe";
import { ErrorState, LoadingState, PageHeader, StatusBadge } from "../UI";
import DoctorScheduleEditor from "../Doctor/DoctorScheduleEditor";
import DoctorDocumentsSection from "../Doctor/DoctorDocumentsSection";
import {
  SPECIALTY_SUGGESTIONS,
  formatMissingField,
  validateAndBuildProfilePayload,
} from "../Doctor/doctorProfileUtils";
import { apiErrorMessage } from "../../utils/dhakaDate";

const STATUS_BANNER = {
  draft: {
    noticeClass: "app-notice app-notice-warning",
    tone: "warning",
    label: "Draft",
    message: "Draft — complete your profile and submit for review",
  },
  pending: {
    noticeClass: "app-notice app-notice-warning",
    tone: "warning",
    label: "Under review",
    message: "Under review — an administrator is reviewing your profile and credentials.",
  },
  rejected: {
    noticeClass: "app-notice app-notice-danger",
    tone: "danger",
    label: "Rejected",
    message: "Your profile submission was rejected. Update the details below and resubmit for review.",
  },
  approved: {
    noticeClass: "app-notice app-notice-success",
    tone: "success",
    label: "Approved",
    message: "Approved — your profile is active and visible to patients.",
  },
  suspended: {
    noticeClass: "app-notice app-notice-danger",
    tone: "danger",
    label: "Suspended",
    message: "Suspended — your profile is currently suspended. Contact an administrator for assistance.",
  },
};

const toFormState = (p) => ({
  departmentId: p?.departmentId ?? "",
  specialty: p?.specialty ?? "",
  degrees: p?.degrees ?? "",
  bmdcRegNo: p?.bmdcRegNo ?? "",
  experienceYears: p?.experienceYears ?? "",
  consultationFee: p?.consultationFee ?? "",
  reportReviewFee: p?.reportReviewFee ?? "",
  bio: p?.bio ?? "",
});

const Field = ({ id, label, hint, error, children }) => (
  <div className="app-field">
    <label htmlFor={id} className="app-label">
      {label}
    </label>
    {children}
    {hint && !error && <p className="app-help">{hint}</p>}
    {error && (
      <p role="alert" className="app-error-text">
        {error}
      </p>
    )}
  </div>
);

const DocProfile = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const { me } = useMe();

  const [form, setForm] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [saveError, setSaveError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitMissing, setSubmitMissing] = useState([]);
  const submitMissingRef = useRef(submitMissing);
  submitMissingRef.current = submitMissing;

  const {
    data: profile,
    isLoading: profileLoading,
    isError: profileError,
    error: profileErrObj,
    refetch: refetchProfile,
  } = useQuery({
    queryKey: ["doctorProfile"],
    queryFn: async () => (await axiosSecure.get("/doctor/me/profile")).data,
  });

  const {
    data: departments = [],
    isLoading: deptsLoading,
    isError: deptsError,
    refetch: refetchDepts,
  } = useQuery({
    queryKey: ["departments"],
    queryFn: async () => (await axiosSecure.get("/departments")).data,
  });

  useEffect(() => {
    if (profile && form === null) {
      setForm(toFormState(profile));
    }
  }, [profile, form]);

  const serverMissing = profile?.missing;
  useEffect(() => {
    if (!serverMissing) return;
    const prev = submitMissingRef.current;
    const serverSet = new Set(serverMissing);
    const next = prev.filter((item) => serverSet.has(item));
    if (next.length !== prev.length) {
      setSubmitMissing(next);
    }
    if (next.length === 0 && (prev.length > 0 || serverMissing.length === 0)) {
      setSubmitError("");
    }
  }, [serverMissing]);

  const saveProfileMutation = useMutation({
    mutationFn: async (payload) =>
      (await axiosSecure.put("/doctor/me/profile", payload)).data,
    onSuccess: (updated) => {
      queryClient.setQueryData(["doctorProfile"], updated);
      queryClient.invalidateQueries({ queryKey: ["doctorProfile"] });
      queryClient.invalidateQueries({ queryKey: ["me"] });
      setForm(toFormState(updated));
      setFieldErrors({});
      setSaveError("");
      setSavedMsg("Profile details saved.");
    },
    onError: (err) => {
      setSavedMsg("");
      setSaveError(apiErrorMessage(err, "Could not save profile."));
    },
  });

  const submitReviewMutation = useMutation({
    mutationFn: async () =>
      (await axiosSecure.post("/doctor/me/submit")).data,
    onSuccess: async (updated) => {
      queryClient.setQueryData(["doctorProfile"], updated);
      queryClient.invalidateQueries({ queryKey: ["doctorProfile"] });
      queryClient.invalidateQueries({ queryKey: ["me"] });
      setSubmitError("");
      setSubmitMissing([]);
      await Swal.fire({
        title: "Submitted for review",
        text: "Your profile has been submitted for administrator verification.",
        icon: "success",
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err) => {
      const apiErr = err?.response?.data?.error;
      setSubmitError(apiErrorMessage(err, "Could not submit profile for review."));
      setSubmitMissing(Array.isArray(apiErr?.details) ? apiErr.details : []);
    },
  });

  if (profileLoading) {
    return (
      <div className="app-content">
        <LoadingState label="Loading doctor profile" />
      </div>
    );
  }

  if (profileError || !profile) {
    return (
      <div className="app-content">
        <ErrorState
          title="Failed to load your doctor profile"
          description={apiErrorMessage(
            profileErrObj,
            "Check your connection and try again.",
          )}
          onRetry={refetchProfile}
        />
      </div>
    );
  }

  if (!form) {
    return (
      <div className="app-content">
        <LoadingState label="Loading doctor profile" />
      </div>
    );
  }

  const updateField = (key, value) => {
    setSavedMsg("");
    setSaveError("");
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSaveProfile = (e) => {
    e.preventDefault();
    if (saveProfileMutation.isPending) return;
    setSavedMsg("");
    setSaveError("");

    const { errors, payload } = validateAndBuildProfilePayload(form, profile);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    saveProfileMutation.mutate(payload);
  };

  const banner = STATUS_BANNER[profile.status] || STATUS_BANNER.draft;
  const canSubmitForReview =
    profile.status === "draft" || profile.status === "rejected";
  const missingList = profile.missing || [];

  return (
    <div className="app-content space-y-6">
      <PageHeader title="Doctor profile" />

      <div className="app-surface p-5 sm:p-6 space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden border border-line bg-brand-soft flex items-center justify-center shrink-0">
              {me?.photoUrl ? (
                <img
                  src={me.photoUrl}
                  alt={me?.name || "Doctor"}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-2xl font-bold text-brand">
                  {me?.name?.charAt(0) || "D"}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="app-section-title text-lg sm:text-xl">
                  {me?.name || "Doctor profile"}
                </h2>
                <StatusBadge tone={banner.tone}>{banner.label}</StatusBadge>
              </div>
              {me?.email && (
                <p className="text-sm text-muted mt-0.5 break-all">{me.email}</p>
              )}
              {profile.departmentName && (
                <p className="text-xs font-medium text-brand mt-1">
                  {profile.departmentName}
                  {profile.specialty ? ` · ${profile.specialty}` : ""}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Status Banner */}
        <div role="status" className={banner.noticeClass}>
          <p className="font-semibold text-sm">{banner.message}</p>
          {profile.status === "rejected" && profile.rejectionReason && (
            <p className="text-sm mt-1">
              <span className="font-semibold">Reason:</span>{" "}
              {profile.rejectionReason}
            </p>
          )}
        </div>

        {/* Profile Form */}
        <form onSubmit={handleSaveProfile} className="space-y-5" noValidate>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="app-section-title">Professional details</h3>
            {profile.status === "approved" && (
              <p className="text-xs text-warn">
                Changing degrees or BMDC registration moves an approved profile back to review.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <Field
              id="doc-department"
              label="Department"
              error={fieldErrors.departmentId}
              hint={
                deptsError
                  ? "Could not load departments."
                  : !deptsLoading && departments.length === 0
                    ? "No departments are available yet."
                    : undefined
              }
            >
              <select
                id="doc-department"
                className="app-input"
                value={form.departmentId}
                aria-invalid={fieldErrors.departmentId ? "true" : undefined}
                disabled={saveProfileMutation.isPending || deptsLoading}
                onChange={(e) => updateField("departmentId", e.target.value)}
              >
                <option value="">
                  {deptsLoading ? "Loading departments…" : "Select department"}
                </option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              {deptsError && (
                <button
                  type="button"
                  onClick={() => refetchDepts()}
                  className="app-link text-xs mt-1 justify-self-start"
                >
                  Retry loading departments
                </button>
              )}
            </Field>

            <Field
              id="doc-specialty"
              label="Specialty"
              error={fieldErrors.specialty}
            >
              <input
                id="doc-specialty"
                type="text"
                list="doctor-specialty-suggestions"
                maxLength={120}
                className="app-input"
                placeholder="e.g. Cardiology"
                value={form.specialty}
                aria-invalid={fieldErrors.specialty ? "true" : undefined}
                disabled={saveProfileMutation.isPending}
                onChange={(e) => updateField("specialty", e.target.value)}
              />
              <datalist id="doctor-specialty-suggestions">
                {SPECIALTY_SUGGESTIONS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </Field>

            <Field
              id="doc-degrees"
              label="Degrees"
              hint="Comma-separated qualifications (max 500 characters)"
              error={fieldErrors.degrees}
            >
              <input
                id="doc-degrees"
                type="text"
                maxLength={500}
                className="app-input"
                placeholder="e.g. MBBS, FCPS (Medicine)"
                value={form.degrees}
                aria-invalid={fieldErrors.degrees ? "true" : undefined}
                disabled={saveProfileMutation.isPending}
                onChange={(e) => updateField("degrees", e.target.value)}
              />
            </Field>

            <Field
              id="doc-bmdc"
              label="BMDC registration number"
              hint="3–20 letters, digits, or hyphens"
              error={fieldErrors.bmdcRegNo}
            >
              <input
                id="doc-bmdc"
                type="text"
                maxLength={20}
                className="app-input"
                placeholder="e.g. A-12345"
                value={form.bmdcRegNo}
                aria-invalid={fieldErrors.bmdcRegNo ? "true" : undefined}
                disabled={saveProfileMutation.isPending}
                onChange={(e) => updateField("bmdcRegNo", e.target.value)}
              />
            </Field>

            <Field
              id="doc-experience"
              label="Years of experience"
              hint="Whole number from 0 to 70"
              error={fieldErrors.experienceYears}
            >
              <input
                id="doc-experience"
                type="number"
                min={0}
                max={70}
                step={1}
                className="app-input"
                placeholder="e.g. 8"
                value={form.experienceYears}
                aria-invalid={fieldErrors.experienceYears ? "true" : undefined}
                disabled={saveProfileMutation.isPending}
                onChange={(e) => updateField("experienceYears", e.target.value)}
              />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field
                id="doc-consultation-fee"
                label="Consultation fee (BDT)"
                hint="Whole Taka (1–100,000)"
                error={fieldErrors.consultationFee}
              >
                <input
                  id="doc-consultation-fee"
                  type="number"
                  min={1}
                  max={100000}
                  step={1}
                  className="app-input"
                  placeholder="e.g. 1000"
                  value={form.consultationFee}
                  aria-invalid={fieldErrors.consultationFee ? "true" : undefined}
                  disabled={saveProfileMutation.isPending}
                  onChange={(e) => updateField("consultationFee", e.target.value)}
                />
              </Field>

              <Field
                id="doc-review-fee"
                label="Report review fee (BDT)"
                hint="Cannot exceed consultation fee"
                error={fieldErrors.reportReviewFee}
              >
                <input
                  id="doc-review-fee"
                  type="number"
                  min={1}
                  max={100000}
                  step={1}
                  className="app-input"
                  placeholder="e.g. 500"
                  value={form.reportReviewFee}
                  aria-invalid={fieldErrors.reportReviewFee ? "true" : undefined}
                  disabled={saveProfileMutation.isPending}
                  onChange={(e) => updateField("reportReviewFee", e.target.value)}
                />
              </Field>
            </div>
          </div>

          <Field
            id="doc-bio"
            label="Bio"
            hint="Optional short introduction (max 2000 characters)"
            error={fieldErrors.bio}
          >
            <textarea
              id="doc-bio"
              rows={4}
              maxLength={2000}
              className="app-input"
              placeholder="Write a short summary of your clinical background and focus areas…"
              value={form.bio}
              aria-invalid={fieldErrors.bio ? "true" : undefined}
              disabled={saveProfileMutation.isPending}
              onChange={(e) => updateField("bio", e.target.value)}
            />
          </Field>

          {saveError && (
            <div role="alert" className="app-notice app-notice-danger">
              {saveError}
            </div>
          )}
          {savedMsg && (
            <div role="status" className="app-notice app-notice-success">
              {savedMsg}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saveProfileMutation.isPending}
              className="app-action"
            >
              {saveProfileMutation.isPending ? "Saving profile…" : "Save profile"}
            </button>
          </div>
        </form>
      </div>

      {/* Weekly Schedule Editor */}
      <DoctorScheduleEditor schedules={profile.schedules} />

      {/* Certificates & Documents */}
      <DoctorDocumentsSection documents={profile.documents} />

      {/* Submit for review */}
      {canSubmitForReview && (
        <section className="app-surface p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="app-section-title">Submit for review</h3>
              <p className="text-sm text-muted mt-0.5">
                {missingList.length === 0
                  ? "All required details, schedule, and documents are saved. You are ready to submit for verification."
                  : "Save your professional details, at least one weekly schedule, and at least one certificate before submitting."}
              </p>
            </div>
            <button
              type="button"
              disabled={submitReviewMutation.isPending}
              onClick={() => {
                setSubmitError("");
                setSubmitMissing([]);
                submitReviewMutation.mutate();
              }}
              className="app-action"
            >
              {submitReviewMutation.isPending
                ? "Submitting…"
                : "Submit for review"}
            </button>
          </div>

          {submitError && (
            <div role="alert" className="app-notice app-notice-danger space-y-2">
              <p className="font-semibold">{submitError}</p>
              {submitMissing.length > 0 && (
                <div>
                  <p className="text-xs font-semibold mb-1">
                    Missing required items:
                  </p>
                  <ul className="list-disc list-inside space-y-0.5">
                    {submitMissing.map((item) => (
                      <li key={item}>{formatMissingField(item)}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {!submitError && missingList.length > 0 && (
            <div className="app-notice app-notice-warning space-y-1.5">
              <p className="font-semibold text-xs">
                Still needed before approval:
              </p>
              <ul className="list-disc list-inside space-y-0.5">
                {missingList.map((item) => (
                  <li key={item}>{formatMissingField(item)}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default DocProfile;
