import type { SqlDb } from "../db/types.ts";
import { installBookPackage, purgeBookContent, type BookPackageExpectation, type BookPackageManifest, type BookPackageInstallReport, type PackageReader, type PurgeReport, type Sha256 } from "./bookPackage.ts";
import { openZip, ZipFormatError, type Inflate } from "./packageArchive.ts";

/**
 * Package manager (docs/library/PACKAGE_MANAGEMENT.md): the single entry point the app uses to acquire, install, update,
 * remove and reinstall book packages. Platform concerns (inflate, hashing, file storage) are injected, so exactly the same
 * code runs on a device and in Node tests against the real database schema. Installation itself is always the existing
 * verify-then-install transaction (`installBookPackage`); this layer adds archive handling, friendly errors, progress,
 * an offline copy of the archive, and an install history. Learner data is never touched by any operation here.
 */

export interface PackageStore {
  write(fileName: string, bytes: Uint8Array): Promise<void>;
  read(fileName: string): Promise<Uint8Array>;
  remove(fileName: string): Promise<void>;
  exists(fileName: string): Promise<boolean>;
}

export interface PackageDeps {
  inflate: Inflate;
  /** SHA-256 of a UTF-8 string (package file checksums). */
  sha256: Sha256;
  /** SHA-256 of raw bytes (whole-archive checksum). */
  sha256Bytes: (bytes: Uint8Array) => string | Promise<string>;
  store: PackageStore;
  now?: () => number;
  /** Lets a UI thread paint between heavy steps; defaults to a macrotask yield. */
  yieldToUi?: () => Promise<void>;
  /** Highest database schema version this app has (used to refuse packages that need a newer app). */
  dbVersion?: number;
}

export type PackagePhase = "reading" | "verifying" | "importing" | "finishing";
export interface PackageProgress { phase: PackagePhase; done: number; total: number }
export type PackageSource = "import" | "catalogue" | "link";

export type PackageErrorCode =
  | "not_archive" | "unsupported" | "checksum" | "archive_checksum" | "downgrade" | "app_too_old" | "invalid" | "storage" | "not_removable" | "missing_package" | "cancelled" | "network" | "unknown";

export class PackageError extends Error {
  readonly code: PackageErrorCode;
  constructor(code: PackageErrorCode, message: string) { super(message); this.name = "PackageError"; this.code = code; }
}

export type PackageRelation = "new" | "same" | "update" | "downgrade";

export interface PackagePreview {
  packageId: string;
  bookId: string;
  contentVersion: number;
  versionLabel: string | null;
  title: string;
  titleBn: string | null;
  publisherName: string;
  language: string;
  questionCount: number;
  unitCount: number;
  parts: number;
  licenseStatus: string;
  distributable: boolean;
  verificationStatus: string;
  archiveBytes: number;
  archiveSha256: string;
  installedVersion: number | null;
  relation: PackageRelation;
}

const defaultYield = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function classify(e: unknown): PackageError {
  if (e instanceof PackageError) return e;
  if (e instanceof ZipFormatError) return new PackageError("not_archive", e.message);
  const msg = e instanceof Error ? e.message : String(e);
  if (/install cancelled/i.test(msg)) return new PackageError("cancelled", "Installation was cancelled. Nothing was changed.");
  if (/downgrade refused/i.test(msg)) return new PackageError("downgrade", msg);
  if (/checksum mismatch/i.test(msg)) return new PackageError("checksum", msg);
  if (/needs database version/i.test(msg)) return new PackageError("app_too_old", msg);
  if (/Unsupported packageFormat|Manifest is malformed|Cannot read manifest|invalid or duplicate path|must contain book\.json/i.test(msg)) return new PackageError("unsupported", msg);
  return new PackageError("unknown", msg);
}

async function installedVersionOf(db: SqlDb, bookId: string): Promise<number | null> {
  const row = await db.getFirstAsync<{ content_version: number }>("SELECT content_version FROM content_books WHERE id = ?", [bookId]);
  const v = row ? Number(row.content_version) : 0;
  return v > 0 ? v : null;
}

export function relationOf(installed: number | null, incoming: number): PackageRelation {
  if (installed === null) return "new";
  if (incoming === installed) return "same";
  return incoming > installed ? "update" : "downgrade";
}

/** Reads only manifest.json and book.json (cheap) so the student can confirm what is about to be installed. */
export async function previewPackage(db: SqlDb, bytes: Uint8Array, deps: Pick<PackageDeps, "inflate" | "sha256Bytes">): Promise<PackagePreview> {
  let reader: PackageReader;
  try { reader = openZip(bytes, deps.inflate); } catch (e) { throw classify(e); }
  let manifest: BookPackageManifest;
  let book: { publisher?: { name?: string }; book?: { title?: string; titleBn?: string | null; versionLabel?: string | null; language?: string; licenseStatus?: string; verificationStatus?: string } };
  try {
    manifest = JSON.parse(await reader.readText("manifest.json")) as BookPackageManifest;
    book = JSON.parse(await reader.readText("book.json"));
  } catch (e) { throw new PackageError("unsupported", `Not a book package: ${e instanceof Error ? e.message : String(e)}`); }
  if (manifest?.packageFormat !== 2 || typeof manifest.bookId !== "string" || typeof manifest.packageId !== "string" || !Array.isArray(manifest.files)) {
    throw new PackageError("unsupported", "This file is not a supported book package.");
  }
  const installed = await installedVersionOf(db, manifest.bookId);
  return {
    packageId: manifest.packageId, bookId: manifest.bookId, contentVersion: manifest.contentVersion, versionLabel: book.book?.versionLabel ?? null,
    title: book.book?.title ?? manifest.bookId, titleBn: book.book?.titleBn ?? null, publisherName: book.publisher?.name ?? "",
    language: book.book?.language ?? "bn", questionCount: manifest.counts?.questions ?? 0, unitCount: manifest.counts?.units ?? 0, parts: manifest.counts?.parts ?? 0,
    licenseStatus: manifest.rights?.licenseStatus ?? book.book?.licenseStatus ?? "permission_pending", distributable: manifest.rights?.distributable ?? false,
    verificationStatus: book.book?.verificationStatus ?? "unverified",
    archiveBytes: bytes.length, archiveSha256: await deps.sha256Bytes(bytes), installedVersion: installed, relation: relationOf(installed, manifest.contentVersion)
  };
}

export interface InstallOutcome {
  ok: boolean;
  preview: PackagePreview | null;
  report: BookPackageInstallReport | null;
  error: { code: PackageErrorCode; message: string } | null;
  warnings: string[];
  /** True when an offline copy of the archive was stored (enables offline reinstall). */
  stored: boolean;
}

export interface InstallOptions {
  source: PackageSource;
  /** Expected archive SHA-256 (catalogue downloads); a mismatch refuses the archive before it is opened. */
  expectedArchiveSha256?: string;
  onProgress?: (p: PackageProgress) => void;
  /** Store delivery: import a NEW book hidden (catalogue_only) so the caller can promote it in the commit that finalises its offer. An already-available book keeps its state. */
  stage?: boolean;
  /** Identity/count promised by an outer contract (the Store manifest); a disagreement is refused before anything is written. */
  expect?: BookPackageExpectation;
  /** Do not keep an offline copy (used when reinstalling from the stored copy itself). */
  skipStore?: boolean;
  /** Event action override (reinstall from the stored copy). */
  action?: "reinstall";
  /** Cooperative cancellation: checked between package files, i.e. strictly before the install transaction opens. */
  signal?: { cancelled: boolean };
  /** Free bytes on the device (null = unknown). Installation is refused up front when there is clearly not enough room. */
  freeBytes?: number | null;
}

/**
 * Rough working-space estimate: the stored archive plus the database growth (question text, options, FTS data and the write-ahead
 * log). Measured growth for the real Master QB is well under 10x its archive size; the guard only has to avoid starting an
 * install that is certain to run the device out of space, so a conservative factor is used.
 */
export const INSTALL_SPACE_FACTOR = 12;

export const packageFileName = (bookId: string, version: number, archiveSha256: string): string => `${bookId}.v${version}.${archiveSha256.slice(0, 12)}.zip`;

async function logEvent(db: SqlDb, e: { bookId: string | null; packageId: string | null; action: string; from: number | null; to: number | null; ok: boolean; code?: string | null; detail?: string | null }, at: number): Promise<void> {
  try {
    await db.runAsync("INSERT INTO package_events (book_id, package_id, action, from_version, to_version, ok, code, detail, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [e.bookId, e.packageId, e.action, e.from, e.to, e.ok ? 1 : 0, e.code ?? null, e.detail ? e.detail.slice(0, 500) : null, at]);
  } catch { /* history is best-effort and must never fail an install */ }
}

/**
 * Installs a ZIP package end to end: archive checksum (when expected) -> preview/relation -> verified transactional install ->
 * offline copy -> history. Any failure before the install transaction commits leaves the database untouched (the installer
 * is one transaction), and a downgrade is refused with a clear reason before any file is read.
 */
export async function installArchive(db: SqlDb, bytes: Uint8Array, deps: PackageDeps, opts: InstallOptions): Promise<InstallOutcome> {
  const now = deps.now ?? Date.now;
  const yieldUi = deps.yieldToUi ?? defaultYield;
  const out: InstallOutcome = { ok: false, preview: null, report: null, error: null, warnings: [], stored: false };
  const emit = (p: PackageProgress) => opts.onProgress?.(p);
  let preview: PackagePreview | null = null;
  try {
    emit({ phase: "reading", done: 0, total: 1 });
    if (opts.expectedArchiveSha256) {
      const actual = await deps.sha256Bytes(bytes);
      if (actual !== opts.expectedArchiveSha256.toLowerCase()) throw new PackageError("archive_checksum", "The downloaded file does not match the expected checksum; it was discarded.");
    }
    preview = await previewPackage(db, bytes, deps);
    out.preview = preview;
    if (preview.relation === "downgrade") {
      throw new PackageError("downgrade", `Version ${preview.installedVersion} is already installed; this package is the older version ${preview.contentVersion}.`);
    }
    if (opts.freeBytes != null && opts.freeBytes < bytes.length * INSTALL_SPACE_FACTOR) {
      throw new PackageError("storage", `Not enough free storage: about ${Math.ceil((bytes.length * INSTALL_SPACE_FACTOR) / 1_048_576)} MB is needed to install this book.`);
    }
    await yieldUi();

    const inner = openZip(bytes, deps.inflate);
    let total = 1, done = 0;
    try { total = (JSON.parse(await inner.readText("manifest.json")) as BookPackageManifest).files.length + 1; } catch { /* the installer reports it */ }
    const counted: PackageReader = {
      async readText(path: string): Promise<string> {
        if (opts.signal?.cancelled) throw new Error("install cancelled");
        const text = await inner.readText(path);
        done++;
        emit({ phase: done >= total ? "importing" : "verifying", done, total });
        await yieldUi();
        return text;
      }
    };
    const report = await installBookPackage(db, counted, deps.sha256, { minDbVersion: deps.dbVersion, now: now(), ...(opts.stage ? { stage: true } : {}), ...(opts.expect ? { expect: opts.expect } : {}) });
    out.report = report;
    if (!report.ok) throw classify(new Error(report.errors[0] ?? "Installation failed."));
    emit({ phase: "finishing", done: 1, total: 1 });

    const action = opts.action ?? (report.previousVersion === null ? "install" : report.previousVersion < preview.contentVersion ? "update" : "reinstall");
    if (!opts.skipStore) {
      const fileName = packageFileName(preview.bookId, preview.contentVersion, preview.archiveSha256);
      try {
        await deps.store.write(fileName, bytes);
        const older = await db.getAllAsync<{ package_id: string; file_name: string }>("SELECT package_id, file_name FROM book_packages WHERE book_id = ? AND package_id <> ?", [preview.bookId, preview.packageId]);
        await db.runAsync(
          `INSERT INTO book_packages (package_id, book_id, content_version, source, file_name, bytes, archive_sha256, question_count, stored_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(package_id) DO UPDATE SET book_id = excluded.book_id, content_version = excluded.content_version, source = excluded.source, file_name = excluded.file_name,
             bytes = excluded.bytes, archive_sha256 = excluded.archive_sha256, question_count = excluded.question_count, stored_at = excluded.stored_at`,
          [preview.packageId, preview.bookId, preview.contentVersion, opts.source, fileName, bytes.length, preview.archiveSha256, preview.questionCount, now()]);
        // An update supersedes older archives of the same book (a downgrade is refused, so they could never be reinstalled).
        for (const o of older) {
          if (o.file_name !== fileName) await deps.store.remove(o.file_name).catch(() => undefined);
          await db.runAsync("DELETE FROM book_packages WHERE package_id = ?", [o.package_id]);
        }
        out.stored = true;
      } catch (e) {
        out.warnings.push(`The book is installed, but an offline copy of the package could not be kept: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    await logEvent(db, { bookId: preview.bookId, packageId: preview.packageId, action, from: report.previousVersion, to: preview.contentVersion, ok: true }, now());
    out.ok = true;
    return out;
  } catch (e) {
    const err = classify(e);
    out.error = { code: err.code, message: err.message };
    await logEvent(db, { bookId: preview?.bookId ?? null, packageId: preview?.packageId ?? null, action: "refused", from: preview?.installedVersion ?? null, to: preview?.contentVersion ?? null, ok: false, code: err.code, detail: err.message }, now());
    return out;
  }
}

export interface StoredPackage { packageId: string; bookId: string; contentVersion: number; source: PackageSource; fileName: string; bytes: number; storedAt: number; fileExists: boolean }

export async function listStoredPackages(db: SqlDb, store: PackageStore): Promise<StoredPackage[]> {
  const rows = await db.getAllAsync<{ package_id: string; book_id: string; content_version: number; source: PackageSource; file_name: string; bytes: number; stored_at: number }>(
    "SELECT package_id, book_id, content_version, source, file_name, bytes, stored_at FROM book_packages ORDER BY stored_at DESC");
  const out: StoredPackage[] = [];
  for (const r of rows) out.push({ packageId: r.package_id, bookId: r.book_id, contentVersion: Number(r.content_version), source: r.source, fileName: r.file_name, bytes: Number(r.bytes), storedAt: Number(r.stored_at), fileExists: await store.exists(r.file_name).catch(() => false) });
  return out;
}

/** Reinstalls a book from its stored archive, fully offline. */
export async function reinstallFromStore(db: SqlDb, bookId: string, deps: PackageDeps, onProgress?: (p: PackageProgress) => void, extra: Pick<InstallOptions, "signal" | "freeBytes"> = {}): Promise<InstallOutcome> {
  const row = await db.getFirstAsync<{ file_name: string; source: PackageSource; archive_sha256: string }>("SELECT file_name, source, archive_sha256 FROM book_packages WHERE book_id = ? ORDER BY content_version DESC LIMIT 1", [bookId]);
  if (!row || !(await deps.store.exists(row.file_name).catch(() => false))) {
    return { ok: false, preview: null, report: null, error: { code: "missing_package", message: "No stored copy of this package is available on the device." }, warnings: [], stored: false };
  }
  let bytes: Uint8Array;
  try { bytes = await deps.store.read(row.file_name); } catch (e) {
    return { ok: false, preview: null, report: null, error: { code: "storage", message: e instanceof Error ? e.message : String(e) }, warnings: [], stored: false };
  }
  // The stored copy must still be byte-identical to what was installed before it is trusted again.
  return installArchive(db, bytes, deps, { source: row.source, expectedArchiveSha256: row.archive_sha256, onProgress, skipStore: true, action: "reinstall", ...extra });
}

export interface RemoveResult { ok: boolean; purge: PurgeReport | null; archiveDeleted: boolean; error: { code: PackageErrorCode; message: string } | null }

/**
 * Removes a downloaded/imported book's content to reclaim storage. Built-in (bundled) books cannot be removed. Questions that learner
 * data still references stay in the database, so bookmarks, attempts and results keep resolving; reading progress has no
 * foreign keys and is untouched. The stored archive is kept unless `deleteArchive` is set, so the book can be reinstalled offline.
 */
export async function removeBook(db: SqlDb, store: PackageStore, bookId: string, opts: { deleteArchive?: boolean; now?: () => number } = {}): Promise<RemoveResult> {
  const now = opts.now ?? Date.now;
  const book = await db.getFirstAsync<{ install_state: string; content_version: number }>("SELECT install_state, content_version FROM content_books WHERE id = ?", [bookId]);
  if (!book || (book.install_state !== "installed" && book.install_state !== "removed")) {
    const error = { code: "not_removable" as const, message: book?.install_state === "bundled" ? "Built-in books cannot be removed." : "This book is not installed." };
    await logEvent(db, { bookId, packageId: null, action: "refused", from: null, to: null, ok: false, code: error.code, detail: error.message }, now());
    return { ok: false, purge: null, archiveDeleted: false, error };
  }
  const inst = await db.getFirstAsync<{ package_id: string }>("SELECT package_id FROM book_installations WHERE book_id = ?", [bookId]);
  const purge = await purgeBookContent(db, bookId, now());
  let archiveDeleted = false;
  if (opts.deleteArchive) archiveDeleted = (await deleteStoredPackages(db, store, bookId)) > 0;
  await logEvent(db, { bookId, packageId: inst?.package_id ?? null, action: "remove", from: Number(book.content_version), to: null, ok: true, detail: `removed ${purge.removedQuestions}, kept ${purge.keptReferenced} referenced` }, now());
  return { ok: true, purge, archiveDeleted, error: null };
}

/** Deletes the stored archive(s) of a book (frees storage; an installed book keeps working). Returns how many were removed. */
export async function deleteStoredPackages(db: SqlDb, store: PackageStore, bookId: string): Promise<number> {
  const rows = await db.getAllAsync<{ package_id: string; file_name: string }>("SELECT package_id, file_name FROM book_packages WHERE book_id = ?", [bookId]);
  for (const r of rows) {
    await store.remove(r.file_name).catch(() => undefined);
    await db.runAsync("DELETE FROM book_packages WHERE package_id = ?", [r.package_id]);
  }
  if (rows.length > 0) await logEvent(db, { bookId, packageId: null, action: "delete_package", from: null, to: null, ok: true }, Date.now());
  return rows.length;
}

export interface StorageSummary { installedBooks: number; storedPackages: number; packageBytes: number; installedQuestions: number }

export async function storageSummary(db: SqlDb): Promise<StorageSummary> {
  const books = await db.getFirstAsync<{ n: number; q: number }>("SELECT COUNT(*) AS n, COALESCE(SUM(question_count), 0) AS q FROM content_books WHERE install_state = 'installed'");
  const pk = await db.getFirstAsync<{ n: number; b: number }>("SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS b FROM book_packages");
  return { installedBooks: Number(books?.n ?? 0), installedQuestions: Number(books?.q ?? 0), storedPackages: Number(pk?.n ?? 0), packageBytes: Number(pk?.b ?? 0) };
}

export interface PackageEventRow { id: number; bookId: string | null; action: string; fromVersion: number | null; toVersion: number | null; ok: boolean; code: string | null; at: number }

export async function recentPackageEvents(db: SqlDb, limit = 20): Promise<PackageEventRow[]> {
  const rows = await db.getAllAsync<{ id: number; book_id: string | null; action: string; from_version: number | null; to_version: number | null; ok: number; code: string | null; at: number }>(
    "SELECT id, book_id, action, from_version, to_version, ok, code, at FROM package_events ORDER BY at DESC, id DESC LIMIT ?", [limit]);
  return rows.map((r) => ({ id: r.id, bookId: r.book_id, action: r.action, fromVersion: r.from_version, toVersion: r.to_version, ok: r.ok === 1, code: r.code, at: Number(r.at) }));
}
