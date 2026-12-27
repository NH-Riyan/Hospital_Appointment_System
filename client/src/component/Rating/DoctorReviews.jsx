import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { HiOutlineChatBubbleLeftRight } from "react-icons/hi2";
import useAxiosSecure from "../Hooks/useAxiosSecure";
import { apiErrorMessage } from "../../utils/dhakaDate";
import { RatingSummary, StarDisplay } from "./Stars";
import useT from "../../i18n/useT";

const PAGE_SIZE = 5;

const dateLabel = (iso) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }).format(
    new Date(iso),
  );

// Public, anonymous patient reviews for one doctor (GET /doctors/:id/reviews).
const DoctorReviews = ({ doctorId, average, count }) => {
  const { t } = useT();
  const axiosSecure = useAxiosSecure();
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, error, isFetching } = useQuery({
    queryKey: ["doctorReviews", doctorId, page],
    queryFn: async () =>
      (await axiosSecure.get(`/doctors/${doctorId}/reviews`, { params: { page, pageSize: PAGE_SIZE } })).data,
    placeholderData: keepPreviousData,
    enabled: Boolean(doctorId),
  });

  const items = data?.items || [];
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <section className="app-surface p-5 sm:p-6 space-y-4" aria-labelledby="doctor-reviews-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="app-icon-chip" aria-hidden="true">
            <HiOutlineChatBubbleLeftRight className="w-[18px] h-[18px]" />
          </span>
          <h2 id="doctor-reviews-title" className="app-section-title">
            {t("Patient reviews")}
          </h2>
        </div>
        {count > 0 && <RatingSummary average={average} count={count} className="text-sm" />}
      </div>

      {isLoading ? (
        <p className="text-sm text-muted">{t("Loading reviews…")}</p>
      ) : isError ? (
        <p className="app-notice app-notice-danger text-sm">
          {apiErrorMessage(error, t("Reviews could not be loaded."))}
        </p>
      ) : items.length === 0 ? (
        <p className="text-[15px] text-muted">
          {t("No reviews yet. Patients can rate this doctor after a completed visit.")}
        </p>
      ) : (
        <ul className={`divide-y divide-line ${isFetching ? "opacity-70" : ""}`}>
          {items.map((r, i) => (
            <li key={`${r.createdAt}-${i}`} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <StarDisplay value={r.rating} />
                <span className="sr-only">{t("{n} out of 5 stars", { n: r.rating })}</span>
                <span className="text-[13px] font-semibold text-ink">{t("Verified patient")}</span>
                <span className="text-[13px] text-muted">{dateLabel(r.createdAt)}</span>
              </div>
              {r.comment && (
                <p className="text-[15px] text-ink leading-relaxed whitespace-pre-line break-words">{r.comment}</p>
              )}
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav className="flex items-center justify-between gap-3 pt-2 border-t border-line" aria-label="Review pages">
          <button
            type="button"
            className="app-action app-action-secondary app-action-sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            {t("Newer")}
          </button>
          <span className="text-[13px] text-muted tabular-nums">
            {t("Page {page} of {pages}", { page, pages })}
          </span>
          <button
            type="button"
            className="app-action app-action-secondary app-action-sm"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            {t("Older")}
          </button>
        </nav>
      )}
    </section>
  );
};

export default DoctorReviews;
