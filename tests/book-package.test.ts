import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { freshDb } from "./helpers.ts";
import { sha256Hex } from "../src/services/sha256.ts";
import { installBookPackage, purgeBookContent, type PackageReader } from "../src/services/bookPackage.ts";
import { installLibraryPack, installLibraryPackStreamed, LibraryValidationError } from "../src/services/libraryImporter.ts";
import { createLibraryValidator } from "../src/services/libraryPackValidator.ts";
import type { LibraryPackQuestion } from "../src/types/library-pack.ts";

const node = (s: string): string => createHash("sha256").update(s, "utf8").digest("hex");

test("sha256Hex matches published vectors", () => {
  assert.equal(sha256Hex(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert.equal(sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"), "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
});

test("sha256Hex agrees with node:crypto for Bengali, emoji, block boundaries and long input", () => {
  const samples = [
    "বাংলাদেশ", "পদার্থবিজ্ঞান: v = u + at", "é ñ ü 日本語", "😀 astral plane 𝒳", "x".repeat(55), "x".repeat(56), "x".repeat(63), "x".repeat(64), "x".repeat(65), "ক".repeat(10_000)
  ];
  for (const s of samples) assert.equal(sha256Hex(s), node(s), s.slice(0, 12));
});

/** Synthetic package (ids prefixed test-). */
function makePackage(version = 1, manifestPatch: Record<string, unknown> = {}) {
  const questions = Array.from({ length: 5 }, (_, i) => ({
    id: `test-pk-q${i + 1}`, text: `প্রশ্ন ${i + 1}`, type: "single_choice", category: "varsity", subject: "Physics",
    options: ["a", "b", "c", "d"].map((id, n) => ({ id, text: `Opt ${id}`, order: n + 1 })), correctOptionIds: ["b"],
    answerVerificationStatus: "unverified", contentVerificationStatus: "unverified", unitIds: [i < 3 ? "test-pk-u1" : "test-pk-u2"],
    source: { documentId: "test-pk-doc", pageNumber: i + 1, questionNumber: i + 1 }
  }));
  const book = {
    schemaVersion: 1, kind: "library", publisher: { id: "pub-aspect", slug: "aspect", name: "ASPECT" },
    book: { id: "test-pk-book", title: "Synthetic Package Book", language: "bn", targetCategory: "varsity", contentType: "question_bank", verificationStatus: "unverified",
      contentVersion: version, licenseStatus: "permission_pending", licenseNote: "Synthetic" },
    sourceDocuments: [{ id: "test-pk-doc", filename: "x.json", sourceType: "structured-data" }]
  };
  const units = { units: [{ id: "test-pk-u1", kind: "chapter", title: "C1", sortOrder: 1 }, { id: "test-pk-u2", kind: "chapter", title: "C2", sortOrder: 2 }] };
  const files: Record<string, string> = {
    "book.json": JSON.stringify(book), "units.json": JSON.stringify(units),
    "questions/part-0001.json": JSON.stringify({ questions: questions.slice(0, 3) }), "questions/part-0002.json": JSON.stringify({ questions: questions.slice(3) })
  };
  const kinds: Record<string, "book" | "units" | "questions"> = { "book.json": "book", "units.json": "units" };
  const manifest = {
    packageFormat: 2, packageId: `test-pk-${version}`, bookId: "test-pk-book", contentVersion: version,
    schemaTarget: { libraryPack: 2, minDbVersion: 15 }, counts: { questions: 5, units: 2, parts: 2 },
    files: Object.keys(files).map((path) => ({ path, kind: kinds[path] ?? "questions", bytes: files[path].length, sha256: node(files[path]) })), ...manifestPatch
  };
  const all: Record<string, string> = { ...files, "manifest.json": JSON.stringify(manifest) };
  const reader: PackageReader = { readText: async (p) => { if (!(p in all)) throw new Error(`missing ${p}`); return all[p]; } };
  return { reader, all };
}

const count = async (db: Awaited<ReturnType<typeof freshDb>>, sql: string): Promise<number> => Number((await db.getFirstAsync<{ n: number }>(sql))?.n ?? 0);

test("installBookPackage verifies, installs and records the installation in the same transaction", async () => {
  const db = await freshDb();
  const r = await installBookPackage(db, makePackage().reader, sha256Hex);
  assert.deepEqual(r.errors, []); assert.equal(r.ok, true); assert.equal(r.filesVerified, 4);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = 'lib-test-pk-book'"), 5);
  const inst = await db.getFirstAsync<{ package_id: string; package_sha256: string; question_count: number; package_format: number }>("SELECT * FROM book_installations WHERE book_id = 'test-pk-book'");
  assert.equal(inst?.package_id, "test-pk-1"); assert.equal(inst?.question_count, 5); assert.equal(inst?.package_format, 2);
  assert.match(inst!.package_sha256, /^[0-9a-f]{64}$/);
});

test("a failing onInstalled callback runs inside the transaction and rolls back the whole book installation", async () => {
  const db = await freshDb();
  const pack = {
    schemaVersion: 1, kind: "library", publisher: { id: "pub-aspect", slug: "aspect", name: "ASPECT" },
    book: { id: "test-pk-book", title: "T", language: "bn", targetCategory: "varsity", contentType: "question_bank", verificationStatus: "unverified", contentVersion: 1, licenseStatus: "permission_pending", licenseNote: "x" },
    sourceDocuments: [{ id: "test-pk-doc", filename: "x.json", sourceType: "structured-data" }],
    units: [{ id: "test-pk-u1", kind: "chapter", title: "C1", sortOrder: 1 }],
    questions: [{ id: "test-pk-q1", text: "t", type: "single_choice", category: "varsity", options: [{ id: "a", text: "A", order: 1 }, { id: "b", text: "B", order: 2 }], correctOptionIds: ["a"],
      answerVerificationStatus: "unverified", contentVerificationStatus: "unverified", unitIds: ["test-pk-u1"], source: { documentId: "test-pk-doc" } }]
  };
  let sawTx = false;
  const r = await installLibraryPack(db, pack, { onInstalled: async (tx) => {
    sawTx = true;
    await tx.runAsync("INSERT INTO book_installations (book_id, package_format, package_id, package_sha256, installed_at, question_count) VALUES ('test-pk-book', 2, 'p', 'h', 1, 1)");
    throw new Error("boom");
  } });
  assert.equal(sawTx, true); assert.equal(r.ok, false); assert.match(r.errors[0], /boom/);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE id = 'test-pk-q1'"), 0);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM content_books WHERE id = 'test-pk-book'"), 0);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM book_installations"), 0);
  const ok = await installLibraryPack(db, pack, { onInstalled: async (tx) => { await tx.runAsync("INSERT INTO book_installations (book_id, package_format, package_id, package_sha256, installed_at, question_count) VALUES ('test-pk-book', 2, 'p', 'h', 1, 1)"); } });
  assert.equal(ok.ok, true); assert.equal(await count(db, "SELECT COUNT(*) AS n FROM book_installations"), 1);
});

test("tampered, partial, unsafe and inconsistent packages are refused with the database unchanged", async () => {
  const tampered = makePackage(); const o1 = tampered.reader.readText; tampered.reader.readText = async (x) => (x === "units.json" ? (await o1(x)).replace("C1", "C9") : o1(x));
  const partial = makePackage(); const o2 = partial.reader.readText; partial.reader.readText = async (x) => { if (x === "questions/part-0002.json") throw new Error("ENOENT"); return o2(x); };
  const cases: [string, { reader: PackageReader }, RegExp][] = [
    ["tampered file", tampered, /Checksum mismatch/],
    ["partial package", partial, /Cannot read questions\/part-0002/],
    ["path traversal", makePackage(1, { files: [{ path: "../evil.json", kind: "book", bytes: 1, sha256: "0".repeat(64) }] }), /invalid or duplicate path/],
    ["bad checksum format", makePackage(1, { files: [{ path: "book.json", kind: "book", bytes: 1, sha256: "XYZ" }] }), /invalid checksum/],
    ["count mismatch", makePackage(1, { counts: { questions: 9, units: 2, parts: 2 } }), /counts do not match/],
    ["version mismatch", makePackage(1, { contentVersion: 7 }), /disagree/],
    ["newer schema needed", makePackage(1, { schemaTarget: { libraryPack: 2, minDbVersion: 999 } }), /needs database version/],
    ["wrong format", makePackage(1, { packageFormat: 1 }), /Unsupported packageFormat/]
  ];
  for (const [name, pkg, re] of cases) {
    const db = await freshDb();
    const r = await installBookPackage(db, pkg.reader, sha256Hex, { minDbVersion: 15 });
    assert.equal(r.ok, false, name); assert.match(r.errors.join(" "), re, name);
    assert.equal(await count(db, "SELECT COUNT(*) AS n FROM content_books"), 0, name);
    assert.equal(await count(db, "SELECT COUNT(*) AS n FROM book_installations"), 0, name);
  }
});

test("repeat install is idempotent, version updates replace the record, downgrades are refused", async () => {
  const db = await freshDb();
  assert.equal((await installBookPackage(db, makePackage(1).reader, sha256Hex)).ok, true);
  const again = await installBookPackage(db, makePackage(1).reader, sha256Hex);
  assert.equal(again.ok, true); assert.equal(again.questions.skipped, 5); assert.equal(again.questions.inserted, 0);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM book_installations"), 1);
  const up = await installBookPackage(db, makePackage(2).reader, sha256Hex);
  assert.equal(up.ok, true); assert.equal(up.previousVersion, 1);
  assert.equal((await db.getFirstAsync<{ package_id: string }>("SELECT package_id FROM book_installations"))?.package_id, "test-pk-2");
  const down = await installBookPackage(db, makePackage(1).reader, sha256Hex);
  assert.equal(down.ok, false); assert.match(down.errors.join(" "), /downgrade refused/);
  assert.equal((await db.getFirstAsync<{ package_id: string }>("SELECT package_id FROM book_installations"))?.package_id, "test-pk-2");
});

test("purgeBookContent reclaims the book but keeps questions that learner data references", async () => {
  const db = await freshDb();
  await installBookPackage(db, makePackage(1).reader, sha256Hex);
  const cols = await db.getAllAsync<{ name: string }>("PRAGMA table_info(bookmarks)");
  assert.equal(cols.some((c) => c.name === "question_id"), true);
  await db.runAsync("INSERT INTO bookmarks (question_id, created_at) VALUES ('test-pk-q1', 1)");
  const rep = await purgeBookContent(db, "test-pk-book", 5);
  assert.equal(rep.keptReferenced, 1); assert.equal(rep.removedQuestions, 4);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = 'lib-test-pk-book'"), 1);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM bookmarks"), 1);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM book_installations"), 0);
  assert.equal((await db.getFirstAsync<{ install_state: string }>("SELECT install_state FROM content_books WHERE id = 'test-pk-book'"))?.install_state, "catalogue_only");
  const re = await installBookPackage(db, makePackage(1).reader, sha256Hex);
  assert.equal(re.ok, true); assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = 'lib-test-pk-book'"), 5);
});

test("manifest rights must agree with book.json and with the licence state", async () => {
  const db = await freshDb();
  const lie = makePackage(1, { rights: { licenseStatus: "licensed", distributable: true } });
  const r1 = await installBookPackage(db, lie.reader, sha256Hex);
  assert.equal(r1.ok, false); assert.match(r1.errors[0], /disagrees with book\.json/);
  const inconsistent = makePackage(1, { rights: { licenseStatus: "permission_pending", distributable: true } });
  const r2 = await installBookPackage(db, inconsistent.reader, sha256Hex);
  assert.equal(r2.ok, false); assert.match(r2.errors[0], /inconsistent/);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = 'lib-test-pk-book'"), 0);
  const honest = makePackage(1, { rights: { licenseStatus: "permission_pending", distributable: false } });
  assert.equal((await installBookPackage(db, honest.reader, sha256Hex)).ok, true);
});

test("question parts are streamed: each part is written before the next one is read", async () => {
  const db = await freshDb();
  const { all } = makePackage();
  const seenAtRead: Record<string, number> = {};
  // The reader runs inside the importer's open transaction, so progress is observed synchronously on the same connection:
  // a query through `db` itself would queue behind that transaction and never return.
  const written = (): number => Number((db.raw.prepare("SELECT COUNT(*) AS n FROM questions WHERE batch_id = 'lib-test-pk-book'").get() as { n: number }).n);
  const reader: PackageReader = {
    readText: async (p) => {
      if (p.startsWith("questions/")) seenAtRead[p] = written();
      return all[p]!;
    }
  };
  const r = await installBookPackage(db, reader, sha256Hex);
  assert.equal(r.ok, true, r.errors.join("; "));
  assert.equal(seenAtRead["questions/part-0001.json"], 0);
  assert.equal(seenAtRead["questions/part-0002.json"], 3, "part 1 is already in the database when part 2 is read (no whole-book array)");
});

test("a failure or cancellation while reading a later part rolls everything back and keeps the original error", async () => {
  const db = await freshDb();
  const { all } = makePackage();
  class Stop extends Error {}
  const stop = new Stop("cancelled");
  const reader: PackageReader = { readText: async (p) => { if (p === "questions/part-0002.json") throw stop; return all[p]!; } };
  const r = await installBookPackage(db, reader, sha256Hex);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(" "), /Cannot read questions\/part-0002\.json/);
  assert.equal((r.cause as Error).cause, stop);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = 'lib-test-pk-book'"), 0);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM content_books"), 0);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM book_installations"), 0);
});

test("a corrupted later part is refused after the first part was written, with the database unchanged", async () => {
  const db = await freshDb();
  const { all } = makePackage();
  const bad = { ...all, "questions/part-0002.json": all["questions/part-0002.json"]!.replace("প্রশ্ন", "ভুল") };
  const r = await installBookPackage(db, { readText: async (p) => bad[p]! }, sha256Hex);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(" "), /Checksum mismatch for questions\/part-0002\.json/);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = 'lib-test-pk-book'"), 0);
});

// ---- chunk-safe validation (question parts are validated as they stream in) -------------------------------------------------
function repack(all: Record<string, string>, patch: Record<string, string>): PackageReader {
  const next = { ...all, ...patch };
  const manifest = JSON.parse(next["manifest.json"]!);
  for (const f of manifest.files) { f.bytes = next[f.path]!.length; f.sha256 = node(next[f.path]!); }
  next["manifest.json"] = JSON.stringify(manifest);
  return { readText: async (p) => { if (!(p in next)) throw new Error(`missing ${p}`); return next[p]!; } };
}
const partOf = (all: Record<string, string>, name: string): Record<string, unknown>[] => JSON.parse(all[name]!).questions;

test("a question in a later part that repeats an id from an earlier part is refused and everything rolls back", async () => {
  const db = await freshDb();
  const { all } = makePackage();
  const two = partOf(all, "questions/part-0002.json");
  two[1] = { ...two[1], id: "test-pk-q1" };
  const r = await installBookPackage(db, repack(all, { "questions/part-0002.json": JSON.stringify({ questions: two }) }), sha256Hex);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(" "), /Duplicate question id test-pk-q1/);
  assert.ok(r.cause instanceof LibraryValidationError, "the typed validation error survives");
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = 'lib-test-pk-book'"), 0);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM content_unit_questions WHERE book_id = 'test-pk-book'"), 0);
});

test("a later part with a missing unit, a bad option or a non-array body is refused with the database unchanged", async () => {
  const { all } = makePackage();
  const two = partOf(all, "questions/part-0002.json");
  const cases: [string, string, RegExp][] = [
    ["missing unit", JSON.stringify({ questions: [{ ...two[0], unitIds: ["nope"] }, two[1]] }), /missing unit nope/],
    ["bad correct option", JSON.stringify({ questions: [{ ...two[0], correctOptionIds: ["z"] }, two[1]] }), /correct option that does not exist/],
    ["questions not an array", JSON.stringify({ questions: { a: 1 } }), /questions must be an array/]
  ];
  for (const [label, body, pattern] of cases) {
    const db = await freshDb();
    const r = await installBookPackage(db, repack(all, { "questions/part-0002.json": body }), sha256Hex);
    assert.equal(r.ok, false, label);
    assert.match(r.errors.join(" "), pattern, label);
    assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = 'lib-test-pk-book'"), 0, label);
    assert.equal(await count(db, "SELECT COUNT(*) AS n FROM content_books"), 0, label);
  }
});

test("validation state survives chunk boundaries: the verdict is identical however the questions are chunked", () => {
  const { all } = makePackage();
  const qs = [...partOf(all, "questions/part-0001.json"), ...partOf(all, "questions/part-0002.json")];
  const bad = qs.map((q) => ({ ...q }));
  bad[4] = { ...bad[4], id: "test-pk-q1" };           // duplicate of an id in another chunk
  bad[2] = { ...bad[2], unitIds: ["ghost"] };          // unknown unit
  const head = { ...JSON.parse(all["book.json"]!), units: JSON.parse(all["units.json"]!).units };
  const verdict = (sizes: number[], items: unknown[]): string => {
    const v = createLibraryValidator(head);
    let at = 0;
    for (const n of sizes) { v.addQuestions(items.slice(at, at + n)); at += n; }
    const r = v.finish();
    return JSON.stringify([r.valid, r.errors.slice().sort(), r.warnings.slice().sort()]);
  };
  for (const items of [qs, bad]) {
    const whole = verdict([5], items);
    for (const sizes of [[1, 1, 1, 1, 1], [2, 3], [3, 2], [4, 1], [1, 4]]) assert.equal(verdict(sizes, items), whole, JSON.stringify(sizes));
  }
  assert.equal(JSON.parse(verdict([5], qs))[0], true);
  assert.equal(JSON.parse(verdict([5], bad))[0], false);
  assert.match(verdict([2, 3], bad), /Duplicate question id test-pk-q1/);
});

test("a source that promises more or fewer questions than it delivers is refused and rolled back", async () => {
  const { all } = makePackage();
  const head = { ...JSON.parse(all["book.json"]!), units: JSON.parse(all["units.json"]!).units };
  const chunks = [partOf(all, "questions/part-0001.json"), partOf(all, "questions/part-0002.json")] as unknown as LibraryPackQuestion[][];
  for (const promised of [4, 6, 0]) {
    const db = await freshDb();
    const r = await installLibraryPackStreamed(db, head, { count: promised, chunks: async function* () { for (const c of chunks) yield c; } });
    assert.equal(r.ok, false, `promised ${promised}`);
    assert.match(r.errors.join(" "), /counts do not match/);
    assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = 'lib-test-pk-book'"), 0, `promised ${promised}`);
    assert.equal(await count(db, "SELECT COUNT(*) AS n FROM content_books"), 0, `promised ${promised}`);
  }
  const db = await freshDb();
  const ok = await installLibraryPackStreamed(db, head, { count: 5, chunks: async function* () { for (const c of chunks) yield c; } });
  assert.equal(ok.ok, true, ok.errors.join("; "));
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE batch_id = 'lib-test-pk-book'"), 5);
});
