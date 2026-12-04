import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { test } from "node:test";
import { freshDb } from "./helpers.ts";
import { openZip, ZipFormatError } from "../src/services/packageArchive.ts";
import { installBookPackage } from "../src/services/bookPackage.ts";
import { sha256Hex } from "../src/services/sha256.ts";
// @ts-ignore plain .mjs build script without type declarations
import { assertZip32, buildZip, ZIP32_MAX_ENTRIES, ZIP32_MAX_NAME_BYTES, ZIP32_MAX_VALUE, ZipOverflowError } from "../scripts/zip-package.mjs";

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

// ---- ZIP32 bounds and explicit ZIP64 rejection ---------------------------------------------------------------------------------
const mk = (): Uint8Array => new Uint8Array(buildZip(packageFiles()));
const rd16 = (b: Uint8Array, o: number): number => b[o]! | (b[o + 1]! << 8);
const rd32 = (b: Uint8Array, o: number): number => (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0;
const put16 = (b: Uint8Array, o: number, v: number): Uint8Array => { const c = b.slice(); c[o] = v & 255; c[o + 1] = (v >>> 8) & 255; return c; };
const put32 = (b: Uint8Array, o: number, v: number): Uint8Array => { const c = b.slice(); for (let k = 0; k < 4; k++) c[o + k] = Math.floor(v / 2 ** (8 * k)) & 255; return c; };
/** Archives from buildZip carry no comment, so the end record is the last 22 bytes; entry 0 starts at the central directory offset. */
const eocdOf = (z: Uint8Array): number => z.length - 22;
const cd0Of = (z: Uint8Array): number => rd32(z, eocdOf(z) + 16);
const join = (...parts: Uint8Array[]): Uint8Array => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const zipError = (z: Uint8Array, pattern: RegExp, limits?: Parameters<typeof openZip>[2]): void => assert.throws(() => openZip(z, inflate, limits), (e: unknown) => e instanceof ZipFormatError && pattern.test(e.message), String(pattern));

test("ZIP64: every end-record sentinel, the locator and a ZIP64 end record are refused explicitly", () => {
  const z = mk(); const e = eocdOf(z);
  for (const [off, bytes] of [[4, 2], [6, 2], [8, 2], [10, 2], [12, 4], [16, 4]] as const) {
    const bad = bytes === 2 ? put16(z, e + off, 0xffff) : put32(z, e + off, 0xffffffff);
    zipError(bad, /ZIP64/);
  }
  zipError(join(z.subarray(0, e), Uint8Array.from([0x50, 0x4b, 0x06, 0x07, ...new Array(16).fill(0)]), z.subarray(e)), /ZIP64.*locator/);
  const record = new Uint8Array(56); record.set([0x50, 0x4b, 0x06, 0x06]);
  zipError(join(z.subarray(0, e), record, z.subarray(e)), /ZIP64.*end-of-central-directory record/);
});

test("ZIP64: size, compressed size, offset and disk sentinels and ZIP64 extra fields in an entry are refused", () => {
  const z = mk(); const c = cd0Of(z);
  zipError(put32(z, c + 20, 0xffffffff), /ZIP64.*sentinel/);
  zipError(put32(z, c + 24, 0xffffffff), /ZIP64.*sentinel/);
  zipError(put32(z, c + 42, 0xffffffff), /ZIP64.*sentinel/);
  zipError(put16(z, c + 34, 0xffff), /ZIP64.*sentinel/);
  // A well-formed central entry that carries a ZIP64 extended-information extra field (id 0x0001).
  const extra = Uint8Array.from([0x01, 0x00, 0x08, 0x00, 0, 0, 0, 0, 0, 0, 0, 0]);
  const e = eocdOf(z); const at = c + 46 + rd16(z, c + 28);
  let bad = join(z.subarray(0, at), extra, z.subarray(at));
  bad = put16(bad, c + 30, extra.length);
  bad = put32(bad, e + extra.length + 12, rd32(z, e + 12) + extra.length);
  zipError(bad, /ZIP64.*extra field/);
  // A harmless non-ZIP64 extra field is still accepted.
  const benign = Uint8Array.from([0x55, 0x54, 0x01, 0x00, 0x00]);
  let ok = join(z.subarray(0, at), benign, z.subarray(at));
  ok = put16(ok, c + 30, benign.length);
  ok = put32(ok, e + benign.length + 12, rd32(z, e + 12) + benign.length);
  assert.equal(openZip(ok, inflate).names().length, 4);
  // An extra field whose declared length runs past its block is corrupt.
  const lying = Uint8Array.from([0x55, 0x54, 0x20, 0x00]);
  let corrupt = join(z.subarray(0, at), lying, z.subarray(at));
  corrupt = put16(corrupt, c + 30, lying.length);
  corrupt = put32(corrupt, e + lying.length + 12, rd32(z, e + 12) + lying.length);
  zipError(corrupt, /Corrupt extra field/);
});

test("ZIP32 bounds: central directory offset/size/count and the end-record comment must all lie inside the archive", () => {
  const z = mk(); const e = eocdOf(z); const cdOffset = rd32(z, e + 16); const cdSize = rd32(z, e + 12);
  zipError(new Uint8Array(21), /Not a ZIP/);
  zipError(put32(z, e + 12, cdSize + 1), /Corrupt central directory/);
  zipError(put32(z, e + 16, e + 1), /Corrupt central directory/);
  zipError(put32(z, e + 12, cdSize - 1), /Corrupt central directory/);
  zipError(put32(put32(z, e + 12, 20), e + 16, e - 20), /Truncated ZIP: central directory entry/);
  zipError(put16(put16(z, e + 8, 5), e + 10, 5), /Truncated ZIP: central directory entry/);
  zipError(put16(put16(z, e + 8, 3), e + 10, 3), /Corrupt central directory \(size/);
  zipError(put16(z, cdOffset + 28, 0xffff), /Truncated ZIP: central directory entry name/);
  zipError(put16(z, e + 20, 5), /Truncated ZIP: the end-of-central-directory comment/);
  zipError(join(z, Uint8Array.from([1, 2, 3])), /Unexpected data after/);
  zipError(put16(z, e + 4, 1), /Multi-disk/);
  zipError(put16(z, e + 8, rd16(z, e + 10) - 1), /Multi-disk/);
});

test("ZIP32 bounds: a genuine comment is accepted, even one that contains an end-record signature", () => {
  const z = mk(); const e = eocdOf(z);
  const comment = new Uint8Array(30); comment.set([0x50, 0x4b, 0x05, 0x06]);
  const withComment = join(put16(z, e + 20, comment.length), comment);
  assert.equal(openZip(withComment, inflate).names().length, 4);
  assert.deepEqual(openZip(new Uint8Array(buildZip([])), inflate).names(), [], "an empty archive opens with no entries");
});

test("ZIP32 bounds: entry offsets and sizes may not point outside the data region, and local headers must match the central directory", async () => {
  const z = mk(); const c = cd0Of(z);
  zipError(put32(z, c + 42, c - 10), /outside the archive/);
  zipError(put32(z, c + 42, c), /Corrupt local header|outside the archive/);
  zipError(put32(z, c + 20, 0x7fffffff), /outside the archive|Size mismatch/);
  // A lying uncompressed size is caught either when the archive opens (stored entry) or when the entry is read (deflated entry).
  const lyingSize = put32(z, c + 24, 7);
  let opened: ReturnType<typeof openZip> | null = null;
  try { opened = openZip(lyingSize, inflate); } catch (e) { assert.ok(e instanceof ZipFormatError && /Size mismatch/.test(e.message)); }
  if (opened) await assert.rejects(() => opened!.readText("book.json"), (e: unknown) => e instanceof ZipFormatError && /Size mismatch/.test(e.message));
  const local0 = rd32(z, c + 42);
  zipError(put16(z, local0 + 26, 2), /Local header name differs|outside the archive/);
  const flipped = z.slice(); flipped[local0 + 30] ^= 1;
  zipError(flipped, /Local header name differs/);
  await assert.rejects(async () => installBookPackage(await freshDb(), openZip(buildZip([]), inflate), sha256Hex).then((r) => { if (!r.ok) throw new Error(r.errors[0]); }), /Cannot read manifest\.json/);
});

test("ZIP32 bounds: no truncation or single-byte corruption of an archive can escape as anything but a ZipFormatError", () => {
  const z = mk();
  for (let cut = 0; cut < z.length; cut++) {
    assert.throws(() => openZip(z.subarray(0, cut), inflate), (e: unknown) => e instanceof ZipFormatError, `prefix of ${cut} bytes`);
  }
  for (let at = 0; at < z.length; at++) {
    const bad = z.slice(); bad[at] ^= 0xff;
    try { openZip(bad, inflate); } catch (e) { assert.ok(e instanceof ZipFormatError, `byte ${at}: ${String(e)}`); }
  }
});

test("ZIP32 writer: overflow boundaries are refused instead of wrapped, and ZIP64 sentinels are never written", () => {
  for (const v of [0, 1, ZIP32_MAX_VALUE]) assert.equal(assertZip32("value", v), v);
  for (const v of [ZIP32_MAX_VALUE + 1, 2 ** 32, 2 ** 40, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) assert.throws(() => assertZip32("value", v), ZipOverflowError, String(v));
  assert.equal(ZIP32_MAX_VALUE, 0xfffffffe);
  assert.equal(assertZip32("entry count", ZIP32_MAX_ENTRIES, ZIP32_MAX_ENTRIES), 0xfffe);
  assert.throws(() => assertZip32("entry count", ZIP32_MAX_ENTRIES + 1, ZIP32_MAX_ENTRIES), /ZIP32 limit/);
  assert.throws(() => buildZip(new Array(ZIP32_MAX_ENTRIES + 1)), /entry count/);
  assert.throws(() => buildZip([{ name: "a".repeat(ZIP32_MAX_NAME_BYTES + 1), data: Buffer.from("{}") }]), /name length/);
  const longest = openZip(new Uint8Array(buildZip([{ name: "a".repeat(ZIP32_MAX_NAME_BYTES), data: Buffer.from("{}") }])), inflate);
  assert.equal(longest.names()[0]!.length, ZIP32_MAX_NAME_BYTES, "the longest legal name still round-trips");
  for (const length of [0xffffffff, 2 ** 32, 2 ** 33]) assert.throws(() => buildZip([{ name: "big.bin", data: { length } as unknown as Buffer }]), /size of big\.bin/, String(length));
  // Whatever the writer emits never contains a ZIP64 sentinel, so the strict reader accepts every archive it produces.
  const z = mk(); const e = eocdOf(z);
  assert.ok(![4, 6, 8, 10].some((o) => rd16(z, e + o) === 0xffff) && ![12, 16].some((o) => rd32(z, e + o) === 0xffffffff));
  assert.equal(openZip(z, inflate).names().length, 4);
});
