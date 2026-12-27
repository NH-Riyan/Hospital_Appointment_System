import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Swal from "../../utils/swal";
import { FaStar, FaTrash, FaUserCircle } from "react-icons/fa";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import useMe from "../Hooks/useMe";
import { EmptyState, ErrorState, LoadingState } from "../UI";
import {
  apiErrorMessage,
  dhakaToday,
  formatDateLabel,
} from "../../utils/dhakaDate";
import useT from "../../i18n/useT";

const Reviews = () => {
  const { t } = useT();
  const axiosSecure = useAxiosSecure();
  const queryClient = useQueryClient();
  const { me } = useMe();
  const isAdmin = me?.role === "admin";

  const [showAll, setShowAll] = useState(false);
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

  const deleteMutation = useMutation({
    mutationFn: async (id) => axiosSecure.delete(`/site-reviews/${id}`),
    onMutate: (id) => setDeletingId(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["siteReviews"] });
    },
    onError: (err) => {
      Swal.fire({
        icon: "error",
        title: "Could not delete review",
        text: apiErrorMessage(err, "Failed to delete review."),
        confirmButtonColor: "#147d78",
      });
    },
    onSettled: () => setDeletingId(null),
  });

  const handleDelete = async (id) => {
    if (deleteMutation.isPending) return;
    const result = await Swal.fire({
      title: "Delete this review?",
      text: "This review will be permanently removed from the site.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "Yes, delete it",
      cancelButtonText: "Cancel",
    });
    if (result.isConfirmed) {
      deleteMutation.mutate(id);
    }
  };

  // A single review reads as weak proof: show the section only from three reviews up.
  if (!isLoading && !isError && reviews.length < 3) return null;

  const displayedReviews = showAll ? reviews : reviews.slice(0, 3);

  return (
    <section className="py-6">
      <div>
        <div className="mb-6">
          <h2 className="app-section-title text-xl sm:text-2xl font-bold text-ink">
            {t("What our patients say")}
          </h2>
          <p className="text-sm text-muted mt-1 max-w-2xl">
            {t("Real experiences from patients using our hospital platform.")}
          </p>
        </div>

        {isLoading ? (
          <LoadingState label={t("Loading patient reviews")} />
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
            description={t("Patient feedback will appear here once submitted.")}
          />
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {displayedReviews.map((review) => {
                const isDeleting =
                  deleteMutation.isPending && deletingId === review.id;
                const dateLabel = review.createdAt
                  ? formatDateLabel(dhakaToday(new Date(review.createdAt)))
                  : "";

                return (
                  <div
                    key={review.id}
                    className="app-surface p-5 sm:p-6 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-4">
                        <div className="flex gap-1" aria-label={`Rated ${review.rating} out of 5`}>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <FaStar
                              key={n}
                              className={
                                n <= review.rating
                                  ? "text-warn"
                                  : "text-line"
                              }
                              size={16}
                              aria-hidden="true"
                            />
                          ))}
                        </div>
                        {isAdmin && (
                          <button
                            type="button"
                            disabled={deleteMutation.isPending}
                            onClick={() => handleDelete(review.id)}
                            aria-label="Delete review"
                            className="app-action app-action-danger app-action-sm"
                          >
                            <FaTrash className="text-xs" aria-hidden="true" />
                            {isDeleting ? "Deleting…" : "Delete"}
                          </button>
                        )}
                      </div>

                      <p className="text-ink text-sm leading-relaxed mb-5 line-clamp-4 whitespace-pre-wrap">
                        &ldquo;{review.text}&rdquo;
                      </p>
                    </div>

                    <div className="flex items-center gap-3 pt-4 border-t border-line">
                      {review.userPhotoUrl ? (
                        <img
                          src={review.userPhotoUrl}
                          alt={review.userName || t("Patient")}
                          className="w-10 h-10 rounded-full object-cover border border-line shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-brand-soft text-brand flex items-center justify-center border border-line shrink-0">
                          <FaUserCircle className="text-xl" aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-ink truncate">
                          {review.userName || t("Patient")}
                        </p>
                        {dateLabel && (
                          <p className="text-xs text-muted">{dateLabel}</p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {reviews.length > 3 && (
              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => setShowAll((prev) => !prev)}
                  className="app-action app-action-secondary"
                >
                  {showAll ? t("Show less") : t("Show more")}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};

export default Reviews;
