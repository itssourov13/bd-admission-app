import { useEffect, useSyncExternalStore } from "react";
import { useDb } from "../db/provider";
import { attachPackageDb, packageJobs } from "../services/packageJobsRuntime";
import type { JobState, PackageJobs } from "../services/packageJobs";

/** Subscribes a screen to the module-level package job (it keeps running when the screen is left). */
export function usePackageJob(): { state: JobState; jobs: PackageJobs } {
  const db = useDb();
  useEffect(() => { attachPackageDb(db); }, [db]);
  const state = useSyncExternalStore(packageJobs.subscribe, packageJobs.getState, packageJobs.getState);
  return { state, jobs: packageJobs };
}
