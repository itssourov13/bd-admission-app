// Store persistence (schema v19). SQL lives here; the installer/runtime call these functions. No React Native imports.
import type { SqlDb } from "../db/types.ts";
import type { CatalogueOffer, ObjectExt, OfferKind, StoreCatalogue } from "../services/store/types.ts";

export type InstallState = "installing" | "installed" | "failed" | "removed";
export type InstallOrigin = "store" | "legacy_bundle" | "import";
export type AssetsState = "none" | "complete" | "incomplete";
export type StoreEventAction = "catalogue" | "install" | "update" | "remove" | "reinstall" | "recover" | "adopt" | "refused";

export interface StoreInstall {
  offerId: string;
  offerKind: OfferKind;
  state: InstallState;
  origin: InstallOrigin;
  version: number | null;
  fingerprint: string | null;
  manifestSha256: string | null;
  manifestJson: string | null;
  targetVersion: number | null;
  assetsState: AssetsState;
  questionCount: number;
  bytes: number;
  stage: string | null;
  errorCode: string | null;
  errorDetail: string | null;
  installedAt: number | null;
  updatedAt: number;
}

interface InstallRow {
  offer_id: string; offer_kind: OfferKind; state: InstallState; origin: InstallOrigin; version: number | null; fingerprint: string | null;
  manifest_sha256: string | null; manifest_json: string | null; target_version: number | null; assets_state: AssetsState; question_count: number;
  bytes: number; stage: string | null; error_code: string | null; error_detail: string | null; installed_at: number | null; updated_at: number;
}

const toInstall = (r: InstallRow): StoreInstall => ({
  offerId: r.offer_id, offerKind: r.offer_kind, state: r.state, origin: r.origin, version: r.version, fingerprint: r.fingerprint, manifestSha256: r.manifest_sha256,
  manifestJson: r.manifest_json, targetVersion: r.target_version, assetsState: r.assets_state, questionCount: r.question_count, bytes: r.bytes, stage: r.stage,
  errorCode: r.error_code, errorDetail: r.error_detail, installedAt: r.installed_at, updatedAt: r.updated_at
});

const CHUNK = 400;
function chunks<T>(xs: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += CHUNK) out.push(xs.slice(i, i + CHUNK));
  return out;
}
const ph = (n: number) => Array.from({ length: n }, () => "?").join(",");

// ---- meta -----------------------------------------------------------------------------------------------------------------
export async function getMeta(db: SqlDb, key: string): Promise<string | null> {
  return (await db.getFirstAsync<{ value: string }>("SELECT value FROM store_meta WHERE key = ?", [key]))?.value ?? null;
}
export async function setMeta(db: SqlDb, key: string, value: string): Promise<void> {
  await db.runAsync("INSERT INTO store_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, value]);
}

export async function deleteMeta(db: SqlDb, key: string): Promise<void> {
  await db.runAsync("DELETE FROM store_meta WHERE key = ?", [key]);
}

// ---- catalogue cache ------------------------------------------------------------------------------------------------------
/** Replaces the cached catalogue atomically. The cache is a mirror of the last verified catalogue, never a source of truth for installs. */
export async function replaceCatalogue(db: SqlDb, catalogue: StoreCatalogue, verified: boolean, now: number): Promise<void> {
  await db.withTransactionAsync(async (tx) => {
    await tx.runAsync("DELETE FROM store_offers");
    for (const o of catalogue.offers) {
      await tx.runAsync(
        `INSERT INTO store_offers (offer_id, offer_kind, status, category, version, manifest_sha256, total_bytes, question_count, sort_order, entry_json, catalogue_version, fetched_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [o.offerId, o.offerKind, o.status, o.category, o.version ?? 0, o.manifest?.sha256 ?? null, o.totalBytes, o.questionCount, o.sortOrder, JSON.stringify(o), catalogue.catalogueVersion, now]
      );
    }
    await setMeta(tx, "catalogue_version", String(catalogue.catalogueVersion));
    await setMeta(tx, "catalogue_fetched_at", String(now));
    await setMeta(tx, "catalogue_verified", verified ? "1" : "0");
  });
}

export async function listOffers(db: SqlDb): Promise<CatalogueOffer[]> {
  const rows = await db.getAllAsync<{ entry_json: string }>("SELECT entry_json FROM store_offers ORDER BY sort_order, offer_id");
  const out: CatalogueOffer[] = [];
  for (const r of rows) { try { out.push(JSON.parse(r.entry_json) as CatalogueOffer); } catch { /* skip a damaged cache row; the next sync rewrites it */ } }
  return out;
}

export async function getOffer(db: SqlDb, offerId: string): Promise<CatalogueOffer | null> {
  const r = await db.getFirstAsync<{ entry_json: string }>("SELECT entry_json FROM store_offers WHERE offer_id = ?", [offerId]);
  if (!r) return null;
  try { return JSON.parse(r.entry_json) as CatalogueOffer; } catch { return null; }
}

// ---- installs -------------------------------------------------------------------------------------------------------------
export async function getInstall(db: SqlDb, offerId: string): Promise<StoreInstall | null> {
  const r = await db.getFirstAsync<InstallRow>("SELECT * FROM store_installs WHERE offer_id = ?", [offerId]);
  return r ? toInstall(r) : null;
}

export async function listInstalls(db: SqlDb): Promise<StoreInstall[]> {
  return (await db.getAllAsync<InstallRow>("SELECT * FROM store_installs ORDER BY offer_id")).map(toInstall);
}

export type InstallPatch = Partial<Omit<StoreInstall, "offerId" | "updatedAt">>;
const COLUMN: Record<keyof InstallPatch, string> = {
  offerKind: "offer_kind", state: "state", origin: "origin", version: "version", fingerprint: "fingerprint", manifestSha256: "manifest_sha256", manifestJson: "manifest_json",
  targetVersion: "target_version", assetsState: "assets_state", questionCount: "question_count", bytes: "bytes", stage: "stage", errorCode: "error_code",
  errorDetail: "error_detail", installedAt: "installed_at"
};

/** Creates the row if missing (offerKind/state/origin required then) or patches only the given fields. */
export async function upsertInstall(db: SqlDb, offerId: string, patch: InstallPatch, now: number): Promise<void> {
  const existing = await db.getFirstAsync<{ offer_id: string }>("SELECT offer_id FROM store_installs WHERE offer_id = ?", [offerId]);
  const keys = (Object.keys(patch) as (keyof InstallPatch)[]).filter((k) => patch[k] !== undefined);
  if (!existing) {
    if (!patch.offerKind || !patch.state || !patch.origin) throw new Error(`Cannot create install ${offerId} without offerKind, state and origin.`);
    const base: InstallPatch = { assetsState: "none", questionCount: 0, bytes: 0, ...patch };
    const ks = (Object.keys(base) as (keyof InstallPatch)[]).filter((k) => base[k] !== undefined);
    await db.runAsync(
      `INSERT INTO store_installs (offer_id, ${ks.map((k) => COLUMN[k]).join(", ")}, updated_at) VALUES (?, ${ks.map(() => "?").join(", ")}, ?)`,
      [offerId, ...ks.map((k) => base[k] as string | number | null), now]
    );
    return;
  }
  await db.runAsync(
    `UPDATE store_installs SET ${keys.map((k) => `${COLUMN[k]} = ?`).concat("updated_at = ?").join(", ")} WHERE offer_id = ?`,
    [...keys.map((k) => patch[k] as string | number | null), now, offerId]
  );
}

export interface InstallBatch { batchId: string; packSignature: string; paperIds: string[]; questionCount: number }

export async function replaceInstallBatches(db: SqlDb, offerId: string, batches: readonly InstallBatch[]): Promise<void> {
  await db.runAsync("DELETE FROM store_install_batches WHERE offer_id = ?", [offerId]);
  for (const b of batches) {
    await db.runAsync("INSERT INTO store_install_batches (offer_id, batch_id, pack_signature, paper_ids_json, question_count) VALUES (?, ?, ?, ?, ?)",
      [offerId, b.batchId, b.packSignature, JSON.stringify(b.paperIds), b.questionCount]);
  }
}

export async function upsertInstallBatch(db: SqlDb, offerId: string, b: InstallBatch): Promise<void> {
  await db.runAsync(
    `INSERT INTO store_install_batches (offer_id, batch_id, pack_signature, paper_ids_json, question_count) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(offer_id, batch_id) DO UPDATE SET pack_signature = excluded.pack_signature, paper_ids_json = excluded.paper_ids_json, question_count = excluded.question_count`,
    [offerId, b.batchId, b.packSignature, JSON.stringify(b.paperIds), b.questionCount]);
}

export async function listInstallBatches(db: SqlDb, offerId: string): Promise<InstallBatch[]> {
  const rows = await db.getAllAsync<{ batch_id: string; pack_signature: string; paper_ids_json: string; question_count: number }>(
    "SELECT batch_id, pack_signature, paper_ids_json, question_count FROM store_install_batches WHERE offer_id = ? ORDER BY batch_id", [offerId]);
  return rows.map((r) => ({ batchId: r.batch_id, packSignature: r.pack_signature, paperIds: JSON.parse(r.paper_ids_json) as string[], questionCount: r.question_count }));
}

export async function deleteInstallBatches(db: SqlDb, offerId: string, batchIds?: readonly string[]): Promise<void> {
  if (!batchIds) { await db.runAsync("DELETE FROM store_install_batches WHERE offer_id = ?", [offerId]); return; }
  for (const part of chunks(batchIds)) await db.runAsync(`DELETE FROM store_install_batches WHERE offer_id = ? AND batch_id IN (${ph(part.length)})`, [offerId, ...part]);
}

// ---- hide / reveal (exam_papers.retired_at is the existing "excluded from every browse/practice query" mechanism) ---------------
/** Hides papers that are currently visible and records exactly which ones it hid. Papers already retired by another mechanism are left alone. */
export async function hidePapers(db: SqlDb, offerId: string, paperIds: readonly string[], now: number): Promise<number> {
  let hidden = 0;
  for (const part of chunks(paperIds)) {
    const visible = await db.getAllAsync<{ id: string }>(`SELECT id FROM exam_papers WHERE id IN (${ph(part.length)}) AND retired_at IS NULL`, part);
    for (const { id } of visible) {
      await db.runAsync("UPDATE exam_papers SET retired_at = ? WHERE id = ? AND retired_at IS NULL", [now, id]);
      await db.runAsync("INSERT OR IGNORE INTO store_hidden (offer_id, paper_id, hidden_at) VALUES (?, ?, ?)", [offerId, id, now]);
      hidden++;
    }
  }
  return hidden;
}

/** Reveals only papers this offer's Store bookkeeping hid. Returns how many became visible. */
export async function revealPapers(db: SqlDb, offerId: string, paperIds?: readonly string[]): Promise<number> {
  const rows = await db.getAllAsync<{ paper_id: string }>("SELECT paper_id FROM store_hidden WHERE offer_id = ?", [offerId]);
  const wanted = paperIds ? new Set(paperIds) : null;
  const ids = rows.map((r) => r.paper_id).filter((id) => !wanted || wanted.has(id));
  let revealed = 0;
  for (const id of ids) {
    // A paper another offer also hid stays hidden until that offer reveals it.
    const other = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM store_hidden WHERE paper_id = ? AND offer_id <> ?", [id, offerId]);
    await db.runAsync("DELETE FROM store_hidden WHERE offer_id = ? AND paper_id = ?", [offerId, id]);
    if ((other?.n ?? 0) === 0) revealed += (await db.runAsync("UPDATE exam_papers SET retired_at = NULL WHERE id = ? AND retired_at IS NOT NULL", [id])).changes;
  }
  return revealed;
}

export async function hiddenPaperIds(db: SqlDb, offerId: string): Promise<string[]> {
  return (await db.getAllAsync<{ paper_id: string }>("SELECT paper_id FROM store_hidden WHERE offer_id = ? ORDER BY paper_id", [offerId])).map((r) => r.paper_id);
}

// ---- assets ---------------------------------------------------------------------------------------------------------------
export interface StoredAsset { sha256: string; ext: ObjectExt; bytes: number }

export async function recordAsset(db: SqlDb, a: StoredAsset, now: number): Promise<void> {
  await db.runAsync("INSERT OR IGNORE INTO store_assets (sha256, ext, bytes, stored_at) VALUES (?, ?, ?, ?)", [a.sha256, a.ext, a.bytes, now]);
}

export async function hasAsset(db: SqlDb, sha256: string): Promise<boolean> {
  return (await db.getFirstAsync<{ sha256: string }>("SELECT sha256 FROM store_assets WHERE sha256 = ?", [sha256])) !== null;
}

export async function linkOfferAssets(db: SqlDb, offerId: string, links: readonly { key: string; sha256: string }[]): Promise<void> {
  for (const l of links) {
    await db.runAsync(
      "INSERT INTO store_install_assets (offer_id, asset_key, sha256) VALUES (?, ?, ?) ON CONFLICT(offer_id, asset_key) DO UPDATE SET sha256 = excluded.sha256",
      [offerId, l.key, l.sha256]);
  }
}

export async function unlinkOfferAssets(db: SqlDb, offerId: string, keys?: readonly string[]): Promise<void> {
  if (!keys) { await db.runAsync("DELETE FROM store_install_assets WHERE offer_id = ?", [offerId]); return; }
  for (const part of chunks(keys)) await db.runAsync(`DELETE FROM store_install_assets WHERE offer_id = ? AND asset_key IN (${ph(part.length)})`, [offerId, ...part]);
}

export async function listOfferAssets(db: SqlDb, offerId: string): Promise<{ key: string; sha256: string }[]> {
  return (await db.getAllAsync<{ asset_key: string; sha256: string }>("SELECT asset_key, sha256 FROM store_install_assets WHERE offer_id = ? ORDER BY asset_key", [offerId]))
    .map((r) => ({ key: r.asset_key, sha256: r.sha256 }));
}

/**
 * The given offers plus every offer that links at least one of the same figure files (shared figures are ONE file owned by several offers).
 * This is the set whose completeness an operation on `offerIds` can change: finishing one offer can complete another that shares its figures.
 */
export async function offersSharingAssets(db: SqlDb, offerIds: readonly string[]): Promise<string[]> {
  const out = new Set(offerIds);
  for (const part of chunks(offerIds)) {
    const rows = await db.getAllAsync<{ offer_id: string }>(
      `SELECT DISTINCT other.offer_id AS offer_id FROM store_install_assets mine
         JOIN store_install_assets other ON other.sha256 = mine.sha256
        WHERE mine.offer_id IN (${ph(part.length)})`, part);
    for (const r of rows) out.add(r.offer_id);
  }
  return [...out];
}

/** Everything the runtime resolver needs: asset key -> stored file identity. Installed (non-removed) offers only. */
export async function listAssetMap(db: SqlDb): Promise<{ key: string; sha256: string; ext: ObjectExt }[]> {
  return (await db.getAllAsync<{ asset_key: string; sha256: string; ext: ObjectExt }>(
    `SELECT ia.asset_key, ia.sha256, a.ext FROM store_install_assets ia
       JOIN store_assets a ON a.sha256 = ia.sha256
       JOIN store_installs i ON i.offer_id = ia.offer_id AND i.state = 'installed'
      ORDER BY ia.asset_key, ia.offer_id`)).map((r) => ({ key: r.asset_key, sha256: r.sha256, ext: r.ext }));
}

/** Stored files no offer references any more (candidates for file deletion + row removal). */
export async function listUnreferencedAssets(db: SqlDb): Promise<StoredAsset[]> {
  return db.getAllAsync<StoredAsset>("SELECT sha256, ext, bytes FROM store_assets WHERE sha256 NOT IN (SELECT DISTINCT sha256 FROM store_install_assets) AND sha256 NOT IN (SELECT sha256 FROM store_brand_logos)");
}

export async function deleteAssetRows(db: SqlDb, sha256s: readonly string[]): Promise<void> {
  for (const part of chunks(sha256s)) await db.runAsync(`DELETE FROM store_assets WHERE sha256 IN (${ph(part.length)})`, part);
}

export async function listAllAssets(db: SqlDb): Promise<StoredAsset[]> {
  return db.getAllAsync<StoredAsset>("SELECT sha256, ext, bytes FROM store_assets ORDER BY sha256");
}

// ---- events ---------------------------------------------------------------------------------------------------------------
export async function addEvent(db: SqlDb, e: { offerId?: string | null; action: StoreEventAction; fromVersion?: number | null; toVersion?: number | null; ok: boolean; code?: string | null; detail?: string | null }, now: number): Promise<void> {
  await db.runAsync(
    "INSERT INTO store_events (offer_id, action, from_version, to_version, ok, code, detail, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [e.offerId ?? null, e.action, e.fromVersion ?? null, e.toVersion ?? null, e.ok ? 1 : 0, e.code ?? null, (e.detail ?? "").slice(0, 400) || null, now]);
  // Keep the history bounded.
  await db.runAsync("DELETE FROM store_events WHERE id NOT IN (SELECT id FROM store_events ORDER BY id DESC LIMIT 300)");
}

export async function listEvents(db: SqlDb, limit = 50, offerId?: string): Promise<{ offerId: string | null; action: StoreEventAction; ok: boolean; code: string | null; detail: string | null; at: number }[]> {
  const rows = await db.getAllAsync<{ offer_id: string | null; action: StoreEventAction; ok: number; code: string | null; detail: string | null; at: number }>(
    `SELECT offer_id, action, ok, code, detail, at FROM store_events ${offerId ? "WHERE offer_id = ?" : ""} ORDER BY id DESC LIMIT ?`, offerId ? [offerId, limit] : [limit]);
  return rows.map((r) => ({ offerId: r.offer_id, action: r.action, ok: r.ok === 1, code: r.code, detail: r.detail, at: r.at }));
}

// ---- housekeeping helpers -------------------------------------------------------------------------------------------------
/** All store_meta values whose key starts with `prefix` (used to find objects staged by interrupted installs). */
export async function listMetaByPrefix(db: SqlDb, prefix: string): Promise<{ key: string; value: string }[]> {
  return db.getAllAsync<{ key: string; value: string }>("SELECT key, value FROM store_meta WHERE key LIKE ? ESCAPE '\\' ORDER BY key", [`${prefix.replace(/[\\%_]/g, "\\$&")}%`]);
}

// ---- Asset overlays (dynamic figure placements; services/store/overlay.ts) -----------------------------------------------------------------

export interface StoredOverlay { offerId: string; overlayId: string; bookId: string; contentVersion: number; sha256: string; assetCount: number; placedCount: number; heldCount: number; questionCount: number }

/** Replaces the offer's overlay (metadata row + one row per question). Call inside the finalising transaction. */
export async function replaceOverlay(db: SqlDb, o: StoredOverlay, rows: readonly { questionId: string; json: string }[]): Promise<void> {
  await db.runAsync("DELETE FROM store_asset_overlays WHERE offer_id = ?", [o.offerId]);
  for (const r of rows) await db.runAsync("INSERT INTO store_asset_overlays (offer_id, question_id, placements_json) VALUES (?, ?, ?)", [o.offerId, r.questionId, r.json]);
  await db.runAsync(
    `INSERT INTO store_overlays (offer_id, overlay_id, book_id, content_version, sha256, asset_count, placed_count, held_count, question_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(offer_id) DO UPDATE SET overlay_id = excluded.overlay_id, book_id = excluded.book_id, content_version = excluded.content_version, sha256 = excluded.sha256,
       asset_count = excluded.asset_count, placed_count = excluded.placed_count, held_count = excluded.held_count, question_count = excluded.question_count`,
    [o.offerId, o.overlayId, o.bookId, o.contentVersion, o.sha256, o.assetCount, o.placedCount, o.heldCount, o.questionCount]);
}

export async function deleteOverlay(db: SqlDb, offerId: string): Promise<void> {
  await db.runAsync("DELETE FROM store_asset_overlays WHERE offer_id = ?", [offerId]);
  await db.runAsync("DELETE FROM store_overlays WHERE offer_id = ?", [offerId]);
}

export async function getOverlay(db: SqlDb, offerId: string): Promise<StoredOverlay | null> {
  const r = await db.getFirstAsync<{ overlay_id: string; book_id: string; content_version: number; sha256: string; asset_count: number; placed_count: number; held_count: number; question_count: number }>(
    "SELECT overlay_id, book_id, content_version, sha256, asset_count, placed_count, held_count, question_count FROM store_overlays WHERE offer_id = ?", [offerId]);
  return r ? { offerId, overlayId: r.overlay_id, bookId: r.book_id, contentVersion: r.content_version, sha256: r.sha256, assetCount: r.asset_count, placedCount: r.placed_count, heldCount: r.held_count, questionCount: r.question_count } : null;
}

export async function countOverlayRows(db: SqlDb, offerId: string): Promise<number> {
  return (await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM store_asset_overlays WHERE offer_id = ?", [offerId]))?.n ?? 0;
}

/** Placement lists for the given question ids, from every installed overlay (a question id that appears in two overlays gets the union at the caller). */
export async function listOverlayPlacements(db: SqlDb, questionIds: readonly string[]): Promise<{ questionId: string; json: string }[]> {
  const out: { questionId: string; json: string }[] = [];
  for (const part of chunks(questionIds)) {
    const rows = await db.getAllAsync<{ question_id: string; placements_json: string }>(
      `SELECT question_id, placements_json FROM store_asset_overlays WHERE question_id IN (${ph(part.length)}) ORDER BY offer_id`, [...part]);
    for (const r of rows) out.push({ questionId: r.question_id, json: r.placements_json });
  }
  return out;
}
