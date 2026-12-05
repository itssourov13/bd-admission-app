// When the Store screen may re-check the catalogue (docs/store/RUNTIME.md: startup never fetches; the Store screen does, throttled).
// Pure so the throttle is unit-tested without React.
import type { CatalogueState, CatalogueStatus } from "../../services/store/jobs.ts";

/** A catalogue synced this recently is not fetched again just because the student switched tabs. */
export const STORE_REFRESH_MIN_AGE_MS = 5 * 60 * 1000;
/** After any attempt (including a failed/offline one) wait this long before the next automatic attempt, so a flaky network is not hammered. */
export const STORE_RETRY_GAP_MS = 30 * 1000;

export interface AutoRefreshInput { now: number; lastAttemptAt: number; status: CatalogueStatus }
export interface AutoRefreshDecision { refresh: boolean; minAgeMs: number }

export function autoRefreshDecision(input: AutoRefreshInput): AutoRefreshDecision {
  const never = { refresh: false, minAgeMs: STORE_REFRESH_MIN_AGE_MS };
  if (input.status === "unconfigured" || input.status === "syncing") return never;
  if (input.lastAttemptAt > 0 && input.now - input.lastAttemptAt < STORE_RETRY_GAP_MS) return never;
  return { refresh: true, minAgeMs: STORE_REFRESH_MIN_AGE_MS };
}

export type CatalogueBanner = "unconfigured" | "syncing" | "offline" | "rejected" | "unsigned" | null;

/** Which notice (if any) explains the state of the list. The cached list is always shown underneath; none of these hides installed content. */
export function catalogueBanner(c: Pick<CatalogueState, "status" | "verified">): CatalogueBanner {
  switch (c.status) {
    case "unconfigured": return "unconfigured";
    case "syncing": return "syncing";
    case "offline": return "offline";
    case "rejected": return "rejected";
    case "ok": return c.verified ? null : "unsigned";
    case "idle": return null;
  }
}
