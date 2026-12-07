// Package delivery (SYNTHETIC data only): book content parts, large-object ranged/streamed download, limits, cancellation, resume, recovery.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { freshDb } from "./helpers.ts";
import { Publisher, setup } from "./storePublisher.ts";
import { installOffer, removeOffer, storageUsage, syncCatalogue } from "../src/services/store/installer.ts";
import { getInstall, getOffer } from "../src/repositories/store.ts";
import { validateManifest } from "../src/services/store/validators.ts";
import { sha256Hex } from "../src/services/sha256.ts";
import { objectPath } from "../src/services/store/paths.ts";
import type { StoreManifest } from "../src/services/store/types.ts";
import {
  MAX_ARCHIVE_OBJECT_BYTES,
  MAX_BOOK_STRUCTURED_BYTES,
  MAX_STRUCTURED_OBJECT_BYTES,
  STREAM_THRESHOLD_BYTES
} from "../src/services/store/types.ts";

const MiB = 1024 * 1024;
const BOOK = "syn-book";

/** A Format-2 package: manifest.json + book.json + units.json + questions/part-NNNN.json (checksummed by the manifest). */
function bookPackage(questions: number, perPart: number, version = 1) {
  const texts = new Map<string, string>();
  texts.set("book.json", JSON.stringify({
    schemaVersion: 1,
    kind: "library",
    publisher: { id: "pub-syn", slug: "syn", name: "Synthetic Press" },
    book: {
      id: BOOK, title: "Synthetic Book", language: "bn", targetCategory: "varsity",
      contentType: "question_bank", verificationStatus: "unverified", contentVersion: version,
      licenseStatus: "licensed", licenseNote: "Synthetic"
    },
    sourceDocuments: [{ id: "syn-doc", filename: "x.json", sourceType: "structured-data" }]
  }));
  texts.set("units.json", JSON.stringify({
    units: [{ id: "syn-u1", kind: "chapter", title: "C1", sortOrder: 1 }]
  }));
  const parts = Math.ceil(questions / perPart);
  for (let p = 0; p < parts; p++) {
    const qs = [];
    for (let i = p * perPart; i < Math.min(questions, (p + 1) * perPart); i++) {
      qs.push({
        id: `syn-q${i + 1}`,
        text: `Q${i + 1}`,
        type: "single_choice",
        category: "varsity",
        subject: "Physics",
        unitIds: ["syn-u1"],
        options: ["a", "b", "c", "d"].map((id, k) => ({ id, text: `Opt ${id}`, order: k + 1 })),
        correctOptionIds: ["b"],
        answerVerificationStatus: "unverified",
        contentVerificationStatus: "unverified",
        source: { documentId: "syn-doc", pageNumber: i + 1, questionNumber: i + 1 }
      });
    }
    texts.set(`questions/part-${String(p + 1).padStart(4, "0")}.json`, JSON.stringify({ questions: qs }));
  }

  const kindOf = (path: string) =>
    (path === "book.json" ? "book" : path === "units.json" ? "units" : "questions") as "book" | "units" | "questions";
  const files = [...texts.entries()].map(([path, text]) => ({ path, kind: kindOf(path), text }));
  const manifest = {
    packageFormat: 2,
    packageId: `${BOOK}@${version}`,
    bookId: BOOK,
    contentVersion: version,
    schemaTarget: { libraryPack: 2, minDbVersion: 15 },
    rights: { licenseStatus: "licensed", distributable: true },
    counts: { questions, units: 1, parts },
    files: files.map((f) => {
      const bytes = new TextEncoder().encode(f.text);
      return { path: f.path, kind: f.kind, bytes: bytes.length, sha256: sha256Hex(f.text) };
    })
  };
  return { bookId: BOOK, packageId: manifest.packageId, contentVersion: version, questionCount: questions, unitCount: 1, manifest, files };
}

const publish = (
  pub: Publisher,
  pkg = bookPackage(30, 10),
  assets: { key: string; seed: string; bytes?: Uint8Array }[] = []
) => {
  const result = pub.offer({ id: "syn-parts", kind: "publisher_book", version: 1, bookParts: pkg, assets });
  pub.publish();
  return result;
};

const count = async (db: Awaited<ReturnType<typeof freshDb>>, sql: string) =>
  Number((await db.getFirstAsync<{ n: number }>(sql))?.n ?? 0);

// ---- content parts ------------------------------------------------------------------------------------------------------------
test("book content parts: install without an archive, consume parts one at a time, repeat is a no-op, remove purges", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps, disk } = setup(pub);
  const { manifest } = publish(pub);

  assert.equal(manifest.book?.files.length, 5);
  await syncCatalogue(db, deps);
  const result = await installOffer(db, "syn-parts", deps);

  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(await count(db, `SELECT COUNT(DISTINCT question_id) AS n FROM content_unit_questions WHERE book_id = '${BOOK}'`), 30);
  assert.equal(await count(db, `SELECT COUNT(*) AS n FROM book_installations WHERE book_id = '${BOOK}'`), 1);
  // One meaning for "question count" in every layer: manifest.book, manifest.counts, catalogue offer, installed Store row, storage usage.
  assert.equal(manifest.book?.questionCount, 30);
  assert.equal(manifest.counts.questions, 30);
  assert.equal((await getOffer(db, "syn-parts"))?.questionCount, 30);
  assert.equal((await getInstall(db, "syn-parts"))?.questionCount, 30);
  assert.equal((await storageUsage(db)).offers.find((o) => o.offerId === "syn-parts")?.questionCount, 30);
  // Staged part objects are released after import; only independently installed figures may remain on disk.
  assert.equal(disk.files.size, 0);
  assert.equal((await installOffer(db, "syn-parts", deps)).action, "noop");
  assert.equal((await removeOffer(db, "syn-parts", deps)).ok, true);
  assert.equal(await count(db, `SELECT COUNT(*) AS n FROM content_unit_questions WHERE book_id = '${BOOK}'`), 0);
});

test("a tampered content part is refused by its object hash and nothing is imported", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps } = setup(pub);
  const { manifest } = publish(pub);
  const victim = manifest.book!.files.find((file) => file.path === "questions/part-0002.json")!;

  pub.tamper.add(objectPath(victim.object));
  await syncCatalogue(db, deps);
  const result = await installOffer(db, "syn-parts", deps);

  assert.equal(result.ok, false);
  assert.equal(result.code, "hash_mismatch");
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE id LIKE 'syn-q%'"), 0);
});

test("a package manifest that lies about a file checksum is refused even when every object hash is right", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps } = setup(pub);
  const pkg = bookPackage(20, 10);
  (pkg.manifest.files[3] as { sha256: string }).sha256 = "0".repeat(64);

  publish(pub, pkg);
  await syncCatalogue(db, deps);
  const result = await installOffer(db, "syn-parts", deps);

  assert.equal(result.ok, false);
  assert.match(result.message ?? "", /Checksum mismatch|checksum/i);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE id LIKE 'syn-q%'"), 0);
});

test("a package whose question count disagrees with its content is refused", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps } = setup(pub);
  const pkg = bookPackage(20, 10);
  pkg.manifest.counts.questions = 21;

  publish(pub, pkg);
  await syncCatalogue(db, deps);
  assert.equal((await installOffer(db, "syn-parts", deps)).ok, false);
});

test("stress: a 4,000-question book in 40 parts installs completely from parts", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps } = setup(pub);

  publish(pub, bookPackage(4000, 100));
  await syncCatalogue(db, deps);
  const result = await installOffer(db, "syn-parts", deps);

  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(await count(db, `SELECT COUNT(DISTINCT question_id) AS n FROM content_unit_questions WHERE book_id = '${BOOK}'`), 4000);
});

// ---- large objects ------------------------------------------------------------------------------------------------------------
const big = (n: number) => new Uint8Array(randomBytes(n));

test("a large figure is range-downloaded, never whole-object-read, and verified by streaming hash", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps, disk } = setup(pub);
  const image = big(5 * MiB + 123);

  publish(pub, bookPackage(10, 10), [{ key: "assets/syn/big.webp", seed: "big", bytes: image }]);
  await syncCatalogue(db, deps);
  const result = await installOffer(db, "syn-parts", deps);

  assert.equal(result.ok, true, JSON.stringify(result));
  const slices = pub.fetched.filter((path) => path.includes("#"));
  assert.equal(slices.length, 6, "5 MiB + 123 B in 1 MiB slices");
  assert.equal(pub.fetched.some((path) => !path.includes("#") && /^v1\/objects\/.*\.webp$/.test(path)), false,
    "large figure must never use the buffered GET path");
  assert.equal(disk.bigReads, 0);
  assert.equal(disk.parts.size, 0);
  assert.equal([...disk.files.values()].some((file) => file.length === image.length), true);
});

test("an interrupted large download resumes from the surviving part file instead of restarting", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps, disk } = setup(pub);
  const image = big(4 * MiB + 500);

  publish(pub, bookPackage(10, 10), [{ key: "assets/syn/big.webp", seed: "big", bytes: image }]);
  await syncCatalogue(db, deps);
  pub.rangeFailAfter = 2; // two slices land; the third connection drops
  const first = await installOffer(db, "syn-parts", deps);

  assert.equal(first.ok, false);
  assert.equal(first.code, "network");
  assert.equal([...disk.parts.values()][0]?.length, 2 * MiB);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE id LIKE 'syn-q%'"), 0,
    "nothing is imported before every object is verified");

  const before = pub.fetched.filter((path) => path.includes("#")).length;
  // A fresh dependency graph simulates an app restart; only the persistent device storage survives.
  const resumedDeps = setup(pub, { storage: disk }).deps;
  const second = await installOffer(db, "syn-parts", resumedDeps);
  assert.equal(second.ok, true, JSON.stringify(second));
  const resumed = pub.fetched.filter((path) => path.includes("#")).slice(before)
    .map((path) => Number(path.split("#")[1]!.split("-")[0]));
  assert.equal(resumed[0], 2 * MiB, "second attempt starts at the surviving length");
  assert.equal(disk.parts.size, 0);
});

test("download progress counts the resumed bytes from the first report and never moves backwards", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps, disk } = setup(pub);

  publish(pub, bookPackage(10, 10), [{ key: "assets/syn/big.webp", seed: "big", bytes: big(4 * MiB + 500) }]);
  await syncCatalogue(db, deps);
  pub.rangeFailAfter = 2;
  assert.equal((await installOffer(db, "syn-parts", deps)).code, "network");
  assert.equal([...disk.parts.values()][0]?.length, 2 * MiB);

  const seen: { bytesDone: number; bytesTotal: number }[] = [];
  const resumedDeps = setup(pub, { storage: disk }).deps;
  resumedDeps.onProgress = (p) => { if (p.phase === "downloading") seen.push({ bytesDone: p.bytesDone ?? 0, bytesTotal: p.bytesTotal ?? 0 }); };
  assert.equal((await installOffer(db, "syn-parts", resumedDeps)).ok, true);

  assert.ok(seen.length >= 3);
  assert.ok(seen[0]!.bytesDone >= 2 * MiB, "the first report already includes the surviving part file");
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i]!.bytesDone >= seen[i - 1]!.bytesDone, `report ${i} did not go backwards`);
  const last = seen[seen.length - 1]!;
  assert.equal(last.bytesDone, last.bytesTotal, "the download-only counter ends exactly at its total");
  assert.ok(seen.every((s) => s.bytesDone <= s.bytesTotal));
});

test("a corrupt large download is discarded and retry restarts from zero", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps, disk } = setup(pub);
  const image = big(5 * MiB);

  publish(pub, bookPackage(10, 10), [{ key: "assets/syn/big.webp", seed: "big", bytes: image }]);
  const object = [...pub.files.keys()].find((path) => path.endsWith(".webp"))!;
  pub.tamper.add(object);
  await syncCatalogue(db, deps);
  const result = await installOffer(db, "syn-parts", deps);

  assert.equal(result.ok, false);
  assert.equal(result.code, "hash_mismatch");
  assert.equal(disk.parts.size, 0);
  assert.equal([...disk.files.values()].some((file) => file.length === image.length), false);

  pub.tamper.delete(object);
  assert.equal((await installOffer(db, "syn-parts", deps)).ok, true);
});

test("a server without range support is refused for large files rather than buffered", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps, disk } = setup(pub);

  publish(pub, bookPackage(10, 10), [{ key: "assets/syn/big.webp", seed: "big", bytes: big(5 * MiB) }]);
  pub.noRange = true;
  await syncCatalogue(db, deps);
  const result = await installOffer(db, "syn-parts", deps);

  assert.equal(result.ok, false);
  assert.equal(disk.bigReads, 0);
});

test("cancelling a large download stops it, keeps the resumable part, and changes no content", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const controller = new AbortController();
  const { deps, disk } = setup(pub, { signal: controller.signal });

  publish(pub, bookPackage(10, 10), [{ key: "assets/syn/big.webp", seed: "big", bytes: big(6 * MiB) }]);
  await syncCatalogue(db, deps);
  const original = deps.downloadToPart!;
  deps.downloadToPart = async (ref, context) => original(ref, {
    ...context,
    onBytes: (n) => {
      context.onBytes?.(n);
      if (n >= 2 * MiB) controller.abort();
    }
  });

  const result = await installOffer(db, "syn-parts", deps);
  assert.equal(result.ok, false);
  assert.equal(result.code, "cancelled");
  assert.ok(([...disk.parts.values()][0]?.length ?? 0) >= 2 * MiB);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE id LIKE 'syn-q%'"), 0);
});

test("storage preflight: insufficient free space fails before any object is transferred", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps } = setup(pub, { freeBytes: async () => 1 * MiB });

  publish(pub, bookPackage(10, 10), [{ key: "assets/syn/big.webp", seed: "big", bytes: big(5 * MiB) }]);
  await syncCatalogue(db, deps);
  pub.fetched.length = 0;
  const result = await installOffer(db, "syn-parts", deps);

  assert.equal(result.ok, false);
  assert.equal(result.code, "no_space");
  assert.equal(pub.fetched.some((path) => path.startsWith("v1/objects/")), false);
});

test("a build without streaming support refuses large objects instead of buffering them", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps } = setup(pub);
  delete (deps as { downloadToPart?: unknown }).downloadToPart;

  publish(pub, bookPackage(10, 10), [{ key: "assets/syn/big.webp", seed: "big", bytes: big(5 * MiB) }]);
  await syncCatalogue(db, deps);
  const result = await installOffer(db, "syn-parts", deps);

  assert.equal(result.ok, false);
  assert.equal(result.code, "unsupported");
});

// ---- limits / validator boundaries --------------------------------------------------------------------------------------------
test("limits are a single consistent set and the manifest validator enforces every boundary", () => {
  assert.ok(STREAM_THRESHOLD_BYTES < MAX_STRUCTURED_OBJECT_BYTES);
  assert.ok(MAX_STRUCTURED_OBJECT_BYTES < MAX_BOOK_STRUCTURED_BYTES);
  assert.ok(MAX_ARCHIVE_OBJECT_BYTES <= 64 * MiB);

  const pub = new Publisher();
  const { manifest } = publish(pub);
  const clone = (): StoreManifest => JSON.parse(JSON.stringify(manifest)) as StoreManifest;
  assert.equal(validateManifest(clone()).ok, true);

  const traversal = clone();
  traversal.book!.files[2]!.path = "../evil.json";
  assert.equal(validateManifest(traversal).ok, false);

  const duplicate = clone();
  duplicate.book!.files[3]!.path = duplicate.book!.files[2]!.path;
  assert.match(validateManifest(duplicate).errors.join("|"), /duplicate/);

  const noUnits = clone();
  noUnits.book!.files = noUnits.book!.files.filter((file) => file.path !== "units.json");
  assert.match(validateManifest(noUnits).errors.join("|"), /units\.json/);

  const oversizedPart = clone();
  oversizedPart.book!.files[2]!.object.bytes = MAX_STRUCTURED_OBJECT_BYTES + 1;
  assert.match(validateManifest(oversizedPart).errors.join("|"), /limited to/);

  const exactPart = clone();
  exactPart.book!.files[2]!.object.bytes = MAX_STRUCTURED_OBJECT_BYTES;
  assert.doesNotMatch(validateManifest(exactPart).errors.join("|"), /limited to/);

  const oversizedBook = clone();
  oversizedBook.book!.files = Array.from({ length: 17 }, (_, i) => ({
    path: i === 0 ? "book.json" : i === 1 ? "units.json" : `questions/part-${String(i - 1).padStart(4, "0")}.json`,
    kind: i === 0 ? "book" as const : i === 1 ? "units" as const : "questions" as const,
    object: { sha256: sha256Hex(`part-${i}`), bytes: MAX_STRUCTURED_OBJECT_BYTES, ext: "json" as const }
  }));
  assert.match(validateManifest(oversizedBook).errors.join("|"), /structured parts total/);

  const oversizedZip = clone();
  delete oversizedZip.book;
  oversizedZip.archive = {
    bookId: BOOK, packageId: "synthetic@1", contentVersion: 1,
    object: { sha256: sha256Hex("zip"), bytes: MAX_ARCHIVE_OBJECT_BYTES + 1, ext: "zip" }
  };
  assert.match(validateManifest(oversizedZip).errors.join("|"), /ZIP archive object is limited/);

  const conflictingPayloads = clone();
  conflictingPayloads.archive = {
    bookId: BOOK, packageId: "synthetic@1", contentVersion: 1,
    object: { sha256: sha256Hex("zip"), bytes: 10, ext: "zip" }
  };
  assert.match(validateManifest(conflictingPayloads).errors.join("|"), /exactly one of/);
});

test("a manifest whose counts.questions disagrees with the book payload is rejected (single question-count semantic)", () => {
  const pub = new Publisher();
  const { manifest } = publish(pub);
  const bad = { ...manifest, counts: { ...manifest.counts, questions: 0 } } as StoreManifest;
  const checked = validateManifest(bad);
  assert.equal(checked.ok, false);
  assert.match(checked.errors.join(" "), /counts\.questions/);
});

test("cancelling while later book parts are imported rolls the whole book back with the cancelled code, then resume completes", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps } = setup(pub);
  const { manifest } = publish(pub, bookPackage(30, 10));
  const second = manifest.book!.files.find((file) => file.path === "questions/part-0002.json")!.object;
  const ac = new AbortController();
  // Abort the moment part 2 has been handed to the importer; part 1 is already written inside the open transaction at that point.
  const storage = Object.assign(Object.create(deps.storage), {
    read: async (ref: Parameters<typeof deps.storage.read>[0]) => { const bytes = await deps.storage.read(ref); if (ref.sha256 === second.sha256) ac.abort(); return bytes; }
  });
  await syncCatalogue(db, deps);

  const cut = await installOffer(db, "syn-parts", { ...deps, storage, signal: ac.signal });
  assert.deepEqual([cut.ok, cut.code], [false, "cancelled"], JSON.stringify(cut));
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE id LIKE 'syn-q%'"), 0, "part 1 was rolled back with the rest");
  assert.equal(await count(db, `SELECT COUNT(*) AS n FROM content_books WHERE id = '${BOOK}'`), 0);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM book_installations"), 0);
  assert.equal(await count(db, `SELECT COUNT(*) AS n FROM content_units WHERE book_id = '${BOOK}'`), 0);
  const row = await getInstall(db, "syn-parts");
  assert.notEqual(row?.state, "installed", "a cancelled install is never reported as installed");
  assert.equal(row?.errorCode, "cancelled", "the typed cancelled code survives the transaction rollback");

  const resumed = await installOffer(db, "syn-parts", deps);
  assert.equal(resumed.ok, true, JSON.stringify(resumed));
  assert.equal(await count(db, `SELECT COUNT(DISTINCT question_id) AS n FROM content_unit_questions WHERE book_id = '${BOOK}'`), 30);
  assert.equal((await getInstall(db, "syn-parts"))?.state, "installed");
});

test("a corrupt part that appears after earlier parts were written fails as hash_mismatch and leaves no content", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps } = setup(pub);
  const { manifest } = publish(pub, bookPackage(30, 10));
  const third = manifest.book!.files.find((file) => file.path === "questions/part-0003.json")!.object;
  // The staged copy of part 3 rots on disk AND the server now serves corrupt bytes for it, after parts 1 and 2 are already inside the transaction.
  const storage = Object.assign(Object.create(deps.storage), {
    read: async (ref: Parameters<typeof deps.storage.read>[0]) => {
      const bytes = await deps.storage.read(ref);
      if (ref.sha256 !== third.sha256) return bytes;
      pub.tamper.add(objectPath(third));
      const bad = bytes.slice(); bad[0] ^= 0xff; return bad;
    }
  });
  await syncCatalogue(db, deps);
  const r = await installOffer(db, "syn-parts", { ...deps, storage });
  assert.deepEqual([r.ok, r.code], [false, "hash_mismatch"], JSON.stringify(r));
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE id LIKE 'syn-q%'"), 0);
  assert.equal(await count(db, "SELECT COUNT(*) AS n FROM book_installations"), 0);
});

// ---- AUD-03 / AUD-06 regression: staged visibility and atomic removal ---------------------------------------------------------------
const bookState = async (db: Awaited<ReturnType<typeof freshDb>>) =>
  (await db.getFirstAsync<{ s: string }>(`SELECT install_state AS s FROM content_books WHERE id = '${BOOK}'`))?.s ?? null;

test("a Store book stays hidden (catalogue_only) until the offer is finalised, then becomes installed in the same commit", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps } = setup(pub);
  publish(pub);
  await syncCatalogue(db, deps);
  // The importer has fully committed by "finishing"; capture the book state at that moment.
  const seen: { state: string | null; questions: number }[] = [];
  const probe: Promise<void>[] = [];
  const spy: typeof deps = {
    ...deps,
    onProgress: (p) => {
      if (p.phase === "finishing") probe.push(bookState(db).then(async (state) => { seen.push({ state, questions: await count(db, `SELECT COUNT(*) AS n FROM content_unit_questions WHERE book_id = '${BOOK}'`) }); }));
    }
  };
  const r = await installOffer(db, "syn-parts", spy);
  await Promise.all(probe);
  assert.equal(r.ok, true, JSON.stringify(r));
  const atFinishing = seen[0];
  assert.equal(atFinishing?.state, "catalogue_only", "imported content is not visible before finalisation");
  assert.equal(atFinishing?.questions, 30);
  assert.equal(await bookState(db), "installed");
});

test("an outer-manifest identity or count that disagrees with the package is refused before anything is written", async () => {
  for (const [label, patch] of [
    ["package id", { packageId: "syn-book@other" }],
    ["question count", { questionCount: 31 }]
  ] as const) {
    const db = await freshDb();
    const pub = new Publisher();
    const { deps } = setup(pub);
    pub.offer({ id: "syn-parts", kind: "publisher_book", version: 1, bookParts: { ...bookPackage(30, 10), ...patch }, assets: [] });
    pub.publish();
    await syncCatalogue(db, deps);
    const r = await installOffer(db, "syn-parts", deps);
    assert.equal(r.ok, false, `${label}: ${JSON.stringify(r)}`);
    assert.equal(await bookState(db), null, `${label}: no Library row is created`);
    assert.equal(await count(db, "SELECT COUNT(*) AS n FROM questions WHERE id LIKE 'syn-q%'"), 0, label);
    assert.notEqual((await getInstall(db, "syn-parts"))?.state, "installed", label);
  }
});

test("a staged book left by an interrupted install is never visible and a retry completes it", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps } = setup(pub);
  publish(pub);
  await syncCatalogue(db, deps);
  // Fail the finalising transaction (offer -> installed) after the book content was committed in its staged state.
  const flaky = Object.create(db) as typeof db;
  flaky.withTransactionAsync = (task) => db.withTransactionAsync(async (tx) => {
    const guarded = Object.create(tx) as typeof tx;
    guarded.runAsync = async (sql, params) => {
      if (/UPDATE store_installs/.test(sql) && Array.isArray(params) && params.includes("installed")) throw new Error("simulated crash in finalisation");
      return tx.runAsync(sql, params);
    };
    await task(guarded);
  });
  const cut = await installOffer(flaky, "syn-parts", deps);
  assert.equal(cut.ok, false);
  assert.equal(await bookState(db), "catalogue_only", "content stays hidden when finalisation never committed");
  assert.notEqual((await getInstall(db, "syn-parts"))?.state, "installed");
  const retry = await installOffer(db, "syn-parts", deps);
  assert.equal(retry.ok, true, JSON.stringify(retry));
  assert.equal(await bookState(db), "installed");
});

test("book removal commits the content purge and the offer's removed state atomically", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { deps } = setup(pub);
  publish(pub);
  await syncCatalogue(db, deps);
  assert.equal((await installOffer(db, "syn-parts", deps)).ok, true);

  const flaky = Object.create(db) as typeof db;
  flaky.withTransactionAsync = (task) => db.withTransactionAsync(async (tx) => {
    const guarded = Object.create(tx) as typeof tx;
    guarded.runAsync = async (sql, params) => {
      if (/UPDATE store_installs/.test(sql) && Array.isArray(params) && params.includes("removed")) throw new Error("simulated crash before the removed state commits");
      return tx.runAsync(sql, params);
    };
    await task(guarded);
  });
  const cut = await removeOffer(flaky, "syn-parts", deps);
  assert.equal(cut.ok, false);
  assert.equal(await bookState(db), "installed", "the purge rolled back with the failed state update");
  assert.equal(await count(db, `SELECT COUNT(DISTINCT question_id) AS n FROM content_unit_questions WHERE book_id = '${BOOK}'`), 30);
  assert.equal((await getInstall(db, "syn-parts"))?.state, "installed");

  assert.equal((await removeOffer(db, "syn-parts", deps)).ok, true);
  assert.equal(await bookState(db), "catalogue_only");
  assert.equal((await getInstall(db, "syn-parts"))?.state, "removed");
});
