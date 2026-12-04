import { useSyncExternalStore } from "react";
import { storeJobs } from "../services/store/runtime";
import type { StoreJobs, StoreJobsState } from "../services/store/jobs";

/**
 * Subscribes a screen to the module-level Store job controller. Transfers keep running when the screen is left; coming back re-attaches
 * to the same live state (progress, queue, outcomes, catalogue status).
 */
export function useStoreJobs(): { state: StoreJobsState; jobs: StoreJobs } {
  const state = useSyncExternalStore(storeJobs.subscribe, storeJobs.getState, storeJobs.getState);
  return { state, jobs: storeJobs };
}
