import type { SqlDb } from "../db/types.ts";
import { migrate } from "../db/schema.ts";
import type { QuestionPack } from "../types/question-pack.ts";
import { computeSeedId, legacyRemapSignature, SEED_FORMAT, SEED_META_DDL, type BundledPackEntry, type ContentManifest, type LegacyRemapEntry } from "../content/seedFormat.ts";
import { importQuestionPack, packSignature } from "./importer.ts";
import { installLibraryPack, libraryBatchId } from "./libraryImporter.ts";
import type { LibraryPack } from "../types/library-pack.ts";

/**
 * Builds the content seed inside an empty database (build time / tests; the app never calls this).
 * Runs the real migrations and the real importer over each pack in order, so the seed holds exactly what a sequential
 * import would produce. Throws on the first pack that fails; the build must never ship a partial seed.
 * `now` is fixed (default 0) so the seed does not depend on the build time; real timestamps are written when the
 * app copies content into the user's database.
 * `libraryPacks` (bundled publisher books) are installed after the university packs through the real Library importer
 * (install state "bundled") and recorded as further seed packs, so one manifest/checkpoint mechanism covers both origins.
 */
/** An old->new question-id mapping bundled with the app (see services/legacyCutover.ts). */
export interface LegacyRemapInput { id: string; rows: readonly (readonly [string, string])[] }

export async function buildSeedDatabase(db: SqlDb, packs: readonly unknown[], now = 0, libraryPacks: readonly unknown[] = [], legacyRemaps: readonly LegacyRemapInput[] = []): Promise<ContentManifest> {
  await migrate(db);
  const entries: BundledPackEntry[] = [];
  const replacePapers: { batchId: string; paperId: string }[] = [];
  const seen = new Set<string>();

  for (const [index, pack] of packs.entries()) {
    const report = await importQuestionPack(db, pack, now);
    if (!report.ok || !report.batchId) {
      throw new Error(`Pack #${index} (${report.batchId ?? "unknown batch"}) failed: ${report.errors.slice(0, 3).join("; ")}`);
    }
    if (seen.has(report.batchId)) throw new Error(`Duplicate batch id ${report.batchId}; batch ids must be unique across packs.`);
    seen.add(report.batchId);
    const p = pack as QuestionPack;
    entries.push({ batchId: report.batchId, signature: packSignature(pack), questions: p.questions.length });
    const replacementPaperIds = p.replaceExistingPaperIds
      ?? (p.replaceExistingPaperContent ? p.papers.map((paper) => paper.id) : []);
    for (const paperId of replacementPaperIds) replacePapers.push({ batchId: report.batchId, paperId });
  }

  for (const [index, pack] of libraryPacks.entries()) {
    const report = await installLibraryPack(db, pack, { installState: "bundled", now });
    if (!report.ok || !report.bookId) {
      throw new Error(`Library pack #${index} (${report.bookId ?? "unknown book"}) failed: ${report.errors.slice(0, 3).join("; ")}`);
    }
    const batchId = libraryBatchId(report.bookId);
    if (seen.has(batchId)) throw new Error(`Duplicate batch id ${batchId}; batch ids must be unique across packs.`);
    seen.add(batchId);
    const signature = packSignature(pack);
    // The checkpoint startup sync compares against: written with the content so a seed batch is never "signature-less".
    await db.runAsync("UPDATE question_batches SET pack_signature = ? WHERE id = ?", [signature, batchId]);
    entries.push({ batchId, signature, questions: (pack as LibraryPack).questions.length, libraryBookId: report.bookId });
  }

  // Remap sets: every pair is validated against the seed's own content. New ids must exist in the seed; old ids must not
  // (an old id that is also a live seed question would be deleted by the cutover).
  const remapEntries: LegacyRemapEntry[] = [];
  const remapIds = new Set<string>();
  for (const set of legacyRemaps) {
    if (remapIds.has(set.id)) throw new Error(`Duplicate legacy remap set ${set.id}.`);
    remapIds.add(set.id);
    const olds = new Set<string>();
    const news = new Set<string>();
    for (const [o, nw] of set.rows) {
      if (olds.has(o) || news.has(nw)) throw new Error(`Legacy remap ${set.id} is not one-to-one (${o} -> ${nw}).`);
      olds.add(o);
      news.add(nw);
    }
    const seedIds = new Set((await db.getAllAsync<{ id: string }>("SELECT id FROM questions")).map((r) => r.id));
    for (const [o, nw] of set.rows) {
      if (!seedIds.has(nw)) throw new Error(`Legacy remap ${set.id}: target question ${nw} is not in the seed.`);
      if (seedIds.has(o)) throw new Error(`Legacy remap ${set.id}: obsolete question ${o} is also a live seed question.`);
    }
    remapEntries.push({ id: set.id, rows: set.rows.length, signature: legacyRemapSignature(set.rows) });
  }

  const manifest: ContentManifest = {
    seedFormat: SEED_FORMAT, seedId: computeSeedId(entries, SEED_FORMAT, remapEntries), packs: entries,
    ...(remapEntries.length > 0 ? { legacyRemaps: remapEntries } : {})
  };
  await db.execAsync(SEED_META_DDL);
  await db.withTransactionAsync(async (tx) => {
    await tx.runAsync("INSERT INTO seed_meta (key, value) VALUES ('format', ?), ('seed_id', ?)", [String(SEED_FORMAT), manifest.seedId]);
    for (const [ordinal, e] of entries.entries()) {
      await tx.runAsync("INSERT INTO seed_packs (batch_id, ordinal, pack_signature, question_count) VALUES (?, ?, ?, ?)", [e.batchId, ordinal, e.signature, e.questions]);
    }
    for (const r of replacePapers) await tx.runAsync("INSERT INTO seed_replace_papers (batch_id, paper_id) VALUES (?, ?)", [r.batchId, r.paperId]);
    for (const set of legacyRemaps) {
      for (const [o, nw] of set.rows) await tx.runAsync("INSERT INTO seed_legacy_remap (remap_set, old_question_id, new_question_id) VALUES (?, ?, ?)", [set.id, o, nw]);
    }
  });
  return manifest;
}
