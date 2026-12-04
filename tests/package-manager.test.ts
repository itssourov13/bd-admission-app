// Package manager integration: the REAL Master QB ZIP through the app's real migrated database (node:sqlite behind the app's adapter),
// plus synthetic multi-version packages for update / downgrade / rollback behaviour. The real ZIP lives in the external data workspace,
// so the real-package tests are skipped (and reported as skipped) where it is absent. Override with BD_MASTER_QB_ZIP.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { test } from "node:test";
import { freshDb } from "./helpers.ts";
import { sha256Hex } from "../src/services/sha256.ts";
import { installArchive, listStoredPackages, previewPackage, reinstallFromStore, removeBook, deleteStoredPackages, storageSummary, recentPackageEvents, type PackageDeps, type PackageStore, type PackageProgress } from "../src/services/packageManager.ts";
import { listCatalogueOffers, parseCatalogueIndex, syncCatalogue, validateCatalogueEntry } from "../src/services/bookCatalogue.ts";
import { BUNDLED_CATALOGUE } from "../src/content/bundledCatalogue.ts";
import { LATEST_VERSION } from "../src/db/schema.ts";
import { getBook, listAllBooks } from "../src/repositories/library.ts";
import { activateStagedBook } from "../src/services/libraryImporter.ts";
import { ELIGIBLE_SQL } from "../src/repositories/content.ts";
// @ts-ignore plain .mjs build script without type declarations
import { buildZip } from "../scripts/zip-package.mjs";

const ZIP = process.env.BD_MASTER_QB_ZIP ?? "/home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026/dist/aspect-master-qb-2026.v3.zip";
const REAL = existsSync(ZIP);
const BOOK_ID = "aspect-varsity-solution-master-qb-science-2026";
type Db = Awaited<ReturnType<typeof freshDb>>;

class MemoryStore implements PackageStore {
  files = new Map<string, Uint8Array>();
  failWrites = false;
  async write(name: string, bytes: Uint8Array) { if (this.failWrites) throw new Error("disk full"); this.files.set(name, bytes.slice()); }
  async read(name: string) { const f = this.files.get(name); if (!f) throw new Error("missing"); return f.slice(); }
  async remove(name: string) { this.files.delete(name); }
  async exists(name: string) { return this.files.has(name); }
}
const mkDeps = (store: PackageStore): PackageDeps => ({
  inflate: (b) => new Uint8Array(inflateRawSync(b)), sha256: sha256Hex, sha256Bytes: (b) => createHash("sha256").update(b).digest("hex"), store, dbVersion: LATEST_VERSION, yieldToUi: async () => undefined
});
const n = async (db: Db, sql: string, params: (string | number)[] = []): Promise<number> => Number((await db.getFirstAsync<{ n: number }>(sql, params))?.n ?? 0);
const realBytes = (): Uint8Array => new Uint8Array(readFileSync(ZIP));

/** Synthetic book package (ids prefixed test-pm-); version and content are parameters so updates/downgrades can be exercised. */
function synthZip(version: number, qs: number[], opts: { corrupt?: boolean } = {}): Uint8Array {
  const questions = qs.map((i) => ({
    id: `test-pm-q${i}`, text: `প্রশ্ন ${i} v${version}`, type: "single_choice", category: "varsity", subject: "Physics",
    options: ["a", "b", "c", "d"].map((id, k) => ({ id, text: `Opt ${id}`, order: k + 1 })), correctOptionIds: ["b"],
    answerVerificationStatus: "unverified", contentVerificationStatus: "unverified", unitIds: ["test-pm-u1"], source: { documentId: "test-pm-doc", pageNumber: i, questionNumber: i }
  }));
  const book = {
    schemaVersion: 1, kind: "library", publisher: { id: "pub-test-pm", slug: "test-pm", name: "Test PM" },
    book: { id: "test-pm-book", title: "PM Book", language: "bn", targetCategory: "varsity", contentType: "question_bank", verificationStatus: "unverified", contentVersion: version, licenseStatus: "licensed", licenseNote: "Synthetic" },
    sourceDocuments: [{ id: "test-pm-doc", filename: "x.json", sourceType: "structured-data" }]
  };
  const files: Record<string, string> = { "book.json": JSON.stringify(book), "units.json": JSON.stringify({ units: [{ id: "test-pm-u1", kind: "chapter", title: "C1", sortOrder: 1 }] }), "questions/part-0001.json": JSON.stringify({ questions }) };
  const kinds: Record<string, string> = { "book.json": "book", "units.json": "units" };
  const manifest = {
    packageFormat: 2, packageId: `test-pm-book@${version}`, bookId: "test-pm-book", contentVersion: version, schemaTarget: { libraryPack: 2, minDbVersion: 15 },
    counts: { questions: qs.length, units: 1, parts: 1 }, rights: { licenseStatus: "licensed", distributable: true },
    files: Object.keys(files).map((path) => ({ path, kind: kinds[path] ?? "questions", bytes: files[path].length, sha256: createHash("sha256").update(files[path]).digest("hex") }))
  };
  if (opts.corrupt) files["questions/part-0001.json"] = files["questions/part-0001.json"].replace("প্রশ্ন", "প্রশ্ণ");
  const all = [{ name: "manifest.json", data: Buffer.from(JSON.stringify(manifest)) }, ...Object.entries(files).map(([name, t]) => ({ name, data: Buffer.from(t) }))].sort((a, b) => a.name.localeCompare(b.name));
  return new Uint8Array(buildZip(all));
}

test("migration v17 adds the package tables and nothing else is dropped", async () => {
  const db = await freshDb();
  assert.ok(LATEST_VERSION >= 17);
  for (const t of ["book_packages", "package_events", "catalogue_entries"]) assert.equal(await n(db, "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?", [t]), 1, t);
  // The package tables must hold no foreign key into content or learner tables (removal can never cascade into them).
  for (const t of ["book_packages", "package_events", "catalogue_entries"]) assert.equal((await db.getAllAsync(`PRAGMA foreign_key_list(${t})`)).length, 0, `${t} has no FKs`);
});

test("REAL Master QB ZIP: preview, install, counts, rights, verification states, integrity", { skip: REAL ? false : "real ZIP not present", timeout: 300_000 }, async () => {
  const db = await freshDb(); const store = new MemoryStore(); const deps = mkDeps(store);
  const bytes = realBytes();
  const pv = await previewPackage(db, bytes, deps);
  assert.equal(pv.bookId, BOOK_ID); assert.equal(pv.relation, "new"); assert.equal(pv.questionCount, 14564); assert.equal(pv.unitCount, 744); assert.equal(pv.parts, 30);
  assert.equal(pv.licenseStatus, "licensed"); assert.equal(pv.distributable, true); assert.equal(pv.verificationStatus, "unverified");
  const catalogued = BUNDLED_CATALOGUE.find((e) => e.bookId === BOOK_ID)!;
  assert.equal(pv.archiveSha256, catalogued.archiveSha256, "bundled catalogue checksum matches the real archive");
  assert.equal(pv.archiveBytes, catalogued.archiveBytes);

  const phases = new Set<string>(); const steps: PackageProgress[] = [];
  const out = await installArchive(db, bytes, deps, { source: "import", expectedArchiveSha256: catalogued.archiveSha256, onProgress: (p) => { phases.add(p.phase); steps.push(p); } });
  assert.deepEqual(out.error, null); assert.equal(out.ok, true); assert.equal(out.stored, true);
  assert.deepEqual([...phases], ["reading", "verifying", "importing", "finishing"]);
  assert.equal(out.report!.filesVerified, 32, "manifest, book, units and 30 question parts are all checksum-verified");

  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = ?", [`lib-${BOOK_ID}`]), 14564);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM question_options WHERE question_id IN (SELECT id FROM questions WHERE batch_id = ?)", [`lib-${BOOK_ID}`]), 58917);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM content_units WHERE book_id = ?", [BOOK_ID]), 744);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM question_provenance WHERE book_id = ?", [BOOK_ID]), 14564);
  // gates and verification states are carried exactly; the licence attestation promotes nothing
  const B = `lib-${BOOK_ID}`;
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = ? AND practice_gate = 'open'", [B]), 13230);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = ? AND practice_gate <> 'open'", [B]), 1334);
  // Muse-reviewed keys are verified; only the evidence-backed exceptions stay unverified (licence promotes nothing by itself)
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = ? AND answer_status = 'verified'", [B]), 14165);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = ? AND answer_status <> 'verified'", [B]), 399);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = ? AND content_status = 'verified'", [B]), 14104);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = ? AND answer_status = 'verified' AND content_status = 'verified'", [B]), 13752);
  // the scored pool is exactly verified + verified + open; no exception can enter it
  assert.equal(await n(db, `SELECT COUNT(*) AS n FROM questions q WHERE q.batch_id = ? AND ${ELIGIBLE_SQL}`, [B]), 13230);
  assert.equal(await n(db, `SELECT COUNT(*) AS n FROM questions q WHERE q.batch_id = ? AND ${ELIGIBLE_SQL} AND (q.answer_status <> 'verified' OR q.content_status <> 'verified')`, [B]), 0);
  assert.equal(await n(db, `SELECT COUNT(*) AS n FROM questions q WHERE q.batch_id = ? AND ${ELIGIBLE_SQL} AND q.id IN (SELECT question_id FROM question_options WHERE is_correct = 1 GROUP BY question_id HAVING COUNT(*) <> 1)`, [B]), 0);
  // every non-key disposition is excluded from scoring: missing keys, no-correct-option records, low-confidence keys
  assert.equal(await n(db, `SELECT COUNT(*) AS n FROM questions q JOIN question_provenance p ON p.question_id = q.id WHERE q.batch_id = ? AND p.answer_source_state <> 'keyed' AND ${ELIGIBLE_SQL}`, [B]), 0);
  assert.equal(await n(db, `SELECT COUNT(*) AS n FROM questions q WHERE q.batch_id = ? AND q.answer_confidence = 'low' AND ${ELIGIBLE_SQL}`, [B]), 0);
  // a verified answer whose stem/option picture is not shipped stays out of practice without losing its verified status
  const fig = await db.getFirstAsync<{ answer_status: string; content_status: string; practice_gate: string; gate_reasons: string }>("SELECT q.answer_status, q.content_status, q.practice_gate, p.gate_reasons_json AS gate_reasons FROM questions q JOIN question_provenance p ON p.question_id = q.id WHERE q.id = 'ASP-PHY1-C02-P007-RU-02'");
  assert.deepEqual([fig?.answer_status, fig?.content_status, fig?.practice_gate, JSON.parse(String(fig?.gate_reasons))], ["verified", "verified", "blocked", ["visual_pending"]]);
  const mism = await db.getFirstAsync<{ answer_status: string }>("SELECT answer_status FROM questions WHERE id = 'ASP-PHY1-C03-P025-CU-01'");
  assert.equal(mism?.answer_status, "unverified");
  const book = (await getBook(db, BOOK_ID))!;
  assert.equal(book.installState, "installed"); assert.equal(book.licenseStatus, "licensed"); assert.equal(book.verificationStatus, "unverified");
  assert.equal(book.questionCount, 14564); assert.equal(book.rightsReviewedOn, "2026-11-29"); assert.equal(book.rightsHolder, null);
  // offline copy + history
  const stored = await listStoredPackages(db, store);
  assert.equal(stored.length, 1); assert.equal(stored[0].fileExists, true); assert.equal(stored[0].bytes, bytes.length);
  assert.deepEqual((await recentPackageEvents(db)).map((e) => [e.action, e.ok]), [["install", true]]);
  assert.equal((await storageSummary(db)).packageBytes, bytes.length);
  // database integrity
  assert.equal((await db.getAllAsync("PRAGMA foreign_key_check")).length, 0);
  assert.equal((await db.getFirstAsync<{ integrity_check: string }>("PRAGMA integrity_check"))?.integrity_check, "ok");
});

test("REAL Master QB ZIP: re-install is idempotent; remove keeps learner data; offline reinstall restores everything", { skip: REAL ? false : "real ZIP not present", timeout: 600_000 }, async () => {
  const db = await freshDb(); const store = new MemoryStore(); const deps = mkDeps(store);
  const bytes = realBytes();
  assert.equal((await installArchive(db, bytes, deps, { source: "import" })).ok, true);

  // idempotency: nothing is inserted or updated the second time and the counts do not move
  const again = await installArchive(db, bytes, deps, { source: "import" });
  assert.equal(again.ok, true); assert.equal(again.preview!.relation, "same");
  assert.deepEqual(again.report!.questions, { inserted: 0, updated: 0, skipped: 14564 });
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = ?", [`lib-${BOOK_ID}`]), 14564);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM book_packages"), 1);

  // learner data that points into the book
  const ids = (await db.getAllAsync<{ id: string }>("SELECT id FROM questions WHERE batch_id = ? ORDER BY id LIMIT 3", [`lib-${BOOK_ID}`])).map((r) => r.id);
  await db.runAsync("INSERT INTO bookmarks (question_id, created_at) VALUES (?, 1)", [ids[0]]);
  await db.runAsync("INSERT INTO practice_sessions (id, mode, status, filter_json, started_at) VALUES ('s1','flash','completed','{}',1)");
  await db.runAsync("INSERT INTO session_questions (session_id, position, question_id) VALUES ('s1',1,?)", [ids[1]]);
  await db.runAsync("INSERT INTO session_answers (session_id, position, question_id, outcome) VALUES ('s1',1,?, 'correct')", [ids[1]]);
  await db.runAsync("INSERT INTO book_reading_progress (book_id, unit_id, question_id, updated_at) VALUES (?, NULL, ?, 5)", [BOOK_ID, ids[2]]);
  await db.runAsync("INSERT INTO book_question_seen (book_id, question_id, first_seen_at, last_seen_at) VALUES (?, ?, 1, 1)", [BOOK_ID, ids[2]]);

  const rm = await removeBook(db, store, BOOK_ID);
  assert.equal(rm.ok, true); assert.equal(rm.archiveDeleted, false);
  assert.equal(rm.purge!.keptReferenced, 2, "the bookmarked and the answered question stay so learner history resolves");
  assert.equal((await getBook(db, BOOK_ID))!.installState, "catalogue_only");
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = ?", [`lib-${BOOK_ID}`]), 2 + 0, "only referenced questions remain (reading progress alone does not pin a question)");
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM bookmarks"), 1);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM session_answers"), 1);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM book_reading_progress"), 1);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM book_question_seen"), 1);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM question_options WHERE question_id IN (SELECT id FROM questions WHERE batch_id = ?)", [`lib-${BOOK_ID}`]), 8, "only the 2 retained questions keep options");
  assert.equal((await db.getAllAsync("PRAGMA foreign_key_check")).length, 0);
  // the book is not practicable while removed
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM content_books WHERE id = ? AND install_state = 'catalogue_only'", [BOOK_ID]), 1);

  // offline reinstall from the stored copy restores the full book, with the learner rows untouched and still resolving
  const back = await reinstallFromStore(db, BOOK_ID, deps);
  assert.deepEqual(back.error, null); assert.equal(back.ok, true);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = ?", [`lib-${BOOK_ID}`]), 14564);
  assert.equal(back.report!.questions.skipped, 2, "the two retained questions were recognised, not duplicated");
  assert.equal(back.report!.questions.inserted, 14562);
  assert.equal((await getBook(db, BOOK_ID))!.installState, "installed");
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM bookmarks b JOIN questions q ON q.id = b.question_id"), 1);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM content_unit_questions WHERE book_id = ?", [BOOK_ID]) > 14000, true);
  assert.equal((await db.getAllAsync("PRAGMA foreign_key_check")).length, 0);
  assert.deepEqual((await recentPackageEvents(db)).map((e) => e.action).reverse(), ["install", "reinstall", "remove", "reinstall"]);

  // remove + delete archive reclaims the stored package; the reinstall path then reports a clear error
  await removeBook(db, store, BOOK_ID, { deleteArchive: true });
  assert.equal(store.files.size, 0); assert.equal((await storageSummary(db)).packageBytes, 0);
  const missing = await reinstallFromStore(db, BOOK_ID, deps);
  assert.equal(missing.ok, false); assert.equal(missing.error!.code, "missing_package");
});

test("REAL Master QB ZIP: a damaged stored copy is refused before it can touch the database", { skip: REAL ? false : "real ZIP not present", timeout: 300_000 }, async () => {
  const db = await freshDb(); const store = new MemoryStore(); const deps = mkDeps(store);
  assert.equal((await installArchive(db, realBytes(), deps, { source: "import" })).ok, true);
  await removeBook(db, store, BOOK_ID);
  const [name] = [...store.files.keys()];
  const bad = store.files.get(name)!.slice(); bad[Math.floor(bad.length / 2)] ^= 0xff; store.files.set(name, bad);
  const r = await reinstallFromStore(db, BOOK_ID, deps);
  assert.equal(r.ok, false); assert.equal(r.error!.code, "archive_checksum");
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = ?", [`lib-${BOOK_ID}`]), 0);
});

test("REAL Master QB ZIP: a download with the wrong expected checksum is discarded unopened", { skip: REAL ? false : "real ZIP not present" }, async () => {
  const db = await freshDb(); const store = new MemoryStore();
  const r = await installArchive(db, realBytes(), mkDeps(store), { source: "catalogue", expectedArchiveSha256: "0".repeat(64) });
  assert.equal(r.ok, false); assert.equal(r.error!.code, "archive_checksum");
  assert.equal(store.files.size, 0); assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions"), 0);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM content_books WHERE id = ?", [BOOK_ID]), 0);
});

test("synthetic: update replaces content and the stored archive, keeps learner data; downgrade is refused with the database unchanged", async () => {
  const db = await freshDb(); const store = new MemoryStore(); const deps = mkDeps(store);
  const v1 = synthZip(1, [1, 2, 3]); const v2 = synthZip(2, [2, 3, 4, 5]);
  assert.equal((await installArchive(db, v1, deps, { source: "import" })).ok, true);
  await db.runAsync("INSERT INTO bookmarks (question_id, created_at) VALUES ('test-pm-q1', 1)");
  const up = await installArchive(db, v2, deps, { source: "import" });
  assert.equal(up.ok, true); assert.equal(up.preview!.relation, "update");
  assert.equal(up.report!.previousVersion, 1);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM content_unit_questions WHERE book_id = 'test-pm-book'"), 4, "membership replaced with the v2 set");
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE id = 'test-pm-q1'"), 1, "a question that left the book is kept for the bookmark");
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM bookmarks"), 1);
  const stored = await listStoredPackages(db, store);
  assert.deepEqual(stored.map((s) => s.contentVersion), [2], "the superseded v1 archive was replaced");
  assert.equal(store.files.size, 1);
  assert.deepEqual((await recentPackageEvents(db)).map((e) => e.action).reverse(), ["install", "update"]);

  const before = await n(db, "SELECT COUNT(*) AS n FROM questions");
  const down = await installArchive(db, v1, deps, { source: "import" });
  assert.equal(down.ok, false); assert.equal(down.error!.code, "downgrade");
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions"), before);
  assert.equal((await getBook(db, "test-pm-book"))!.contentVersion, 2);
  assert.equal(store.files.size, 1);
  assert.equal((await recentPackageEvents(db))[0].action, "refused");
});

test("synthetic: a tampered package rolls back completely; a non-ZIP and an unrelated ZIP give clear errors", async () => {
  const db = await freshDb(); const store = new MemoryStore(); const deps = mkDeps(store);
  const tampered = await installArchive(db, synthZip(1, [1, 2], { corrupt: true }), deps, { source: "import" });
  assert.equal(tampered.ok, false); assert.equal(tampered.error!.code, "checksum");
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions"), 0); assert.equal(await n(db, "SELECT COUNT(*) AS n FROM content_books WHERE id = 'test-pm-book'"), 0);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM book_packages"), 0); assert.equal(store.files.size, 0);
  const notZip = await installArchive(db, new TextEncoder().encode("hello, not a zip archive at all"), deps, { source: "import" });
  assert.equal(notZip.error!.code, "not_archive");
  const other = new Uint8Array(buildZip([{ name: "readme.txt".replace(".txt", ".json"), data: Buffer.from("{}") }]));
  assert.equal((await installArchive(db, other, deps, { source: "import" })).error!.code, "unsupported");
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM package_events WHERE ok = 0"), 3);
});

test("synthetic: a full disk after a verified install keeps the book and reports a warning instead of failing", async () => {
  const db = await freshDb(); const store = new MemoryStore(); store.failWrites = true;
  const r = await installArchive(db, synthZip(1, [1, 2]), mkDeps(store), { source: "import" });
  assert.equal(r.ok, true); assert.equal(r.stored, false); assert.equal(r.warnings.length, 1);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = 'lib-test-pm-book'"), 2);
  assert.equal((await reinstallFromStore(db, "test-pm-book", mkDeps(store))).error!.code, "missing_package");
});

test("built-in (bundled) books cannot be removed and other publishers' questions are never touched", async () => {
  const db = await freshDb(); const store = new MemoryStore(); const deps = mkDeps(store);
  const books = await listAllBooks(db);
  const bundled = books.find((b) => b.installState === "bundled");
  const outside = await n(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id NOT LIKE 'lib-test-pm%'");
  await installArchive(db, synthZip(1, [1, 2]), deps, { source: "import" });
  if (bundled) { const r = await removeBook(db, store, bundled.id); assert.equal(r.ok, false); assert.equal(r.error!.code, "not_removable"); }
  assert.equal((await removeBook(db, store, "does-not-exist")).error!.code, "not_removable");
  await removeBook(db, store, "test-pm-book", { deleteArchive: true });
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id NOT LIKE 'lib-test-pm%'"), outside);
  assert.equal(await deleteStoredPackages(db, store, "test-pm-book"), 0);
});

test("catalogue: bundled entry makes the book discoverable (catalogue_only), is idempotent, and becomes an update offer", async () => {
  const db = await freshDb();
  for (const e of BUNDLED_CATALOGUE) assert.deepEqual(validateCatalogueEntry(e), [], e.bookId);
  const r1 = await syncCatalogue(db, BUNDLED_CATALOGUE, "bundled", 1000);
  assert.equal(r1.booksAdded, BUNDLED_CATALOGUE.length);
  const r2 = await syncCatalogue(db, BUNDLED_CATALOGUE, "bundled", 2000);
  assert.equal(r2.booksAdded, 0);
  const b = (await getBook(db, BOOK_ID))!;
  assert.equal(b.installState, "catalogue_only"); assert.equal(b.questionCount, 0);
  assert.equal(b.licenseStatus, "licensed");
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM catalogue_entries"), BUNDLED_CATALOGUE.length);
  const offers = await listCatalogueOffers(db);
  assert.equal(offers.get(BOOK_ID)!.installedVersion, null); assert.equal(offers.get(BOOK_ID)!.updateAvailable, false);

  // A newer remote entry for an INSTALLED book becomes an update offer without touching the installed content.
  const db2 = await freshDb(); const store = new MemoryStore();
  await installArchive(db2, synthZip(1, [1, 2]), mkDeps(store), { source: "import" });
  const base = { ...BUNDLED_CATALOGUE[0], bookId: "test-pm-book", packageId: "test-pm-book@2", contentVersion: 2, publisher: { id: "pub-test-pm", slug: "test-pm", name: "Test PM" }, downloadUrl: "https://example.test/pm.v2.zip" };
  assert.deepEqual(validateCatalogueEntry(base), []);
  await syncCatalogue(db2, [base], "remote");
  const o = (await listCatalogueOffers(db2)).get("test-pm-book")!;
  assert.equal(o.installedVersion, 1); assert.equal(o.updateAvailable, true); assert.equal(o.hasStoredPackage, true);
  assert.equal((await getBook(db2, "test-pm-book"))!.installState, "installed");
  // a stale remote entry never replaces a newer one
  await syncCatalogue(db2, [{ ...base, contentVersion: 1, packageId: "test-pm-book@1" }], "remote");
  assert.equal((await listCatalogueOffers(db2)).get("test-pm-book")!.entry.contentVersion, 2);
});

test("catalogue: remote index parsing rejects malformed entries, plain-http links and unlicensed download links without half-applying", () => {
  const good = { ...BUNDLED_CATALOGUE[0], downloadUrl: "https://example.test/a.zip" };
  const text = JSON.stringify({ catalogueFormat: 1, entries: [good, { ...good, bookId: "x-http", downloadUrl: "http://example.test/a.zip" }, { ...good, bookId: "x-unlicensed", licenseStatus: "permission_pending" }, { ...good, bookId: "x-hash", archiveSha256: "abc" }, good] });
  const p = parseCatalogueIndex(text);
  assert.equal(p.entries.length, 1);
  assert.deepEqual(p.rejected.map((r) => r.bookId), ["x-http", "x-unlicensed", "x-hash", good.bookId]);
  assert.throws(() => parseCatalogueIndex("not json"), /valid JSON/);
  assert.throws(() => parseCatalogueIndex(JSON.stringify({ catalogueFormat: 2, entries: [] })), /Unsupported/);
});

// ---- AUD-03: Store-delivered archives are staged and checked against the signed manifest ------------------------------------------------
test("a staged archive install stays hidden until promoted, refuses a disagreeing manifest contract, and an update never hides an installed book", async () => {
  const db = await freshDb();
  const deps = mkDeps(new MemoryStore());
  const state = async () => (await db.getFirstAsync<{ s: string }>("SELECT install_state AS s FROM content_books WHERE id = 'test-pm-book'"))?.s ?? null;
  const contract = (version: number, questionCount: number) => ({ bookId: "test-pm-book", packageId: `test-pm-book@${version}`, questionCount });

  const wrongCount = await installArchive(db, synthZip(1, [1, 2, 3]), deps, { source: "catalogue", stage: true, expect: contract(1, 4) });
  assert.equal(wrongCount.ok, false);
  const wrongPackage = await installArchive(db, synthZip(1, [1, 2, 3]), deps, { source: "catalogue", stage: true, expect: { ...contract(1, 3), packageId: "test-pm-book@other" } });
  assert.equal(wrongPackage.ok, false);
  assert.equal(await state(), null, "a refused contract writes nothing");
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE id LIKE 'test-pm-q%'"), 0);

  const staged = await installArchive(db, synthZip(1, [1, 2, 3]), deps, { source: "catalogue", stage: true, expect: contract(1, 3) });
  assert.equal(staged.ok, true, JSON.stringify(staged.error));
  assert.equal(await state(), "catalogue_only", "the book is not visible before its Store offer is finalised");
  assert.equal(await n(db, "SELECT COUNT(DISTINCT question_id) AS n FROM content_unit_questions WHERE book_id = 'test-pm-book'"), 3);
  assert.equal(await activateStagedBook(db, "test-pm-book", 10), true);
  assert.equal(await state(), "installed");

  const update = await installArchive(db, synthZip(2, [1, 2, 3, 4]), deps, { source: "catalogue", stage: true, expect: contract(2, 4) });
  assert.equal(update.ok, true, JSON.stringify(update.error));
  assert.equal(await state(), "installed", "an update of an available book keeps it available");

  const manualDb = await freshDb();
  const manual = await installArchive(manualDb, synthZip(1, [1, 2, 3]), mkDeps(new MemoryStore()), { source: "file" });
  assert.equal(manual.ok, true, JSON.stringify(manual.error));
  assert.equal((await manualDb.getFirstAsync<{ s: string }>("SELECT install_state AS s FROM content_books WHERE id = 'test-pm-book'"))?.s, "installed", "manual import is unchanged: visible immediately");
});
