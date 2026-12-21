import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Swal from "sweetalert2";
import { HiOutlineStar } from "react-icons/hi2";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { addDays, apiErrorMessage, dhakaToday } from "../../utils/dhakaDate";
import { formatLongDate } from "../../utils/appointmentDisplay";
import { StarDisplay, StarInput } from "./Stars";

// Must match the server's REVIEW_WINDOW_DAYS and MAX_REVIEW_COMMENT.
const REVIEW_WINDOW_DAYS = 60;
const MAX_COMMENT = 500;

// Patient-only: rate a completed visit. The doctor sees only the anonymous public list.
const VisitReviewSection = ({ appointment }) => {
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const review = appointment.review;
  const [editing, setEditing] = useState(!review);
  const [rating, setRating] = useState(review?.rating || 0);
  const [comment, setComment] = useState(review?.comment || "");
  const [formError, setFormError] = useState("");

  const lastDay = addDays(appointment.date, REVIEW_WINDOW_DAYS);
  const windowOpen = dhakaToday() <= lastDay;

  const afterChange = (dto) => {
    if (dto) queryClient.setQueryData(["appointment", appointment.id], dto);
    else queryClient.invalidateQueries({ queryKey: ["appointment", appointment.id] });
    queryClient.invalidateQueries({ queryKey: ["doctor", appointment.doctor?.id] });
    queryClient.invalidateQueries({ queryKey: ["doctorReviews", appointment.doctor?.id] });
    queryClient.invalidateQueries({ queryKey: ["doctors"] });
  };

  const save = useMutation({
    mutationFn: async () =>
      (await axiosSecure.put(`/appointments/${appointment.id}/review`, { rating, comment: comment.trim() || undefined }))
        .data,
    onSuccess: (dto) => {
      afterChange(dto);
      setEditing(false);
      setFormError("");
    },
    onError: (err) => {
      const code = err?.response?.data?.error?.code;
      if (code === "review_removed" || code === "review_window_closed") afterChange(null);
      setFormError(apiErrorMessage(err, "Your review could not be saved. Try again."));
    },
  });

  const remove = useMutation({
    mutationFn: async () => axiosSecure.delete(`/appointments/${appointment.id}/review`),
    onSuccess: () => {
      afterChange(null);
      setRating(0);
      setComment("");
      setEditing(true);
    },
    onError: (err) => setFormError(apiErrorMessage(err, "Your review could not be deleted. Try again.")),
  });

  if (appointment.status !== "completed") return null;
  if (!review && !windowOpen) return null;

  const onSubmit = (e) => {
    e.preventDefault();
    if (!rating) {
      setFormError("Choose from 1 to 5 stars.");
      return;
    }
    save.mutate();
  };

  const onDelete = async () => {
    const res = await Swal.fire({
      title: "Delete your review?",
      text: "Your rating and comment will be removed from the doctor's profile.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Delete review",
      cancelButtonText: "Keep it",
      confirmButtonColor: "#a33d3d",
    });
    if (res.isConfirmed) remove.mutate();
  };

  const busy = save.isPending || remove.isPending;

  return (
    <section className="app-surface p-5 sm:p-6 space-y-4" aria-labelledby="visit-review-title">
      <div className="flex items-center gap-2.5">
        <span className="app-icon-chip" aria-hidden="true">
          <HiOutlineStar className="w-[18px] h-[18px]" />
        </span>
        <h2 id="visit-review-title" className="app-section-title">
          Rate your visit
        </h2>
      </div>

      {review?.removed ? (
        <p className="app-notice app-notice-warning text-sm">
          The hospital removed this review, so it no longer shows on the doctor&apos;s profile and can&apos;t be changed.
        </p>
      ) : !editing && review ? (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <StarDisplay value={review.rating} size="w-6 h-6" />
            <span className="sr-only">You rated {review.rating} out of 5.</span>
          </div>
          {review.comment && (
            <p className="text-[15px] text-ink leading-relaxed whitespace-pre-line break-words">{review.comment}</p>
          )}
          <p className="text-[13px] text-muted">
            Shown on the doctor&apos;s profile as &ldquo;Verified patient&rdquo;. Your name is not shown.
          </p>
          {formError && <p className="app-notice app-notice-danger text-sm" role="alert">{formError}</p>}
          {windowOpen && (
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                className="app-action app-action-secondary app-action-sm"
                disabled={busy}
                onClick={() => {
                  setRating(review.rating);
                  setComment(review.comment || "");
                  setFormError("");
                  setEditing(true);
                }}
              >
                Edit review
              </button>
              <button type="button" className="app-action app-action-danger app-action-sm" disabled={busy} onClick={onDelete}>
                {remove.isPending ? "Deleting…" : "Delete review"}
              </button>
            </div>
          )}
        </div>
      ) : (
        <form className="space-y-4" onSubmit={onSubmit} noValidate>
          <p className="text-[15px] text-muted">
            How was your visit with the doctor? Your name is not shown; the review appears as
            &ldquo;Verified patient&rdquo;. You can rate until {formatLongDate(lastDay)}.
          </p>
          <StarInput
            value={rating}
            disabled={busy}
            onChange={(n) => {
              setRating(n);
              setFormError("");
            }}
          />
          <div className="app-field">
            <label htmlFor="review-comment" className="app-label">
              Comment (optional)
            </label>
            <textarea
              id="review-comment"
              className="app-input min-h-[96px]"
              maxLength={MAX_COMMENT}
              value={comment}
              disabled={busy}
              onChange={(e) => {
                setComment(e.target.value);
                setFormError("");
              }}
              placeholder="What went well, or what could be better?"
            />
            <p className="app-help tabular-nums">
              {comment.length}/{MAX_COMMENT}
            </p>
          </div>
          {formError && <p className="app-notice app-notice-danger text-sm" role="alert">{formError}</p>}
          <div className="flex flex-wrap gap-2.5">
            <button type="submit" className="app-action" disabled={busy}>
              {save.isPending ? "Saving…" : review ? "Save changes" : "Submit review"}
            </button>
            {review && (
              <button
                type="button"
                className="app-action app-action-secondary"
                disabled={busy}
                onClick={() => {
                  setEditing(false);
                  setFormError("");
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
};

export default VisitReviewSection;
