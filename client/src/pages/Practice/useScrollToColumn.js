import { useLayoutEffect } from "react";

/**
 * On a narrow screen a day chart scrolls sideways. This brings the marked column (today)
 * into view, a little in from the right edge, so the latest days show first.
 */
export default function useScrollToColumn(ref, index, columnWidth, key) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || index < 0 || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = Math.max(0, (index + 1) * columnWidth - el.clientWidth + columnWidth * 2);
  }, [ref, index, columnWidth, key]);
}
