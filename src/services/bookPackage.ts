import type { SqlDb, SqlParam } from "../db/types.ts";
import type { LibraryPack, LibraryPackQuestion, LibraryPackUnit } from "../types/library-pack.ts";
import { installLibraryPack, libraryBatchId, type LibraryInstallOptions, type LibraryInstallReport } from "./libraryImporter.ts";
import { dropBookSearchIndex } from "../repositories/bookSearch.ts";

/**
 * Book package format 2 (docs/library/BOOK_PACKAGE_FORMAT.md): manifest.json + book.json + units.json + questions/part-NNNN.json.
 * The same files can sit in a bundled folder, an imported archive or behind a future catalogue URL; only the PackageReader differs.
 */
export interface PackageReader { readText(relativePath: string): Promise<string> }
export type Sha256 = (text: string) => string | Promise<string>;

export interface BookPackageManifest {
  packageFormat: 2;
  packageId: string;
  bookId: string;
  contentVersion: number;
  schemaTarget: { libraryPack: number; minDbVersion: number };
  counts: { questions: number; units: number; parts: number };
  /** Distribution rights summary; must agree with book.json (checked on install). `distributable` is true only for a licensed book. */
  rights?: { licenseStatus: string; distributable: boolean; reviewedOn?: string; reference?: string };
  files: { path: string; kind: "book" | "units" | "questions"; bytes: number; sha256: string }[];
}

export interface BookPackageInstallReport extends LibraryInstallReport { packageId: string | null; filesVerified: number }

const SAFE_PATH = /^(book|units)\.json$|^questions\/part-\d{4}\.json$/;
const HEX64 = /^[0-9a-f]{64}$/;

function fail(report: BookPackageInstallReport, message: string): BookPackageInstallReport {
  report.ok = false; report.errors = [message, ...report.errors]; return report;
}

/**
 * Verify-then-install: every file is read through the reader, its SHA-256 must equal the manifest entry, counts and ids must agree,
 * and only then is the assembled pack handed to the library importer (one transaction; any failure leaves the database unchanged).
 */
export async function installBookPackage(db: SqlDb, reader: PackageReader, sha256: Sha256, opts: LibraryInstallOptions & { minDbVersion?: number } = {}): Promise<BookPackageInstallReport> {
  const report: BookPackageInstallReport = {
    ok: false, bookId: null, errors: [], warnings: [], previousVersion: null, questions: { inserted: 0, updated: 0, skipped: 0 }, units: 0, memberships: 0, packageId: null, filesVerified: 0
  };
  let manifestText: string;
  let manifest: BookPackageManifest;
  try {
    manifestText = await reader.readText("manifest.json");
    manifest = JSON.parse(manifestText) as BookPackageManifest;
  } catch (e) { return fail(report, `Cannot read manifest.json: ${e instanceof Error ? e.message : String(e)}`); }
  if (manifest?.packageFormat !== 2) return fail(report, "Unsupported packageFormat (expected 2).");
  if (typeof manifest.bookId !== "string" || typeof manifest.packageId !== "string" || !Array.isArray(manifest.files)) return fail(report, "Manifest is malformed.");
  report.bookId = manifest.bookId; report.packageId = manifest.packageId;
  if (opts.minDbVersion !== undefined && manifest.schemaTarget?.minDbVersion > opts.minDbVersion) return fail(report, `Package needs database version ${manifest.schemaTarget.minDbVersion}; this app has ${opts.minDbVersion}.`);

  const seen = new Set<string>();
  const texts = new Map<string, string>();
  // Question parts are parsed as soon as their checksum is proven and the text is released: peak memory is one part plus the parsed records.
  const questionParts = new Map<string, LibraryPackQuestion[]>();
  for (const f of manifest.files) {
    if (!SAFE_PATH.test(f.path) || seen.has(f.path)) return fail(report, `Manifest lists an invalid or duplicate path: ${String(f.path)}`);
    if (!HEX64.test(f.sha256)) return fail(report, `Manifest has an invalid checksum for ${f.path}.`);
    seen.add(f.path);
    let text: string;
    try { text = await reader.readText(f.path); } catch (e) { return fail(report, `Cannot read ${f.path}: ${e instanceof Error ? e.message : String(e)}`); }
    if ((await sha256(text)) !== f.sha256) return fail(report, `Checksum mismatch for ${f.path}; package refused.`);
    if (f.kind === "questions") {
      try { questionParts.set(f.path, (JSON.parse(text) as { questions: LibraryPackQuestion[] }).questions); }
      catch (e) { return fail(report, `Package content is not valid JSON: ${f.path}: ${e instanceof Error ? e.message : String(e)}`); }
    } else texts.set(f.path, text);
    report.filesVerified++;
  }
  if (!seen.has("book.json") || !seen.has("units.json")) return fail(report, "Package must contain book.json and units.json.");

  let pack: LibraryPack;
  try {
    const book = JSON.parse(texts.get("book.json")!) as Omit<LibraryPack, "units" | "questions">;
    const units = (JSON.parse(texts.get("units.json")!) as { units: LibraryPackUnit[] }).units;
    const questions: LibraryPackQuestion[] = [];
    for (const f of manifest.files.filter((x) => x.kind === "questions").sort((a, b) => a.path.localeCompare(b.path))) {
      const part = questionParts.get(f.path);
      if (!Array.isArray(part)) throw new Error(`${f.path}: questions must be an array`);
      for (const q of part) questions.push(q);
      questionParts.delete(f.path);
    }
    pack = { ...book, units, questions } as LibraryPack;
  } catch (e) { return fail(report, `Package content is not valid JSON: ${e instanceof Error ? e.message : String(e)}`); }

  if (pack.book?.id !== manifest.bookId || pack.book?.contentVersion !== manifest.contentVersion) return fail(report, "Manifest and book.json disagree on book id or contentVersion.");
  if (pack.questions.length !== manifest.counts.questions || pack.units.length !== manifest.counts.units) return fail(report, "Manifest counts do not match package content.");

  if (manifest.rights) {
    const lic = pack.book?.licenseStatus as string | undefined;
    if (manifest.rights.licenseStatus !== lic) return fail(report, "Manifest rights.licenseStatus disagrees with book.json.");
    if (manifest.rights.distributable !== (lic === "licensed")) return fail(report, "Manifest rights.distributable is inconsistent with the licence status.");
  }

  const manifestHash = await sha256(manifestText);
  const installedAt = opts.now ?? Date.now();
  const installed = await installLibraryPack(db, pack, {
    ...opts,
    onInstalled: async (tx) => {
      await tx.runAsync(
        `INSERT INTO book_installations (book_id, package_format, package_id, package_sha256, installed_at, question_count) VALUES (?, 2, ?, ?, ?, ?)
         ON CONFLICT(book_id) DO UPDATE SET package_format = 2, package_id = excluded.package_id, package_sha256 = excluded.package_sha256, installed_at = excluded.installed_at, question_count = excluded.question_count`,
        [manifest.bookId, manifest.packageId, manifestHash, installedAt, pack.questions.length]
      );
    }
  });
  return { ...installed, packageId: manifest.packageId, filesVerified: report.filesVerified };
}

/** Child tables of questions that belong to the content layer; any other table referencing questions is learner data. */
const CONTENT_QUESTION_TABLES = new Set(["question_options", "question_sources", "question_appearances", "content_unit_questions", "question_provenance", "question_flags", "question_source_refs"]);

export interface PurgeReport { removedQuestions: number; keptReferenced: number }

/**
 * Reclaims the storage of a downloaded book. Questions that learner data (bookmarks, answers, reports) still references are kept
 * so history keeps resolving; everything else, the hierarchy, tests and the installation record are deleted. The book row stays as
 * catalogue_only so it can be reinstalled from a package. Never touches university packs or other books' questions.
 */
export async function purgeBookContent(db: SqlDb, bookId: string, now: number = Date.now()): Promise<PurgeReport> {
  const out: PurgeReport = { removedQuestions: 0, keptReferenced: 0 };
  await db.withTransactionAsync(async (tx) => {
    const refs = await tx.getAllAsync<{ tbl: string }>(
      `SELECT DISTINCT m.name AS tbl FROM sqlite_master m, pragma_foreign_key_list(m.name) f WHERE m.type = 'table' AND f."table" = 'questions'`
    );
    const learner = refs.map((r) => r.tbl).filter((t) => !CONTENT_QUESTION_TABLES.has(t));
    const notReferenced = learner.map((t) => `NOT EXISTS (SELECT 1 FROM "${t}" x WHERE x.question_id = q.id)`).join(" AND ") || "1 = 1";
    const batch = libraryBatchId(bookId);
    const base = `FROM questions q WHERE q.batch_id = ? AND EXISTS (SELECT 1 FROM content_unit_questions m WHERE m.question_id = q.id AND m.book_id = ?)
      AND NOT EXISTS (SELECT 1 FROM content_unit_questions o WHERE o.question_id = q.id AND o.book_id <> ?)`;
    const params: SqlParam[] = [batch, bookId, bookId];
    const total = (await tx.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n ${base}`, params))?.n ?? 0;
    await tx.runAsync(`CREATE TEMP TABLE IF NOT EXISTS _purge_ids (id TEXT PRIMARY KEY)`);
    await tx.runAsync(`DELETE FROM _purge_ids`);
    await tx.runAsync(`INSERT INTO _purge_ids SELECT q.id ${base} AND ${notReferenced}`, params);
    out.removedQuestions = (await tx.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM _purge_ids"))?.n ?? 0;
    out.keptReferenced = Number(total) - out.removedQuestions;
    await tx.runAsync("DELETE FROM question_flags WHERE question_id IN (SELECT id FROM _purge_ids)");
    await tx.runAsync("DELETE FROM question_source_refs WHERE question_id IN (SELECT id FROM _purge_ids)");
    await tx.runAsync("DELETE FROM question_provenance WHERE question_id IN (SELECT id FROM _purge_ids)");
    await tx.runAsync("DELETE FROM question_sources WHERE question_id IN (SELECT id FROM _purge_ids)");
    await tx.runAsync("DELETE FROM question_options WHERE question_id IN (SELECT id FROM _purge_ids)");
    await tx.runAsync("DELETE FROM content_unit_questions WHERE question_id IN (SELECT id FROM _purge_ids)");
    await tx.runAsync("DELETE FROM questions WHERE id IN (SELECT id FROM _purge_ids)");
    await tx.runAsync("DELETE FROM book_test_templates WHERE book_id = ?", [bookId]);
    await tx.runAsync("DELETE FROM book_installations WHERE book_id = ?", [bookId]);
    await dropBookSearchIndex(tx, bookId);
    await tx.runAsync("UPDATE content_books SET install_state = 'catalogue_only', question_count = ?, updated_at = ? WHERE id = ?", [out.keptReferenced, now, bookId]);
    await tx.runAsync("DROP TABLE IF EXISTS _purge_ids");
  });
  return out;
}
