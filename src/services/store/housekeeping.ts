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

/** Bounds for the integrity audit: small enough to be invisible at launch, large enough to cover a typical figure set in a few launches. */
export const AUDIT_BUDGET_BYTES = 8 * 1024 * 1024;
export const AUDIT_MAX_OBJECTS = 40;
export const AUDIT_RECHECK_MS = 30 * 24 * 60 * 60 * 1000;
const AUDIT_PREFIX = "audit:";

export interface AuditOptions {
  sha256Bytes: (bytes: Uint8Array) => string | Promise<string>;
  now?: () => number;
  budgetBytes?: number;
  maxObjects?: number;
  recheckMs?: number;
  /** Polled between objects; return true to stop early (e.g. an install started). */
  shouldStop?: () => boolean;
}
export interface AuditResult { checked: number; bytesRead: number; corrupt: number; skipped: number }

/**
 * Re-hashes installed figure files, a bounded slice per run. Size checks (`has()/uriOf()`) cannot see same-size corruption, so this
 * proves content against the SHA-256 recorded in `store_assets`. Least-recently-verified objects go first and a verified object is not
 * re-read for `recheckMs`, so once the set has been covered later launches read nothing.
 *
 * A mismatching file is deleted, nothing more: the `store_assets` row and offer links stay (shared figures keep their owners), the
 * next `checkAssets` marks every owning offer `assets_incomplete`, and "Download figures" re-fetches the object through the normal
 * installer path. An unreadable file is skipped, not deleted, so a transient read error cannot destroy good data.
 */
export async function auditObjects(db: SqlDb, storage: DiskObjectStorage, opts: AuditOptions): Promise<AuditResult> {
  const now = (opts.now ?? Date.now)();
  const budget = opts.budgetBytes ?? AUDIT_BUDGET_BYTES;
  const maxObjects = opts.maxObjects ?? AUDIT_MAX_OBJECTS;
  const recheck = opts.recheckMs ?? AUDIT_RECHECK_MS;
  const result: AuditResult = { checked: 0, bytesRead: 0, corrupt: 0, skipped: 0 };
  const assets = await store.listAllAssets(db);
  const known = new Set(assets.map((a) => a.sha256));
  const last = new Map<string, number>();
  for (const m of await store.listMetaByPrefix(db, AUDIT_PREFIX)) {
    const sha = m.key.slice(AUDIT_PREFIX.length);
    if (!known.has(sha)) { await store.deleteMeta(db, m.key); continue; }
    last.set(sha, Number(m.value) || 0);
  }
  const due = assets.filter((a) => now - (last.get(a.sha256) ?? 0) >= recheck).sort((a, b) => (last.get(a.sha256) ?? 0) - (last.get(b.sha256) ?? 0));
  for (const a of due) {
    if (result.checked >= maxObjects || opts.shouldStop?.()) break;
    // The first object is always allowed so an object larger than the budget still gets audited eventually.
    if (result.checked > 0 && result.bytesRead + a.bytes > budget) break;
    if (!(await storage.has(a))) { result.skipped++; continue; } // missing/short: checkAssets owns that case
    let bytes: Uint8Array;
    try { bytes = await storage.read(a); } catch { result.skipped++; continue; }
    result.checked++; result.bytesRead += bytes.length;
    const good = bytes.length === a.bytes && (await opts.sha256Bytes(bytes)) === a.sha256;
    if (good) await store.setMeta(db, `${AUDIT_PREFIX}${a.sha256}`, String(now));
    else {
      await storage.remove(a).catch(() => undefined);
      await store.deleteMeta(db, `${AUDIT_PREFIX}${a.sha256}`);
      result.corrupt++;
    }
  }
  return result;
}
