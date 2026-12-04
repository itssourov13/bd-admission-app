import type { SqlDb } from "../db/types.ts";
import type { QuestionPack, QuestionPackItem } from "../types/question-pack.ts";
import { validateQuestionPack } from "./questionPackValidator.mjs";
import { NOOP_METRICS, type StartupMetrics } from "./perf.ts";
import { JU_CUTOVER, isApprovedLegacyOwnerOfAny, type LegacyCutoverSpec } from "./legacyCutover.ts";

export interface EntityCounts {
  inserted: number;
  updated: number;
  skipped: number;
}

export interface ImportReport {
  ok: boolean;
  batchId: string | null;
  errors: string[];
  warnings: string[];
  /** Records refused. A pack that fails validation or rolls back rejects all of its questions. */
  rejected: number;
  institutions: EntityCounts;
  papers: EntityCounts;
  examRules: EntityCounts;
  questions: EntityCounts;
  appearances: EntityCounts;
  /** Records taken over from a retired legacy batch (set only when something was adopted). */
  adopted?: { questions: number; sourceDocuments: number };
}

const zero = (): EntityCounts => ({ inserted: 0, updated: 0, skipped: 0 });

/** Stable content fingerprint (FNV-1a 53-bit-safe) so re-imports detect real changes only. */
export function contentHash(q: QuestionPackItem): string {
  const parts: unknown[] = [
    q.text, q.type, q.category, q.subject ?? null, q.topic ?? null,
    q.answerVerificationStatus, q.contentVerificationStatus, q.explanation ?? null,
    (q.assetPaths ?? []).slice(),
    q.options.slice().sort((a, b) => a.order - b.order).map((o) => [o.id, o.text, o.order]),
    q.correctOptionIds ? q.correctOptionIds.slice().sort() : null
  ];
  const optionAssets = q.options.slice().sort((a, b) => a.order - b.order).map((o) => (o.assetPaths ?? []).slice());
  if ((q.explanationAssetPaths?.length ?? 0) > 0 || optionAssets.some((a) => a.length > 0)) parts.push([(q.explanationAssetPaths ?? []).slice(), optionAssets]);
  // Appended only when present (same pattern as asset paths) so packs without these fields keep their existing hashes.
  if (q.extractionNote != null || q.explanationSource != null || q.explanationVerification != null) {
    parts.push(["meta", q.extractionNote ?? null, q.explanationSource ?? null, q.explanationVerification ?? null]);
  }
  const payload = JSON.stringify(parts);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < payload.length; i++) {
    const c = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0") + payload.length.toString(16);
}

/** Fingerprint of a whole pack; lets startup skip packs whose content is unchanged. */
export function packSignature(pack: unknown): string {
  // Operational replacement flags describe HOW a pack is applied, not what it contains: they never change the signature,
  // so toggling them cannot make an unchanged pack look changed (and a pack without them keeps its existing signature).
  let signed: unknown = pack;
  if (pack !== null && typeof pack === "object" && !Array.isArray(pack)) {
    const { replaceExistingPaperContent: _c, replaceExistingPaperIds: _i, ...content } = pack as Record<string, unknown>;
    signed = content;
  }
  const payload = JSON.stringify(signed);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < payload.length; i++) {
    const c = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0") + payload.length.toString(16);
}

function emptyReport(): ImportReport {
  return {
    ok: false, batchId: null, errors: [], warnings: [], rejected: 0,
    institutions: zero(), papers: zero(), examRules: zero(), questions: zero(), appearances: zero()
  };
}

/**
 * Validates then imports a pack in ONE transaction. Idempotent: importing the same batch twice
 * changes nothing the second time. Optional paper-content replacement clears only active appearances
 * for the pack's paper IDs; question rows and every user-owned record are retained for history.
 * Questions are never merged by text similarity; identity is the pack's stable question id.
 * Ownership: a question / source document owned by ANOTHER batch is a conflict, except when that owner is an approved legacy owner
 * of one of `adoptFrom` (default: the JU replacement, see isApprovedLegacyOwner); such an owner is retired and hands its records
 * over in this same transaction. Retired batches of any other university are never adopted from.
 */
async function tableColumns(tx: SqlDb, table: string): Promise<Set<string>> {
  const rows = await tx.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  return new Set(rows.map((row) => row.name));
}

export interface ImportHooks {
  /**
   * Runs INSIDE the import transaction after the pack's rows are written. Throwing rolls the whole pack back.
   * The Store uses it to hide a freshly imported paper atomically (docs/store/ARCHITECTURE.md): there is no instant in which a
   * half-installed offer is visible to browse/practice queries.
   */
  afterImport?: (tx: SqlDb, pack: QuestionPack) => Promise<void>;
}

export async function importQuestionPack(db: SqlDb, pack: unknown, now: number = Date.now(), metrics: StartupMetrics = NOOP_METRICS, adoptFrom: readonly LegacyCutoverSpec[] = [JU_CUTOVER], hooks: ImportHooks = {}): Promise<ImportReport> {
  const report = emptyReport();
  const validation = metrics.time("import.validate", () => validateQuestionPack(pack));
  report.warnings = validation.warnings;
  const total = Array.isArray((pack as QuestionPack | undefined)?.questions) ? (pack as QuestionPack).questions.length : 0;
  if (!validation.valid) {
    report.errors = validation.errors;
    report.rejected = total;
    return report;
  }
  const p = pack as QuestionPack;
  report.batchId = p.batch.id;

  try {
    const adopted = { questions: 0, sourceDocuments: 0 };
    await metrics.span("import.tx", () => db.withTransactionAsync(async (tx) => {
      // The app migrates before importing at runtime, but the importer also supports historical schema fixtures and
      // maintenance tools. Optional columns are written only when that schema version actually contains them.
      const batchColumns = await tableColumns(tx, "question_batches");
      const questionColumns = await tableColumns(tx, "questions");
      const optionColumns = await tableColumns(tx, "question_options");
      const retiredAtSql = batchColumns.has("retired_at") ? "b.retired_at" : "NULL";
      const existingBatch = await tx.getFirstAsync<{ id: string }>("SELECT id FROM question_batches WHERE id = ?", [p.batch.id]);
      if (existingBatch) {
        await tx.runAsync("UPDATE question_batches SET description = ?, updated_at = ?, import_count = import_count + 1 WHERE id = ?", [p.batch.description ?? null, now, p.batch.id]);
      } else {
        await tx.runAsync(
          "INSERT INTO question_batches (id, category, description, schema_version, imported_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
          [p.batch.id, p.batch.category, p.batch.description ?? null, p.schemaVersion, now, now]
        );
      }

      await tx.runAsync("UPDATE question_batches SET pack_signature = ? WHERE id = ?", [metrics.time("import.signature", () => packSignature(pack)), p.batch.id]);

      for (const s of p.sourceDocuments) {
        // A source document may only move from a RETIRED owner batch (legacy content being replaced) to this batch.
        const owner = await tx.getFirstAsync<{ batch_id: string; retired_at: number | null }>(
          `SELECT d.batch_id AS batch_id, ${retiredAtSql} AS retired_at FROM source_documents d JOIN question_batches b ON b.id = d.batch_id WHERE d.id = ?`, [s.id]
        );
        if (owner && owner.batch_id !== p.batch.id) {
          if (!isApprovedLegacyOwnerOfAny(adoptFrom, owner.batch_id)) throw new Error(`Source document ${s.id} belongs to another batch (${owner.batch_id}).`);
          if (batchColumns.has("retired_at") && owner.retired_at === null) {
            await tx.runAsync("UPDATE question_batches SET retired_at = ? WHERE id = ? AND retired_at IS NULL", [now, owner.batch_id]);
          }
          adopted.sourceDocuments++;
        }
        await tx.runAsync(
          `INSERT INTO source_documents (id, batch_id, filename, title, sha256, source_type, notes) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET batch_id = excluded.batch_id, filename = excluded.filename, title = excluded.title, sha256 = excluded.sha256, source_type = excluded.source_type, notes = excluded.notes`,
          [s.id, p.batch.id, s.filename, s.title ?? null, s.sha256 ?? null, s.sourceType, s.notes ?? null]
        );
      }

      for (const inst of p.institutions) {
        const row = await tx.getFirstAsync<{ code: string; name: string }>("SELECT code, name FROM institutions WHERE id = ?", [inst.id]);
        if (!row) {
          await tx.runAsync("INSERT INTO institutions (id, code, name) VALUES (?, ?, ?)", [inst.id, inst.code, inst.name]);
          report.institutions.inserted++;
        } else if (row.code !== inst.code || row.name !== inst.name) {
          await tx.runAsync("UPDATE institutions SET code = ?, name = ? WHERE id = ?", [inst.code, inst.name, inst.id]);
          report.institutions.updated++;
        } else report.institutions.skipped++;
      }

      for (const paper of p.papers) {
        const row = await tx.getFirstAsync<{ id: string }>("SELECT id FROM exam_papers WHERE id = ?", [paper.id]);
        const params = [paper.institutionId, paper.category, paper.year, paper.academicSession ?? null, paper.unit ?? null, paper.title ?? null];
        if (!row) {
          await tx.runAsync("INSERT INTO exam_papers (id, institution_id, category, year, academic_session, unit, title) VALUES (?, ?, ?, ?, ?, ?, ?)", [paper.id, ...params]);
          report.papers.inserted++;
        } else {
          const r = await tx.runAsync(
            `UPDATE exam_papers SET institution_id = ?, category = ?, year = ?, academic_session = ?, unit = ?, title = ?
             WHERE id = ? AND (institution_id IS NOT ? OR category IS NOT ? OR year IS NOT ? OR academic_session IS NOT ? OR unit IS NOT ? OR title IS NOT ?)`,
            [...params, paper.id, ...params]
          );
          if (r.changes > 0) report.papers.updated++;
          else report.papers.skipped++;
        }
      }

      for (const rule of p.examRules) {
        const row = await tx.getFirstAsync<{ id: string; verification_status: string }>("SELECT id, verification_status FROM exam_rules WHERE id = ?", [rule.id]);
        if (row && rule.verificationStatus === "unconfigured" && (row.verification_status === "verified" || row.verification_status === "illustrative")) {
          // An incoming unconfigured rule never downgrades an existing verified/illustrative rule.
          report.examRules.skipped++;
          report.warnings.push(`Kept ${row.verification_status} exam rule ${rule.id}; the incoming unconfigured rule was ignored.`);
          continue;
        }
        const params = [rule.correctMarks ?? null, rule.incorrectPenalty ?? null, rule.unansweredMarks ?? null, rule.durationSeconds ?? null, rule.totalQuestions ?? null, rule.totalMarks ?? null, rule.verificationStatus, rule.sourceNote ?? null, rule.selectionConfig ? JSON.stringify(rule.selectionConfig) : null];
        if (!row) {
          await tx.runAsync(
            "INSERT INTO exam_rules (id, paper_id, correct_marks, incorrect_penalty, unanswered_marks, duration_seconds, total_questions, total_marks, verification_status, source_note, selection_config) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [rule.id, rule.paperId, ...params]
          );
          report.examRules.inserted++;
        } else {
          const r = await tx.runAsync(
            `UPDATE exam_rules SET paper_id = ?, correct_marks = ?, incorrect_penalty = ?, unanswered_marks = ?, duration_seconds = ?, total_questions = ?, total_marks = ?, verification_status = ?, source_note = ?, selection_config = ?
             WHERE id = ? AND (paper_id IS NOT ? OR correct_marks IS NOT ? OR incorrect_penalty IS NOT ? OR unanswered_marks IS NOT ? OR duration_seconds IS NOT ? OR total_questions IS NOT ? OR total_marks IS NOT ? OR verification_status IS NOT ? OR source_note IS NOT ? OR selection_config IS NOT ?)`,
            [rule.paperId, ...params, rule.id, rule.paperId, ...params]
          );
          if (r.changes > 0) report.examRules.updated++;
          else report.examRules.skipped++;
        }
      }

      const replacementPaperIds = p.replaceExistingPaperIds
        ?? (p.replaceExistingPaperContent ? p.papers.map((paper) => paper.id) : []);
      if (replacementPaperIds.length > 0) {
        // A pack may reference a shared canonical paper without owning its full appearance set.
        // Narrow replacement to the source-owned subset; question rows and user history remain intact.
        const placeholders = replacementPaperIds.map(() => "?").join(",");
        await tx.runAsync(
          "DELETE FROM question_appearances WHERE paper_id IN (" + placeholders + ")",
          replacementPaperIds
        );
      }

      for (const q of p.questions) {
        const hash = contentHash(q);
        const existing = await tx.getFirstAsync<{ batch_id: string; content_hash: string; retired_at: number | null }>(
          `SELECT q.batch_id AS batch_id, q.content_hash AS content_hash, ${retiredAtSql} AS retired_at FROM questions q JOIN question_batches b ON b.id = q.batch_id WHERE q.id = ?`, [q.id]
        );
        if (existing && existing.batch_id !== p.batch.id) {
          // Only a question owned by an APPROVED legacy owner may be adopted; ids stay unique and user references stay valid.
          if (isApprovedLegacyOwnerOfAny(adoptFrom, existing.batch_id)) {
            if (batchColumns.has("retired_at") && existing.retired_at === null) {
              await tx.runAsync("UPDATE question_batches SET retired_at = ? WHERE id = ? AND retired_at IS NULL", [now, existing.batch_id]);
            }
            await tx.runAsync("UPDATE questions SET batch_id = ? WHERE id = ?", [p.batch.id, q.id]);
            adopted.questions++;
          } else {
            throw new Error(`Question ${q.id} already exists in batch ${existing.batch_id}; ids must be unique across batches.`);
          }
        }
        if (!existing || existing.content_hash !== hash) {
          const correct = new Set(q.correctOptionIds ?? []);
          const questionRow: Record<string, string | number | null> = {
            id: q.id,
            batch_id: p.batch.id,
            category: q.category,
            text: q.text,
            type: q.type,
            subject: q.subject ?? null,
            topic: q.topic ?? null,
            answer_status: q.answerVerificationStatus,
            content_status: q.contentVerificationStatus,
            explanation: q.explanation ?? null,
            asset_paths: q.assetPaths?.length ? JSON.stringify(q.assetPaths) : null,
            explanation_asset_paths: q.explanationAssetPaths?.length ? JSON.stringify(q.explanationAssetPaths) : null,
            content_hash: hash,
            extraction_note: q.extractionNote ?? null,
            explanation_source: q.explanationSource ?? null,
            explanation_verification: q.explanationVerification ?? null
          };
          const fields = Object.keys(questionRow).filter((column) => questionColumns.has(column));
          if (!existing) {
            await tx.runAsync(
              `INSERT INTO questions (${fields.join(", ")}) VALUES (${fields.map(() => "?").join(", ")})`,
              fields.map((column) => questionRow[column]!)
            );
            report.questions.inserted++;
          } else {
            const updateFields = fields.filter((column) => column !== "id");
            await tx.runAsync(
              `UPDATE questions SET ${updateFields.map((column) => `${column} = ?`).join(", ")} WHERE id = ?`,
              [...updateFields.map((column) => questionRow[column]!), q.id]
            );
            await tx.runAsync("DELETE FROM question_options WHERE question_id = ?", [q.id]);
            report.questions.updated++;
          }
          const optionFields = ["question_id", "option_key", "text", "sort_order", "is_correct"];
          if (optionColumns.has("asset_paths")) optionFields.push("asset_paths");
          for (const o of q.options) {
            const optionRow: Record<string, string | number | null> = {
              question_id: q.id,
              option_key: o.id,
              text: o.text,
              sort_order: o.order,
              is_correct: correct.has(o.id) ? 1 : 0,
              asset_paths: o.assetPaths?.length ? JSON.stringify(o.assetPaths) : null
            };
            await tx.runAsync(
              `INSERT INTO question_options (${optionFields.join(", ")}) VALUES (${optionFields.map(() => "?").join(", ")})`,
              optionFields.map((column) => optionRow[column]!)
            );
          }
        } else {
          report.questions.skipped++;
        }

        await tx.runAsync(
          `INSERT INTO question_sources (question_id, source_document_id, page_number, question_number) VALUES (?, ?, ?, ?)
           ON CONFLICT(question_id) DO UPDATE SET source_document_id = excluded.source_document_id, page_number = excluded.page_number, question_number = excluded.question_number`,
          [q.id, q.source.documentId, q.source.pageNumber ?? null, q.source.questionNumber ?? null]
        );
        for (const a of q.appearances) {
          const r = await tx.runAsync(
            "INSERT OR IGNORE INTO question_appearances (question_id, paper_id, question_number, page_number, source_document_id) VALUES (?, ?, ?, ?, ?)",
            [q.id, a.paperId, a.questionNumber ?? null, a.pageNumber ?? null, a.sourceDocumentId ?? null]
          );
          if (r.changes > 0) report.appearances.inserted++;
          else report.appearances.skipped++;
        }
      }
      if (hooks.afterImport) await hooks.afterImport(tx, p);
    }));
    report.ok = true;
    if (adopted.questions > 0 || adopted.sourceDocuments > 0) report.adopted = adopted;
    return report;
  } catch (error) {
    // The transaction rolled back: nothing from this pack was written.
    const fresh = emptyReport();
    fresh.batchId = p.batch.id;
    fresh.warnings = validation.warnings;
    fresh.errors = [error instanceof Error ? error.message : String(error)];
    fresh.rejected = total;
    return fresh;
  }
}
