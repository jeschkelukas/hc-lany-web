// @ts-check
// Periods in this league are 15 minutes and GameStats prints the running game clock: 23:46 is the
// 2nd period at 8:46. Shared by the site build and the /api/live function.
export const PERIOD_MINUTES = 15;

// "23:46" in period index 1 -> "8:46". Falls back to the clock itself when it does not fit.
/**
 * @param {string | null | undefined} clock
 * @param {number | null | undefined} period
 * @returns {string}
 */
export const timeInPeriod = (clock, period) => {
  const m = /^(\d+):(\d{2})$/.exec(clock ?? "");
  if (!m || typeof period !== "number" || !Number.isInteger(period)) return clock ?? "";
  const total = Number(m[1]) * 60 + Number(m[2]);
  const offset = Math.min(period, 3) * PERIOD_MINUTES * 60;
  const inPeriod = total - offset;
  if (inPeriod < 0 || inPeriod > PERIOD_MINUTES * 60 + 59) return clock ?? "";
  return `${Math.floor(inPeriod / 60)}:${String(inPeriod % 60).padStart(2, "0")}`;
};

// Period index from the clock alone (for a goal without a period heading).
/** @param {string | null | undefined} clock @returns {number | null} */
export const periodOfClock = (clock) => {
  const m = /^(\d+):(\d{2})$/.exec(clock ?? "");
  if (!m) return null;
  return Math.min(3, Math.floor((Number(m[1]) * 60 + Number(m[2]) - 1) / (PERIOD_MINUTES * 60)));
};
