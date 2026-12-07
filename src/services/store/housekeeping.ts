// Storage accounting and cleanup for Store-managed files (pure over SqlDb + DiskObjectStorage).
import type { SqlDb } from "../../db/types.ts";
import * as store from "../../repositories/store.ts";
import type { DiskObjectStorage } from "./objectStorage.ts";
import type { DynamicAssetEntry } from "./assetResolver.ts";
import type { ObjectRef } from "./types.ts";

export interface LoadAssetIndexOptions {
  /**
   * A previously built index. Entries whose file was already verified there (same figure file) are reused WITHOUT another native stat, so
   * after an install only the new figures are checked and after a removal none are. Callers rebuild without it (a full pass) whenever the
   * files themselves may have changed behind the database: startup, a completeness change, a failed integrity audit.
   */
  reuse?: readonly DynamicAssetEntry[];
}

/** Asset map for the resolver: only figures of currently installed offers whose file is fully present on disk. */
export async function loadAssetIndex(db: SqlDb, storage: Pick<DiskObjectStorage, "uriOf">, opts: LoadAssetIndexOptions = {}): Promise<DynamicAssetEntry[]> {
  const sizes = new Map((await store.listAllAssets(db)).map((a) => [a.sha256, a.bytes] as const));
  const verified = new Set<string>();
  for (const e of opts.reuse ?? []) verified.add(`${e.sha256}.${e.ext}`);
  const out: DynamicAssetEntry[] = [];
  let stats = 0;
  for (const row of await store.listAssetMap(db)) {
    const bytes = sizes.get(row.sha256);
    if (bytes === undefined) continue;
    if (!verified.has(`${row.sha256}.${row.ext}`)) {
      // uriOf is a synchronous native stat per figure: hand the thread back to the UI every slice.
      if (++stats % 64 === 0) await new Promise<void>((r) => setTimeout(r, 0));
      if (storage.uriOf({ sha256: row.sha256, ext: row.ext, bytes }) === null) continue;
    }
    out.push({ key: row.key, sha256: row.sha256, ext: row.ext, bytes });
  }
  return out;
}

/** Whether two indexes resolve every key to the same file (replacing an identical index would only re-render every figure for nothing). */
export function sameAssetIndex(a: readonly DynamicAssetEntry[] | null, b: readonly DynamicAssetEntry[]): boolean {
  if (!a || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i]!.key !== b[i]!.key || a[i]!.sha256 !== b[i]!.sha256 || a[i]!.ext !== b[i]!.ext) return false;
  return true;
}

export interface SweepResult { removedFiles: number; removedBytes: number; keptStaged: number }

/**
 * Deletes files nothing refers to: leftover `.part` temp files, files no store_assets row owns and no interrupted install staged.
 * Objects staged by an offer that is `installing`/`failed` (resumable) are kept so a retry never re-downloads them.
 */
export async function sweepOrphans(db: SqlDb, storage: DiskObjectStorage, opts: { shouldStop?: () => boolean } = {}): Promise<SweepResult> {
  // The tree walk yields to the UI (RUNTIME-003), so an install can start while it runs. What is protected is therefore read AFTER the walk,
  // and a running Store job aborts the sweep before it removes anything: a file an install just staged or reused must never be deleted.
  const found = await storage.scan();
  await new Promise<void>((r) => setTimeout(r, 0)); // the last walk slice and the first removal slice must not run back to back
  if (opts.shouldStop?.()) return { removedFiles: 0, removedBytes: 0, keptStaged: 0 };
  const keep = new Set<string>((await store.listAllAssets(db)).map((a) => a.sha256));
  let keptStaged = 0;
  for (const m of await store.listMetaByPrefix(db, "stage:")) {
    try { for (const r of JSON.parse(m.value) as ObjectRef[]) if (typeof r?.sha256 === "string") { keep.add(r.sha256); keptStaged++; } } catch { /* damaged bookkeeping: protects nothing */ }
  }
  let removedFiles = 0; let removedBytes = 0;
  for (const f of found) {
    if (!f.partial && f.sha256 && keep.has(f.sha256)) continue;
    if (removedFiles > 0 && removedFiles % SWEEP_SLICE === 0) {
      await new Promise<void>((r) => setTimeout(r, 0));
      if (opts.shouldStop?.()) break;
    }
    storage.removeRel(f.rel);
    removedFiles++; removedBytes += f.bytes;
  }
  return { removedFiles, removedBytes, keptStaged };
}

const SWEEP_SLICE = 32;

export interface DiskUsage { objectFiles: number; objectBytes: number; figureBytes: number; stagedBytes: number; orphanBytes: number }

/** What the Store really occupies on disk (measured, not estimated), split into installed figures, resumable staging and reclaimable orphans. */
export async function measureDiskUsage(db: SqlDb, storage: DiskObjectStorage): Promise<DiskUsage> {
  const assets = new Set((await store.listAllAssets(db)).map((a) => a.sha256));
  const staged = new Set<string>();
  for (const m of await store.listMetaByPrefix(db, "stage:")) {
    try { for (const r of JSON.parse(m.value) as ObjectRef[]) if (typeof r?.sha256 === "string") staged.add(r.sha256); } catch { /* ignore */ }
  }
  const u: DiskUsage = { objectFiles: 0, objectBytes: 0, figureBytes: 0, stagedBytes: 0, orphanBytes: 0 };
  for (const f of await storage.scan()) {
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
