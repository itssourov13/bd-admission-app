import type { SqlDb } from "../db/types.ts";
import { listCatalogueOffers, type CatalogueOffer } from "../services/bookCatalogue.ts";

export interface BookPackageContext {
  offer: CatalogueOffer | null;
  installState: string | null;
  installedVersion: number | null;
  storedCount: number;
  storedBytes: number;
  storedVersion: number | null;
}

/** Package facts for one book: what the catalogue offers, what is installed and what archive is stored on the device. */
export async function getBookPackageContext(db: SqlDb, bookId: string): Promise<BookPackageContext> {
  const offers = await listCatalogueOffers(db);
  const book = await db.getFirstAsync<{ install_state: string; content_version: number }>("SELECT install_state, content_version FROM content_books WHERE id = ?", [bookId]);
  const stored = await db.getFirstAsync<{ n: number; b: number; v: number | null }>("SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS b, MAX(content_version) AS v FROM book_packages WHERE book_id = ?", [bookId]);
  const v = book ? Number(book.content_version) : 0;
  return {
    offer: offers.get(bookId) ?? null,
    installState: book?.install_state ?? null,
    installedVersion: v > 0 && (book?.install_state === "installed" || book?.install_state === "bundled") ? v : null,
    storedCount: Number(stored?.n ?? 0),
    storedBytes: Number(stored?.b ?? 0),
    storedVersion: stored?.v == null ? null : Number(stored.v)
  };
}

export interface ManagedBook {
  bookId: string;
  title: string;
  titleBn: string | null;
  installState: "installed" | "removed";
  contentVersion: number;
  questionCount: number;
  storedBytes: number;
  storedFile: string | null;
}

/** Books whose content came from a package (installed or removed): the ones the management screen can act on. */
export async function listManagedBooks(db: SqlDb): Promise<ManagedBook[]> {
  const rows = await db.getAllAsync<{ id: string; title: string; title_bn: string | null; install_state: "installed" | "removed"; content_version: number; question_count: number; bytes: number | null; file_name: string | null }>(
    `SELECT b.id, b.title, b.title_bn, b.install_state, b.content_version, b.question_count,
       (SELECT SUM(p.bytes) FROM book_packages p WHERE p.book_id = b.id) AS bytes,
       (SELECT p.file_name FROM book_packages p WHERE p.book_id = b.id ORDER BY p.content_version DESC LIMIT 1) AS file_name
     FROM content_books b WHERE b.install_state IN ('installed','removed') ORDER BY b.title`);
  return rows.map((r) => ({ bookId: r.id, title: r.title, titleBn: r.title_bn, installState: r.install_state, contentVersion: Number(r.content_version), questionCount: Number(r.question_count), storedBytes: Number(r.bytes ?? 0), storedFile: r.file_name }));
}
