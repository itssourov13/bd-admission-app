import type { SqlDb } from "./types.ts";

/**
 * Memoises an expensive READ-ONLY aggregate (catalogue totals, per-university counts, pool sizes) until catalogue content next changes.
 *
 * Why this exists: the eligibility predicate has to inspect every question and its options, which costs ~100 ms per pass on a laptop
 * (several times that on a phone) for a fully installed Store, and the Home/Varsity screens used to repeat it on every tab focus. The
 * results only change when content is written, so the connection wrapper counts content writes (its "content epoch") and an entry is
 * served only while the epoch equals the one it was computed at. The epoch is captured BEFORE loading, so a write that lands while the
 * loader runs leaves the stored entry stale-by-construction and the next caller recomputes.
 *
 * Never use this for results that also depend on user data (retry sessions, bookmarks, answers) or on a transaction's uncommitted state.
 * A db without `contentMemo` (hand-made test doubles, transaction handles) simply runs the loader every time.
 * Failed loads are not kept. In-flight loads are shared, so two screens asking at once cost one query.
 */
export function memoByContent<T>(db: SqlDb, key: string, load: () => Promise<T>): Promise<T> {
  const memo = db.contentMemo;
  if (!memo) return load();
  const epoch = memo.epoch();
  const hit = memo.cache.get(key);
  if (hit && hit.epoch === epoch) return hit.value as Promise<T>;
  const value = load();
  const entry = { epoch, value };
  memo.cache.set(key, entry);
  // Bounded: the keys are scope-shaped (a handful of universities/papers), but never let a pathological caller grow it without limit.
  if (memo.cache.size > 400) {
    for (const k of memo.cache.keys()) { if (k !== key) { memo.cache.delete(k); if (memo.cache.size <= 300) break; } }
  }
  value.catch(() => { if (memo.cache.get(key) === entry) memo.cache.delete(key); });
  return value;
}
