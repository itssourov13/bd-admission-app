import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { test } from "node:test";
import { freshDb } from "./helpers.ts";
import { openZip, ZipFormatError } from "../src/services/packageArchive.ts";
import { installBookPackage } from "../src/services/bookPackage.ts";
import { sha256Hex } from "../src/services/sha256.ts";
// @ts-ignore plain .mjs build script without type declarations
import { buildZip } from "../scripts/zip-package.mjs";

const sha = (s: string): string => createHash("sha256").update(s, "utf8").digest("hex");
const inflate = (b: Uint8Array): Uint8Array => new Uint8Array(inflateRawSync(b));
const qcount = async (db: Awaited<ReturnType<typeof freshDb>>): Promise<number> => Number((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM questions WHERE batch_id = 'lib-test-zip-book'"))?.n);

function packageFiles(): { name: string; data: Buffer }[] {
  const questions = Array.from({ length: 4 }, (_, i) => ({
    id: `test-zip-q${i + 1}`, text: `প্রশ্ন ${i + 1} — ${"বিস্তারিত ".repeat(40)}`, type: "single_choice", category: "varsity", subject: "Physics",
    options: ["a", "b", "c", "d"].map((id, n) => ({ id, text: `Opt ${id}`, order: n + 1 })), correctOptionIds: ["b"],
    answerVerificationStatus: "unverified", contentVerificationStatus: "unverified", unitIds: ["test-zip-u1"],
    source: { documentId: "test-zip-doc", pageNumber: i + 1, questionNumber: i + 1 }
  }));
  const book = {
    schemaVersion: 1, kind: "library", publisher: { id: "pub-aspect", slug: "aspect", name: "ASPECT" },
    book: { id: "test-zip-book", title: "Zip Book", language: "bn", targetCategory: "varsity", contentType: "question_bank", verificationStatus: "unverified", contentVersion: 1, licenseStatus: "licensed", licenseNote: "Synthetic" },
    sourceDocuments: [{ id: "test-zip-doc", filename: "x.json", sourceType: "structured-data" }]
  };
  const files: Record<string, string> = {
    "book.json": JSON.stringify(book), "units.json": JSON.stringify({ units: [{ id: "test-zip-u1", kind: "chapter", title: "C1", sortOrder: 1 }] }),
    "questions/part-0001.json": JSON.stringify({ questions })
  };
  const kinds: Record<string, string> = { "book.json": "book", "units.json": "units" };
  const manifest = {
    packageFormat: 2, packageId: "test-zip-1", bookId: "test-zip-book", contentVersion: 1, schemaTarget: { libraryPack: 2, minDbVersion: 15 },
    counts: { questions: 4, units: 1, parts: 1 }, rights: { licenseStatus: "licensed", distributable: true },
    files: Object.keys(files).map((path) => ({ path, kind: kinds[path] ?? "questions", bytes: files[path].length, sha256: sha(files[path]) }))
  };
  return [{ name: "manifest.json", data: Buffer.from(JSON.stringify(manifest)) }, ...Object.entries(files).map(([name, t]) => ({ name, data: Buffer.from(t) }))].sort((a, b) => a.name.localeCompare(b.name));
}

test("archive: a ZIP package installs through the same verified installer and is deterministic", async () => {
  const zip = buildZip(packageFiles());
  assert.deepEqual(zip, buildZip(packageFiles()), "same files => identical bytes");
  const db = await freshDb();
  const r = await installBookPackage(db, openZip(new Uint8Array(zip), inflate), sha256Hex);
  assert.deepEqual(r.errors, []); assert.equal(r.ok, true); assert.equal(r.filesVerified, 3);
  assert.equal(await qcount(db), 4);
  assert.deepEqual(openZip(new Uint8Array(zip), inflate).names().sort(), ["book.json", "manifest.json", "questions/part-0001.json", "units.json"]);
});

test("archive: any flipped byte is either refused (database untouched) or harmless metadata with fully verified content", async () => {
  const zip = new Uint8Array(buildZip(packageFiles()));
  let refused = 0, accepted = 0;
  const step = Math.max(1, Math.floor(zip.length / 60));
  for (let at = 0; at < zip.length; at += step) {
    const bad = zip.slice(); bad[at] ^= 0xff;
    const db = await freshDb();
    let ok = true;
    try { ok = (await installBookPackage(db, openZip(bad, inflate), sha256Hex)).ok; } catch { ok = false; }
    if (ok) { accepted++; assert.equal(await qcount(db), 4, "accepted installs carry exactly the verified content"); }
    else { refused++; assert.equal(await qcount(db), 0, "refused installs leave the database unchanged"); }
  }
  assert.ok(refused >= accepted, `most corruptions must be refused (refused ${refused}, accepted ${accepted})`);
});

test("archive: truncated, non-zip, unsafe-name, duplicate and oversized archives are rejected", () => {
  const zip = new Uint8Array(buildZip(packageFiles()));
  assert.throws(() => openZip(zip.slice(0, zip.length - 30), inflate), ZipFormatError);
  assert.throws(() => openZip(new Uint8Array([1, 2, 3, 4, 5]), inflate), ZipFormatError);
  for (const name of ["../evil.json", "/abs.json", "a/../../b.json", "bad name.json"]) {
    assert.throws(() => openZip(new Uint8Array(buildZip([{ name, data: Buffer.from("{}") }])), inflate), /Unsafe entry name/, name);
  }
  assert.throws(() => openZip(new Uint8Array(buildZip([{ name: "a.json", data: Buffer.from("{}") }, { name: "a.json", data: Buffer.from("{}") }])), inflate), /Duplicate/);
  assert.throws(() => openZip(zip, inflate, { maxEntries: 2, maxEntryBytes: 1e9, maxTotalBytes: 1e9 }), /too many/);
  assert.throws(() => openZip(zip, inflate, { maxEntries: 10, maxEntryBytes: 100, maxTotalBytes: 1e9 }), /too large/);
  assert.throws(() => openZip(zip, inflate, { maxEntries: 10, maxEntryBytes: 1e9, maxTotalBytes: 500 }), /beyond the allowed size/);
});

test("archive: reading a path that is not in the archive fails cleanly", async () => {
  const reader = openZip(new Uint8Array(buildZip(packageFiles())), inflate);
  await assert.rejects(() => reader.readText("nope.json"), /missing/);
});
