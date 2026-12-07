// @ts-check
// Pure rules of scripts/data-changed.mjs (did the data update really change anything?), kept apart
// so the unit tests can import them without running git. Plain Node, no dependencies: the workflow
// runs data-changed.mjs without `npm ci`.

/**
 * Keys that only record when a run happened, not what the data are: the snapshot's `updatedAt` and
 * the `checkedAt` that scripts/update.mjs writes on every match page it re-reads (all games of the
 * last two weeks, on every full update).
 */
export const STAMP_KEYS = new Set(["updatedAt", "checkedAt"]);

/**
 * JSON text of a value without its run stamps, for comparing two snapshots.
 * @param {unknown} json
 */
export const withoutStamps = (json) => JSON.stringify(json, (k, v) => (STAMP_KEYS.has(k) ? undefined : v));

/**
 * Whether the snapshot changed beyond its run stamps; `before` is null when there is no committed
 * version to compare with.
 * @param {unknown} before
 * @param {unknown} after
 */
export const snapshotChanged = (before, after) => !before || withoutStamps(before) !== withoutStamps(after);

/**
 * Paths from `git status --porcelain` output ("XY path").
 * @param {string} status
 */
export const changedFiles = (status) => status.split("\n").filter(Boolean).map((line) => line.slice(3).trim());
