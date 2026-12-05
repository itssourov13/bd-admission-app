// One-time adoption of content that older app builds bundled and already imported into the student's SQLite (docs/store/ARCHITECTURE.md, existing users).
// Never writes content or learner tables: it only records Store bookkeeping (store_installs / store_install_batches / store_events), so the
// existing questions, papers, bookmarks and sessions stay exactly as they are. No React Native imports.
import type { SqlDb } from "../../db/types.ts";
import * as store from "../../repositories/store.ts";
import { JU_CUTOVER, legacyCutoverPending, type LegacyCutoverSpec } from "../legacyCutover.ts";

/** Shape of one entry of the generated src/content/legacyBundleMap.ts (what a pre-Store APK bundled for one offer). */
export interface LegacyOfferEntry {
  offerId: string;
  /** Manifest fingerprint of the bundled content; copied to the install only when the database holds exactly that content. */
  fingerprint: string;
  batches: { batchId: string; signature: string }[];
  bookId?: string;
  bookVersion?: number;
  bookQuestions?: number;
}

export interface AdoptionOptions {
  now?: number;
  /** True when this build still bundles figures statically (dev `--bundle all`); false means figures arrive through the Store. */
  figuresBundled?: boolean;
  /** Offers whose content replaces a legacy collection: such an offer is not adopted while that cutover is pending. */
  cutoverByOffer?: Readonly<Record<string, LegacyCutoverSpec>>;
}

export interface AdoptionResult {
  adopted: string[];
  /** Expected, benign skips (e.g. `legacy_cutover_pending`). */
  skipped: { offerId: string; reason: string }[];
  /** Unexpected per-offer errors. The offer stays un-adopted (no Store row is written) and is retried on the next launch. */
  failed: { offerId: string; message: string }[];
}

const DEFAULT_CUTOVERS: Readonly<Record<string, LegacyCutoverSpec>> = { ju: JU_CUTOVER };
const ph = (n: number): string => Array.from({ length: n }, () => "?").join(",");

const FIGURE_COLUMNS = "(q.asset_paths IS NOT NULL OR q.explanation_asset_paths IS NOT NULL OR EXISTS (SELECT 1 FROM question_options o WHERE o.question_id = q.id AND o.asset_paths IS NOT NULL))";

/**
 * Registers offers whose content is already in the database as installed (origin `legacy_bundle`).
 *  - Offers that already have a Store row (installed, removed, failed...) are never touched, so a student's removal is final.
 *  - An offer is adopted when at least one of its batches (or its book) is present and active. Content identical to the bundled
 *    snapshot gets the snapshot fingerprint (the Store then reports it up to date); anything else is recorded without one, which the
 *    Store reports as "update available" and the normal update path repairs (missing packs, changed signatures).
 *  - An offer whose obsolete legacy collection is still present (cutover pending) is NOT adopted: the Store install completes the
 *    replacement atomically, and the old collection stays fully usable until then.
 *  - Figures that older builds served from the APK are no longer bundled: an adopted offer with figures is `assets_incomplete`
 *    until the student downloads them. No question row or learner reference changes.
 * Idempotent: safe on every launch.
 */
export async function adoptLegacyBundle(db: SqlDb, map: readonly LegacyOfferEntry[], opts: AdoptionOptions = {}): Promise<AdoptionResult> {
  const now = opts.now ?? Date.now();
  const result: AdoptionResult = { adopted: [], skipped: [], failed: [] };
  const cutovers = opts.cutoverByOffer ?? DEFAULT_CUTOVERS;
  for (const entry of map) {
    try {
      if (await store.getInstall(db, entry.offerId)) continue;
      const spec = cutovers[entry.offerId];
      if (spec && (await legacyCutoverPending(db, spec))) { result.skipped.push({ offerId: entry.offerId, reason: "legacy_cutover_pending" }); continue; }
      const done = entry.bookId ? await adoptBook(db, entry, now, opts.figuresBundled === true) : await adoptUniversity(db, entry, now, opts.figuresBundled === true);
      if (done) result.adopted.push(entry.offerId);
    } catch (e) {
      result.failed.push({ offerId: entry.offerId, message: e instanceof Error ? e.message : String(e) });
    }
  }
  return result;
}

async function adoptUniversity(db: SqlDb, entry: LegacyOfferEntry, now: number, figuresBundled: boolean): Promise<boolean> {
  if (entry.batches.length === 0) return false;
  const present = await db.getAllAsync<{ id: string; pack_signature: string | null }>(
    `SELECT id, pack_signature FROM question_batches WHERE retired_at IS NULL AND id IN (${ph(entry.batches.length)})`, entry.batches.map((b) => b.batchId));
  if (present.length === 0) return false;
  const expected = new Map(entry.batches.map((b) => [b.batchId, b.signature]));
  const exact = present.length === entry.batches.length && present.every((b) => b.pack_signature === expected.get(b.id));
  let questions = 0;
  let withFigures = 0;
  const rows: store.InstallBatch[] = [];
  for (const b of present) {
    const q = await db.getFirstAsync<{ n: number; f: number | null }>(
      `SELECT COUNT(*) AS n, SUM(CASE WHEN ${FIGURE_COLUMNS} THEN 1 ELSE 0 END) AS f FROM questions q WHERE q.batch_id = ?`, [b.id]);
    questions += Number(q?.n ?? 0);
    withFigures += Number(q?.f ?? 0);
    const papers = await db.getAllAsync<{ paper_id: string }>(
      "SELECT DISTINCT a.paper_id FROM question_appearances a JOIN questions q ON q.id = a.question_id WHERE q.batch_id = ? ORDER BY a.paper_id", [b.id]);
    rows.push({ batchId: b.id, packSignature: b.pack_signature ?? "", paperIds: papers.map((p) => p.paper_id), questionCount: Number(q?.n ?? 0) });
  }
  await db.withTransactionAsync(async (tx) => {
    await store.upsertInstall(tx, entry.offerId, {
      offerKind: "university_collection", state: "installed", origin: "legacy_bundle", version: null, fingerprint: exact ? entry.fingerprint : null,
      assetsState: withFigures > 0 && !figuresBundled ? "incomplete" : "none", questionCount: questions, installedAt: now
    }, now);
    for (const r of rows) await store.upsertInstallBatch(tx, entry.offerId, r);
    await store.addEvent(tx, { offerId: entry.offerId, action: "adopt", ok: true, detail: `${present.length}/${entry.batches.length} pack(s), ${questions} question(s)${exact ? ", identical to the bundled snapshot" : ""}` }, now);
  });
  return true;
}

async function adoptBook(db: SqlDb, entry: LegacyOfferEntry, now: number, figuresBundled: boolean): Promise<boolean> {
  const book = await db.getFirstAsync<{ install_state: string; content_version: number; question_count: number }>(
    "SELECT install_state, content_version, question_count FROM content_books WHERE id = ?", [entry.bookId!]);
  if (!book || (book.install_state !== "installed" && book.install_state !== "bundled")) return false;
  const exact = book.content_version === entry.bookVersion && book.question_count === entry.bookQuestions;
  const figures = await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM questions q WHERE q.batch_id = ? AND ${FIGURE_COLUMNS}`, [`lib-${entry.bookId}`]);
  await db.withTransactionAsync(async (tx) => {
    await store.upsertInstall(tx, entry.offerId, {
      offerKind: "publisher_book", state: "installed", origin: "legacy_bundle", version: null, fingerprint: exact ? entry.fingerprint : null,
      assetsState: Number(figures?.n ?? 0) > 0 && !figuresBundled ? "incomplete" : "none", questionCount: book.question_count, installedAt: now
    }, now);
    await store.addEvent(tx, { offerId: entry.offerId, action: "adopt", ok: true, detail: `book ${entry.bookId}, ${book.question_count} question(s)${exact ? ", identical to the bundled snapshot" : ""}` }, now);
  });
  return true;
}
