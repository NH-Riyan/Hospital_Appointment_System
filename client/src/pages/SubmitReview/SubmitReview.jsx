import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import { FaEdit, FaStar, FaTrash, FaUserCircle } from "react-icons/fa";
import useT from "../../i18n/useT";
import useAxiosSecure from "../../component/Hooks/useAxiosSecure";
import useMe from "../../component/Hooks/useMe";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "../../component/UI";
import {
  apiErrorMessage,
  dhakaToday,
  formatDateLabel,
} from "../../utils/dhakaDate";

const SubmitReview = () => {
  const { t } = useT();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const { me } = useMe();

  const [rating, setRating] = useState(5);
  const [text, setText] = useState("");
  const [formError, setFormError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [deletingId, setDeletingId] = useState(null);

  const {
    data: reviews = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["siteReviews"],
    queryFn: async () => (await axiosSecure.get("/site-reviews")).data,
  });

  const { data: myReviews = [] } = useQuery({
    queryKey: ["siteReviews", "mine"],
    enabled: Boolean(me),
    queryFn: async () => (await axiosSecure.get("/site-reviews/mine")).data,
  });

  const mineIds = useMemo(
    () => new Set(myReviews.map((r) => r.id)),
    [myReviews],
  );

  const createMutation = useMutation({
    mutationFn: async (payload) =>
      (await axiosSecure.post("/site-reviews", payload)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["siteReviews"] });
      setRating(5);
      setText("");
      setFormError("");
      setSuccessMsg(t("Your review has been submitted."));
    },
    onError: (err) => {
      setSuccessMsg("");
      setFormError(apiErrorMessage(err, t("Failed to submit review.")));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id) => axiosSecure.delete(`/site-reviews/${id}`),
    onMutate: (id) => setDeletingId(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["siteReviews"] });
      setSuccessMsg(t("Review deleted."));
    },
    onError: (err) => {
      Swal.fire({
        icon: "error",
        title: t("Could not delete review"),
        text: apiErrorMessage(err, t("Failed to delete review.")),
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setDeletingId(null),
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (createMutation.isPending) return;
    const trimmed = text.trim();
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      setSuccessMsg("");
      setFormError(t("Select a rating between 1 and 5."));
      return;
    }
    if (trimmed.length < 5) {
      setSuccessMsg("");
      setFormError(t("Review must be at least 5 characters."));
      return;
    }
    if (trimmed.length > 1000) {
      setSuccessMsg("");
      setFormError(t("Review must be 1000 characters or fewer."));
      return;
    }
    setFormError("");
    setSuccessMsg("");
    createMutation.mutate({ rating, text: trimmed });
  };

  const handleDelete = async (id) => {
    if (deleteMutation.isPending) return;
    const result = await Swal.fire({
      title: t("Delete this review?"),
      text: t("This action cannot be undone."),
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#6b7280",
      confirmButtonText: t("Yes, delete it"),
      cancelButtonText: t("Cancel"),
    });
    if (result.isConfirmed) {
      deleteMutation.mutate(id);
    }
  };

  return (
    <div className="bg-canvas min-h-screen">
      <div className="app-content space-y-6">
        <PageHeader
          title={t("Hospital reviews")}
          description={t("Share feedback about your care experience and read recent patient reviews.")}
        />

        {successMsg && (
          <div role="status" className="app-notice app-notice-success font-medium">
            {successMsg}
          </div>
        )}

        {/* Submit Review Form */}
        <section className="app-surface p-5 sm:p-6 space-y-5">
          <h2 className="app-section-title flex items-center gap-2 pb-4 border-b border-line">
            <FaEdit className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
            {t("Write a review")}
          </h2>

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            <div className="app-field">
              <span id="review-rating-label" className="app-label">
                {t("Your rating")}
              </span>
              <div className="flex items-center gap-1.5" role="group" aria-labelledby="review-rating-label">
                {[1, 2, 3, 4, 5].map((val) => (
                  <button
                    key={val}
                    type="button"
                    aria-label={t("Rate {n} out of 5", { n: val })}
                    aria-pressed={rating === val}
                    disabled={createMutation.isPending}
                    onClick={() => {
                      setRating(val);
                      setFormError("");
                    }}
                    className={`p-1 rounded transition-colors ${
                      rating >= val ? "text-warn" : "text-slate-300 hover:text-muted"
                    }`}
                  >
                    <FaStar className="w-5 h-5" aria-hidden="true" />
                  </button>
                ))}
                <span className="ml-2 text-sm font-semibold text-ink tabular-nums">
                  {rating}/5
                </span>
              </div>
            </div>

            <div className="app-field">
              <label htmlFor="site-review-text" className="app-label">
                {t("Your review")}
              </label>
              <textarea
                id="site-review-text"
                rows={4}
                maxLength={1000}
                value={text}
                disabled={createMutation.isPending}
                aria-invalid={formError ? "true" : undefined}
                onChange={(e) => {
                  setText(e.target.value);
                  setFormError("");
                }}
                placeholder={t("Write at least 5 characters about your experience…")}
                className="app-input"
              />
              <div className="flex justify-between app-help">
                <span>{t("5–1000 characters")}</span>
                <span className="tabular-nums">{text.trim().length}/1000</span>
              </div>
            </div>

            {formError && (
              <p role="alert" className="app-notice app-notice-danger font-medium">
                {formError}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={createMutation.isPending}
                className="app-action"
              >
                {createMutation.isPending ? t("Submitting…") : t("Submit review")}
              </button>
            </div>
          </form>
        </section>

        {/* Reviews List */}
        <section className="space-y-4">
          <h2 className="app-section-title">
            {t("Recent reviews ({count})", { count: reviews.length })}
          </h2>

          {isLoading ? (
            <LoadingState label={t("Loading reviews")} />
          ) : isError ? (
            <ErrorState
              title={t("Failed to load reviews")}
              description={apiErrorMessage(
                error,
                t("Check your connection and try again."),
              )}
              onRetry={refetch}
            />
          ) : reviews.length === 0 ? (
            <EmptyState
              title={t("No reviews yet")}
              description={t("Be the first to share your experience above.")}
            />
          ) : (
            <div className="app-surface divide-y divide-line">
              {reviews.map((r) => {
                const isOwn = mineIds.has(r.id);
                const isDeleting =
                  deleteMutation.isPending && deletingId === r.id;
                const dateLabel = r.createdAt
                  ? formatDateLabel(dhakaToday(new Date(r.createdAt)))
                  : "";

                return (
                  <div key={r.id} className="p-5 flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {r.userPhotoUrl ? (
                        <img
                          src={r.userPhotoUrl}
                          alt={r.userName || t("Reviewer")}
                          className="w-10 h-10 rounded-full object-cover border border-line shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-brand-soft text-brand flex items-center justify-center shrink-0">
                          <FaUserCircle className="w-6 h-6" aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-ink text-sm">
                            {r.userName || t("Patient")}
                          </h3>
                          {dateLabel && (
                            <span className="text-xs text-muted">
                              &middot; {dateLabel}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 my-1.5" aria-label={t("{n} out of 5 stars", { n: r.rating })}>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <FaStar
                              key={n}
                              aria-hidden="true"
                              className={`w-3.5 h-3.5 ${
                                n <= r.rating ? "text-warn" : "text-slate-300"
                              }`}
                            />
                          ))}
                        </div>

                        <p className="text-sm text-ink whitespace-pre-wrap break-words">
                          {r.text}
                        </p>
                      </div>
                    </div>

                    {isOwn && (
                      <button
                        type="button"
                        disabled={deleteMutation.isPending}
                        onClick={() => handleDelete(r.id)}
                        className="app-action app-action-danger app-action-sm shrink-0"
                      >
                        <FaTrash className="w-3.5 h-3.5" aria-hidden="true" />
                        {isDeleting ? t("Deleting…") : t("Delete")}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default SubmitReview;
