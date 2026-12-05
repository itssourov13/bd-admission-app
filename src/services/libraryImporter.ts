import type { SqlDb, SqlParam } from "../db/types.ts";
import type { LibraryPack, LibraryPackQuestion } from "../types/library-pack.ts";
import type { QuestionPackItem } from "../types/question-pack.ts";
import { contentHash } from "./importer.ts";
import { createLibraryValidator, validateLibraryPack, type LibraryValidator } from "./libraryPackValidator.ts";
import { refreshBookCounts } from "../repositories/library.ts";

export interface LibraryInstallReport {
  ok: boolean;
  bookId: string | null;
  errors: string[];
  warnings: string[];
  /** Version that was installed before this call (null = first install). */
  previousVersion: number | null;
  questions: { inserted: number; updated: number; skipped: number };
  units: number;
  memberships: number;
  /** The original error when the install failed inside the transaction (lets callers keep typed failures such as cancellation). */
  cause?: unknown;
}

export interface LibraryInstallOptions {
  /** 'bundled' for packs shipped inside the app, 'installed' (default) for downloaded/imported packs. */
  installState?: "bundled" | "installed";
  now?: number;
  /**
   * Store installs: a book that is not already available (bundled/installed) is written as the hidden `catalogue_only` state, and the caller
   * promotes it (activateStagedBook) in the same transaction that finalises its Store offer. A book that is already available keeps its state,
   * so an update never hides content the student is using.
   */
  stage?: boolean;
  /**
   * Runs inside the install transaction after the book, units and questions are written and counts refreshed.
   * It receives the active transaction handle; if it throws, the whole installation rolls back and the report is a failure.
   */
  onInstalled?: (tx: SqlDb, report: LibraryInstallReport) => Promise<void>;
}

/** Validation failures found while chunks stream in (the transaction is rolled back). */
export class LibraryValidationError extends Error {
  errors: string[];
  constructor(errors: string[]) { super(errors[0] ?? "Library pack is invalid."); this.errors = errors; }
}

export const libraryBatchId = (bookId: string): string => `lib-${bookId}`;

/**
 * Change-detection hash of a library question. v1 packs hash exactly as before (existing installs keep their hashes);
 * v2 fields (gate, confidence, provenance) are appended only when present, so a corrected flag or gate triggers an update.
 */
export function libraryQuestionHash(q: LibraryPackQuestion): string {
  const base = contentHash(q as unknown as QuestionPackItem);
  if (q.practiceGate === undefined && q.provenance === undefined) return base;
  const payload = JSON.stringify([q.practiceGate ?? null, q.gateReasons ?? null, q.answerConfidence ?? null, q.provenance ?? null]);
  let h = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) h = Math.imul(h ^ payload.charCodeAt(i), 16777619) >>> 0;
  return `${base}.${h.toString(16).padStart(8, "0")}${payload.length.toString(16)}`;
}

const MAX_PARAMS = 900;

/** Multi-row INSERT in chunks that stay under SQLite's host-parameter limit (set-based instead of one round trip per row). */
async function insertRows(tx: SqlDb, head: string, tail: string, columns: number, rows: SqlParam[][]): Promise<void> {
  if (rows.length === 0) return;
  const perChunk = Math.max(1, Math.floor(MAX_PARAMS / columns));
  const group = `(${new Array(columns).fill("?").join(",")})`;
  for (let i = 0; i < rows.length; i += perChunk) {
    const part = rows.slice(i, i + perChunk);
    await tx.runAsync(`${head} VALUES ${part.map(() => group).join(",")}${tail}`, part.flat());
  }
}

function emptyReport(bookId: string | null): LibraryInstallReport {
  return { ok: false, bookId, errors: [], warnings: [], previousVersion: null, questions: { inserted: 0, updated: 0, skipped: 0 }, units: 0, memberships: 0 };
}

/** Questions arrive as bounded chunks (one package part at a time); `count` is the number the source promises. */
export interface LibraryQuestionSource { count: number; chunks(): AsyncIterable<LibraryPackQuestion[]> }

/**
 * Installs (or updates/reinstalls) one library pack in ONE transaction; any failure rolls everything back.
 *
 * - Identity: question ids are unique across all batches; an id already owned by a university pack is refused, never merged.
 * - Updates: the book's units and membership are replaced. Questions that left the book keep their rows (bookmarks,
 *   session answers and results still resolve) but drop out of the book's practice pool.
 * - Downgrades are refused; re-installing the same version is allowed (restores a removed book).
 * - User-owned tables are never touched.
 */
export async function installLibraryPack(db: SqlDb, pack: unknown, opts: LibraryInstallOptions = {}): Promise<LibraryInstallReport> {
  const validation = validateLibraryPack(pack);
  const maybeId = (pack as { book?: { id?: unknown } } | null)?.book?.id;
  const report = emptyReport(typeof maybeId === "string" ? maybeId : null);
  report.warnings = validation.warnings;
  if (!validation.valid) { report.errors = validation.errors; return report; }
  const p = pack as LibraryPack;
  return runLibraryInstall(db, p, { count: p.questions.length, chunks: async function* () { yield p.questions; } }, opts, null, validation.warnings);
}

/**
 * Bounded-memory install: `head` is a library pack WITHOUT questions; questions come from `source` one chunk at a time and are validated,
 * written and released chunk by chunk inside the same single transaction. Peak memory is one chunk, never the whole question list.
 * A failure anywhere (invalid chunk, wrong count, unreadable part, cancellation) rolls the whole install back; `report.cause` keeps the original error.
 */
export async function installLibraryPackStreamed(db: SqlDb, head: unknown, source: LibraryQuestionSource, opts: LibraryInstallOptions = {}): Promise<LibraryInstallReport> {
  const maybeId = (head as { book?: { id?: unknown } } | null)?.book?.id;
  const report = emptyReport(typeof maybeId === "string" ? maybeId : null);
  const preflight = createLibraryValidator(head).finish();
  report.warnings = preflight.warnings;
  if (!preflight.valid) { report.errors = preflight.errors; return report; }
  return runLibraryInstall(db, head as LibraryPack, source, opts, createLibraryValidator(head), preflight.warnings);
}

async function runLibraryInstall(db: SqlDb, p: Omit<LibraryPack, "questions">, source: LibraryQuestionSource, opts: LibraryInstallOptions, validator: LibraryValidator | null, warnings: string[]): Promise<LibraryInstallReport> {
  const report = emptyReport(p.book.id);
  report.warnings = warnings;
  const now = opts.now ?? Date.now();
  const bookId = p.book.id;
  const batchId = libraryBatchId(bookId);
  const hasQuestions = source.count > 0;
  const state = hasQuestions ? (opts.installState ?? "installed") : "catalogue_only";
  const category = p.book.targetCategory !== "general" ? p.book.targetCategory : "varsity";

  try {
    await db.withTransactionAsync(async (tx) => {
      const existing = await tx.getFirstAsync<{ content_version: number; install_state: string }>("SELECT content_version, install_state FROM content_books WHERE id = ?", [bookId]);
      const alreadyAvailable = existing?.install_state === "installed" || existing?.install_state === "bundled";
      // Staging hides a NEW book until its Store offer is finalised; a book that is already available (bundled/installed) keeps exactly that state,
      // so an update neither hides content in use nor turns a bundled book into an installed one.
      const writeState = opts.stage === true && hasQuestions ? (alreadyAvailable && existing ? existing.install_state : "catalogue_only") : state;
      if (existing) {
        report.previousVersion = Number(existing.content_version);
        if (report.previousVersion > p.book.contentVersion) {
          throw new Error(`Installed version ${report.previousVersion} is newer than package version ${p.book.contentVersion}; downgrade refused.`);
        }
      }

      const pub = p.publisher;
      await tx.runAsync(
        `INSERT INTO publishers (id, slug, name, name_bn, kind, description, website, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, name_bn = COALESCE(excluded.name_bn, publishers.name_bn),
           kind = excluded.kind, description = COALESCE(excluded.description, publishers.description),
           website = COALESCE(excluded.website, publishers.website), updated_at = excluded.updated_at`,
        [pub.id, pub.slug, pub.name, pub.nameBn ?? null, pub.kind ?? "publisher", pub.description ?? null, pub.website ?? null, now]
      );

      // Batch row exists only because questions.batch_id is a required FK; library batches carry no pack signature,
      // so startup content sync (which reconciles seed packs by signature) never treats them as pending or stale.
      await tx.runAsync(
        `INSERT INTO question_batches (id, category, description, schema_version, imported_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET description = excluded.description, updated_at = excluded.updated_at, import_count = import_count + 1`,
        [batchId, category, `Library: ${p.book.title}`, now, now]
      );

      for (const d of p.sourceDocuments) {
        const owner = await tx.getFirstAsync<{ batch_id: string }>("SELECT batch_id FROM source_documents WHERE id = ?", [d.id]);
        if (owner && owner.batch_id !== batchId) throw new Error(`Source document ${d.id} belongs to another batch (${owner.batch_id}).`);
        await tx.runAsync(
          `INSERT INTO source_documents (id, batch_id, filename, title, sha256, source_type, notes) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET filename = excluded.filename, title = excluded.title, sha256 = excluded.sha256, source_type = excluded.source_type, notes = excluded.notes`,
          [d.id, batchId, d.filename, d.title ?? null, d.sha256 ?? null, d.sourceType, d.notes ?? null]
        );
      }

      // The book row must exist before its units/membership (immediate FK checks).
      const b = p.book;
      await tx.runAsync(
        `INSERT INTO content_books (id, publisher_id, title, title_bn, edition, publication_year, subject, language, target_category, content_type,
           verification_status, content_version, version_label, source_note, license_status, license_note, install_state, updated_at,
           authors, description, collection, identifiers_json, exam_relevance_json, coverage_note,
           rights_holder, rights_reference, rights_reviewed_on)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET publisher_id = excluded.publisher_id, title = excluded.title, title_bn = excluded.title_bn, edition = excluded.edition,
           publication_year = excluded.publication_year, subject = excluded.subject, language = excluded.language, target_category = excluded.target_category,
           content_type = excluded.content_type, verification_status = excluded.verification_status, content_version = excluded.content_version,
           version_label = excluded.version_label, source_note = excluded.source_note, license_status = excluded.license_status,
           license_note = excluded.license_note, install_state = excluded.install_state, updated_at = excluded.updated_at,
           authors = excluded.authors, description = excluded.description, collection = excluded.collection, identifiers_json = excluded.identifiers_json,
           exam_relevance_json = excluded.exam_relevance_json, coverage_note = excluded.coverage_note,
           rights_holder = excluded.rights_holder, rights_reference = excluded.rights_reference, rights_reviewed_on = excluded.rights_reviewed_on`,
        [b.id, pub.id, b.title, b.titleBn ?? null, b.edition ?? null, b.publicationYear ?? null, b.subject ?? null, b.language, b.targetCategory, b.contentType,
          b.verificationStatus, b.contentVersion, b.versionLabel ?? null, b.sourceNote ?? null, b.licenseStatus, b.licenseNote ?? null, writeState, now,
          b.authors ?? null, b.description ?? null, b.collection ?? null,
          b.identifiers && Object.keys(b.identifiers).length > 0 ? JSON.stringify(b.identifiers) : null,
          b.examRelevance && b.examRelevance.length > 0 ? JSON.stringify(b.examRelevance) : null, b.coverageNote ?? null,
          b.rightsHolder ?? null, b.rightsReference ?? null, b.rightsReviewedOn ?? null]
      );

      // Replace the unit tree and membership for this book (units/membership are library-owned, never user data).
      await tx.runAsync("DELETE FROM content_unit_questions WHERE book_id = ?", [bookId]);
      await tx.runAsync("DELETE FROM content_units WHERE book_id = ?", [bookId]);
      const parentOf = new Map(p.units.map((u) => [u.id, u.parentId ?? null]));
      const depthOf = (id: string): number => { let d = 0; let c = parentOf.get(id) ?? null; while (c !== null && d < 64) { d++; c = parentOf.get(c) ?? null; } return d; };
      const orderedUnits = p.units.slice().sort((a, b) => depthOf(a.id) - depthOf(b.id));
      await insertRows(tx, "INSERT INTO content_units (id, book_id, parent_id, kind, title, title_bn, sort_order, role, code, page_start, page_end, subject_key)", "", 12,
        orderedUnits.map((u) => [u.id, bookId, u.parentId ?? null, u.kind, u.title, u.titleBn ?? null, u.sortOrder,
          u.role ?? null, u.code ?? null, u.pageStart ?? null, u.pageEnd ?? null, u.subjectKey ?? null]));
      report.units = p.units.length;


      // v2 provenance is replaced wholesale for the book (derived data, never user-owned); v1 packs carry none. Done before the chunks are written.
      await tx.runAsync("DELETE FROM question_flags WHERE question_id IN (SELECT question_id FROM question_provenance WHERE book_id = ?)", [bookId]);
      await tx.runAsync("DELETE FROM question_source_refs WHERE question_id IN (SELECT question_id FROM question_provenance WHERE book_id = ?)", [bookId]);
      await tx.runAsync("DELETE FROM question_provenance WHERE book_id = ?", [bookId]);
      await tx.runAsync("DELETE FROM book_test_templates WHERE book_id = ?", [bookId]);
      // Chunk loop: classify, write and release each chunk before the next one is read.
      const processChunk = async (chunk: LibraryPackQuestion[], base: number): Promise<void> => {
        // Classify questions against what is already stored (one chunked lookup, not one query per question).
        const stored = new Map<string, { batch_id: string; content_hash: string }>();
        for (let i = 0; i < chunk.length; i += 400) {
          const ids = chunk.slice(i, i + 400).map((q) => q.id);
          const rows = await tx.getAllAsync<{ id: string; batch_id: string; content_hash: string }>(
            `SELECT id, batch_id, content_hash FROM questions WHERE id IN (${ids.map(() => "?").join(",")})`, ids
          );
          rows.forEach((r) => stored.set(r.id, r));
        }
        const fresh: SqlParam[][] = []; const optionRows: SqlParam[][] = [];
        for (const q of chunk) {
          const hash = libraryQuestionHash(q);
          const prior = stored.get(q.id);
          if (prior && prior.batch_id !== batchId) throw new Error(`Question ${q.id} already exists in batch ${prior.batch_id}; ids must be unique across batches.`);
          if (prior && prior.content_hash === hash) { report.questions.skipped++; continue; }
          const correct = new Set(q.correctOptionIds ?? []);
          const assets = q.assetPaths?.length ? JSON.stringify(q.assetPaths) : null;
          const explAssets = q.explanationAssetPaths?.length ? JSON.stringify(q.explanationAssetPaths) : null;
          if (prior) {
            await tx.runAsync(
              "UPDATE questions SET category = ?, text = ?, type = ?, subject = ?, topic = ?, answer_status = ?, content_status = ?, explanation = ?, asset_paths = ?, explanation_asset_paths = ?, content_hash = ?, extraction_note = ?, explanation_source = ?, explanation_verification = ?, answer_confidence = ?, practice_gate = ? WHERE id = ?",
              [q.category, q.text, q.type, q.subject ?? null, q.topic ?? null, q.answerVerificationStatus, q.contentVerificationStatus, q.explanation ?? null, assets, explAssets, hash,
                q.extractionNote ?? null, q.explanationSource ?? null, q.explanationVerification ?? null, q.answerConfidence ?? null, q.practiceGate ?? "open", q.id]
            );
            await tx.runAsync("DELETE FROM question_options WHERE question_id = ?", [q.id]);
            report.questions.updated++;
          } else {
            fresh.push([q.id, batchId, q.category, q.text, q.type, q.subject ?? null, q.topic ?? null, q.answerVerificationStatus, q.contentVerificationStatus, q.explanation ?? null, assets, explAssets, hash,
              q.extractionNote ?? null, q.explanationSource ?? null, q.explanationVerification ?? null, q.answerConfidence ?? null, q.practiceGate ?? "open"]);
            report.questions.inserted++;
          }
          for (const o of q.options) optionRows.push([q.id, o.id, o.text, o.order, correct.has(o.id) ? 1 : 0, o.assetPaths?.length ? JSON.stringify(o.assetPaths) : null]);
        }
        await insertRows(tx, "INSERT INTO questions (id, batch_id, category, text, type, subject, topic, answer_status, content_status, explanation, asset_paths, explanation_asset_paths, content_hash, extraction_note, explanation_source, explanation_verification, answer_confidence, practice_gate)", "", 18, fresh);
        await insertRows(tx, "INSERT INTO question_options (question_id, option_key, text, sort_order, is_correct, asset_paths)", "", 6, optionRows);
        await insertRows(tx, "INSERT INTO question_sources (question_id, source_document_id, page_number, question_number)",
          " ON CONFLICT(question_id) DO UPDATE SET source_document_id = excluded.source_document_id, page_number = excluded.page_number, question_number = excluded.question_number", 4,
          chunk.map((q) => [q.id, q.source.documentId, q.source.pageNumber ?? null, q.source.questionNumber ?? null]));

        const membership: SqlParam[][] = [];
        chunk.forEach((q, index) => { for (const unitId of new Set(q.unitIds)) membership.push([unitId, bookId, q.id, base + index + 1]); });
        await insertRows(tx, "INSERT INTO content_unit_questions (unit_id, book_id, question_id, position)", "", 4, membership);
        report.memberships += membership.length;


        const withProv = chunk.filter((q) => q.provenance);
        await insertRows(tx, "INSERT INTO question_provenance (question_id, book_id, source_ref, source_page, source_file_page, source_tag, source_institution, source_year, subject_raw, subsection, answer_source_state, explanation_state, gate_reasons_json, extra_json)", "", 14,
          withProv.map((q) => { const v = q.provenance!; return [q.id, bookId, v.sourceRef ?? null, v.sourcePage ?? null, v.sourceFilePage ?? null, v.sourceTag ?? null, v.sourceInstitution ?? null, v.sourceYear ?? null,
            v.subjectRaw ?? null, v.subsection ?? null, v.answerSourceState, v.explanationState, q.gateReasons && q.gateReasons.length > 0 ? JSON.stringify(q.gateReasons) : null,
            v.extra && Object.keys(v.extra).length > 0 ? JSON.stringify(v.extra) : null]; }));
        await insertRows(tx, "INSERT INTO question_flags (question_id, flag)", "", 2,
          withProv.flatMap((q) => [...new Set(q.provenance!.flags)].map((f): SqlParam[] => [q.id, f])));
        await insertRows(tx, "INSERT INTO question_source_refs (question_id, ordinal, institution, exam_year, session_label)", "", 5,
          withProv.flatMap((q) => (q.provenance!.sourceRefs ?? []).map((r, i): SqlParam[] => [q.id, i + 1, r.institution, r.examYear ?? null, r.sessionLabel ?? null])));
      };
      let seen = 0;
      for await (const chunk of source.chunks()) {
        if (!Array.isArray(chunk)) throw new Error("questions must be an array");
        if (validator) {
          validator.addQuestions(chunk);
          if (validator.hasErrors()) throw new LibraryValidationError(validator.finish().errors);
        }
        if (seen === 0 && chunk.length > 0 && p.book.targetCategory === "general") await tx.runAsync("UPDATE question_batches SET category = ? WHERE id = ?", [chunk[0]!.category, batchId]);
        await processChunk(chunk, seen);
        seen += chunk.length;
      }
      if (seen !== source.count) throw new Error("Manifest counts do not match package content.");
      if (validator) {
        const final = validator.finish();
        report.warnings = final.warnings;
        if (!final.valid) throw new LibraryValidationError(final.errors);
      }

      await insertRows(tx, "INSERT INTO book_test_templates (id, book_id, kind, title, title_bn, unit_id, subject_key, question_count, duration_seconds, marking_json, selection_json, official, sort_order)", "", 13,
        (p.tests ?? []).map((t, i) => [t.id, bookId, t.kind, t.title, t.titleBn ?? null, t.unitId ?? null, t.subjectKey ?? null, t.questionCount ?? null, t.durationSeconds ?? null,
          t.marking ? JSON.stringify(t.marking) : null, t.selection ? JSON.stringify(t.selection) : null, t.official ? 1 : 0, t.sortOrder ?? i]));

      await refreshBookCounts(tx, bookId);
      if (opts.onInstalled) await opts.onInstalled(tx, report);
    });
    report.ok = true;
    return report;
  } catch (error) {
    // Rolled back: nothing from this pack was written.
    const failed = emptyReport(bookId);
    failed.warnings = warnings;
    failed.errors = error instanceof LibraryValidationError ? error.errors : [error instanceof Error ? error.message : String(error)];
    failed.cause = error;
    return failed;
  }
}

/**
 * Promotes a book staged by `installLibraryPack*({ stage: true })` to `installed`. Call it with the transaction handle of the Store finalisation
 * so the book becomes visible in the same commit that marks its offer installed. Only a hidden (`catalogue_only`) book with content is promoted;
 * a book that is already installed/bundled is left untouched. Returns whether a row was promoted.
 */
export async function activateStagedBook(tx: SqlDb, bookId: string, now: number = Date.now()): Promise<boolean> {
  const r = await tx.runAsync(
    "UPDATE content_books SET install_state = 'installed', updated_at = ? WHERE id = ? AND install_state = 'catalogue_only' AND EXISTS (SELECT 1 FROM content_unit_questions m WHERE m.book_id = content_books.id)",
    [now, bookId]
  );
  return r.changes > 0;
}
