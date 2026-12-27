import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { apiErrorMessage } from "../../utils/dhakaDate";
import { formatLongDate } from "../../utils/appointmentDisplay";
import { StarDisplay } from "../Rating/Stars";
import { StatusBadge } from "../UI";

// Admin moderation: every review of one doctor, with the author, and a Remove action.
const AdminDoctorReviews = ({ doctorId }) => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const [removingId, setRemovingId] = useState(null);

  const { data: reviews = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["adminDoctorReviews", doctorId],
    queryFn: async () => (await axiosSecure.get(`/admin/doctors/${doctorId}/reviews`)).data,
  });

  const visible = reviews.filter((r) => !r.removed);

  const handleRemove = async (review) => {
    const result = await Swal.fire({
      title: "Remove this review?",
      text: "It will disappear from the doctor's profile and rating. The patient can't post it again for this visit.",
      input: "text",
      inputLabel: "Reason (optional, kept in the audit log)",
      inputAttributes: { maxlength: "200" },
      showCancelButton: true,
      confirmButtonText: "Remove review",
      cancelButtonText: "Keep it",
      confirmButtonColor: "#a33d3d",
    });
    if (!result.isConfirmed) return;
    setRemovingId(review.appointmentId);
    try {
      const reason = (result.value || "").trim();
      await axiosSecure.post(
        `/admin/doctors/${doctorId}/reviews/${review.appointmentId}/remove`,
        reason ? { reason } : {},
      );
      queryClient.invalidateQueries({ queryKey: ["adminDoctorReviews", doctorId] });
      queryClient.invalidateQueries({ queryKey: ["doctor", doctorId] });
      queryClient.invalidateQueries({ queryKey: ["doctorReviews", doctorId] });
      queryClient.invalidateQueries({ queryKey: ["doctors"] });
    } catch (err) {
      Swal.fire({ icon: "error", title: "Review not removed", text: apiErrorMessage(err, "Try again.") });
    } finally {
      setRemovingId(null);
    }
  };

  const average = visible.length
    ? (visible.reduce((sum, r) => sum + r.rating, 0) / visible.length).toFixed(1)
    : null;

  return (
    <div className="space-y-3">
      <div>
        <h4 className="text-[15px] font-semibold text-ink">Patient reviews</h4>
        <p className="text-xs text-muted mt-0.5">
          {average
            ? `${average} out of 5 from ${visible.length} ${visible.length === 1 ? "review" : "reviews"}. `
            : ""}
          Patients see reviews without names. Remove only abusive or off-topic ones.
        </p>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted">Loading reviews…</p>
      ) : isError ? (
        <div className="app-notice app-notice-danger text-sm flex flex-wrap items-center justify-between gap-2">
          <span>{apiErrorMessage(error, "Reviews could not be loaded.")}</span>
          <button type="button" className="app-action app-action-secondary app-action-sm" onClick={() => refetch()}>
            Try again
          </button>
        </div>
      ) : reviews.length === 0 ? (
        <p className="text-sm text-muted">No reviews yet.</p>
      ) : (
        <ul className="divide-y divide-line rounded-[12px] border border-line">
          {reviews.map((r) => (
            <li key={r.appointmentId} className={`p-3.5 space-y-1.5 ${r.removed ? "bg-canvas/70" : ""}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                  <StarDisplay value={r.rating} />
                  <span className="sr-only">{r.rating} out of 5 stars.</span>
                  <span className="text-[13px] font-semibold text-ink truncate">
                    {r.patient.fullName}
                    <span className="font-normal text-muted"> · {r.patient.patientCode}</span>
                  </span>
                  <span className="text-[13px] text-muted">Visit {formatLongDate(r.visitDate)}</span>
                </div>
                {r.removed ? (
                  <StatusBadge tone="neutral">Removed</StatusBadge>
                ) : (
                  <button
                    type="button"
                    className="app-action app-action-danger app-action-sm"
                    disabled={removingId === r.appointmentId}
                    onClick={() => handleRemove(r)}
                  >
                    {removingId === r.appointmentId ? "Removing…" : "Remove"}
                  </button>
                )}
              </div>
              {r.comment ? (
                <p className={`text-sm leading-relaxed whitespace-pre-line break-words ${r.removed ? "text-muted" : "text-ink"}`}>
                  {r.comment}
                </p>
              ) : (
                <p className="text-[13px] text-muted">No comment</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default AdminDoctorReviews;
