/* eslint-disable react/prop-types */
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import useMe from "../Hooks/useMe";
import { ErrorState, LoadingState, StatusBadge } from "../UI";
import DoctorScheduleEditor from "../Doctor/DoctorScheduleEditor";
import DoctorDocumentsSection from "../Doctor/DoctorDocumentsSection";
import {
  SPECIALTY_SUGGESTIONS,
  formatMissingField,
  validateAndBuildProfilePayload,
} from "../Doctor/doctorProfileUtils";
import { apiErrorMessage } from "../../utils/dhakaDate";

const inputCls =
  "w-full px-4 py-3 rounded-xl bg-white border border-slate-300 text-slate-700 placeholder:text-slate-400 focus:ring-2 focus:ring-teal-400 outline-none disabled:bg-slate-100 disabled:text-slate-500";

const STATUS_BANNER = {
  draft: {
    alertClass: "alert-warning",
    tone: "warning",
    label: "Draft",
    message: "Draft — complete your profile and submit for review",
  },
  pending: {
    alertClass: "alert-info",
    tone: "warning",
    label: "Under review",
    message: "Under review — an administrator is reviewing your profile and credentials.",
  },
  rejected: {
    alertClass: "alert-error",
    tone: "danger",
    label: "Rejected",
    message: "Your profile submission was rejected. Update the details below and resubmit for review.",
  },
  approved: {
    alertClass: "alert-success",
    tone: "success",
    label: "Approved",
    message: "Approved — your profile is active and visible to patients.",
  },
  suspended: {
    alertClass: "alert-error",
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

const Field = ({ label, hint, error, children }) => (
  <div>
    <label className="text-sm font-medium text-slate-700 mb-1 block">
      {label}
    </label>
    {children}
    {hint && !error && <p className="text-xs text-slate-500 mt-1">{hint}</p>}
    {error && (
      <p role="alert" className="text-xs text-red-600 mt-1">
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
    return <LoadingState label="Loading doctor profile" />;
  }

  if (profileError || !profile) {
    return (
      <div className="max-w-5xl mx-auto p-6">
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
    return <LoadingState label="Loading doctor profile" />;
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
    <div className="max-w-5xl mx-auto p-4 md:p-6 space-y-6">
      <div className="rounded-3xl border border-slate-200 bg-white/80 backdrop-blur-xl shadow-lg p-6 md:p-8 space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-6">
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-teal-100 shadow-sm bg-slate-100 flex items-center justify-center shrink-0">
              {me?.photoUrl ? (
                <img
                  src={me.photoUrl}
                  alt={me?.name || "Doctor"}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-2xl font-bold text-teal-700">
                  {me?.name?.charAt(0) || "D"}
                </span>
              )}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-2xl font-bold text-slate-800">
                  {me?.name || "Doctor Profile"}
                </h2>
                <StatusBadge tone={banner.tone}>{banner.label}</StatusBadge>
              </div>
              {me?.email && (
                <p className="text-sm text-slate-500 mt-0.5">{me.email}</p>
              )}
              {profile.departmentName && (
                <p className="text-xs font-medium text-teal-700 mt-1">
                  {profile.departmentName}
                  {profile.specialty ? ` · ${profile.specialty}` : ""}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Status Banner */}
        <div role="status" className={`alert ${banner.alertClass}`}>
          <div>
            <p className="font-semibold text-sm">{banner.message}</p>
            {profile.status === "rejected" && profile.rejectionReason && (
              <p className="text-sm mt-1">
                <span className="font-semibold">Reason:</span>{" "}
                {profile.rejectionReason}
              </p>
            )}
          </div>
        </div>

        {/* Profile Form */}
        <form onSubmit={handleSaveProfile} className="space-y-5" noValidate>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-slate-800">
              Professional Details
            </h3>
            {profile.status === "approved" && (
              <p className="text-xs text-amber-700">
                Changing degrees or BMDC registration moves an approved profile back to review.
              </p>
            )}
          </div>

          <div className="grid md:grid-cols-2 gap-5">
            <Field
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
                className={inputCls}
                value={form.departmentId}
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
                  className="text-xs text-teal-700 underline mt-1"
                >
                  Retry loading departments
                </button>
              )}
            </Field>

            <Field label="Specialty" error={fieldErrors.specialty}>
              <input
                type="text"
                list="doctor-specialty-suggestions"
                maxLength={120}
                className={inputCls}
                placeholder="e.g. Cardiology"
                value={form.specialty}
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
              label="Degrees"
              hint="Comma-separated qualifications (max 500 characters)"
              error={fieldErrors.degrees}
            >
              <input
                type="text"
                maxLength={500}
                className={inputCls}
                placeholder="e.g. MBBS, FCPS (Medicine)"
                value={form.degrees}
                disabled={saveProfileMutation.isPending}
                onChange={(e) => updateField("degrees", e.target.value)}
              />
            </Field>

            <Field
              label="BMDC registration number"
              hint="3–20 letters, digits, or hyphens"
              error={fieldErrors.bmdcRegNo}
            >
              <input
                type="text"
                maxLength={20}
                className={inputCls}
                placeholder="e.g. A-12345"
                value={form.bmdcRegNo}
                disabled={saveProfileMutation.isPending}
                onChange={(e) => updateField("bmdcRegNo", e.target.value)}
              />
            </Field>

            <Field
              label="Years of experience"
              hint="Whole number from 0 to 70"
              error={fieldErrors.experienceYears}
            >
              <input
                type="number"
                min={0}
                max={70}
                step={1}
                className={inputCls}
                placeholder="e.g. 8"
                value={form.experienceYears}
                disabled={saveProfileMutation.isPending}
                onChange={(e) => updateField("experienceYears", e.target.value)}
              />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field
                label="Consultation fee (BDT)"
                hint="Whole Taka (1–100,000)"
                error={fieldErrors.consultationFee}
              >
                <input
                  type="number"
                  min={1}
                  max={100000}
                  step={1}
                  className={inputCls}
                  placeholder="e.g. 1000"
                  value={form.consultationFee}
                  disabled={saveProfileMutation.isPending}
                  onChange={(e) => updateField("consultationFee", e.target.value)}
                />
              </Field>

              <Field
                label="Report review fee (BDT)"
                hint="Cannot exceed consultation fee"
                error={fieldErrors.reportReviewFee}
              >
                <input
                  type="number"
                  min={1}
                  max={100000}
                  step={1}
                  className={inputCls}
                  placeholder="e.g. 500"
                  value={form.reportReviewFee}
                  disabled={saveProfileMutation.isPending}
                  onChange={(e) => updateField("reportReviewFee", e.target.value)}
                />
              </Field>
            </div>
          </div>

          <Field
            label="Bio"
            hint="Optional short introduction (max 2000 characters)"
            error={fieldErrors.bio}
          >
            <textarea
              rows={4}
              maxLength={2000}
              className={inputCls}
              placeholder="Write a short summary of your clinical background and focus areas…"
              value={form.bio}
              disabled={saveProfileMutation.isPending}
              onChange={(e) => updateField("bio", e.target.value)}
            />
          </Field>

          {saveError && (
            <p role="alert" className="text-sm text-red-700">
              {saveError}
            </p>
          )}
          {savedMsg && (
            <p role="status" className="text-sm text-emerald-700">
              {savedMsg}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saveProfileMutation.isPending}
              className="px-6 py-2.5 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-indigo-500 via-blue-500 to-teal-500 hover:opacity-90 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saveProfileMutation.isPending ? "Saving profile…" : "Save Profile"}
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
        <section className="rounded-2xl border border-slate-200 bg-white/80 p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-bold text-slate-800">
                Submit for Review
              </h3>
              <p className="text-sm text-slate-500 mt-0.5">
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
              className="px-6 py-3 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitReviewMutation.isPending
                ? "Submitting…"
                : "Submit for review"}
            </button>
          </div>

          {submitError && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-2">
              <p className="font-semibold">{submitError}</p>
              {submitMissing.length > 0 && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-red-700 mb-1">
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
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-900">
              <p className="font-semibold text-xs uppercase tracking-wide mb-1.5">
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
