/**
 * Pure guard for single-select filter chips (Browse subject filter and any later scope filter).
 *
 * A filter press must only enter a "loading" state when the filter value actually changes. React bails out of a
 * same-value state update, so re-running the loader depends on that value changing; pressing the already-selected chip
 * therefore has to be a no-op. `undefined` is a real value (the "All" chip), so identity comparison is used.
 */
export function isFilterChange<T>(current: T, requested: T): boolean {
  return !Object.is(current, requested);
}
