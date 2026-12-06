import { InteractionManager } from "react-native";
import Constants from "expo-constants";
import type { SqlDb } from "../../db/types";
import { LATEST_VERSION } from "../../db/schema";
import { STORE_CONFIG } from "../../config/store";
import { devicePackageDeps } from "../packageRuntime";
import { installArchive } from "../packageManager";
import { sha256BytesNative, sha256TextNative } from "../deviceSha256";
import { deviceObjectStorage, freeStorageBytes } from "./deviceStorage";
import { createFetchBytes, createFetchRange } from "./httpClient";
import { createRangedPartTransfer } from "./partTransfer";
import { objectPath } from "./paths";
import { storeAssetResolver } from "./dynamicAssets";
import { auditObjects, measureDiskUsage, sweepOrphans, type DiskUsage, type SweepResult } from "./housekeeping";
import { createAssetIndexRefresher, createStoreChangeHandler } from "./assetIndexRefresher";
import { inspectAssets, type StoreDeps } from "./installer";
import { createStoreJobs, type StoreJobs } from "./jobs";
import { scheduleCatalogueWarmup } from "../catalogueWarmup";
import { getBrandRegistry } from "../../repositories/brand";
import { setBrandDocument, setBrandFileUriResolver } from "../../features/branding/brandState";

/**
 * The app's single Store runtime (docs/store/RUNTIME.md): device adapters + one job controller + the dynamic figure resolver.
 * Module-level on purpose, like packageJobsRuntime: transfers keep running while the student moves between screens, and the database
 * handle is attached once startup has finished. Nothing here contacts the network until the Store is opened or a download is started.
 */
let currentDb: SqlDb | null = null;

export const storeConfigured = (): boolean => STORE_CONFIG.baseUrl !== null;

const fetchBytes = STORE_CONFIG.baseUrl
  ? createFetchBytes({ baseUrl: STORE_CONFIG.baseUrl, fetchImpl: (url, init) => fetch(url, init as RequestInit) as never })
  : async (): Promise<Uint8Array> => { throw new Error("The Store is not configured in this build."); };

const fetchRange = STORE_CONFIG.baseUrl
  ? createFetchRange({ baseUrl: STORE_CONFIG.baseUrl, fetchImpl: (url, init) => fetch(url, init as RequestInit) as never })
  : async (): Promise<{ status: number; bytes: Uint8Array }> => { throw new Error("The Store is not configured in this build."); };

/** Large objects: bounded Range slices appended to a part file (resume = the part file's real length). No archive or figure above the stream threshold is ever buffered. */
const downloadToPart = createRangedPartTransfer({
  fetchRange,
  partBytes: (ref) => deviceObjectStorage.partBytes(ref),
  appendPart: (ref, offset, bytes) => deviceObjectStorage.appendPart(ref, offset, bytes),
  discardPart: (ref) => deviceObjectStorage.discardPart(ref),
  objectPath
});

function deviceDeps(): StoreDeps {
  return {
    fetchBytes,
    storage: deviceObjectStorage,
    sha256Bytes: sha256BytesNative,
    sha256Text: sha256TextNative,
    downloadToPart,
    trustedKeys: STORE_CONFIG.trustedKeys,
    allowUnsigned: STORE_CONFIG.allowUnsigned,
    appVersion: Constants.expoConfig?.version,
    freeBytes: async () => freeStorageBytes(),
    downloadConcurrency: 4,
    // Publisher books delivered as a Format-2 archive go through the existing, tested package manager (offline copy kept for reinstall).
    installArchive: async (bytes, contract) => {
      const db = currentDb;
      if (!db) return { ok: false, message: "The app is still starting." };
      // Staged: the book stays hidden until the Store offer is finalised, and its identity/count must match the signed manifest.
      const outcome = await installArchive(db, bytes, devicePackageDeps(LATEST_VERSION), { source: "catalogue", stage: true, ...(contract ? { expect: contract } : {}) });
      return { ok: outcome.ok, ...(outcome.error ? { message: outcome.error.message } : {}) };
    }
  };
}

/** Rebuilds the figure map from SQLite (what is installed) and the disk (what is really there), after every Store change. */
const assetIndex = createAssetIndexRefresher({ storage: deviceObjectStorage, apply: (entries) => storeAssetResolver.setIndex(entries) });

/** Full rebuild (fresh file check for every figure): startup, and whenever the files may have changed behind the database. */
export async function refreshAssetIndex(db: SqlDb): Promise<void> {
  await assetIndex.rebuild(db, { full: true });
}

// Store-delivered brand logos share the same app-private content-addressed storage as figure objects (ADR-075).
setBrandFileUriResolver((ref) => deviceObjectStorage.uriOf(ref));

let brandSignature = "";
/** Restore the held registry from SQLite; names and grouping also have an offline metadata seed. */
export async function refreshBrand(db: SqlDb): Promise<void> {
  const held = await getBrandRegistry(db).catch(() => null);
  const signature = held ? `${held.sha256}|${held.logos.map((l) => l.sha256).join(",")}` : "";
  if (signature === brandSignature) return;
  brandSignature = signature;
  setBrandDocument(held?.document ?? null);
}

const storeBusy = (): boolean => storeJobs.getState().active !== null;
/** Background work waits until running animations/interactions have finished, so warm-up never lands in the middle of a transition or a scroll. */
const whenUiIdle = (): Promise<void> => new Promise((resolve) => { InteractionManager.runAfterInteractions(() => resolve()); });

export const storeJobs: StoreJobs = createStoreJobs({
  db: () => currentDb,
  configured: storeConfigured,
  deps: deviceDeps,
  // Operation: scoped check + incremental index (see assetIndexRefresher.ts). Catalogue sync: metadata only, no file check, no index rebuild.
  afterChange: createStoreChangeHandler(assetIndex, {
    after: async (db) => {
      await refreshBrand(db);
      scheduleCatalogueWarmup(db, storeBusy, undefined, whenUiIdle);
    }
  })
});

/**
 * Called once startup finished. The figure map is built first so installed figures render immediately (including offline); the
 * orphan sweep, bounded integrity audit and completeness check run afterwards, off the critical path.
 */
export function attachStoreRuntime(db: SqlDb | null): void {
  currentDb = db;
  if (!db) return;
  void refreshAssetIndex(db).catch(() => undefined);
  void refreshBrand(db);
  scheduleCatalogueWarmup(db, storeBusy, 2500, whenUiIdle);
  setTimeout(() => {
    void (async () => {
      try {
        await sweepOrphans(db, deviceObjectStorage, { shouldStop: storeBusy });
        // Bounded SHA-256 slice (see auditObjects): catches same-size corruption that size checks cannot; skipped while a job runs.
        const audit = await auditObjects(db, deviceObjectStorage, { sha256Bytes: sha256BytesNative, shouldStop: () => storeJobs.getState().active !== null }).catch(() => null);
        const { changed, missing } = await inspectAssets(db, { storage: deviceObjectStorage });
        // A missing file counts even when no offer's status flipped (an already-incomplete offer can lose another figure).
        if (changed.length > 0 || missing.length > 0 || (audit?.corrupt ?? 0) > 0) await refreshAssetIndex(db);
      } catch { /* housekeeping is retried on the next launch */ }
    })();
  }, 4000);
}

/** Student-initiated "free up space": removes orphaned/partial files and reports what was reclaimed. */
export async function cleanUpStoreFiles(): Promise<SweepResult | null> {
  const db = currentDb;
  if (!db || storeJobs.getState().active) return null;
  return sweepOrphans(db, deviceObjectStorage, { shouldStop: storeBusy });
}

let usageFlight: { revision: number; promise: Promise<DiskUsage | null> } | null = null;
/**
 * Single-flight per data revision: focus and revision effects (and quick tab switches) share one object-tree walk instead of starting one
 * each (RUNTIME-003). A walk that began before an install/remove finished is never reused afterwards, so the numbers stay current.
 */
export function storeDiskUsage(): Promise<DiskUsage | null> {
  const db = currentDb;
  if (!db) return Promise.resolve(null);
  const revision = storeJobs.getState().dataRevision;
  if (usageFlight && usageFlight.revision === revision) return usageFlight.promise;
  const flight = { revision, promise: measureDiskUsage(db, deviceObjectStorage) };
  usageFlight = flight;
  const clear = () => { if (usageFlight === flight) usageFlight = null; };
  flight.promise.then(clear, clear);
  return flight.promise;
}
