import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import {
  HiOutlineCheckCircle,
  HiOutlineExclamationCircle,
} from "react-icons/hi2";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import useMe from "../Hooks/useMe";
import { ErrorState, LoadingState, PageHeader, StatusBadge } from "../UI";
import ProfilePhotoEditor from "./ProfilePhotoEditor";
import DoctorScheduleEditor from "../Doctor/DoctorScheduleEditor";
import BookingWindowSetting from "../Doctor/BookingWindowSetting";
import DoctorLeaves from "../Doctor/DoctorLeaves";
import DoctorAssistants from "../Doctor/DoctorAssistants";
import DoctorDocumentsSection from "../Doctor/DoctorDocumentsSection";
import DegreeSelect, { parseDegrees } from "../Doctor/DegreeSelect";
import confirmReviewPause from "../Doctor/confirmReviewPause";
import {
  BMDC_RE,
  formatMissingField as baseFormatMissingField,
  getChecklistState,
} from "../Doctor/doctorProfileUtils";
import { apiErrorMessage, formatTaka } from "../../utils/dhakaDate";
import { doctorDisplayName } from "../../utils/doctorName";

const formatMissingField = (key) =>
  key === "departmentId" || key === "specialty"
    ? "Specialty / department"
    : baseFormatMissingField(key);

const STATUS_BANNER = {
  draft: {
    noticeClass: "app-notice app-notice-warning",
    tone: "warning",
    label: "Draft",
    message: "Draft — complete every checklist item below and submit for review.",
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
    message: "Suspended — your profile is hidden from search and patients cannot book with you. Contact an administrator for assistance.",
  },
};

const SECTION_NAV = [
  { id: "section-status", label: "Status" },
  { id: "section-profile", label: "Profile details" },
  { id: "section-schedule", label: "Weekly schedule" },
  { id: "section-booking-window", label: "Advance booking" },
  { id: "section-leaves", label: "Days off" },
  { id: "section-assistants", label: "Assistants" },
  { id: "section-certificates", label: "Certificates" },
  { id: "section-checklist", label: "Submission checklist", checklistOnly: true },
];

const ERROR_FIELD_IDS = {
  departmentId: "doc-department",
  degrees: "doc-degrees",
  bmdcRegNo: "doc-bmdc",
  experienceYears: "doc-experience",
  consultationFee: "doc-consultation-fee",
  reportReviewFee: "doc-review-fee",
  bio: "doc-bio",
};

const toFormState = (p) => {
  const effective = p?.pendingChanges ? { ...p, ...p.pendingChanges } : p;
  return {
    departmentId: effective?.departmentId ?? "",
    degrees: parseDegrees(effective?.degrees).join(", "),
    bmdcRegNo: effective?.bmdcRegNo ?? "",
    experienceYears: effective?.experienceYears ?? "",
    consultationFee: effective?.consultationFee ?? "",
    reportReviewFee: effective?.reportReviewFee ?? "",
    bio: effective?.bio ?? "",
  };
};

const isWholeNumber = (v) => /^\d+$/.test(String(v).trim());

function validateAndBuildProfilePayload(form, currentProfile) {
  const errors = {};
  const payload = {};

  const dept = String(form.departmentId || "").trim();
  if (dept) {
    payload.departmentId = dept;
  } else if (currentProfile?.departmentId) {
    errors.departmentId = "Specialty cannot be cleared.";
  }

  const degreesList = parseDegrees(form.degrees);
  const degreesJoined = degreesList.join(", ");
  if (degreesList.length === 0) {
    errors.degrees = "Select at least one degree.";
  } else if (degreesJoined.length > 500) {
    errors.degrees = "Degrees must be 500 characters or fewer.";
  } else {
    payload.degrees = degreesJoined;
  }

  const bmdcRegNo = String(form.bmdcRegNo || "").trim();
  if (bmdcRegNo) {
    if (!BMDC_RE.test(bmdcRegNo)) {
      errors.bmdcRegNo = "BMDC registration must be 3–20 letters, digits, or hyphens.";
    } else {
      payload.bmdcRegNo = bmdcRegNo;
    }
  } else if (currentProfile?.bmdcRegNo) {
    errors.bmdcRegNo = "BMDC registration number cannot be empty.";
  }

  const expStr = String(form.experienceYears ?? "").trim();
  if (expStr !== "") {
    if (!isWholeNumber(expStr)) {
      errors.experienceYears = "Enter a whole number between 0 and 70.";
    } else {
      const n = Number(expStr);
      if (n < 0 || n > 70) {
        errors.experienceYears = "Years of experience must be between 0 and 70.";
      } else {
        payload.experienceYears = n;
      }
    }
  } else if (currentProfile?.experienceYears != null) {
    errors.experienceYears = "Years of experience cannot be empty.";
  }

  const feeStr = String(form.consultationFee ?? "").trim();
  if (feeStr !== "") {
    if (!isWholeNumber(feeStr)) {
      errors.consultationFee = "Enter a whole number in Taka (1–100,000).";
    } else {
      const n = Number(feeStr);
      if (n < 1 || n > 100000) {
        errors.consultationFee = "Consultation fee must be between 1 and 100,000 Taka.";
      } else {
        payload.consultationFee = n;
      }
    }
  } else if (currentProfile?.consultationFee != null) {
    errors.consultationFee = "Consultation fee cannot be empty.";
  }

  const reviewFeeStr = String(form.reportReviewFee ?? "").trim();
  if (reviewFeeStr !== "") {
    if (!isWholeNumber(reviewFeeStr)) {
      errors.reportReviewFee = "Enter a whole number in Taka (1–100,000).";
    } else {
      const n = Number(reviewFeeStr);
      if (n < 1 || n > 100000) {
        errors.reportReviewFee = "Report review fee must be between 1 and 100,000 Taka.";
      } else {
        payload.reportReviewFee = n;
      }
    }
  } else if (currentProfile?.reportReviewFee != null) {
    errors.reportReviewFee = "Report review fee cannot be empty.";
  }

  const effectiveFee = payload.consultationFee ?? currentProfile?.consultationFee;
  const effectiveReviewFee = payload.reportReviewFee ?? currentProfile?.reportReviewFee;
  if (
    !errors.consultationFee &&
    !errors.reportReviewFee &&
    effectiveFee != null &&
    effectiveReviewFee != null &&
    effectiveReviewFee > effectiveFee
  ) {
    errors.reportReviewFee = "Report review fee cannot exceed consultation fee.";
  }

  const bio = String(form.bio ?? "").trim();
  if (bio.length > 2000) {
    errors.bio = "Bio must be 2000 characters or fewer.";
  } else {
    payload.bio = bio;
  }

  return { errors, payload };
}

function buildPendingDiffItems(profile, departments) {
  const pc = profile?.pendingChanges;
  if (!pc || typeof pc !== "object") return [];
  const deptNameById = new Map(departments.map((d) => [d.id, d.name]));
  const items = [];

  if (pc.departmentId !== undefined) {
    items.push({
      key: "departmentId",
      label: "Specialty",
      current: profile.departmentName || "Not set",
      next: profile.pendingDepartmentName || deptNameById.get(pc.departmentId) || pc.departmentId,
    });
  } else if (pc.specialty !== undefined) {
    items.push({
      key: "specialty",
      label: "Specialty",
      current: profile.specialty || "Not set",
      next: pc.specialty,
    });
  }
  if (pc.degrees !== undefined) {
    items.push({
      key: "degrees",
      label: "Degrees",
      current: profile.degrees || "Not set",
      next: pc.degrees,
    });
  }
  if (pc.bmdcRegNo !== undefined) {
    items.push({
      key: "bmdcRegNo",
      label: "BMDC registration",
      current: profile.bmdcRegNo || "Not set",
      next: pc.bmdcRegNo,
    });
  }
  if (pc.experienceYears !== undefined) {
    items.push({
      key: "experienceYears",
      label: "Experience",
      current: profile.experienceYears != null ? `${profile.experienceYears} years` : "Not set",
      next: `${pc.experienceYears} years`,
    });
  }
  if (pc.consultationFee !== undefined) {
    items.push({
      key: "consultationFee",
      label: "Consultation fee",
      current: formatTaka(profile.consultationFee),
      next: formatTaka(pc.consultationFee),
    });
  }
  if (pc.reportReviewFee !== undefined) {
    items.push({
      key: "reportReviewFee",
      label: "Report review fee",
      current: formatTaka(profile.reportReviewFee),
      next: formatTaka(pc.reportReviewFee),
    });
  }
  if (pc.bio !== undefined) {
    items.push({
      key: "bio",
      label: "Bio",
      current: profile.bio ? profile.bio : "Empty",
      next: pc.bio ? pc.bio : "Empty",
    });
  }
  const daysLabel = (n) => (n === 1 ? "Today only" : `${n} days`);
  if (pc.bookingDays !== undefined) {
    items.push({
      key: "bookingDays",
      label: "Advance booking",
      current: daysLabel(profile.bookingDays),
      next: daysLabel(pc.bookingDays),
    });
  }
  if (pc.schedules !== undefined) {
    const workingDays = (list) => {
      const n = Array.isArray(list) ? list.length : 0;
      return `${n} working ${n === 1 ? "day" : "days"}`;
    };
    items.push({
      key: "schedules",
      label: "Weekly schedule",
      current: workingDays(profile.schedules),
      next: `${workingDays(pc.schedules)}, new hours`,
    });
  }
  return items;
}

function jumpToField(sectionId, focusId) {
  const target = (focusId && document.getElementById(focusId)) || document.getElementById(sectionId);
  if (!target) return;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  if (focusId) {
    const el = document.getElementById(focusId);
    if (el && typeof el.focus === "function") {
      setTimeout(() => el.focus({ preventScroll: true }), 180);
    }
  }
}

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
  const [withdrawError, setWithdrawError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitMissing, setSubmitMissing] = useState([]);
  const [activeSection, setActiveSection] = useState("section-status");
  // While a click-driven scroll runs, the observer would flip the highlight through
  // every section it passes, so it waits until the jump is over.
  const navLockUntil = useRef(0);
  const goToSection = (event, id) => {
    // A plain #hash link changes the URL, the router treats that as a navigation and
    // restores the old scroll, so the first click never moved. Scroll here instead.
    event.preventDefault();
    const target = document.getElementById(id);
    if (!target) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    // Hold the highlight until the scroll settles (scrollend), with a time cap for
    // browsers without that event or when the page cannot move at all.
    navLockUntil.current = Date.now() + 2000;
    // The observer reports a beat after the scroll stops, so release a little later.
    window.addEventListener("scrollend", () => { navLockUntil.current = Date.now() + 250; }, { once: true });
    setActiveSection(id);
    target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };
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

  const isReady = Boolean(profile && form);
  const canSubmitForReview =
    profile?.status === "draft" || profile?.status === "rejected";
  useEffect(() => {
    if (!isReady || typeof IntersectionObserver === "undefined") return undefined;
    const sections = SECTION_NAV.map((s) => document.getElementById(s.id)).filter(Boolean);
    if (sections.length === 0) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (Date.now() < navLockUntil.current) return;
        // The last sections are too short to reach the watched band, so at the very
        // bottom of the page the last one wins.
        const atBottom =
          window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
        if (atBottom) {
          setActiveSection(sections[sections.length - 1].id);
        } else if (visible.length > 0) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: "-20% 0px -65% 0px", threshold: 0 },
    );
    for (const sec of sections) observer.observe(sec);
    return () => observer.disconnect();
  }, [isReady, canSubmitForReview]);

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
      setWithdrawError("");
      if (updated.status === "approved") {
        setSavedMsg(
          updated.pendingChanges
            ? "Your changes have been submitted for admin review."
            : "No changes to submit.",
        );
      } else {
        setSavedMsg("Profile details saved.");
      }
    },
    onError: (err) => {
      setSavedMsg("");
      setSaveError(apiErrorMessage(err, "Could not save profile."));
    },
  });

  const withdrawChangesMutation = useMutation({
    mutationFn: async () => {
      await axiosSecure.delete("/doctor/me/profile/pending-changes");
    },
    onSuccess: async () => {
      setWithdrawError("");
      setSavedMsg("");
      setSaveError("");
      await queryClient.invalidateQueries({ queryKey: ["doctorProfile"] });
      const fresh = queryClient.getQueryData(["doctorProfile"]);
      setForm(fresh ? toFormState(fresh) : null);
    },
    onError: (err) => {
      setWithdrawError(apiErrorMessage(err, "Could not withdraw pending changes."));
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

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (saveProfileMutation.isPending) return;
    setSavedMsg("");
    setSaveError("");

    const effectiveProfile = profile?.pendingChanges
      ? { ...profile, ...profile.pendingChanges }
      : profile;
    const { errors, payload } = validateAndBuildProfilePayload(form, effectiveProfile);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      const firstKey = Object.keys(errors)[0];
      const focusId = ERROR_FIELD_IDS[firstKey];
      if (focusId) {
        const sectionId =
          firstKey === "consultationFee" || firstKey === "reportReviewFee"
            ? "section-fees"
            : "section-professional";
        jumpToField(sectionId, focusId);
      }
      return;
    }

    setFieldErrors({});
    const waiting = Boolean(profile?.pendingChanges && Object.keys(profile.pendingChanges).length > 0);
    if (!(await confirmReviewPause({ needsReview: profile?.status === "approved", alreadyWaiting: waiting }))) return;
    saveProfileMutation.mutate(payload);
  };

  const banner = STATUS_BANNER[profile.status] || STATUS_BANNER.draft;
  const checklist = getChecklistState(profile.missing);
  const missingCount = checklist.filter((item) => item.isMissing).length;
  const completedCount = checklist.length - missingCount;
  const dedupedSubmitMissing = [...new Set(submitMissing.map(formatMissingField))];
  const hasPendingChanges = Boolean(
    profile.pendingChanges && Object.keys(profile.pendingChanges).length > 0,
  );
  const pendingDiffItems = hasPendingChanges
    ? buildPendingDiffItems(profile, departments)
    : [];
  const isApproved = profile.status === "approved";

  const saveLabel = isApproved
    ? saveProfileMutation.isPending
      ? "Submitting changes…"
      : "Submit changes for review"
    : saveProfileMutation.isPending
      ? "Saving profile…"
      : "Save profile";

  return (
    <div className="app-content space-y-6">
      <PageHeader
        title="Doctor profile"
        description="Manage your verification details, fees, weekly clinic hours, and certificates."
      />

      <div className="lg:grid lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-6 lg:items-start space-y-6 lg:space-y-0">
        {/* Sticky desktop section index */}
        <aside className="hidden lg:block lg:sticky lg:top-24" aria-label="Section index">
          <nav className="app-surface p-2.5 space-y-1" aria-label="Profile sections">
            {SECTION_NAV.filter((item) => !item.checklistOnly || canSubmitForReview).map((item) => {
              const isActive = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={(e) => goToSection(e, item.id)}
                  className={`app-section-nav-link ${isActive ? "is-active" : ""}`}
                >
                  <span>{item.label}</span>
                  {item.id === "section-checklist" && missingCount > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-warn-soft text-warn text-xs font-semibold tabular-nums">
                      {missingCount}
                    </span>
                  )}
                </a>
              );
            })}
          </nav>
        </aside>

        {/* Main 5-section stack */}
        <div className="space-y-6 min-w-0">
          {/* 1. Status */}
          <section
            id="section-status"
            className="app-surface p-5 sm:p-6 space-y-5 scroll-mt-24"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="app-section-title">
                    {doctorDisplayName(me?.name)}
                  </h2>
                  <StatusBadge tone={banner.tone}>{banner.label}</StatusBadge>
                </div>
                <p className="text-sm text-muted mt-0.5">
                  Account status and requirements for patient listing.
                </p>
                {me?.email && (
                  <p className="text-xs text-muted mt-1 break-all">{me.email}</p>
                )}
              </div>
            </div>

            {/* Approved is already said by the badge; the notice is for states that need action. */}
            {profile.status !== "approved" && (
            <div role="status" className={banner.noticeClass}>
              <p className="font-semibold text-sm">{banner.message}</p>
              {profile.status === "rejected" && profile.rejectionReason && (
                <p className="text-sm mt-1.5">
                  <span className="font-semibold">Reason:</span>{" "}
                  {profile.rejectionReason}
                </p>
              )}
            </div>
            )}

            {/* Pending Profile Changes / Last Review Note */}
            {hasPendingChanges && (
              <div role="status" className="app-notice app-notice-warning space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <p className="font-semibold text-sm">
                    Your changes are waiting for admin approval. Patients still see your current profile, but can&apos;t book you until an admin approves them.
                  </p>
                  <button
                    type="button"
                    disabled={withdrawChangesMutation.isPending}
                    onClick={() => {
                      setWithdrawError("");
                      withdrawChangesMutation.mutate();
                    }}
                    className="app-action app-action-secondary app-action-sm shrink-0"
                  >
                    {withdrawChangesMutation.isPending ? "Withdrawing…" : "Withdraw changes"}
                  </button>
                </div>
                {pendingDiffItems.length > 0 && (
                  <ul className="space-y-1 text-xs border-t border-[#f3dfbd] pt-2">
                    {pendingDiffItems.map((item) => (
                      <li key={item.key} className="break-words">
                        <span className="font-semibold">{item.label}:</span>{" "}
                        <span className="text-muted">{item.current}</span>{" "}
                        <span aria-hidden="true">→</span>{" "}
                        <span className="font-semibold">{item.next}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {withdrawError && (
                  <p role="alert" className="app-error-text">
                    {withdrawError}
                  </p>
                )}
              </div>
            )}

            {!hasPendingChanges && profile.changesReviewNote && (
              <div role="status" className="app-notice app-notice-danger">
                <p className="text-sm font-semibold">
                  Your last changes were not approved: {profile.changesReviewNote}
                </p>
              </div>
            )}

            {canSubmitForReview && (
              <div className="pt-3 border-t border-line">
                <p className="text-sm">
                  <a href="#section-checklist" onClick={(e) => goToSection(e, "section-checklist")} className="app-link">
                    Complete the checklist at the bottom of this page, then submit for review.
                  </a>
                </p>
              </div>
            )}
          </section>

          {/* 2. Profile details (Photo + Professional details + Fees) */}
          <section
            id="section-profile"
            className="app-surface p-5 sm:p-6 space-y-6 scroll-mt-24"
          >
            <div>
              <h2 className="app-section-title">Profile details</h2>
              <p className="text-sm text-muted mt-0.5">
                Your photo, specialty, qualifications, fees, and clinical bio shown to patients.
              </p>
            </div>

            <div id="section-photo" className="scroll-mt-24 pb-6 border-b border-line">
              <ProfilePhotoEditor embedded />
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-6" noValidate>
              <div id="section-professional" className="space-y-5 scroll-mt-24">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <Field
                    id="doc-department"
                    label="Specialty"
                    error={fieldErrors.departmentId}
                    hint={
                      deptsError
                        ? "Could not load specialties."
                        : !deptsLoading && departments.length === 0
                          ? "No specialties are available yet."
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
                        {deptsLoading ? "Loading specialties…" : "Select specialty"}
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
                        Retry loading specialties
                      </button>
                    )}
                  </Field>

                  <Field
                    id="doc-degrees"
                    label="Degrees"
                    hint="Select one or more degrees or add a custom qualification"
                    error={fieldErrors.degrees}
                  >
                    <DegreeSelect
                      id="doc-degrees"
                      value={form.degrees}
                      invalid={Boolean(fieldErrors.degrees)}
                      disabled={saveProfileMutation.isPending}
                      onChange={(next) => updateField("degrees", next)}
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
                      className="app-input tabular-nums"
                      placeholder="e.g. 8"
                      value={form.experienceYears}
                      aria-invalid={fieldErrors.experienceYears ? "true" : undefined}
                      disabled={saveProfileMutation.isPending}
                      onChange={(e) => updateField("experienceYears", e.target.value)}
                    />
                  </Field>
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
              </div>

              <div id="section-fees" className="border-t border-line pt-6 space-y-5 scroll-mt-24">
                <div>
                  <h3 className="text-base font-semibold text-ink">Fees</h3>
                  <p className="text-sm text-muted mt-0.5">
                    Set your consultation and follow-up report review fees in Bangladeshi Taka.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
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
                      className="app-input tabular-nums"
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
                      className="app-input tabular-nums"
                      placeholder="e.g. 500"
                      value={form.reportReviewFee}
                      aria-invalid={fieldErrors.reportReviewFee ? "true" : undefined}
                      disabled={saveProfileMutation.isPending}
                      onChange={(e) => updateField("reportReviewFee", e.target.value)}
                    />
                  </Field>
                </div>
              </div>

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
                  {saveLabel}
                </button>
              </div>
            </form>
          </section>

          {/* 3. Weekly Schedule Editor */}
          <DoctorScheduleEditor
            key={profile.pendingChanges?.schedules ? "pending" : "live"}
            id="section-schedule"
            schedules={profile.schedules}
            upcomingSchedule={profile.upcomingSchedule}
            pendingSchedules={profile.pendingChanges?.schedules ?? null}
            needsReview={isApproved}
            hasPendingChanges={hasPendingChanges}
          />

          {/* 3a. Advance booking */}
          <BookingWindowSetting
            id="section-booking-window"
            bookingDays={profile.bookingDays}
            pendingDays={profile.pendingChanges?.bookingDays ?? null}
            needsReview={isApproved}
            hasPendingChanges={hasPendingChanges}
          />

          {/* 3b. Days off */}
          <DoctorLeaves id="section-leaves" bookingDays={profile.bookingDays} />

          {/* 3c. Assistants */}
          <DoctorAssistants id="section-assistants" />

          {/* 4. Certificates & Documents */}
          <DoctorDocumentsSection id="section-certificates" documents={profile.documents} />

          {/* 5. Submission checklist (draft / rejected) */}
          {canSubmitForReview && (
            <section
              id="section-checklist"
              className="app-surface p-5 sm:p-6 space-y-4 scroll-mt-24"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="app-section-title">Submission checklist</h2>
                  <p className="text-sm text-muted mt-0.5 tabular-nums">
                    {completedCount} of {checklist.length} completed
                    {missingCount > 0
                      ? " — select any missing item to jump to its field."
                      : " — ready to submit for verification."}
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

              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="list">
                {checklist.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => jumpToField(item.sectionId, item.focusId)}
                      className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-[10px] border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        item.isMissing
                          ? "bg-warn-soft/70 border-[#f0d7ac] text-ink hover:bg-warn-soft"
                          : "bg-canvas/60 border-line text-ink hover:bg-canvas"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {item.isMissing ? (
                          <HiOutlineExclamationCircle
                            className="w-5 h-5 text-warn shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <HiOutlineCheckCircle
                            className="w-5 h-5 text-[#1f6f4a] shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span className="text-sm font-medium truncate">
                          {item.label}
                        </span>
                      </span>
                      <span
                        className={`text-xs font-semibold shrink-0 ${
                          item.isMissing ? "text-warn" : "text-[#1f6f4a]"
                        }`}
                      >
                        {item.isMissing ? "Missing" : "Done"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>

              {submitError && (
                <div role="alert" className="app-notice app-notice-danger space-y-2">
                  <p className="font-semibold">{submitError}</p>
                  {dedupedSubmitMissing.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold mb-1">
                        Missing required items:
                      </p>
                      <ul className="list-disc list-inside space-y-0.5">
                        {dedupedSubmitMissing.map((label) => (
                          <li key={label}>{label}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};

export default DocProfile;
