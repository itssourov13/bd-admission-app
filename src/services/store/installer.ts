// Store installer lifecycle (docs/STORE_IMPLEMENTATION_PLAN.md §3.3, ADR-061). Pure and dependency-injected: no React Native, no fs.
// catalogue sync -> install / update / remove / reinstall / recover, with object-level resume and atomic visibility.
//
// Consistency model (why it is safe to stop at any instruction):
//  * Objects are staged and hash-verified BEFORE the database is touched; every consumed object is re-verified when read.
//  * A university pack is imported in its own transaction. Papers a pack creates are hidden inside that same transaction
//    (retired_at + store_hidden), so there is no instant at which a half-installed offer is visible. Papers that already existed stay
//    exactly as they were (visible or hidden) until finalisation.
//  * "Which packs are already in place" is decided from the signature the importer itself stores in question_batches.pack_signature,
//    so a resumed or repeated install skips finished packs and never re-downloads them.
//  * Finalisation (counts verified, new papers revealed, dropped batches hidden, assets linked, state=installed) is ONE transaction.
//  * A failed update leaves state=installed at the old version (targetVersion/errorCode record the failed attempt); a failed fresh
//    install is a resumable `failed`. A killed process is repaired by recoverInterrupted().
import type { SqlDb } from "../../db/types.ts";
import * as store from "../../repositories/store.ts";
import { importQuestionPack, packSignature } from "../importer.ts";
import { installLibraryPack } from "../libraryImporter.ts";
import { purgeBookContent } from "../bookPackage.ts";
import { JU_CUTOVER, legacyCutoverPending, runLegacyCutoverInTransaction, type LegacyCutoverSpec } from "../legacyCutover.ts";
import { legacyRemapSignature } from "../../content/seedFormat.ts";
import { verifyEnvelope } from "./signature.ts";
import { compareVersions, manifestPath, objectPath, CATALOGUE_PATH } from "./paths.ts";
import { validateManifest } from "./validators.ts";
import type { CatalogueOffer, ObjectRef, StoreManifest, TrustedKey } from "./types.ts";

export interface ObjectStorage {
  /** True only when the object is fully present with the expected size (partial files must report false). */
  has(ref: ObjectRef): Promise<boolean>;
  /** Must be atomic (temp file + move): a crash never leaves a file that `has` reports as present but is truncated. */
  write(ref: ObjectRef, bytes: Uint8Array): Promise<void>;
  read(ref: ObjectRef): Promise<Uint8Array>;
  remove(ref: ObjectRef): Promise<void>;
}

export interface StoreDeps {
  /** GET a path relative to the Store base URL; throws on network/HTTP failure. */
  fetchBytes: (path: string, signal?: AbortSignal) => Promise<Uint8Array>;
  storage: ObjectStorage;
  sha256Bytes: (bytes: Uint8Array) => string | Promise<string>;
  trustedKeys: readonly TrustedKey[];
  /** Development only: accept an unsigned catalogue when no key is configured. */
  allowUnsigned?: boolean;
  appVersion?: string;
  now?: () => number;
  /** Free bytes on the device, or null when unknown. */
  freeBytes?: () => Promise<number | null>;
  signal?: AbortSignal;
  onProgress?: (p: StoreProgress) => void;
  /** Installs a Format-2 book archive (wired to packageManager.installArchive by the app). */
  installArchive?: (bytes: Uint8Array) => Promise<{ ok: boolean; message?: string }>;
  decodeUtf8?: (bytes: Uint8Array) => string;
  /** Legacy collection replacements this build can apply (default: JU). A manifest naming another set is refused. */
  legacyCutovers?: readonly LegacyCutoverSpec[];
  /** Parallel object downloads (default 1; the device runtime uses 4 because a collection can carry hundreds of small figures). */
  downloadConcurrency?: number;
}

export type StorePhase = "manifest" | "downloading" | "verifying" | "importing" | "finishing";
export interface StoreProgress { phase: StorePhase; done: number; total: number; offerId: string; bytesDone?: number; bytesTotal?: number }

export type StoreErrorCode =
  | "offer_not_found" | "offer_unavailable" | "app_too_old" | "manifest_hash" | "manifest_invalid" | "no_space" | "network" | "hash_mismatch"
  | "pack_invalid" | "import_failed" | "count_mismatch" | "cancelled" | "not_installed" | "unsupported" | "catalogue_rejected" | "busy" | "downgrade";

export interface StoreResult {
  ok: boolean;
  offerId: string;
  action: "install" | "update" | "reinstall" | "remove" | "noop";
  version?: number;
  code?: StoreErrorCode;
  message?: string;
}

class Fail extends Error {
  code: StoreErrorCode;
  constructor(code: StoreErrorCode, message: string) { super(message); this.code = code; }
}

const MIN_FREE_MARGIN = 8 * 1024 * 1024;
/** Database growth is roughly the size of the pack JSON; keep generous head-room so the device is not driven to zero. */
const DB_GROWTH_FACTOR = 4;
const nowOf = (d: StoreDeps) => (d.now ?? Date.now)();
const decode = (d: StoreDeps, b: Uint8Array) => (d.decodeUtf8 ?? ((x: Uint8Array) => new TextDecoder().decode(x)))(b);
const stageKey = (offerId: string) => `stage:${offerId}`;

/** One operation per offer at a time (a double tap, or install racing remove, must not interleave). */
const busy = new Set<string>();
export const isBusy = (offerId: string): boolean => busy.has(offerId);

// ---- catalogue sync -------------------------------------------------------------------------------------------------------
export interface SyncResult { ok: boolean; offline: boolean; catalogueVersion: number | null; verified: boolean; error?: string }

/** Fetches, verifies (signature, schema, rollback) and caches the catalogue. On any failure the previously cached catalogue stays in use. */
export async function syncCatalogue(db: SqlDb, deps: StoreDeps): Promise<SyncResult> {
  const cached = Number((await store.getMeta(db, "catalogue_version")) ?? "0") || 0;
  let text: string;
  try { text = decode(deps, await deps.fetchBytes(CATALOGUE_PATH, deps.signal)); }
  catch (e) { return { ok: false, offline: true, catalogueVersion: cached || null, verified: false, error: e instanceof Error ? e.message : "network error" }; }
  const res = verifyEnvelope(text, { trustedKeys: deps.trustedKeys, minCatalogueVersion: cached, allowUnsignedWithoutKeys: deps.allowUnsigned === true });
  if (!res.ok || !res.catalogue) {
    await store.addEvent(db, { action: "refused", ok: false, code: res.failure ?? "catalogue_rejected", detail: res.errors.join("; ").slice(0, 300) }, nowOf(deps));
    return { ok: false, offline: false, catalogueVersion: cached || null, verified: false, error: res.errors.join("; ") };
  }
  await store.replaceCatalogue(db, res.catalogue, res.verified, nowOf(deps));
  await store.addEvent(db, { action: "catalogue", ok: true, toVersion: res.catalogue.catalogueVersion }, nowOf(deps));
  return { ok: true, offline: false, catalogueVersion: res.catalogue.catalogueVersion, verified: res.verified };
}

// ---- display status -------------------------------------------------------------------------------------------------------
export type OfferStatusView = "coming_soon" | "unavailable" | "not_installed" | "installing" | "installed" | "update_available" | "assets_incomplete" | "failed" | "removed";

/** True when the catalogue offers different content than the installed copy (newer version, or the same version republished). */
export function hasUpdate(offer: CatalogueOffer, install: store.StoreInstall | null): boolean {
  if (!install || install.state !== "installed" || offer.status !== "available" || offer.version === undefined) return false;
  // Content identity decides when both sides know it (adopted pre-Store content and republished manifests alike).
  if (offer.fingerprint && install.fingerprint) return offer.fingerprint !== install.fingerprint;
  if (install.version === null) return !!offer.manifest && install.manifestSha256 !== offer.manifest.sha256; // adopted content: unknown version
  if (offer.version > install.version) return true;
  return offer.version === install.version && !!offer.manifest && install.manifestSha256 !== null && install.manifestSha256 !== offer.manifest.sha256;
}

export function offerStatusView(offer: CatalogueOffer, install: store.StoreInstall | null): OfferStatusView {
  const installed = install?.state === "installed";
  if (offer.status === "coming_soon") return installed ? "installed" : "coming_soon";
  if (offer.status === "unavailable" && !installed) return "unavailable";
  if (!install) return "not_installed";
  switch (install.state) {
    case "installing": return "installing";
    case "failed": return "failed";
    case "removed": return "removed";
    case "installed":
      if (install.assetsState === "incomplete") return "assets_incomplete";
      return hasUpdate(offer, install) ? "update_available" : "installed";
  }
}

// ---- object helpers -------------------------------------------------------------------------------------------------------
function check(deps: StoreDeps): void {
  if (deps.signal?.aborted) throw new Fail("cancelled", "Cancelled.");
}

async function matches(deps: StoreDeps, bytes: Uint8Array, ref: ObjectRef): Promise<boolean> {
  return bytes.length === ref.bytes && (await deps.sha256Bytes(bytes)) === ref.sha256;
}

async function download(deps: StoreDeps, ref: ObjectRef): Promise<Uint8Array> {
  let bytes: Uint8Array;
  try { bytes = await deps.fetchBytes(objectPath(ref), deps.signal); }
  catch (e) { if (deps.signal?.aborted) throw new Fail("cancelled", "Cancelled."); throw new Fail("network", e instanceof Error ? e.message : "network error"); }
  if (!(await matches(deps, bytes, ref))) throw new Fail("hash_mismatch", `Downloaded file ${ref.sha256.slice(0, 12)} is corrupt.`);
  await deps.storage.write(ref, bytes);
  return bytes;
}

/** Reads a staged object and proves its hash. A missing or corrupted cache entry is discarded and downloaded again once. */
async function readVerified(deps: StoreDeps, ref: ObjectRef): Promise<Uint8Array> {
  try {
    const bytes = await deps.storage.read(ref);
    if (await matches(deps, bytes, ref)) return bytes;
  } catch { /* missing or unreadable: fall through to a fresh download */ }
  await deps.storage.remove(ref).catch(() => undefined);
  return download(deps, ref);
}

async function readJson(deps: StoreDeps, ref: ObjectRef): Promise<any> {
  const bytes = await readVerified(deps, ref);
  try { return JSON.parse(decode(deps, bytes)); } catch { throw new Fail("pack_invalid", `Stored file ${ref.sha256.slice(0, 12)} is not valid JSON.`); }
}

async function gcAssets(db: SqlDb, deps: StoreDeps): Promise<void> {
  const orphans = await store.listUnreferencedAssets(db);
  for (const a of orphans) await deps.storage.remove({ sha256: a.sha256, bytes: a.bytes, ext: a.ext }).catch(() => undefined);
  await store.deleteAssetRows(db, orphans.map((a) => a.sha256));
}

/** Removes the pack/archive objects staged for an offer (they are consumed by the importer; only figures stay on disk). */
async function dropStaged(db: SqlDb, deps: StoreDeps, offerId: string): Promise<void> {
  const raw = await store.getMeta(db, stageKey(offerId));
  if (raw) {
    try {
      const refs = JSON.parse(raw) as (ObjectRef & { asset?: boolean })[];
      for (const r of refs) if (!r.asset && !(await store.hasAsset(db, r.sha256))) await deps.storage.remove(r).catch(() => undefined);
    } catch { /* damaged bookkeeping: nothing to delete */ }
  }
  await store.deleteMeta(db, stageKey(offerId));
}

// ---- install / update / reinstall -----------------------------------------------------------------------------------------
async function loadManifest(deps: StoreDeps, offer: CatalogueOffer): Promise<StoreManifest> {
  if (offer.status !== "available" || !offer.manifest || offer.version === undefined) throw new Fail("offer_unavailable", "This offer is not available yet.");
  let bytes: Uint8Array;
  try { bytes = await deps.fetchBytes(manifestPath(offer.offerId, offer.version), deps.signal); }
  catch (e) { if (deps.signal?.aborted) throw new Fail("cancelled", "Cancelled."); throw new Fail("network", e instanceof Error ? e.message : "network error"); }
  if (bytes.length !== offer.manifest.bytes || (await deps.sha256Bytes(bytes)) !== offer.manifest.sha256) throw new Fail("manifest_hash", "The manifest does not match the signed catalogue.");
  let json: unknown;
  try { json = JSON.parse(decode(deps, bytes)); } catch { throw new Fail("manifest_invalid", "The manifest is not valid JSON."); }
  const v = validateManifest(json, { offerId: offer.offerId, version: offer.version });
  if (!v.ok || !v.value) throw new Fail("manifest_invalid", v.errors.slice(0, 2).join("; "));
  return v.value;
}

type Needed = ObjectRef & { asset?: boolean };

/** Papers that other (still present) offers own: removing or dropping a batch must never hide these. */
async function papersOwnedByOthers(db: SqlDb, offerId: string): Promise<Set<string>> {
  const owned = new Set<string>();
  for (const i of await store.listInstalls(db)) {
    if (i.offerId === offerId || i.state === "removed") continue;
    for (const b of await store.listInstallBatches(db, i.offerId)) for (const id of b.paperIds) owned.add(id);
  }
  return owned;
}

async function stageObjects(db: SqlDb, deps: StoreDeps, offerId: string, objects: Needed[]): Promise<void> {
  const unique = [...new Map(objects.map((o) => [o.sha256, o])).values()];
  await store.setMeta(db, stageKey(offerId), JSON.stringify(unique));
  const missing: Needed[] = [];
  for (const o of unique) {
    if (!(await deps.storage.has(o))) { missing.push(o); continue; }
    // A file that survived from an earlier attempt is only trusted if a finished install already verified it; otherwise prove it now.
    if (!(await store.hasAsset(db, o.sha256))) {
      check(deps);
      let ok = false;
      try { ok = await matches(deps, await deps.storage.read(o), o); } catch { ok = false; }
      if (!ok) { await deps.storage.remove(o).catch(() => undefined); missing.push(o); }
    }
  }
  const need = missing.reduce((a, o) => a + o.bytes, 0) + unique.filter((o) => !o.asset).reduce((a, o) => a + o.bytes, 0) * DB_GROWTH_FACTOR;
  const free = deps.freeBytes ? await deps.freeBytes() : null;
  if (free !== null && free < need + MIN_FREE_MARGIN) throw new Fail("no_space", `Not enough free storage (${Math.ceil(need / 1048576)} MB needed).`);
  const total = missing.length;
  const bytesTotal = missing.reduce((a, o) => a + o.bytes, 0);
  let done = 0; let bytesDone = 0;
  // A small worker pool (opt-in via deps.downloadConcurrency; 1 = strictly sequential). The first failure stops every worker and is rethrown.
  const workers = Math.max(1, Math.min(deps.downloadConcurrency ?? 1, 8, missing.length || 1));
  let next = 0; let failure: unknown = null;
  const run = async () => {
    while (failure === null) {
      const i = next++;
      if (i >= missing.length) return;
      try {
        check(deps);
        await download(deps, missing[i]!);
        done++; bytesDone += missing[i]!.bytes;
        deps.onProgress?.({ phase: "downloading", done, total, offerId, bytesDone, bytesTotal });
      } catch (e) { if (failure === null) failure = e; return; }
    }
  };
  await Promise.all(Array.from({ length: workers }, run));
  if (failure !== null) throw failure;
}

export async function installOffer(db: SqlDb, offerId: string, deps: StoreDeps): Promise<StoreResult> {
  if (busy.has(offerId)) return { ok: false, offerId, action: "install", code: "busy", message: "Another operation on this offer is already running." };
  busy.add(offerId);
  try { return await runInstall(db, offerId, deps); } finally { busy.delete(offerId); }
}

async function runInstall(db: SqlDb, offerId: string, deps: StoreDeps): Promise<StoreResult> {
  const offer = await store.getOffer(db, offerId);
  const prev = await store.getInstall(db, offerId);
  const wasInstalled = prev?.state === "installed";
  const action: StoreResult["action"] = wasInstalled ? "update" : prev?.state === "removed" ? "reinstall" : "install";
  let started = false;
  const fail = async (e: unknown): Promise<StoreResult> => {
    const f = e instanceof Fail ? e : new Fail("import_failed", e instanceof Error ? e.message : String(e));
    const t = nowOf(deps);
    const refused = f.code === "offer_unavailable" || f.code === "offer_not_found" || f.code === "app_too_old" || f.code === "downgrade";
    // Only an install that actually began (or one that already has a row) records a failed state; a refused request leaves no trace.
    if (started || (prev && !refused)) {
      await store.upsertInstall(db, offerId, wasInstalled
        ? { stage: null, targetVersion: null, errorCode: f.code, errorDetail: f.message.slice(0, 300) }
        : { offerKind: offer?.offerKind ?? prev?.offerKind ?? "university_collection", origin: prev?.origin ?? "store", state: "failed", stage: null, errorCode: f.code, errorDetail: f.message.slice(0, 300) }, t).catch(() => undefined);
    }
    await store.addEvent(db, { offerId, action: refused ? "refused" : action, ok: false, code: f.code, detail: f.message.slice(0, 300), fromVersion: prev?.version ?? null, toVersion: offer?.version ?? null }, t).catch(() => undefined);
    return { ok: false, offerId, action, code: f.code, message: f.message };
  };
  try {
    if (!offer) throw new Fail("offer_not_found", "Unknown offer. Refresh the catalogue.");
    const manifest = await loadManifest(deps, offer);
    if (manifest.minAppVersion && deps.appVersion && compareVersions(deps.appVersion, manifest.minAppVersion) < 0) throw new Fail("app_too_old", `Requires app version ${manifest.minAppVersion} or newer.`);
    if (wasInstalled && prev!.version !== null && manifest.version < prev!.version) throw new Fail("downgrade", `Version ${prev!.version} is already installed; this is the older version ${manifest.version}.`);
    if (wasInstalled && prev!.fingerprint === manifest.fingerprint && prev!.assetsState !== "incomplete") {
      if (prev!.manifestSha256 !== offer.manifest!.sha256 || prev!.version !== manifest.version) {
        await store.upsertInstall(db, offerId, { version: manifest.version, manifestSha256: offer.manifest!.sha256, manifestJson: JSON.stringify(manifest), errorCode: null, errorDetail: null }, nowOf(deps));
      }
      return { ok: true, offerId, action: "noop", version: manifest.version };
    }

    // Decide what actually has to be fetched/imported: a pack whose signature the importer already recorded in the database is done.
    const todo: StoreManifest["packs"] = [];
    for (const part of manifest.packs) {
      const row = await db.getFirstAsync<{ pack_signature: string | null }>("SELECT pack_signature FROM question_batches WHERE id = ?", [part.batchId]);
      if (row?.pack_signature !== part.signature) todo.push(part);
    }
    const needed: Needed[] = todo.map((p) => p.object);
    if (manifest.libraryPack) needed.push(manifest.libraryPack.object);
    if (manifest.archive) needed.push(manifest.archive.object);
    let remapSpec: LegacyCutoverSpec | null = null;
    if (manifest.legacyRemap) {
      remapSpec = (deps.legacyCutovers ?? [JU_CUTOVER]).find((s) => s.id === manifest.legacyRemap!.id) ?? null;
      if (!remapSpec) throw new Fail("unsupported", "This app version cannot apply the collection replacement; update the app.");
      // The mapping is only fetched when an obsolete collection is actually present on this device.
      if (await legacyCutoverPending(db, remapSpec)) needed.push(manifest.legacyRemap.object); else remapSpec = null;
    }
    for (const a of manifest.assets) needed.push({ ...a.object, asset: true });

    started = true;
    await store.upsertInstall(db, offerId, { offerKind: manifest.offerKind, origin: prev?.origin ?? "store", ...(wasInstalled ? {} : { state: "installing" as const }), targetVersion: manifest.version, stage: "downloading", errorCode: null, errorDetail: null }, nowOf(deps));
    deps.onProgress?.({ phase: "manifest", done: 1, total: 1, offerId });
    await stageObjects(db, deps, offerId, needed);
    check(deps);

    // Parse and validate everything before the database is touched.
    deps.onProgress?.({ phase: "verifying", done: 0, total: todo.length, offerId });
    const packs: { part: StoreManifest["packs"][number]; json: any }[] = [];
    for (const part of todo) {
      check(deps);
      const json = await readJson(deps, part.object);
      if (json?.batch?.id !== part.batchId || packSignature(json) !== part.signature) throw new Fail("pack_invalid", `Pack ${part.batchId} does not match the manifest.`);
      packs.push({ part, json });
      deps.onProgress?.({ phase: "verifying", done: packs.length, total: todo.length, offerId });
    }
    const libraryJson = manifest.libraryPack ? await readJson(deps, manifest.libraryPack.object) : null;
    let remapRows: [string, string][] | null = null;
    if (remapSpec && manifest.legacyRemap) {
      const doc = await readJson(deps, manifest.legacyRemap.object);
      const rows = doc?.rows as [string, string][] | undefined;
      if (doc?.id !== manifest.legacyRemap.id || !Array.isArray(rows) || rows.length !== manifest.legacyRemap.rows || legacyRemapSignature(rows) !== manifest.legacyRemap.signature) throw new Fail("pack_invalid", "The collection replacement mapping does not match the manifest.");
      remapRows = rows;
    }
    const archiveBytes = manifest.archive ? await readVerified(deps, manifest.archive.object) : null;
    if (archiveBytes && !deps.installArchive) throw new Fail("unsupported", "This build cannot install book archives.");

    await store.upsertInstall(db, offerId, { stage: "importing" }, nowOf(deps));
    let done = 0;
    for (const { part, json } of packs) {
      check(deps);
      const ids: string[] = json.papers.map((p: { id: string }) => p.id);
      const fresh: string[] = [];
      for (const id of ids) if (!(await db.getFirstAsync("SELECT id FROM exam_papers WHERE id = ?", [id]))) fresh.push(id);
      // Papers that did not exist before are hidden in the same transaction that creates them (no visible half-install).
      const report = await importQuestionPack(db, json, nowOf(deps), undefined, undefined, { afterImport: async (tx) => { await store.hidePapers(tx, offerId, fresh, nowOf(deps)); } });
      if (report.errors.length > 0 || report.rejected > 0) throw new Fail("import_failed", `Pack ${part.batchId}: ${report.errors.slice(0, 2).join("; ") || "rejected"}`);
      done++;
      deps.onProgress?.({ phase: "importing", done, total: packs.length, offerId });
    }
    for (const part of manifest.packs) {
      await store.upsertInstallBatch(db, offerId, { batchId: part.batchId, packSignature: part.signature, paperIds: part.paperIds, questionCount: part.questionCount });
    }
    if (libraryJson) {
      const r = await installLibraryPack(db, libraryJson, { installState: "installed", now: nowOf(deps) });
      if (!r.ok) throw new Fail("import_failed", r.errors.slice(0, 2).join("; ") || "library pack rejected");
    }
    if (archiveBytes) {
      const r = await deps.installArchive!(archiveBytes);
      if (!r.ok) throw new Fail("import_failed", r.message ?? "archive rejected");
    }

    // Finalise: verify counts first (nothing is revealed if the data is not what the manifest promised).
    deps.onProgress?.({ phase: "finishing", done: 0, total: 1, offerId });
    for (const part of manifest.packs) {
      const row = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM questions WHERE batch_id = ?", [part.batchId]);
      if ((row?.n ?? 0) < part.questionCount) throw new Fail("count_mismatch", `Pack ${part.batchId} has ${row?.n ?? 0} of ${part.questionCount} questions.`);
    }
    if (manifest.libraryPack) {
      const bookId = manifest.libraryPack.bookId;
      const row = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM content_unit_questions WHERE book_id = ?", [bookId]);
      const distinct = await db.getFirstAsync<{ n: number }>("SELECT COUNT(DISTINCT question_id) AS n FROM content_unit_questions WHERE book_id = ?", [bookId]);
      if ((distinct?.n ?? row?.n ?? 0) < manifest.libraryPack.questionCount) throw new Fail("count_mismatch", `Book ${bookId} has ${distinct?.n ?? 0} of ${manifest.libraryPack.questionCount} questions.`);
    }
    const keep = new Set(manifest.packs.map((p) => p.batchId));
    const keepPapers = new Set(manifest.packs.flatMap((p) => p.paperIds));
    const dropped = (await store.listInstallBatches(db, offerId)).filter((b) => !keep.has(b.batchId));
    const others = dropped.length > 0 ? await papersOwnedByOthers(db, offerId) : new Set<string>();
    const t = nowOf(deps);
    let replacement: string | null = null;
    await db.withTransactionAsync(async (tx) => {
      // Collection replacement runs INSIDE the finalising transaction: every pack is imported and counted at this point, and the student's references
      // move from the obsolete ids to the new ones in the same commit that reveals the new papers and marks the offer installed. A failure (or a
      // process kill) rolls all of it back: the old collection stays active and the install stays resumable; there is no state in which the old
      // collection is gone but the new one is still hidden.
      if (remapSpec && remapRows) {
        try { const sum = await runLegacyCutoverInTransaction(tx, remapSpec, { kind: "rows", rows: remapRows }, t); replacement = `replaced ${sum.deleted.questions} obsolete question(s)`; }
        catch (e) { throw new Fail("import_failed", `Collection replacement failed: ${e instanceof Error ? e.message : String(e)}`); }
      }
      const gone = dropped.flatMap((b) => b.paperIds).filter((id) => !keepPapers.has(id) && !others.has(id));
      if (gone.length > 0) await store.hidePapers(tx, offerId, gone, t);
      if (dropped.length > 0) await store.deleteInstallBatches(tx, offerId, dropped.map((b) => b.batchId));
      await store.unlinkOfferAssets(tx, offerId);
      for (const a of manifest.assets) await store.recordAsset(tx, { sha256: a.object.sha256, ext: a.object.ext, bytes: a.object.bytes }, t);
      await store.linkOfferAssets(tx, offerId, manifest.assets.map((a) => ({ key: a.key, sha256: a.object.sha256 })));
      await store.revealPapers(tx, offerId, [...keepPapers]);
      await store.upsertInstall(tx, offerId, {
        state: "installed", version: manifest.version, fingerprint: manifest.fingerprint, manifestSha256: offer.manifest!.sha256, manifestJson: JSON.stringify(manifest), targetVersion: null,
        assetsState: manifest.assets.length > 0 ? "complete" : "none", questionCount: manifest.libraryPack ? manifest.libraryPack.questionCount : manifest.counts.questions,
        bytes: manifest.counts.totalBytes, stage: null, errorCode: null, errorDetail: null, installedAt: prev?.installedAt ?? t
      }, t);
      await store.addEvent(tx, { offerId, action, ok: true, fromVersion: prev?.version ?? null, toVersion: manifest.version, ...(replacement ? { detail: replacement } : {}) }, t);
    });
    // Housekeeping never turns a finished install into a failure.
    await dropStaged(db, deps, offerId).catch(() => undefined);
    await gcAssets(db, deps).catch(() => undefined);
    return { ok: true, offerId, action, version: manifest.version };
  } catch (e) {
    return fail(e);
  }
}

// ---- remove ---------------------------------------------------------------------------------------------------------------
/**
 * Hides the offer's papers (or purges the book), drops its figure links and frees unreferenced files.
 * Learner data and question rows it references are never deleted; papers another offer still owns stay visible.
 */
export async function removeOffer(db: SqlDb, offerId: string, deps: StoreDeps): Promise<StoreResult> {
  if (busy.has(offerId)) return { ok: false, offerId, action: "remove", code: "busy", message: "Another operation on this offer is already running." };
  busy.add(offerId);
  try { return await runRemove(db, offerId, deps); } finally { busy.delete(offerId); }
}

async function runRemove(db: SqlDb, offerId: string, deps: StoreDeps): Promise<StoreResult> {
  const install = await store.getInstall(db, offerId);
  const t = nowOf(deps);
  if (!install || (install.state !== "installed" && install.state !== "failed")) {
    await store.addEvent(db, { offerId, action: "refused", ok: false, code: "not_installed" }, t);
    return { ok: false, offerId, action: "remove", code: "not_installed", message: "This offer is not installed." };
  }
  try {
    if (install.offerKind === "university_collection") {
      const batches = await store.listInstallBatches(db, offerId);
      const others = await papersOwnedByOthers(db, offerId);
      const mine = batches.flatMap((b) => b.paperIds).filter((id) => !others.has(id));
      await db.withTransactionAsync(async (tx) => {
        await store.hidePapers(tx, offerId, mine, t);
        await store.unlinkOfferAssets(tx, offerId);
        await store.upsertInstall(tx, offerId, { state: "removed", assetsState: "none", stage: null, targetVersion: null, errorCode: null, errorDetail: null }, t);
        await store.addEvent(tx, { offerId, action: "remove", ok: true, fromVersion: install.version, toVersion: null }, t);
      });
    } else {
      let bookId: string | null = null;
      try { const m = JSON.parse(install.manifestJson ?? "{}") as StoreManifest; bookId = m.libraryPack?.bookId ?? m.archive?.bookId ?? null; } catch { bookId = null; }
      if (bookId) await purgeBookContent(db, bookId, t);
      await db.withTransactionAsync(async (tx) => {
        await store.unlinkOfferAssets(tx, offerId);
        await store.upsertInstall(tx, offerId, { state: "removed", assetsState: "none", stage: null, targetVersion: null, errorCode: null, errorDetail: null }, t);
        await store.addEvent(tx, { offerId, action: "remove", ok: true, fromVersion: install.version, toVersion: null }, t);
      });
    }
    await dropStaged(db, deps, offerId).catch(() => undefined);
    await gcAssets(db, deps).catch(() => undefined);
    return { ok: true, offerId, action: "remove" };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await store.addEvent(db, { offerId, action: "remove", ok: false, code: "import_failed", detail: message.slice(0, 300) }, t).catch(() => undefined);
    return { ok: false, offerId, action: "remove", code: "import_failed", message };
  }
}

// ---- recovery and maintenance ---------------------------------------------------------------------------------------------
/**
 * Startup recovery. A fresh install that was interrupted (process killed) becomes a resumable `failed`; an update that was interrupted
 * keeps its installed state and records the interruption. Hidden papers stay hidden. Returns the affected offer ids.
 */
export async function recoverInterrupted(db: SqlDb, now: number = Date.now()): Promise<string[]> {
  const out: string[] = [];
  for (const i of await store.listInstalls(db)) {
    if (i.state === "installing") {
      await store.upsertInstall(db, i.offerId, { state: "failed", stage: null, errorCode: "interrupted", errorDetail: "The installation was interrupted. Resume to continue." }, now);
    } else if (i.state === "installed" && (i.stage !== null || i.targetVersion !== null)) {
      await store.upsertInstall(db, i.offerId, { stage: null, targetVersion: null, errorCode: "interrupted", errorDetail: "The update was interrupted. Update again to continue." }, now);
    } else continue;
    await store.addEvent(db, { offerId: i.offerId, action: "recover", ok: true, code: "interrupted" }, now);
    out.push(i.offerId);
  }
  return out;
}

/**
 * Compares the files on disk with what installed offers need (the OS may clear caches, the user may free space). Offers missing
 * figures become `assets_incomplete`; offers whose figures are all present again are restored. Returns the affected offer ids.
 */
export async function checkAssets(db: SqlDb, deps: Pick<StoreDeps, "storage" | "now">): Promise<string[]> {
  const changed: string[] = [];
  const t = (deps.now ?? Date.now)();
  const sizes = new Map((await store.listAllAssets(db)).map((a) => [a.sha256, a] as const));
  for (const i of await store.listInstalls(db)) {
    if (i.state !== "installed" || i.assetsState === "none") continue;
    let missing = false;
    const links = await store.listOfferAssets(db, i.offerId);
    // An adopted offer (pre-Store content) has no linked figures yet: it stays "incomplete" until the Store downloads them, it is never promoted.
    if (links.length === 0) continue;
    for (const l of links) {
      const a = sizes.get(l.sha256);
      if (!a || !(await deps.storage.has(a))) { missing = true; break; }
    }
    const next = missing ? "incomplete" : "complete";
    if (next !== i.assetsState) { await store.upsertInstall(db, i.offerId, { assetsState: next }, t); changed.push(i.offerId); }
  }
  return changed;
}

export interface StorageUsage { offers: { offerId: string; bytes: number; questionCount: number }[]; assetBytes: number; assetFiles: number }

/** What the Store occupies on the device (figures on disk; question rows are counted, not measured). */
export async function storageUsage(db: SqlDb): Promise<StorageUsage> {
  const assets = await store.listAllAssets(db);
  const installs = (await store.listInstalls(db)).filter((i) => i.state === "installed");
  return {
    offers: installs.map((i) => ({ offerId: i.offerId, bytes: i.bytes, questionCount: i.questionCount })),
    assetBytes: assets.reduce((a, x) => a + x.bytes, 0), assetFiles: assets.length
  };
}
