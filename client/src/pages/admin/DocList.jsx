import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import { HiOutlineXMark } from "react-icons/hi2";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../../component/UI";
import {
  WEEKDAYS,
  apiErrorMessage,
  dhakaToday,
  formatDateLabel,
  formatTaka,
} from "../../utils/dhakaDate";

const STATUS_TABS = [
  ["pending", "Pending"],
  ["approved", "Approved"],
  ["rejected", "Rejected"],
  ["suspended", "Suspended"],
  ["draft", "Draft"],
];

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
      before = before ? before : "Empty";
      after = after ? after : "Empty";
    } else {
      before = before || "Not set";
      after = after || "Not set";
    }
    rows.push({ key, label: CHANGE_FIELD_LABELS[key], before, after });
  }
  return rows;
}

const formatRequestedDate = (iso) => {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return formatDateLabel(dhakaToday(dt));
};

const DocList = () => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("pending");
  const [selectedId, setSelectedId] = useState(null);
  const [openingDocId, setOpeningDocId] = useState(null);
  const [actingKey, setActingKey] = useState("");
  const [actingChangeKey, setActingChangeKey] = useState("");

  const {
    data: doctors = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["adminDoctors", statusFilter],
    enabled: statusFilter !== "changes",
    queryFn: async () =>
      (
        await axiosSecure.get("/admin/doctors", {
          params: { status: statusFilter },
        })
      ).data,
  });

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
    onSuccess: async (_updated, { action }) => {
      queryClient.invalidateQueries({ queryKey: ["adminDoctors"] });
      queryClient.invalidateQueries({ queryKey: ["adminDoctor", _updated.id] });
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
        text: `Provide a reason for rejecting ${req.name || "this doctor"}'s changes.`,
        input: "textarea",
        inputPlaceholder: "Explain what needs to be corrected…",
        inputAttributes: {
          maxlength: "500",
          "aria-label": "Rejection note",
        },
        showCancelButton: true,
        confirmButtonColor: "#dc2626",
        cancelButtonColor: "#6b7280",
        confirmButtonText: "Reject changes",
        cancelButtonText: "Cancel",
        inputValidator: (value) => {
          const trimmed = String(value || "").trim();
          if (!trimmed) {
            return "Reason is required.";
          }
          if (trimmed.length > 500) {
            return "Reason must be 500 characters or fewer.";
          }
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
      text: `Apply the requested changes to ${req.name || "this doctor"}'s live profile?`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#147d78",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "Yes, approve",
      cancelButtonText: "Cancel",
    });

    if (result.isConfirmed) {
      changeActionMutation.mutate({ id: req.id, action: "approve" });
    }
  };

  const handleConfirmAction = async (doc, action) => {
    if (actionMutation.isPending) return;

    if (action === "reject") {
      const result = await Swal.fire({
        title: "Reject doctor profile?",
        text: `Provide a reason for rejecting ${doc.name || "this doctor"}.`,
        input: "textarea",
        inputPlaceholder: "Explain what needs to be updated (5–500 characters)…",
        inputAttributes: {
          maxlength: "500",
          "aria-label": "Rejection reason",
        },
        showCancelButton: true,
        confirmButtonColor: "#dc2626",
        cancelButtonColor: "#6b7280",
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
        text: `Approve ${doc.name || "this doctor"} so patients can book appointments?`,
        confirmText: "Yes, approve",
        color: "#147d78",
      },
      suspend: {
        title: "Suspend doctor?",
        text: `Suspend ${doc.name || "this doctor"}? Their profile will be hidden from booking.`,
        confirmText: "Yes, suspend",
        color: "#dc2626",
      },
      reinstate: {
        title: "Reinstate doctor?",
        text: `Reinstate ${doc.name || "this doctor"} back to approved status?`,
        confirmText: "Yes, reinstate",
        color: "#147d78",
      },
    }[action];

    const result = await Swal.fire({
      title: copy.title,
      text: copy.text,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: copy.color,
      cancelButtonColor: "#6b7280",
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
    if (win) win.opener = null;
    try {
      const { data } = await axiosSecure.get(
        `/admin/doctors/${doctorId}/documents/${docId}/url`,
      );
      if (typeof data?.url !== "string" || !/^https:\/\//.test(data.url)) {
        throw new Error("Invalid document URL.");
      }
      if (win) win.location.href = data.url;
      else window.open(data.url, "_blank", "noopener");
    } catch (err) {
      if (win) win.close();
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
              onClick={(e) => {
                e.stopPropagation();
                handleConfirmAction(doc, "approve");
              }}
              className={`app-action ${sizeCls}`}
            >
              {busyApprove ? "Approving…" : "Approve"}
            </button>
            <button
              type="button"
              disabled={actionMutation.isPending}
              onClick={(e) => {
                e.stopPropagation();
                handleConfirmAction(doc, "reject");
              }}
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
            onClick={(e) => {
              e.stopPropagation();
              handleConfirmAction(doc, "suspend");
            }}
            className={`app-action app-action-danger ${sizeCls}`}
          >
            {busySuspend ? "Suspending…" : "Suspend"}
          </button>
        )}
        {doc.status === "suspended" && (
          <button
            type="button"
            disabled={actionMutation.isPending}
            onClick={(e) => {
              e.stopPropagation();
              handleConfirmAction(doc, "reinstate");
            }}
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
          description="Inspect submitted credentials, schedules, and manage doctor status."
        />

        {/* Status Tabs */}
        <div className="app-tabs" role="tablist" aria-label="Doctor status filter">
          {STATUS_TABS.map(([value, label]) => {
            const active = statusFilter === value;
            return (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(value)}
                className="app-tab"
              >
                {label}
              </button>
            );
          })}
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === "changes"}
            onClick={() => setStatusFilter("changes")}
            className="app-tab"
          >
            Profile changes ({changeRequests.length})
          </button>
        </div>

        {/* List */}
        {statusFilter === "changes" ? (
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
                const requestedDate = formatRequestedDate(req.pendingChangesAt);

                return (
                  <article key={req.id} className="app-surface p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {req.photoUrl ? (
                          <img
                            src={req.photoUrl}
                            alt={req.name}
                            className="w-12 h-12 rounded-full object-cover border border-line shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-full bg-brand-soft text-brand border border-line flex items-center justify-center font-bold text-base shrink-0">
                            {req.name?.charAt(0) || "D"}
                          </div>
                        )}
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setSelectedId(req.id)}
                            className="text-left font-semibold text-ink hover:text-brand transition-colors"
                          >
                            {req.name}
                          </button>
                          {requestedDate && (
                            <p className="text-xs text-muted">
                              requested {requestedDate}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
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
                              <td className="text-muted break-words">
                                {row.before}
                              </td>
                              <td className="text-ink font-medium break-words">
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
            <div className="hidden md:block app-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Doctor</th>
                    <th>Department</th>
                    <th>Specialty</th>
                    <th>BMDC Number</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {doctors.map((doc) => (
                    <tr key={doc.id}>
                      <td>
                        <button
                          type="button"
                          onClick={() => setSelectedId(doc.id)}
                          className="text-left font-semibold text-ink hover:text-brand transition-colors"
                        >
                          {doc.name}
                        </button>
                        <p className="text-xs text-muted">{doc.email}</p>
                      </td>
                      <td>
                        <span className="text-sm text-ink">
                          {doc.departmentName || "Not set"}
                        </span>
                      </td>
                      <td>
                        <span className="text-sm text-ink">
                          {doc.specialty || "Not set"}
                        </span>
                      </td>
                      <td>
                        <span className="text-xs font-mono text-muted">
                          {doc.bmdcRegNo || "Not provided"}
                        </span>
                      </td>
                      <td>
                        <StatusBadge tone={STATUS_TONE[doc.status]}>
                          {STATUS_LABEL[doc.status] || doc.status}
                        </StatusBadge>
                      </td>
                      <td>
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedId(doc.id)}
                            className="app-action app-action-secondary app-action-sm"
                          >
                            View details
                          </button>
                          {renderActions(doc, true)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden app-surface divide-y divide-line">
              {doctors.map((doc) => (
                <div key={doc.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedId(doc.id)}
                        className="text-left font-semibold text-ink hover:text-brand transition-colors"
                      >
                        {doc.name}
                      </button>
                      <p className="text-xs text-muted break-all">{doc.email}</p>
                    </div>
                    <StatusBadge tone={STATUS_TONE[doc.status]}>
                      {STATUS_LABEL[doc.status] || doc.status}
                    </StatusBadge>
                  </div>

                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                    <div>
                      <dt className="text-muted font-semibold">Department</dt>
                      <dd className="text-ink font-medium">
                        {doc.departmentName || "Not set"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted font-semibold">Specialty</dt>
                      <dd className="text-ink font-medium">
                        {doc.specialty || "Not set"}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-muted font-semibold">BMDC Number</dt>
                      <dd className="text-ink font-mono">
                        {doc.bmdcRegNo || "Not provided"}
                      </dd>
                    </div>
                  </dl>

                  <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedId(doc.id)}
                      className="app-action app-action-secondary app-action-sm"
                    >
                      View details
                    </button>
                    {renderActions(doc, true)}
                  </div>
                </div>
              ))}
            </div>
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
          <div className="modal-box max-w-3xl bg-surface border border-line rounded-xl p-6 space-y-5 max-h-[90vh] overflow-y-auto shadow-md">
            <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
              <div>
                <h3 className="text-xl font-bold text-ink">
                  {detail?.name || "Doctor details"}
                </h3>
                {detail?.email && (
                  <p className="text-sm text-muted">{detail.email}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="p-1.5 rounded-md text-muted hover:text-ink hover:bg-slate-100 transition-colors"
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
                    {detail.photoUrl ? (
                      <img
                        src={detail.photoUrl}
                        alt={detail.name}
                        className="w-14 h-14 rounded-full object-cover border border-line"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-full bg-brand-soft text-brand border border-line flex items-center justify-center font-bold text-lg">
                        {detail.name?.charAt(0) || "D"}
                      </div>
                    )}
                    <div>
                      <StatusBadge tone={STATUS_TONE[detail.status]}>
                        {STATUS_LABEL[detail.status] || detail.status}
                      </StatusBadge>
                      {detail.phone && (
                        <p className="text-xs text-muted mt-1">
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

                <dl className="grid sm:grid-cols-2 gap-3 rounded-lg bg-canvas border border-line p-4 text-sm">
                  <div>
                    <dt className="text-xs font-semibold text-muted">
                      Department
                    </dt>
                    <dd className="font-medium text-ink">
                      {detail.departmentName || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-muted">
                      Specialty
                    </dt>
                    <dd className="font-medium text-ink">
                      {detail.specialty || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-muted">
                      Degrees
                    </dt>
                    <dd className="font-medium text-ink">
                      {detail.degrees || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-muted">
                      BMDC Reg. No.
                    </dt>
                    <dd className="font-mono text-ink">
                      {detail.bmdcRegNo || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-muted">
                      Experience
                    </dt>
                    <dd className="font-medium text-ink">
                      {detail.experienceYears != null
                        ? `${detail.experienceYears} years`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-muted">
                      Fees (Consultation / Review)
                    </dt>
                    <dd className="font-medium text-ink">
                      {formatTaka(detail.consultationFee)} /{" "}
                      {formatTaka(detail.reportReviewFee)}
                    </dd>
                  </div>
                  {detail.bio && (
                    <div className="sm:col-span-2">
                      <dt className="text-xs font-semibold text-muted">
                        Bio
                      </dt>
                      <dd className="text-ink mt-0.5 whitespace-pre-wrap">
                        {detail.bio}
                      </dd>
                    </div>
                  )}
                </dl>

                {/* Schedules */}
                <div>
                  <h4 className="text-sm font-bold text-ink mb-2">
                    Weekly schedules
                  </h4>
                  {detail.schedules?.length ? (
                    <div className="app-table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Day</th>
                            <th>Hours</th>
                            <th>Max patients</th>
                            <th>Avg minutes</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.schedules.map((s) => (
                            <tr key={s.weekday}>
                              <td className="font-medium text-ink">
                                {WEEKDAYS[s.weekday] ?? s.weekday}
                              </td>
                              <td className="text-ink">
                                {s.startTime} – {s.endTime}
                              </td>
                              <td className="text-ink">{s.maxPatients}</td>
                              <td className="text-ink">{s.avgMinutes} min</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-sm text-muted">
                      No weekly schedules configured.
                    </p>
                  )}
                </div>

                {/* Documents */}
                <div>
                  <h4 className="text-sm font-bold text-ink mb-2">
                    Submitted documents
                  </h4>
                  {detail.documents?.length ? (
                    <ul className="divide-y divide-line rounded-lg border border-line">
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
                              <span className="text-xs text-muted">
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
            className="modal-backdrop bg-black/40"
            onClick={() => setSelectedId(null)}
          />
        </div>
      )}
    </div>
  );
};

export default DocList;
