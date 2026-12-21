/* eslint-disable react/prop-types */

/**
 * Accessible pagination bar showing item range and 44px Previous/Next controls.
 */
const Pagination = ({ page, limit, total, onPageChange, disabled = false }) => {
  if (!total || total <= 0) return null;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
      <p className="text-sm text-muted tabular-nums">
        Showing {start}–{end} of {total}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="app-action app-action-secondary app-action-sm"
        >
          Previous
        </button>
        <button
          type="button"
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="app-action app-action-secondary app-action-sm"
        >
          Next
        </button>
      </div>
    </div>
  );
};

export default Pagination;
