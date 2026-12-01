import type { SqlDb } from "../db/types";
import { createPackageJobs, type PackageJobs } from "./packageJobs";
import { devicePackageDeps, discardPartialDownload, downloadPackage, freeStorageBytes, installPackageDownloadLifecycle, partialDownloadBytes, pickPackageFile } from "./packageRuntime";
import { LATEST_VERSION } from "../db/schema";

/**
 * The app's single package job (see packageJobs.ts), wired to the device adapters. Module-level on purpose: it keeps running
 * while the student navigates between screens. The database handle is attached once startup has finished.
 */
let currentDb: SqlDb | null = null;

// AppState checkpoint is a single module-level subscription; navigating away from a screen never owns the transfer.
installPackageDownloadLifecycle();

export function attachPackageDb(db: SqlDb | null): void { currentDb = db; }

export const packageJobs: PackageJobs = createPackageJobs({
  db: () => currentDb,
  deps: () => devicePackageDeps(LATEST_VERSION),
  pick: pickPackageFile,
  download: (req, onProgress, token) => downloadPackage(req, onProgress, token),
  freeBytes: freeStorageBytes,
  partialBytes: partialDownloadBytes,
  discardPartial: discardPartialDownload
});
