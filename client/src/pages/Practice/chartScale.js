/**
 * A round axis top split into four even steps, so the scale grows with the
 * numbers: a peak of 3 reads 0 to 4, a peak of 9 reads 0 to 12, a peak of 38
 * reads 0 to 40, a peak of 130 reads 0 to 160.
 */
export function axisMax(value) {
  if (value <= 4) return 4;
  const raw = value / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  // Whole-number steps only: visits are counted, never fractional.
  const step = [1, 2, 3, 4, 5, 6, 8, 10].map((f) => f * magnitude).find((s) => s >= raw);
  return step * 4;
}

export const axisTicks = (max) => [4, 3, 2, 1, 0].map((i) => (max / 4) * i);

/** Height of the DayBox (a title and three rows), for keeping it inside a plot. */
export const DAY_BOX_HEIGHT_PX = 104;
