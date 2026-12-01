import type { SqlDb } from "../db/types.ts";

/**
 * Catalogue = what a student can acquire. An entry describes one downloadable/importable package (metadata, size, expected
 * archive checksum and an optional HTTPS location). Entries come from the catalogue bundled with the app (small metadata only,
 * never the question data) and from an optional remote index. Syncing an entry makes the book DISCOVERABLE in the Library as
 * `catalogue_only`; it never installs anything and never replaces an installed book.
 */
export interface CatalogueEntry {
  bookId: string;
  packageId: string;
  contentVersion: number;
  versionLabel?: string | null;
  title: string;
  titleBn?: string | null;
  publisher: { id: string; slug: string; name: string; nameBn?: string | null };
  language: "bn" | "en" | "mixed";
  targetCategory: "varsity" | "medical" | "engineering" | "general";
  contentType: "book" | "question_bank" | "model_test" | "mixed";
  subject?: string | null;
  edition?: string | null;
  description?: string | null;
  collection?: string | null;
  licenseStatus: "licensed" | "public_domain" | "owner_created" | "permission_pending" | "metadata_only";
  verificationStatus: "verified" | "unverified" | "metadata_only";
  questionCount: number;
  unitCount: number;
  archiveBytes: number;
  archiveSha256: string;
  /** HTTPS location of the archive; null/absent means the package is acquired by importing the file. */
  downloadUrl?: string | null;
}

export interface CatalogueIndex { catalogueFormat: 1; generatedAt?: string; entries: CatalogueEntry[] }

const HEX64 = /^[0-9a-f]{64}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const LANGS = ["bn", "en", "mixed"], CATS = ["varsity", "medical", "engineering", "general"], TYPES = ["book", "question_bank", "model_test", "mixed"];
const LICENSES = ["licensed", "public_domain", "owner_created", "permission_pending", "metadata_only"], VERIFS = ["verified", "unverified", "metadata_only"];

/** Validates one entry; returns the problems found (empty = valid). Never throws. */
export function validateCatalogueEntry(e: unknown): string[] {
  const errs: string[] = [];
  const o = e as Record<string, unknown> | null;
  if (!o || typeof o !== "object") return ["entry is not an object"];
  const str = (k: string) => typeof o[k] === "string" && (o[k] as string).trim() !== "";
  const int = (k: string, min = 0) => Number.isInteger(o[k]) && (o[k] as number) >= min;
  if (!str("bookId") || !ID.test(String(o.bookId))) errs.push("bookId invalid");
  if (!str("packageId")) errs.push("packageId missing");
  if (!int("contentVersion", 1)) errs.push("contentVersion must be a positive integer");
  if (!str("title")) errs.push("title missing");
  const p = o.publisher as Record<string, unknown> | undefined;
  if (!p || typeof p.id !== "string" || typeof p.slug !== "string" || typeof p.name !== "string" || !ID.test(p.id)) errs.push("publisher invalid");
  if (!LANGS.includes(String(o.language))) errs.push("language invalid");
  if (!CATS.includes(String(o.targetCategory))) errs.push("targetCategory invalid");
  if (!TYPES.includes(String(o.contentType))) errs.push("contentType invalid");
  if (!LICENSES.includes(String(o.licenseStatus))) errs.push("licenseStatus invalid");
  if (!VERIFS.includes(String(o.verificationStatus))) errs.push("verificationStatus invalid");
  if (!int("questionCount")) errs.push("questionCount invalid");
  if (!int("unitCount")) errs.push("unitCount invalid");
  if (!int("archiveBytes", 1)) errs.push("archiveBytes invalid");
  if (typeof o.archiveSha256 !== "string" || !HEX64.test(o.archiveSha256)) errs.push("archiveSha256 must be 64 lowercase hex characters");
  if (o.downloadUrl != null && (typeof o.downloadUrl !== "string" || !/^https:\/\/[^\s]+$/.test(o.downloadUrl))) errs.push("downloadUrl must be an https URL");
  // Distribution rights are never inferred: only a licensed (or public-domain / owner-created) book may offer a download link.
  if (o.downloadUrl && o.licenseStatus !== "licensed" && o.licenseStatus !== "public_domain" && o.licenseStatus !== "owner_created") errs.push("a downloadUrl requires a distributable licence status");
  return errs;
}

export interface ParsedCatalogue { entries: CatalogueEntry[]; rejected: { index: number; bookId: string | null; errors: string[] }[] }

/** Parses a catalogue index JSON. Invalid entries are reported and skipped, never half-applied. */
export function parseCatalogueIndex(text: string): ParsedCatalogue {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error("The catalogue is not valid JSON."); }
  const idx = raw as { catalogueFormat?: unknown; entries?: unknown };
  if (idx?.catalogueFormat !== 1 || !Array.isArray(idx.entries)) throw new Error("Unsupported catalogue format.");
  const entries: CatalogueEntry[] = [];
  const rejected: ParsedCatalogue["rejected"] = [];
  const seen = new Set<string>();
  idx.entries.forEach((e, index) => {
    const errors = validateCatalogueEntry(e);
    const bookId = typeof (e as { bookId?: unknown })?.bookId === "string" ? (e as CatalogueEntry).bookId : null;
    if (errors.length === 0 && bookId && seen.has(bookId)) errors.push("duplicate bookId in catalogue");
    if (errors.length > 0) { rejected.push({ index, bookId, errors }); return; }
    seen.add(bookId!); entries.push(e as CatalogueEntry);
  });
  return { entries, rejected };
}

export interface CatalogueSyncReport { entries: number; booksAdded: number; entriesUpdated: number }

/**
 * Upserts catalogue entries and adds a `catalogue_only` book row (plus its publisher) for entries whose book is not known yet, so
 * it appears in the Library with an Install action. Existing books (installed, bundled or removed) keep their state and content; a
 * newer catalogue version simply becomes an available update. An older remote entry never replaces a newer stored one.
 */
export async function syncCatalogue(db: SqlDb, entries: readonly CatalogueEntry[], source: "bundled" | "remote", now: number = Date.now()): Promise<CatalogueSyncReport> {
  const report: CatalogueSyncReport = { entries: 0, booksAdded: 0, entriesUpdated: 0 };
  if (entries.length === 0) return report;
  await db.withTransactionAsync(async (tx) => {
    for (const e of entries) {
      if (validateCatalogueEntry(e).length > 0) continue;
      const prior = await tx.getFirstAsync<{ content_version: number; source: string }>("SELECT content_version, source FROM catalogue_entries WHERE book_id = ?", [e.bookId]);
      if (!prior || e.contentVersion > Number(prior.content_version) || (e.contentVersion === Number(prior.content_version) && (source === "remote" || prior.source === source))) {
        await tx.runAsync(
          `INSERT INTO catalogue_entries (book_id, package_id, content_version, source, archive_bytes, archive_sha256, download_url, entry_json, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(book_id) DO UPDATE SET package_id = excluded.package_id, content_version = excluded.content_version, source = excluded.source, archive_bytes = excluded.archive_bytes,
             archive_sha256 = excluded.archive_sha256, download_url = excluded.download_url, entry_json = excluded.entry_json, fetched_at = excluded.fetched_at`,
          [e.bookId, e.packageId, e.contentVersion, source, e.archiveBytes, e.archiveSha256, e.downloadUrl ?? null, JSON.stringify(e), now]);
        report.entriesUpdated++;
      }
      report.entries++;
      const known = await tx.getFirstAsync<{ id: string }>("SELECT id FROM content_books WHERE id = ?", [e.bookId]);
      if (!known) {
        const p = e.publisher;
        await tx.runAsync("INSERT INTO publishers (id, slug, name, name_bn, kind, updated_at) VALUES (?, ?, ?, ?, 'publisher', ?) ON CONFLICT(id) DO NOTHING", [p.id, p.slug, p.name, p.nameBn ?? null, now]);
        await tx.runAsync(
          `INSERT INTO content_books (id, publisher_id, title, title_bn, edition, subject, language, target_category, content_type, verification_status, content_version, version_label,
             license_status, install_state, description, collection, question_count, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'catalogue_only', ?, ?, ?, ?)`,
          [e.bookId, p.id, e.title, e.titleBn ?? null, e.edition ?? null, e.subject ?? null, e.language, e.targetCategory, e.contentType, e.verificationStatus, e.versionLabel ?? null,
            e.licenseStatus, e.description ?? null, e.collection ?? null, e.questionCount, now]);
        report.booksAdded++;
      }
    }
  });
  return report;
}

export interface CatalogueOffer { entry: CatalogueEntry; source: "bundled" | "remote"; installedVersion: number | null; updateAvailable: boolean; hasStoredPackage: boolean }

/** Catalogue offers joined with what is installed and what is stored on the device. */
export async function listCatalogueOffers(db: SqlDb): Promise<Map<string, CatalogueOffer>> {
  const rows = await db.getAllAsync<{ book_id: string; entry_json: string; source: "bundled" | "remote"; installed_state: string | null; installed_version: number | null; stored: number }>(
    `SELECT c.book_id, c.entry_json, c.source, b.install_state AS installed_state, b.content_version AS installed_version,
       (SELECT COUNT(*) FROM book_packages p WHERE p.book_id = c.book_id) AS stored
     FROM catalogue_entries c LEFT JOIN content_books b ON b.id = c.book_id`);
  const out = new Map<string, CatalogueOffer>();
  for (const r of rows) {
    let entry: CatalogueEntry;
    try { entry = JSON.parse(r.entry_json) as CatalogueEntry; } catch { continue; }
    const live = r.installed_state === "installed" || r.installed_state === "bundled" || r.installed_state === "removed";
    const installedVersion = live && Number(r.installed_version) > 0 ? Number(r.installed_version) : null;
    out.set(r.book_id, { entry, source: r.source, installedVersion, updateAvailable: installedVersion !== null && entry.contentVersion > installedVersion, hasStoredPackage: Number(r.stored) > 0 });
  }
  return out;
}
