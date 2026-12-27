import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import { HiOutlineMagnifyingGlass, HiOutlineXMark } from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import Pagination from "../../component/Admin/Pagination";
import AdminDoctorAssistants from "../../component/Admin/AdminDoctorAssistants";
import AdminDoctorReviews from "../../component/Admin/AdminDoctorReviews";
import { formatOrderDateSummary } from "../../component/Admin/adminTime";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import {
  WEEKDAYS,
  addDays,
  apiErrorMessage,
  dhakaToday,
  formatDateLabel,
  formatTaka,
} from "../../utils/dhakaDate";
import { formatLongDate } from "../../utils/appointmentDisplay";
import { doctorDisplayName, getInitials } from "../../utils/doctorName";
import { POPUP_BLOCKED_MESSAGE } from "../../utils/records";
import { formatRange12 } from "../../utils/time12";

const STATUS_TABS = [
  ["pending", "Pending"],
  ["approved", "Approved"],
  ["rejected", "Rejected"],
  ["suspended", "Suspended"],
  ["draft", "Draft"],
];

const PAGE_LIMIT = 20;

const VALID_TABS = new Set([...STATUS_TABS.map(([v]) => v), "changes"]);

const STATUS_TONE = {
  draft: "neutral",
  pending: "warning",
  approved: "success",
  rejected: "danger",
  suspended: "danger",
};

const STATUS_LABEL = {
  draft: "Draft",
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
};

const MIME_LABEL = {
  "application/pdf": "PDF",
  "image/jpeg": "JPEG",
  "image/png": "PNG",
};

const CHANGE_FIELD_LABELS = {
  departmentId: "Specialty",
  specialty: "Specialty",
  degrees: "Degrees",
  bmdcRegNo: "BMDC registration",
  experienceYears: "Experience",
  consultationFee: "Consultation fee",
  reportReviewFee: "Report review fee",
  bio: "Bio",
};

function formatChangeRows(req) {
  const current = req?.current || {};
  const pending = req?.pending || {};
  const rows = [];

  if (pending.departmentId !== undefined) {
    rows.push({
      key: "departmentId",
      label: "Specialty",
      before: current.departmentName || "Not set",
      after: pending.departmentName || pending.departmentId,
    });
  } else if (pending.specialty !== undefined) {
    rows.push({
      key: "specialty",
      label: "Specialty",
      before: current.specialty || "Not set",
      after: pending.specialty,
    });
  }

  for (const key of [
    "degrees",
    "bmdcRegNo",
    "experienceYears",
    "consultationFee",
    "reportReviewFee",
    "bio",
  ]) {
    if (pending[key] === undefined) continue;
    let before = current[key];
    let after = pending[key];
    if (key === "consultationFee" || key === "reportReviewFee") {
      before = formatTaka(before);
      after = formatTaka(after);
    } else if (key === "experienceYears") {
      before = before != null ? `${before} years` : "Not set";
      after = `${after} years`;
    } else if (key === "bio") {
      before = before || "Empty";
      after = after || "Empty";
    } else {
      before = before || "Not set";
      after = after || "Not set";
    }
    rows.push({ key, label: CHANGE_FIELD_LABELS[key], before, after });
  }

  // Booking settings: patients cannot book this doctor until these are approved.
  const daysLabel = (n) => (n === 1 ? "Today only" : n != null ? `${n} days` : "Not set");
  if (pending.bookingDays !== undefined) {
    rows.push({
      key: "bookingDays",
      label: "Advance booking",
      before: daysLabel(current.bookingDays),
      after: daysLabel(pending.bookingDays),
    });
  }
  if (pending.schedules !== undefined) {
    rows.push({
      key: "schedules",
      label: "Weekly schedule",
      before: scheduleLines(current.schedules),
      after: scheduleLines(pending.schedules),
    });
  }
  return rows;
}

// One line per working day, Saturday first, as the hospital week runs.
const SCHEDULE_ORDER = [6, 0, 1, 2, 3, 4, 5];
function scheduleLines(list) {
  if (!Array.isArray(list) || list.length === 0) return "No working days";
  const byDay = new Map(list.map((s) => [s.weekday, s]));
  return SCHEDULE_ORDER.filter((wd) => byDay.has(wd))
    .map((wd) => {
      const s = byDay.get(wd);
      const range = formatRange12(s.startTime, s.endTime) || `${s.startTime} – ${s.endTime}`;
      return `${WEEKDAYS[wd].slice(0, 3)} ${range}, up to ${s.maxPatients}`;
    })
    .join("\n");
}

function DoctorAvatarTile({ name, photoUrl, size = "md" }) {
  const [failed, setFailed] = useState(false);
  const sizeClass = size === "lg" ? "w-14 h-14 text-base" : "w-11 h-11 text-sm";

  useEffect(() => {
    setFailed(false);
  }, [photoUrl]);

  if (photoUrl && !failed) {
    return (
      <img
        src={photoUrl}
        alt={name}
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-[10px] object-cover object-top border border-line bg-canvas shrink-0`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} rounded-[10px] bg-brand-soft border border-[rgb(20_125_120/0.2)] text-brand-strong flex items-center justify-center font-display font-bold shrink-0 select-none`}
    >
      {getInitials(name, "D")}
    </div>
  );
}

const formatSubmittedLabel = (iso) => {
  if (!iso) return "Not submitted";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "Not submitted";
  return formatDateLabel(dhakaToday(dt));
};

// A thin top edge carries the status, so mixed search results read at a glance.
const STATUS_EDGE = {
  draft: "bg-[#c9d3d1]",
  pending: "bg-[#e0952b]",
  approved: "bg-[#1f6f4a]",
  rejected: "bg-[#c8504f]",
  suspended: "bg-[#a33d3d]",
};

function DoctorCard({ doc, onReview, actions }) {
  const specialtyText = [doc.specialty, doc.departmentName].filter(Boolean).join(" · ");
  return (
    <li className="relative flex flex-col overflow-hidden rounded-[14px] border border-line bg-surface shadow-[var(--card-shadow)]">
      <span className={`h-1 w-full ${STATUS_EDGE[doc.status] || "bg-line"}`} aria-hidden="true" />
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex items-start gap-3.5">
          <DoctorAvatarTile name={doc.name} photoUrl={doc.photoUrl} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[16px] font-semibold text-ink">{doctorDisplayName(doc.name)}</h2>
            <p className="mt-0.5 truncate text-[14px] text-ink/80">{specialtyText || "Specialty not set"}</p>
            <div className="mt-2">
              <StatusBadge tone={STATUS_TONE[doc.status]}>{STATUS_LABEL[doc.status] || doc.status}</StatusBadge>
            </div>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-[10px] bg-canvas px-3.5 py-3 text-[13px]">
          <div className="min-w-0">
            <dt className="text-muted">BMDC number</dt>
            <dd className="truncate font-medium text-ink tabular-nums">{doc.bmdcRegNo || "Not provided"}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-muted">Submitted</dt>
            <dd className="truncate font-medium text-ink tabular-nums">{formatSubmittedLabel(doc.submittedAt)}</dd>
          </div>
          <div className="col-span-2 min-w-0">
            <dt className="text-muted">Email</dt>
            <dd className="truncate font-medium text-ink" title={doc.email || undefined}>
              {doc.email || "Not provided"}
            </dd>
          </div>
        </dl>

        <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <button type="button" onClick={onReview} className="app-action app-action-secondary app-action-sm">
            Review
          </button>
          {actions}
        </div>
      </div>
    </li>
  );
}

function AdminDoctorLeaves({ doctorId }) {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const today = dhakaToday();
  const maxDate = addDays(today, 180);

  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [formError, setFormError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [removingIds, setRemovingIds] = useState(() => new Set());

  const {
    data: leaves = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["adminDoctorLeaves", doctorId],
    queryFn: async () =>
      (await axiosSecure.get(`/admin/doctors/${doctorId}/leaves`)).data,
  });

  const addMutation = useMutation({
    mutationFn: async ({ date: targetDate, reason: targetReason, cancelBookings }) => {
      const body = { date: targetDate, reason: targetReason };
      if (cancelBookings) body.cancelBookings = true;
      return (await axiosSecure.post(`/admin/doctors/${doctorId}/leaves`, body)).data;
    },
    onSuccess: (res) => {
      setDate("");
      setReason("");
      setFormError("");
      queryClient.invalidateQueries({ queryKey: ["adminDoctorLeaves", doctorId] });
      const cancelled = res?.cancelled ?? 0;
      setSavedMsg(
        cancelled > 0
          ? `Day off added. ${cancelled} ${cancelled === 1 ? "visit" : "visits"} cancelled.`
          : "Day off added.",
      );
    },
    onError: async (err, variables) => {
      setSavedMsg("");
      const apiErr = err?.response?.data?.error;
      if (apiErr?.code === "leave_has_bookings" && !variables?.cancelBookings) {
        const count = apiErr.details?.count ?? 0;
        const patientWord = count === 1 ? "patient is" : "patients are";
        const result = await Swal.fire({
          title: "Patients are booked on this day",
          text: `${count} ${patientWord} booked on ${formatLongDate(variables.date)}. Their visits will be cancelled.`,
          icon: "warning",
          showCancelButton: true,
          confirmButtonColor: "#a33d3d",
          cancelButtonColor: "#52686d",
          confirmButtonText: "Cancel visits and add day off",
          cancelButtonText: "Keep the day",
        });
        if (result.isConfirmed) {
          addMutation.mutate({ ...variables, cancelBookings: true });
        }
        return;
      }
      setFormError(apiErrorMessage(err, "Could not add day off."));
    },
  });

  const removeMutation = useMutation({
    mutationFn: async (leaveId) => {
      await axiosSecure.delete(`/admin/doctors/${doctorId}/leaves/${leaveId}`);
    },
    onMutate: (leaveId) => {
      setRemovingIds((prev) => new Set(prev).add(leaveId));
    },
    onSuccess: () => {
      setFormError("");
      setSavedMsg("Day off removed.");
      queryClient.invalidateQueries({ queryKey: ["adminDoctorLeaves", doctorId] });
    },
    onError: (err) => {
      Swal.fire({
        title: "Could not remove",
        text: apiErrorMessage(err, "Could not remove this day off."),
        icon: "error",
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: (_data, _err, leaveId) => {
      setRemovingIds((prev) => {
        const next = new Set(prev);
        next.delete(leaveId);
        return next;
      });
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (addMutation.isPending) return;
    setSavedMsg("");
    setFormError("");

    if (!date) {
      setFormError("Select a date.");
      return;
    }
    if (date < today || date > maxDate) {
      setFormError(
        `Select a date between ${formatDateLabel(today)} and ${formatDateLabel(maxDate)}.`,
      );
      return;
    }
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) {
      setFormError("Reason must be between 5 and 200 characters.");
      return;
    }
    if (trimmedReason.length > 200) {
      setFormError("Reason must be 200 characters or fewer.");
      return;
    }

    addMutation.mutate({ date, reason: trimmedReason });
  };

  const handleRemove = async (leave) => {
    const result = await Swal.fire({
      title: "Reopen date?",
      text: `Reopen ${formatLongDate(leave.date)} for booking?`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#147d78",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Reopen date",
      cancelButtonText: "Keep day off",
    });
    if (result.isConfirmed) {
      removeMutation.mutate(leave.id);
    }
  };

  return (
    <div className="space-y-3">
      <div>
        <h4 className="text-[15px] font-semibold text-ink">Days off</h4>
        <p className="text-xs text-muted mt-0.5">
          Use this when a doctor needs an emergency day off beyond their own limit.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid gap-3 sm:grid-cols-2 rounded-[12px] border border-line bg-canvas/70 p-4"
        noValidate
      >
        <div className="app-field">
          <label htmlFor="admin-leave-date" className="app-label">
            Date
          </label>
          <input
            id="admin-leave-date"
            type="date"
            min={today}
            max={maxDate}
            className="app-input tabular-nums"
            value={date}
            disabled={addMutation.isPending}
            onChange={(e) => {
              setDate(e.target.value);
              setFormError("");
              setSavedMsg("");
            }}
          />
        </div>

        <div className="app-field">
          <label htmlFor="admin-leave-reason" className="app-label">
            Reason (required)
          </label>
          <input
            id="admin-leave-reason"
            type="text"
            minLength={5}
            maxLength={200}
            required
            className="app-input"
            placeholder="Why the doctor cannot hold the session"
            value={reason}
            disabled={addMutation.isPending}
            onChange={(e) => {
              setReason(e.target.value);
              setFormError("");
              setSavedMsg("");
            }}
          />
        </div>

        {formError && (
          <div role="alert" className="sm:col-span-2 app-notice app-notice-danger">
            {formError}
          </div>
        )}
        {savedMsg && (
          <div role="status" className="sm:col-span-2 app-notice app-notice-success">
            {savedMsg}
          </div>
        )}

        <div className="sm:col-span-2 flex justify-end">
          <button
            type="submit"
            disabled={addMutation.isPending}
            className="app-action app-action-sm"
          >
            {addMutation.isPending ? "Adding…" : "Add day off"}
          </button>
        </div>
      </form>

      {isLoading ? (
        <LoadingState label="Loading days off" />
      ) : isError ? (
        <ErrorState
          title="Failed to load days off"
          description={apiErrorMessage(error, "Check your connection and try again.")}
          onRetry={refetch}
        />
      ) : leaves.length === 0 ? (
        <p className="text-sm text-muted">No upcoming days off.</p>
      ) : (
        <ul className="divide-y divide-line rounded-[12px] border border-line bg-white" role="list">
          {leaves.map((leave) => {
            const isRemoving = removingIds.has(leave.id);
            return (
              <li
                key={leave.id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-ink tabular-nums">
                      {formatLongDate(leave.date)}
                    </p>
                    {leave.emergency && (
                      <StatusBadge tone="danger">Emergency</StatusBadge>
                    )}
                  </div>
                  {leave.reason && (
                    <p className="text-sm text-muted break-words mt-0.5">
                      {leave.reason}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(leave)}
                  disabled={isRemoving}
                  className="app-action app-action-secondary app-action-sm shrink-0"
                >
                  {isRemoving ? "Removing…" : "Remove"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const DocList = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const statusFilter = VALID_TABS.has(tabParam) ? tabParam : "pending";
  const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
  const urlQ = (searchParams.get("q") || "").trim();
  const searching = urlQ.length > 0;

  const [searchInput, setSearchInput] = useState(urlQ);
  const searchTimer = useRef(null);
  const searchInputRef = useRef(null);

  // "/" jumps to the search box from anywhere on the page, unless typing elsewhere.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = document.activeElement;
      const typing =
        el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      if (typing) return;
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const lastWrittenQ = useRef(urlQ);

  // Back/forward or a tab click can change q in the URL; keep the box in step.
  useEffect(() => {
    if (urlQ !== lastWrittenQ.current) {
      if (searchTimer.current) clearTimeout(searchTimer.current);
      searchTimer.current = null;
      lastWrittenQ.current = urlQ;
      setSearchInput(urlQ);
    }
  }, [urlQ]);

  useEffect(() => () => searchTimer.current && clearTimeout(searchTimer.current), []);

  const writeQuery = (value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set("q", value);
    else next.delete("q");
    next.delete("page");
    lastWrittenQ.current = value;
    setSearchParams(next, { replace: true });
  };

  const handleSearchChange = (value) => {
    setSearchInput(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      searchTimer.current = null;
      writeQuery(value.trim());
    }, 300);
  };

  const handleClearSearch = () => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = null;
    setSearchInput("");
    writeQuery("");
  };

  const [selectedId, setSelectedId] = useState(null);
  const [openingDocId, setOpeningDocId] = useState(null);
  const [actingKey, setActingKey] = useState("");
  const [actingChangeKey, setActingChangeKey] = useState("");

  useEffect(() => {
    if (!selectedId) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setSelectedId(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selectedId]);

  const setTab = (nextTab) => {
    setSearchParams(nextTab === "pending" ? {} : { tab: nextTab }, {
      replace: true,
    });
  };

  const setPage = (nextPage) => {
    const next = new URLSearchParams(searchParams);
    if (nextPage <= 1) next.delete("page");
    else next.set("page", String(nextPage));
    setSearchParams(next, { replace: true });
  };

  const {
    data: doctorsData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["adminDoctors", searching ? "search" : statusFilter, page, urlQ],
    enabled: searching || statusFilter !== "changes",
    queryFn: async () =>
      (
        await axiosSecure.get("/admin/doctors", {
          params: searching
            ? { q: urlQ, page, limit: PAGE_LIMIT }
            : { status: statusFilter, page, limit: PAGE_LIMIT },
        })
      ).data,
  });

  const { data: countsFallback } = useQuery({
    queryKey: ["adminDoctorCounts"],
    enabled: statusFilter === "changes" && !searching,
    queryFn: async () =>
      (
        await axiosSecure.get("/admin/doctors", {
          params: { limit: 1 },
        })
      ).data.counts,
  });

  const doctors = doctorsData?.items || [];
  const countsKnown = Boolean(doctorsData?.counts ?? countsFallback);
  const counts = doctorsData?.counts ?? countsFallback ?? {};
  const statusCounts = {
    pending: counts.pending ?? 0,
    approved: counts.approved ?? 0,
    rejected: counts.rejected ?? 0,
    suspended: counts.suspended ?? 0,
    draft: Math.max(
      0,
      (counts.all ?? 0) -
        (counts.pending ?? 0) -
        (counts.approved ?? 0) -
        (counts.rejected ?? 0) -
        (counts.suspended ?? 0),
    ),
  };

  const {
    data: changeRequests = [],
    isLoading: changesLoading,
    isError: changesError,
    error: changesErrObj,
    refetch: refetchChanges,
  } = useQuery({
    queryKey: ["adminDoctorChangeRequests"],
    queryFn: async () =>
      (await axiosSecure.get("/admin/doctors/change-requests")).data,
  });

  const {
    data: detail,
    isLoading: detailLoading,
    isError: detailError,
    error: detailErrObj,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ["adminDoctor", selectedId],
    enabled: Boolean(selectedId),
    queryFn: async () =>
      (await axiosSecure.get(`/admin/doctors/${selectedId}`)).data,
  });

  const actionMutation = useMutation({
    mutationFn: async ({ id, action, reason }) => {
      if (action === "reject") {
        return (
          await axiosSecure.post(`/admin/doctors/${id}/reject`, { reason })
        ).data;
      }
      return (await axiosSecure.post(`/admin/doctors/${id}/${action}`)).data;
    },
    onMutate: ({ id, action }) => setActingKey(`${id}:${action}`),
    onSuccess: async (updated, { action }) => {
      queryClient.invalidateQueries({ queryKey: ["adminDoctors"] });
      queryClient.invalidateQueries({ queryKey: ["adminDoctorCounts"] });
      queryClient.invalidateQueries({ queryKey: ["adminDoctor", updated.id] });
      queryClient.invalidateQueries({ queryKey: ["adminStats"] });
      const pastTense = {
        approve: "approved",
        reject: "rejected",
        suspend: "suspended",
        reinstate: "reinstated",
      }[action];
      await Swal.fire({
        icon: "success",
        title: "Doctor updated",
        text: `Doctor profile has been ${pastTense}.`,
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err, { id }) => {
      if (err?.response?.status === 409) {
        queryClient.invalidateQueries({ queryKey: ["adminDoctors"] });
        queryClient.invalidateQueries({ queryKey: ["adminDoctorCounts"] });
        queryClient.invalidateQueries({ queryKey: ["adminDoctor", id] });
      }
      Swal.fire({
        icon: "error",
        title: "Action failed",
        text: apiErrorMessage(err, "Could not update doctor status."),
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setActingKey(""),
  });

  const changeActionMutation = useMutation({
    mutationFn: async ({ id, action, note }) => {
      if (action === "reject") {
        return (
          await axiosSecure.post(`/admin/doctors/${id}/changes/reject`, {
            note,
          })
        ).data;
      }
      return (
        await axiosSecure.post(`/admin/doctors/${id}/changes/approve`)
      ).data;
    },
    onMutate: ({ id, action }) => setActingChangeKey(`${id}:${action}`),
    onSuccess: async (updated, { action }) => {
      queryClient.invalidateQueries({ queryKey: ["adminDoctorChangeRequests"] });
      queryClient.invalidateQueries({ queryKey: ["adminDoctors"] });
      queryClient.invalidateQueries({ queryKey: ["adminDoctorCounts"] });
      queryClient.invalidateQueries({ queryKey: ["adminDoctor", updated.id] });
      queryClient.invalidateQueries({ queryKey: ["adminStats"] });
      await Swal.fire({
        icon: "success",
        title: action === "approve" ? "Changes approved" : "Changes rejected",
        text:
          action === "approve"
            ? "The doctor's updated profile details are now live."
            : "The requested changes were declined and the doctor has been notified.",
        confirmButtonColor: "#147d78",
      });
    },
    onError: (err, { id }) => {
      if (err?.response?.status === 409) {
        queryClient.invalidateQueries({ queryKey: ["adminDoctorChangeRequests"] });
        queryClient.invalidateQueries({ queryKey: ["adminDoctors"] });
        queryClient.invalidateQueries({ queryKey: ["adminDoctorCounts"] });
        queryClient.invalidateQueries({ queryKey: ["adminDoctor", id] });
      }
      Swal.fire({
        icon: "error",
        title: "Action failed",
        text: apiErrorMessage(err, "Could not process profile change request."),
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setActingChangeKey(""),
  });

  const handleChangeAction = async (req, action) => {
    if (changeActionMutation.isPending) return;

    if (action === "reject") {
      const result = await Swal.fire({
        title: "Reject profile changes?",
        text: `Provide a reason for rejecting ${doctorDisplayName(req.name)}'s changes.`,
        input: "textarea",
        inputPlaceholder: "Explain what needs to be corrected…",
        inputAttributes: {
          maxlength: "500",
          "aria-label": "Rejection note",
        },
        showCancelButton: true,
        confirmButtonColor: "#a33d3d",
        cancelButtonColor: "#52686d",
        confirmButtonText: "Reject changes",
        cancelButtonText: "Cancel",
        inputValidator: (value) => {
          const trimmed = String(value || "").trim();
          if (!trimmed) return "Reason is required.";
          if (trimmed.length > 500) return "Reason must be 500 characters or fewer.";
          return undefined;
        },
      });
      if (result.isConfirmed) {
        changeActionMutation.mutate({
          id: req.id,
          action: "reject",
          note: result.value.trim(),
        });
      }
      return;
    }

    const result = await Swal.fire({
      title: "Approve profile changes?",
      text: `Apply the requested changes to ${doctorDisplayName(req.name)}'s live profile?`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#147d78",
      cancelButtonColor: "#52686d",
      confirmButtonText: "Yes, approve",
      cancelButtonText: "Cancel",
    });

    if (result.isConfirmed) {
      changeActionMutation.mutate({ id: req.id, action: "approve" });
    }
  };

  const handleConfirmAction = async (doc, action) => {
    if (actionMutation.isPending) return;
    const displayName = doctorDisplayName(doc.name);

    if (action === "reject") {
      const result = await Swal.fire({
        title: "Reject doctor profile?",
        text: `Provide a reason for rejecting ${displayName}.`,
        input: "textarea",
        inputPlaceholder: "Explain what needs to be updated (5–500 characters)…",
        inputAttributes: {
          maxlength: "500",
          "aria-label": "Rejection reason",
        },
        showCancelButton: true,
        confirmButtonColor: "#a33d3d",
        cancelButtonColor: "#52686d",
        confirmButtonText: "Reject profile",
        cancelButtonText: "Cancel",
        inputValidator: (value) => {
          const trimmed = String(value || "").trim();
          if (trimmed.length < 5) {
            return "Reason must be at least 5 characters.";
          }
          if (trimmed.length > 500) {
            return "Reason must be 500 characters or fewer.";
          }
          return undefined;
        },
      });
      if (result.isConfirmed) {
        actionMutation.mutate({
          id: doc.id,
          action: "reject",
          reason: result.value.trim(),
        });
      }
      return;
    }

    const copy = {
      approve: {
        title: "Approve doctor?",
        text: `Approve ${displayName} so patients can book appointments?`,
        confirmText: "Yes, approve",
        color: "#147d78",
      },
      suspend: {
        title: "Suspend doctor?",
        text: `Suspend ${displayName}? Their profile will be hidden from patient search and booking.`,
        confirmText: "Yes, suspend",
        color: "#a33d3d",
      },
      reinstate: {
        title: "Reinstate doctor?",
        text: `Reinstate ${displayName} back to approved status?`,
        confirmText: "Yes, reinstate",
        color: "#147d78",
      },
    }[action];

    const result = await Swal.fire({
      title: copy.title,
      text: copy.text,
      icon: action === "suspend" ? "warning" : "question",
      showCancelButton: true,
      confirmButtonColor: copy.color,
      cancelButtonColor: "#52686d",
      confirmButtonText: copy.confirmText,
      cancelButtonText: "Cancel",
    });

    if (result.isConfirmed) {
      actionMutation.mutate({ id: doc.id, action });
    }
  };

  const handleOpenDocument = async (doctorId, docId) => {
    if (openingDocId) return;
    setOpeningDocId(docId);
    const win = window.open("about:blank", "_blank");
    if (!win) {
      setOpeningDocId(null);
      Swal.fire({
        icon: "error",
        title: "Could not open document",
        text: POPUP_BLOCKED_MESSAGE,
        confirmButtonColor: "#147d78",
      });
      return;
    }
    win.opener = null;
    try {
      const { data } = await axiosSecure.get(
        `/admin/doctors/${doctorId}/documents/${docId}/url`,
      );
      if (typeof data?.url !== "string" || !/^https:\/\//.test(data.url)) {
        throw new Error("Invalid document URL.");
      }
      win.location.href = data.url;
    } catch (err) {
      win.close();
      Swal.fire({
        icon: "error",
        title: "Could not open document",
        text: apiErrorMessage(err, "Failed to load document link."),
        confirmButtonColor: "#147d78",
      });
    } finally {
      setOpeningDocId(null);
    }
  };

  const renderActions = (doc, compact = false) => {
    const busyApprove =
      actionMutation.isPending && actingKey === `${doc.id}:approve`;
    const busyReject =
      actionMutation.isPending && actingKey === `${doc.id}:reject`;
    const busySuspend =
      actionMutation.isPending && actingKey === `${doc.id}:suspend`;
    const busyReinstate =
      actionMutation.isPending && actingKey === `${doc.id}:reinstate`;
    const sizeCls = compact ? "app-action-sm" : "";

    return (
      <div className="flex flex-wrap gap-2">
        {doc.status === "pending" && (
          <>
            <button
              type="button"
              disabled={actionMutation.isPending}
              onClick={() => handleConfirmAction(doc, "approve")}
              className={`app-action ${sizeCls}`}
            >
              {busyApprove ? "Approving…" : "Approve"}
            </button>
            <button
              type="button"
              disabled={actionMutation.isPending}
              onClick={() => handleConfirmAction(doc, "reject")}
              className={`app-action app-action-danger ${sizeCls}`}
            >
              {busyReject ? "Rejecting…" : "Reject"}
            </button>
          </>
        )}
        {doc.status === "approved" && (
          <button
            type="button"
            disabled={actionMutation.isPending}
            onClick={() => handleConfirmAction(doc, "suspend")}
            className={`app-action app-action-danger ${sizeCls}`}
          >
            {busySuspend ? "Suspending…" : "Suspend"}
          </button>
        )}
        {doc.status === "suspended" && (
          <button
            type="button"
            disabled={actionMutation.isPending}
            onClick={() => handleConfirmAction(doc, "reinstate")}
            className={`app-action ${sizeCls}`}
          >
            {busyReinstate ? "Reinstating…" : "Reinstate"}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title="Doctor verification & directory"
          description="Review submitted credentials, manage approvals, and process profile change requests."
          action={
            <Link
              to="/admin/departments"
              className="app-action app-action-secondary"
            >
              Departments
            </Link>
          }
        />

        {/* One search across every status */}
        <section className="mx-auto w-full max-w-2xl" aria-label="Find a doctor">
          <label htmlFor="doctor-search" className="sr-only">
            Find a doctor by name, email or BMDC number
          </label>
          <div className="group relative">
            <HiOutlineMagnifyingGlass
              className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted transition-colors group-focus-within:text-brand"
              aria-hidden="true"
            />
            <input
              id="doctor-search"
              ref={searchInputRef}
              type="search"
              value={searchInput}
              maxLength={100}
              autoComplete="off"
              onChange={(e) => handleSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && searchInput) {
                  e.preventDefault();
                  handleClearSearch();
                }
              }}
              placeholder="Find a doctor by name, email or BMDC number"
              className="h-14 w-full rounded-full border border-line bg-surface pl-14 pr-16 text-[15px] text-ink shadow-[var(--card-shadow)] transition-[border-color] duration-150 placeholder:text-muted focus:border-brand [&::-webkit-search-cancel-button]:hidden"
            />
            {searchInput ? (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-muted transition-[background-color,color,transform] duration-150 hover:bg-canvas hover:text-ink active:scale-[0.94]"
              >
                <HiOutlineXMark className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : (
              <kbd
                className="pointer-events-none absolute right-5 top-1/2 hidden -translate-y-1/2 rounded-md border border-line bg-canvas px-2 py-0.5 font-sans text-xs text-muted sm:block"
                aria-hidden="true"
              >
                /
              </kbd>
            )}
          </div>
          <p className="mt-2.5 text-center text-[13px] text-muted">
            Searches every doctor, whatever their status.
          </p>
        </section>

        {/* Status Tabs with counts */}
        <div className="app-tabs max-w-full w-full sm:w-auto grid! grid-cols-2 sm:inline-flex!" role="tablist" aria-label="Doctor status filter">
          {STATUS_TABS.map(([value, label]) => {
            const active = !searching && statusFilter === value;
            return (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(value)}
                className="app-tab justify-center whitespace-nowrap tabular-nums"
              >
                {label}
                {countsKnown && ` (${statusCounts[value] ?? 0})`}
              </button>
            );
          })}
          <button
            type="button"
            role="tab"
            aria-selected={!searching && statusFilter === "changes"}
            onClick={() => setTab("changes")}
            className="app-tab justify-center whitespace-nowrap tabular-nums"
          >
            Profile changes
            {!changesLoading && !changesError && ` (${changeRequests.length})`}
          </button>
        </div>

        {/* Content */}
        {searching ? (
          isLoading ? (
            <LoadingState label="Searching doctors" />
          ) : isError ? (
            <ErrorState
              title="Search failed"
              description={apiErrorMessage(error, "Check your connection and try again.")}
              onRetry={refetch}
            />
          ) : doctors.length === 0 ? (
            <EmptyState
              title={`No doctor matches "${urlQ}"`}
              description="Check the spelling, or try an email address or BMDC number."
              action={
                <button type="button" onClick={handleClearSearch} className="app-action app-action-secondary">
                  Clear search
                </button>
              }
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted tabular-nums" role="status">
                  <span className="font-semibold text-ink">{doctorsData?.total ?? doctors.length}</span>{" "}
                  {(doctorsData?.total ?? doctors.length) === 1 ? "doctor matches" : "doctors match"} &ldquo;{urlQ}&rdquo;
                </p>
                <button type="button" onClick={handleClearSearch} className="app-action app-action-secondary app-action-sm">
                  Clear search
                </button>
              </div>
              <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" role="list">
                {doctors.map((doc) => (
                  <DoctorCard
                    key={doc.id}
                    doc={doc}
                    onReview={() => setSelectedId(doc.id)}
                    actions={renderActions(doc, true)}
                  />
                ))}
              </ul>
              <Pagination
                page={doctorsData?.page ?? page}
                limit={doctorsData?.limit ?? PAGE_LIMIT}
                total={doctorsData?.total ?? 0}
                onPageChange={setPage}
              />
            </>
          )
        ) : statusFilter === "changes" ? (
          changesLoading ? (
            <LoadingState label="Loading profile change requests" />
          ) : changesError ? (
            <ErrorState
              title="Failed to load profile changes"
              description={apiErrorMessage(
                changesErrObj,
                "Check your connection and try again.",
              )}
              onRetry={refetchChanges}
            />
          ) : changeRequests.length === 0 ? (
            <EmptyState
              title="No pending profile changes"
              description="Approved doctors who submit profile updates will appear here for review."
            />
          ) : (
            <div className="space-y-4">
              {changeRequests.map((req) => {
                const rows = formatChangeRows(req);
                const busyApprove =
                  changeActionMutation.isPending &&
                  actingChangeKey === `${req.id}:approve`;
                const busyReject =
                  changeActionMutation.isPending &&
                  actingChangeKey === `${req.id}:reject`;
                const requested = formatOrderDateSummary(req.pendingChangesAt);

                return (
                  <article key={req.id} className="app-surface p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <DoctorAvatarTile name={req.name} photoUrl={req.photoUrl} />
                        <div className="min-w-0">
                          <h2 className="text-[16px] font-semibold text-ink truncate">
                            {doctorDisplayName(req.name)}
                          </h2>
                          {req.pendingChangesAt && (
                            <p className="text-[13px] text-muted tabular-nums">
                              Requested {requested.relative ? `${requested.relative} · ` : ""}
                              {requested.absolute}
                              {requested.time ? `, ${requested.time}` : ""}
                            </p>
                          )}
                          <p className="text-[13px] font-medium text-[#7a4614]">
                            Booking is paused until you approve or reject.
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedId(req.id)}
                          className="app-action app-action-secondary app-action-sm"
                        >
                          Review
                        </button>
                        <button
                          type="button"
                          disabled={changeActionMutation.isPending}
                          onClick={() => handleChangeAction(req, "approve")}
                          className="app-action app-action-sm"
                        >
                          {busyApprove ? "Approving…" : "Approve"}
                        </button>
                        <button
                          type="button"
                          disabled={changeActionMutation.isPending}
                          onClick={() => handleChangeAction(req, "reject")}
                          className="app-action app-action-danger app-action-sm"
                        >
                          {busyReject ? "Rejecting…" : "Reject"}
                        </button>
                      </div>
                    </div>

                    <div className="app-table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Field</th>
                            <th>Current</th>
                            <th>Requested</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row) => (
                            <tr key={row.key}>
                              <td className="font-semibold text-ink whitespace-nowrap">
                                {row.label}
                              </td>
                              <td className="text-muted break-words whitespace-pre-line tabular-nums">
                                {row.before}
                              </td>
                              <td className="text-ink font-medium break-words whitespace-pre-line tabular-nums">
                                {row.after}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : isLoading ? (
          <LoadingState label="Loading doctors" />
        ) : isError ? (
          <ErrorState
            title="Failed to load doctors"
            description={apiErrorMessage(
              error,
              "Check your connection and try again.",
            )}
            onRetry={refetch}
          />
        ) : doctors.length === 0 ? (
          <EmptyState
            title={`No ${STATUS_LABEL[statusFilter].toLowerCase()} doctors`}
            description="Select another status tab to review other doctor accounts."
          />
        ) : (
          <>
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" role="list">
              {doctors.map((doc) => (
                <DoctorCard
                  key={doc.id}
                  doc={doc}
                  onReview={() => setSelectedId(doc.id)}
                  actions={renderActions(doc, true)}
                />
              ))}
            </ul>

            <Pagination
              page={doctorsData?.page ?? page}
              limit={doctorsData?.limit ?? PAGE_LIMIT}
              total={doctorsData?.total ?? 0}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {/* Doctor Detail Modal */}
      {selectedId && (
        <div
          className="modal modal-open"
          role="dialog"
          aria-modal="true"
          aria-label="Doctor profile details"
        >
          <div className="modal-box max-w-3xl bg-surface border border-line rounded-[14px] p-5 sm:p-6 space-y-5 max-h-[90vh] overflow-y-auto shadow-[0_8px_24px_rgb(16_42_46/0.14)]">
            <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
              <div className="min-w-0">
                <h3 className="app-section-title truncate">
                  {detail ? doctorDisplayName(detail.name) : "Doctor details"}
                </h3>
                {detail?.email && (
                  <p className="text-sm text-muted break-all">{detail.email}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-[10px] text-muted hover:text-ink hover:bg-canvas transition-colors cursor-pointer shrink-0"
                aria-label="Close modal"
              >
                <HiOutlineXMark className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {detailLoading ? (
              <LoadingState label="Loading doctor profile" />
            ) : detailError || !detail ? (
              <ErrorState
                title="Failed to load doctor details"
                description={apiErrorMessage(
                  detailErrObj,
                  "Could not fetch profile.",
                )}
                onRetry={refetchDetail}
              />
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <DoctorAvatarTile
                      name={detail.name}
                      photoUrl={detail.photoUrl}
                      size="lg"
                    />
                    <div>
                      <StatusBadge tone={STATUS_TONE[detail.status]}>
                        {STATUS_LABEL[detail.status] || detail.status}
                      </StatusBadge>
                      {detail.phone && (
                        <p className="text-[13px] text-muted mt-1 tabular-nums">
                          Phone: {detail.phone}
                        </p>
                      )}
                    </div>
                  </div>
                  {renderActions(detail)}
                </div>

                {detail.status === "rejected" && detail.rejectionReason && (
                  <div className="app-notice app-notice-danger">
                    <span className="font-semibold">Rejection reason:</span>{" "}
                    {detail.rejectionReason}
                  </div>
                )}

                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-[12px] bg-canvas border border-line p-4 text-sm [&_dd]:break-words">
                  <div>
                    <dt className="text-[13px] font-medium text-muted">
                      Department
                    </dt>
                    <dd className="font-semibold text-ink">
                      {detail.departmentName || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[13px] font-medium text-muted">
                      Specialty
                    </dt>
                    <dd className="font-semibold text-ink">
                      {detail.specialty || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[13px] font-medium text-muted">
                      Degrees
                    </dt>
                    <dd className="font-medium text-ink">
                      {detail.degrees || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[13px] font-medium text-muted">
                      BMDC Reg. No.
                    </dt>
                    <dd className="font-mono text-ink">
                      {detail.bmdcRegNo || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[13px] font-medium text-muted">
                      Experience
                    </dt>
                    <dd className="font-medium text-ink tabular-nums">
                      {detail.experienceYears != null
                        ? `${detail.experienceYears} years`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[13px] font-medium text-muted">
                      Fees (Consultation / Review)
                    </dt>
                    <dd className="font-semibold text-ink tabular-nums">
                      {formatTaka(detail.consultationFee)} /{" "}
                      {formatTaka(detail.reportReviewFee)}
                    </dd>
                  </div>
                  {detail.bio && (
                    <div className="sm:col-span-2">
                      <dt className="text-[13px] font-medium text-muted">
                        Bio
                      </dt>
                      <dd className="text-ink mt-0.5 whitespace-pre-wrap">
                        {detail.bio}
                      </dd>
                    </div>
                  )}
                </dl>

                {/* Schedules */}
                <div className="space-y-2">
                  <h4 className="text-[15px] font-semibold text-ink">
                    Weekly schedules
                  </h4>
                  {detail.schedules?.length ? (
                    <>
                    <ul className="sm:hidden divide-y divide-line rounded-[12px] border border-line bg-white" role="list">
                      {detail.schedules.map((s) => (
                        <li key={s.weekday} className="px-4 py-3">
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="font-semibold text-ink">{WEEKDAYS[s.weekday] ?? s.weekday}</span>
                            <span className="text-ink whitespace-nowrap text-sm">
                              {formatRange12(s.startTime, s.endTime) || `${s.startTime} – ${s.endTime}`}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[13px] text-muted tabular-nums">
                            Up to {s.maxPatients} patients · {s.avgMinutes} min each
                          </p>
                        </li>
                      ))}
                    </ul>
                    <div className="hidden sm:block app-table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Day</th>
                            <th>Hours</th>
                            <th className="text-right">Max patients</th>
                            <th className="text-right">Avg minutes</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.schedules.map((s) => (
                            <tr key={s.weekday}>
                              <td className="font-semibold text-ink">
                                {WEEKDAYS[s.weekday] ?? s.weekday}
                              </td>
                              <td className="text-ink whitespace-nowrap">
                                {formatRange12(s.startTime, s.endTime) || `${s.startTime} – ${s.endTime}`}
                              </td>
                              <td className="text-ink text-right tabular-nums">
                                {s.maxPatients}
                              </td>
                              <td className="text-ink text-right tabular-nums">
                                {s.avgMinutes} min
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    </>
                  ) : (
                    <p className="text-sm text-muted">
                      No weekly schedules configured.
                    </p>
                  )}
                </div>

                {/* Days off (approved doctors only) */}
                {detail.status === "approved" && (
                  <AdminDoctorLeaves key={detail.id} doctorId={detail.id} />
                )}

                {detail.status !== "draft" && (
                  <AdminDoctorAssistants key={`assistants-${detail.id}`} doctorId={detail.id} />
                )}

                {detail.status === "approved" && (
                  <AdminDoctorReviews key={`reviews-${detail.id}`} doctorId={detail.id} />
                )}

                {/* Documents */}
                <div className="space-y-2">
                  <h4 className="text-[15px] font-semibold text-ink">
                    Submitted documents
                  </h4>
                  {detail.documents?.length ? (
                    <ul className="divide-y divide-line rounded-[12px] border border-line bg-white">
                      {detail.documents.map((docItem) => {
                        const busy = openingDocId === docItem.id;
                        return (
                          <li
                            key={docItem.id}
                            className="flex items-center justify-between gap-3 px-4 py-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-ink break-words">
                                {docItem.label}
                              </p>
                              <span className="text-[13px] text-muted">
                                {MIME_LABEL[docItem.mimeType] || docItem.mimeType}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={Boolean(openingDocId)}
                              onClick={() =>
                                handleOpenDocument(detail.id, docItem.id)
                              }
                              className="app-action app-action-secondary app-action-sm shrink-0"
                            >
                              {busy ? "Opening…" : "Open"}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted">
                      No documents uploaded.
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="modal-action pt-3 border-t border-line">
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="app-action app-action-secondary"
              >
                Close
              </button>
            </div>
          </div>
          <div
            className="modal-backdrop bg-ink/40"
            onClick={() => setSelectedId(null)}
          />
        </div>
      )}
    </div>
  );
};

export default DocList;
