// Package job controller (module-level install state machine), startup catalogue sync, and the v16 -> v17 migration with live data.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import test from "node:test";
import { freshDb, openMemoryDb, syntheticPack } from "./helpers.ts";
import { sha256Hex } from "../src/services/sha256.ts";
import { createPackageJobs, downloadKey, type JobEnv, type JobState } from "../src/services/packageJobs.ts";
import type { PackageDeps, PackageStore } from "../src/services/packageManager.ts";
import { syncCatalogue, listCatalogueOffers, type CatalogueEntry } from "../src/services/bookCatalogue.ts";
import { refreshRemoteCatalogue } from "../src/services/catalogueRefresh.ts";
import { BUNDLED_CATALOGUE } from "../src/content/bundledCatalogue.ts";
import { runStartup } from "../src/services/startup.ts";
import { LATEST_VERSION, MIGRATIONS, migrate } from "../src/db/schema.ts";
import { syncBundledPacks } from "../src/services/contentSync.ts";
import { bookmarkedIds, toggleBookmark } from "../src/repositories/userData.ts";
import { megabytes, progressFraction } from "../src/features/library/packageUi.ts";
// @ts-ignore plain .mjs build script without type declarations
import { buildZip } from "../scripts/zip-package.mjs";

class MemoryStore implements PackageStore {
  files = new Map<string, Uint8Array>();
  async write(name: string, bytes: Uint8Array) { this.files.set(name, bytes.slice()); }
  async read(name: string) { const f = this.files.get(name); if (!f) throw new Error("missing"); return f.slice(); }
  async remove(name: string) { this.files.delete(name); }
  async exists(name: string) { return this.files.has(name); }
}
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const deps = (store: PackageStore): PackageDeps => ({ inflate: (b) => new Uint8Array(inflateRawSync(b)), sha256: sha256Hex, sha256Bytes: sha, store, dbVersion: LATEST_VERSION, yieldToUi: async () => undefined });

function synthZip(version: number, bookId = "test-pj-book"): Uint8Array {
  const questions = [1, 2, 3].map((i) => ({
    id: `test-pj-q${i}`, text: `Q${i} v${version}`, type: "single_choice", category: "varsity", subject: "Physics",
    options: ["a", "b", "c", "d"].map((id, k) => ({ id, text: `O${id}`, order: k + 1 })), correctOptionIds: ["b"],
    answerVerificationStatus: "unverified", contentVerificationStatus: "unverified", unitIds: ["test-pj-u1"], source: { documentId: "test-pj-doc", pageNumber: i, questionNumber: i }
  }));
  const book = {
    schemaVersion: 1, kind: "library", publisher: { id: "pub-test-pj", slug: "test-pj", name: "Test PJ" },
    book: { id: bookId, title: "PJ Book", language: "bn", targetCategory: "varsity", contentType: "question_bank", verificationStatus: "unverified", contentVersion: version, licenseStatus: "licensed", licenseNote: "Synthetic" },
    sourceDocuments: [{ id: "test-pj-doc", filename: "x.json", sourceType: "structured-data" }]
  };
  const files: Record<string, string> = { "book.json": JSON.stringify(book), "units.json": JSON.stringify({ units: [{ id: "test-pj-u1", kind: "chapter", title: "C1", sortOrder: 1 }] }), "questions/part-0001.json": JSON.stringify({ questions }) };
  const kinds: Record<string, string> = { "book.json": "book", "units.json": "units" };
  const manifest = {
    packageFormat: 2, packageId: `${bookId}@${version}`, bookId, contentVersion: version, schemaTarget: { libraryPack: 2, minDbVersion: 15 },
    counts: { questions: 3, units: 1, parts: 1 }, rights: { licenseStatus: "licensed", distributable: true },
    files: Object.keys(files).map((path) => ({ path, kind: kinds[path] ?? "questions", bytes: files[path].length, sha256: createHash("sha256").update(files[path]).digest("hex") }))
  };
  const all = [{ name: "manifest.json", data: Buffer.from(JSON.stringify(manifest)) }, ...Object.entries(files).map(([name, t]) => ({ name, data: Buffer.from(t) }))].sort((a, b) => a.name.localeCompare(b.name));
  return new Uint8Array(buildZip(all));
}

function entryFor(zip: Uint8Array, over: Partial<CatalogueEntry> = {}): CatalogueEntry {
  return {
    bookId: "test-pj-book", packageId: "test-pj-book@1", contentVersion: 1, title: "PJ Book", publisher: { id: "pub-test-pj", slug: "test-pj", name: "Test PJ" },
    language: "bn", targetCategory: "varsity", contentType: "question_bank", licenseStatus: "licensed", verificationStatus: "unverified",
    questionCount: 3, unitCount: 1, archiveBytes: zip.length, archiveSha256: sha(zip), downloadUrl: "https://example.test/pj.zip", ...over
  };
}

interface Harness { jobs: ReturnType<typeof createPackageJobs>; store: MemoryStore; states: JobState[]; env: JobEnv; db: Awaited<ReturnType<typeof freshDb>>; discarded: string[] }
async function harness(over: Partial<JobEnv> = {}): Promise<Harness> {
  const db = await freshDb(); const store = new MemoryStore(); const discarded: string[] = [];
  const env: JobEnv = {
    db: () => db, deps: () => deps(store), pick: async () => ({ kind: "cancelled" }),
    download: async () => ({ kind: "error", message: "unused", partialBytes: 0 }), freeBytes: () => null, partialBytes: () => 0, discardPartial: (k) => { discarded.push(k); },
    progressIntervalMs: 0, ...over
  };
  const jobs = createPackageJobs(env); const states: JobState[] = [];
  jobs.subscribe(() => states.push(jobs.getState()));
  return { jobs, store, states, env, db, discarded };
}
const count = async (db: Harness["db"], sql: string) => Number((await db.getFirstAsync<{ n: number }>(sql))?.n ?? 0);

test("import -> preview -> confirm installs, stores the archive offline and releases the job", async () => {
  const zip = synthZip(1);
  const h = await harness({ pick: async () => ({ kind: "picked", name: "pj.zip", bytes: zip }) });
  assert.equal(await h.jobs.startImport("test-pj-book"), true);
  assert.equal(h.jobs.getState().phase, "preview");
  assert.equal(h.jobs.getState().preview?.questionCount, 3);
  assert.equal(await count(h.db, "SELECT COUNT(*) AS n FROM questions WHERE id LIKE 'test-pj-%'"), 0, "nothing is installed before the student confirms");
  await h.jobs.confirm();
  const s = h.jobs.getState();
  assert.equal(s.phase, "done"); assert.equal(s.outcome?.stored, true); assert.equal(h.store.files.size, 1);
  assert.equal((await h.db.getFirstAsync<{ install_state: string }>("SELECT install_state FROM content_books WHERE id = 'test-pj-book'"))?.install_state, "installed");
  assert.ok(h.states.some((x) => x.phase === "installing" && x.progress?.phase === "verifying"), "progress is reported");
  h.jobs.reset(); assert.equal(h.jobs.getState().phase, "idle");
});

test("a file for a different book, a downgrade and a non-ZIP are refused with specific codes and nothing installed", async () => {
  const wrong = await harness({ pick: async () => ({ kind: "picked", name: "x.zip", bytes: synthZip(1, "test-pj-other") }) });
  await wrong.jobs.startImport("test-pj-book");
  assert.equal(wrong.jobs.getState().error?.code, "invalid");
  const junk = await harness({ pick: async () => ({ kind: "picked", name: "x.zip", bytes: new Uint8Array([1, 2, 3, 4]) }) });
  await junk.jobs.startImport();
  assert.equal(junk.jobs.getState().error?.code, "not_archive");
  const h = await harness({ pick: async () => ({ kind: "picked", name: "v2.zip", bytes: synthZip(2) }) });
  await h.jobs.startImport(); await h.jobs.confirm(); h.jobs.reset();
  const old = createPackageJobs({ ...h.env, pick: async () => ({ kind: "picked", name: "v1.zip", bytes: synthZip(1) }) });
  await old.startImport();
  assert.equal(old.getState().error?.code, "downgrade");
  assert.equal(await count(h.db, "SELECT COUNT(*) AS n FROM content_books WHERE id = 'test-pj-book' AND content_version = 2"), 1);
});

test("cancelling while verifying rolls back cleanly and leaves no book behind", async () => {
  const h = await harness({ pick: async () => ({ kind: "picked", name: "pj.zip", bytes: synthZip(1) }) });
  await h.jobs.startImport();
  h.jobs.subscribe(() => { const s = h.jobs.getState(); if (s.phase === "installing" && s.progress?.phase === "verifying" && s.cancellable) h.jobs.cancel(); });
  await h.jobs.confirm();
  assert.equal(h.jobs.getState().phase, "idle", "a cancelled install returns to idle");
  assert.equal(await count(h.db, "SELECT COUNT(*) AS n FROM content_books WHERE id = 'test-pj-book'"), 0);
  assert.equal(h.store.files.size, 0);
});

test("single flight: a second job cannot start while one is acquiring; the picker can be cancelled", async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const h = await harness({ pick: async () => { await gate; return { kind: "cancelled" }; } });
  const first = h.jobs.startImport();
  assert.equal(h.jobs.getState().phase, "acquiring");
  assert.equal(await h.jobs.startImport(), false);
  assert.equal(await h.jobs.startDownload(entryFor(synthZip(1))), false);
  release(); await first;
  assert.equal(h.jobs.getState().phase, "idle");
});

test("download: verified archive previews; wrong checksum is discarded; missing link and low storage are explained", async () => {
  const zip = synthZip(1); const entry = entryFor(zip);
  const ok = await harness({ download: async (_r, onProgress) => { onProgress(zip.length / 2, zip.length); return { kind: "ok", bytes: zip, resumed: true }; } });
  await ok.jobs.startDownload(entry);
  assert.equal(ok.jobs.getState().phase, "preview"); assert.equal(ok.jobs.getState().resumedDownload, true);
  assert.deepEqual(ok.discarded, [downloadKey(entry)], "a complete, checksum-verified temporary download is removed before preview; the install later stores its offline archive");
  await ok.jobs.confirm(); assert.equal(ok.jobs.getState().phase, "done"); assert.equal([...ok.store.files.keys()].length, 1);
  const bad = await harness({ download: async () => ({ kind: "ok", bytes: zip, resumed: false }) });
  await bad.jobs.startDownload({ ...entry, archiveSha256: "0".repeat(64) });
  assert.equal(bad.jobs.getState().error?.code, "archive_checksum"); assert.deepEqual(bad.discarded, [downloadKey({ archiveSha256: "0".repeat(64) })]);
  const nolink = await harness(); await nolink.jobs.startDownload({ ...entry, downloadUrl: null });
  assert.equal(nolink.jobs.getState().error?.code, "unsupported");
  const low = await harness({ freeBytes: () => 10 }); await low.jobs.startDownload(entry);
  assert.equal(low.jobs.getState().error?.code, "storage");
  const net = await harness({ download: async () => ({ kind: "error", message: "offline", partialBytes: 1024 }) }); await net.jobs.startDownload(entry);
  assert.equal(net.jobs.getState().error?.code, "network"); assert.equal(net.jobs.getState().partialBytes, 1024);
  const cancelled = await harness({ download: async () => ({ kind: "cancelled", partialBytes: 2048 }) }); await cancelled.jobs.startDownload(entry);
  assert.equal(cancelled.jobs.getState().phase, "idle"); assert.equal(cancelled.jobs.getState().partialBytes, 2048);
});

test("low free storage refuses an install before the database is touched", async () => {
  const h = await harness({ pick: async () => ({ kind: "picked", name: "pj.zip", bytes: synthZip(1) }), freeBytes: () => 100 });
  await h.jobs.startImport(); await h.jobs.confirm();
  assert.equal(h.jobs.getState().error?.code, "storage");
  assert.equal(await count(h.db, "SELECT COUNT(*) AS n FROM content_books WHERE id = 'test-pj-book'"), 0);
});

test("reinstall from the stored copy works offline through the job, and reports a missing copy", async () => {
  const h = await harness({ pick: async () => ({ kind: "picked", name: "pj.zip", bytes: synthZip(1) }) });
  await h.jobs.startImport(); await h.jobs.confirm(); h.jobs.reset();
  await h.db.runAsync("UPDATE content_books SET install_state = 'removed' WHERE id = 'test-pj-book'");
  await h.jobs.startReinstall("test-pj-book");
  assert.equal(h.jobs.getState().phase, "done");
  assert.equal((await h.db.getFirstAsync<{ install_state: string }>("SELECT install_state FROM content_books WHERE id = 'test-pj-book'"))?.install_state, "installed");
  h.jobs.reset(); h.store.files.clear();
  await h.jobs.startReinstall("test-pj-book");
  assert.equal(h.jobs.getState().error?.code, "missing_package");
});

test("startup: the catalogue hook publishes the bundled book after migration; a failing hook never blocks startup", async () => {
  const db = openMemoryDb();
  const hooks = { report: () => undefined, yieldToUi: async () => undefined, loadPacks: async () => [] as unknown[] };
  await runStartup(db, { ...hooks, syncCatalogue: (d, now) => syncCatalogue(d, BUNDLED_CATALOGUE, "bundled", now) });
  const row = await db.getFirstAsync<{ install_state: string; question_count: number }>("SELECT install_state, question_count FROM content_books WHERE id = ?", [BUNDLED_CATALOGUE[0].bookId]);
  assert.equal(row?.install_state, "catalogue_only"); assert.equal(row?.question_count, 14564);
  assert.equal((await listCatalogueOffers(db)).get(BUNDLED_CATALOGUE[0].bookId)?.entry.downloadUrl, null, "no download endpoint is invented");
  const db2 = openMemoryDb();
  await runStartup(db2, { ...hooks, syncCatalogue: async () => { throw new Error("boom"); } });
  assert.equal(await count(db2 as unknown as Harness["db"], "SELECT COUNT(*) AS n FROM content_books"), 0);
});

test("remote catalogue refresh applies valid entries, skips bad ones and never throws", async () => {
  const db = await freshDb(); const zip = synthZip(1);
  const index = JSON.stringify({ catalogueFormat: 1, entries: [entryFor(zip), { bookId: "bad" }] });
  const r = await refreshRemoteCatalogue(db, "https://example.test/c.json", async () => index);
  assert.equal(r.ok, true); assert.equal(r.rejected, 1); assert.equal(r.report?.booksAdded, 1);
  assert.equal((await refreshRemoteCatalogue(db, "https://example.test/c.json", async () => { throw new Error("offline"); })).ok, false);
  assert.equal((await refreshRemoteCatalogue(db, null, async () => "")).ok, false);
});

test("migration v16 -> v17 keeps existing content and learner data, is idempotent and passes integrity checks", async () => {
  const db = openMemoryDb();
  assert.equal(await migrate(db, MIGRATIONS.filter((m) => m.version <= 16)), 16);
  await syncBundledPacks(db, [syntheticPack({}, 3)], 1);
  const qid = (await db.getFirstAsync<{ id: string }>("SELECT id FROM questions LIMIT 1"))!.id;
  await toggleBookmark(db, qid, 1);
  const before = await count(db, "SELECT COUNT(*) AS n FROM questions");
  assert.equal(await migrate(db), LATEST_VERSION);
  assert.equal(await migrate(db), LATEST_VERSION, "re-running is a no-op");
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions"), before);
  assert.ok((await bookmarkedIds(db)).has(qid));
  for (const t of ["book_packages", "package_events", "catalogue_entries"]) assert.equal(await count(db, `SELECT COUNT(*) AS n FROM sqlite_master WHERE name = '${t}'`), 1, t);
  assert.equal((await db.getFirstAsync<{ integrity_check: string }>("PRAGMA integrity_check"))?.integrity_check, "ok");
  assert.equal((await db.getAllAsync("PRAGMA foreign_key_check")).length, 0);
});

test("package UI helpers", () => {
  assert.equal(megabytes(2_321_229), "2.2"); assert.equal(megabytes(250 * 1_048_576), "250");
  assert.equal(progressFraction(1, 4), 0.25); assert.equal(progressFraction(5, 4), 1); assert.equal(progressFraction(1, 0), 0);
});
