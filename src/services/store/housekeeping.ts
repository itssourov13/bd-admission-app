// Storage accounting and cleanup for Store-managed files (pure over SqlDb + DiskObjectStorage).
import type { SqlDb } from "../../db/types.ts";
import * as store from "../../repositories/store.ts";
import type { DiskObjectStorage } from "./objectStorage.ts";
import type { DynamicAssetEntry } from "./assetResolver.ts";
import type { ObjectRef } from "./types.ts";

/** Asset map for the resolver: only figures of currently installed offers whose file is fully present on disk. */
export async function loadAssetIndex(db: SqlDb, storage: Pick<DiskObjectStorage, "uriOf">): Promise<DynamicAssetEntry[]> {
  const sizes = new Map((await store.listAllAssets(db)).map((a) => [a.sha256, a.bytes] as const));
  const out: DynamicAssetEntry[] = [];
  for (const row of await store.listAssetMap(db)) {
    const bytes = sizes.get(row.sha256);
    if (bytes === undefined) continue;
    if (storage.uriOf({ sha256: row.sha256, ext: row.ext, bytes }) === null) continue;
    out.push({ key: row.key, sha256: row.sha256, ext: row.ext, bytes });
  }
  return out;
}

export interface SweepResult { removedFiles: number; removedBytes: number; keptStaged: number }

/**
 * Deletes files nothing refers to: leftover `.part` temp files, files no store_assets row owns and no interrupted install staged.
 * Objects staged by an offer that is `installing`/`failed` (resumable) are kept so a retry never re-downloads them.
 */
export async function sweepOrphans(db: SqlDb, storage: DiskObjectStorage): Promise<SweepResult> {
  const keep = new Set<string>((await store.listAllAssets(db)).map((a) => a.sha256));
  let keptStaged = 0;
  for (const m of await store.listMetaByPrefix(db, "stage:")) {
    try { for (const r of JSON.parse(m.value) as ObjectRef[]) if (typeof r?.sha256 === "string") { keep.add(r.sha256); keptStaged++; } } catch { /* damaged bookkeeping: protects nothing */ }
  }
  let removedFiles = 0; let removedBytes = 0;
  for (const f of storage.scan()) {
    if (!f.partial && f.sha256 && keep.has(f.sha256)) continue;
    storage.removeRel(f.rel);
    removedFiles++; removedBytes += f.bytes;
  }
  return { removedFiles, removedBytes, keptStaged };
}

export interface DiskUsage { objectFiles: number; objectBytes: number; figureBytes: number; stagedBytes: number; orphanBytes: number }

/** What the Store really occupies on disk (measured, not estimated), split into installed figures, resumable staging and reclaimable orphans. */
export async function measureDiskUsage(db: SqlDb, storage: DiskObjectStorage): Promise<DiskUsage> {
  const assets = new Set((await store.listAllAssets(db)).map((a) => a.sha256));
  const staged = new Set<string>();
  for (const m of await store.listMetaByPrefix(db, "stage:")) {
    try { for (const r of JSON.parse(m.value) as ObjectRef[]) if (typeof r?.sha256 === "string") staged.add(r.sha256); } catch { /* ignore */ }
  }
  const u: DiskUsage = { objectFiles: 0, objectBytes: 0, figureBytes: 0, stagedBytes: 0, orphanBytes: 0 };
  for (const f of storage.scan()) {
    u.objectFiles++; u.objectBytes += f.bytes;
    if (!f.partial && f.sha256 && assets.has(f.sha256)) u.figureBytes += f.bytes;
    else if (!f.partial && f.sha256 && staged.has(f.sha256)) u.stagedBytes += f.bytes;
    else u.orphanBytes += f.bytes;
  }
  return u;
}
