import assert from "node:assert/strict";
import { test } from "node:test";
import { openMemoryDb, syntheticPack } from "./helpers.ts";
import { LATEST_VERSION, MIGRATIONS, migrate } from "../src/db/schema.ts";
import { importQuestionPack } from "../src/services/importer.ts";
import { validateCatalogue, validateManifest } from "../src/services/store/validators.ts";
import { verifyEnvelope, signPayload, generateKeyPair, unsignedEnvelope } from "../src/services/store/signature.ts";
import { base64Decode, base64Encode } from "../src/services/store/encoding.ts";
import { compareVersions, isSafeAssetKey, manifestPath, objectPath } from "../src/services/store/paths.ts";
import * as store from "../src/repositories/store.ts";
import { hex, makeCatalogue, makeManifest, makeOffer, ref, signedCatalogue } from "./storeFixtures.ts";

const V18 = MIGRATIONS.filter((m) => m.version <= 18);

test("base64 round-trips and rejects malformed input", () => {
  for (const len of [0, 1, 2, 3, 4, 31, 64]) {
    const bytes = Uint8Array.from({ length: len }, (_, i) => (i * 37 + 11) & 255);
    if (len === 0) { assert.equal(base64Decode(""), null); continue; }
    assert.deepEqual(Array.from(base64Decode(base64Encode(bytes))!), Array.from(bytes));
    assert.equal(base64Encode(bytes), Buffer.from(bytes).toString("base64"));
  }
  assert.equal(base64Decode("abc"), null);
  assert.equal(base64Decode("ab!d"), null);
});

test("paths are derived from hashes and asset keys reject traversal", () => {
  const r = ref("x", "webp");
  assert.equal(objectPath(r), `v1/objects/${r.sha256.slice(0, 2)}/${r.sha256}.webp`);
  assert.equal(manifestPath("ju", 3), "v1/manifests/ju@3.json");
  for (const bad of ["../x.webp", "/abs.webp", "a//b.webp", "a/../b.webp", "a b.webp", "", "a/.", ".hidden", "a\\b.webp", "x".repeat(300)]) assert.equal(isSafeAssetKey(bad), false, bad);
  for (const good of ["aspect-master-qb-2026/fig-001.webp", "ju/q_1.2.png"]) assert.equal(isSafeAssetKey(good), true, good);
  assert.equal(compareVersions("0.1.15", "0.2.0"), -1);
  assert.equal(compareVersions("1.0", "1.0.0"), 0);
});

test("catalogue validator accepts a good catalogue and rejects malformed offers", () => {
  const ok = validateCatalogue(makeCatalogue([makeOffer(), makeOffer({ offerId: "soon", status: "coming_soon", category: "medical", version: undefined, manifest: undefined })]));
  assert.equal(ok.ok, true, ok.errors.join("; "));
  const cases: [string, unknown][] = [
    ["not an object", 5],
    ["bad format", { ...makeCatalogue(), format: 2 }],
    ["duplicate offer", makeCatalogue([makeOffer(), makeOffer()])],
    ["bad offerId", makeCatalogue([makeOffer({ offerId: "Bad Id!" })])],
    ["available without manifest", makeCatalogue([makeOffer({ manifest: undefined })])],
    ["bad manifest hash", makeCatalogue([makeOffer({ manifest: { sha256: "zz", bytes: 5 } })])],
    ["non-public access", makeCatalogue([makeOffer({ access: "paid" as never })])],
    ["missing bn title", makeCatalogue([makeOffer({ title: { en: "x", bn: "" } })])],
    ["negative count", makeCatalogue([makeOffer({ questionCount: -1 })])],
    ["unknown kind", makeCatalogue([makeOffer({ offerKind: "zip" as never })])]
  ];
  for (const [name, input] of cases) assert.equal(validateCatalogue(input).ok, false, name);
});

test("manifest validator checks structure, safety, counts and fingerprint", () => {
  assert.equal(validateManifest(makeManifest(), { offerId: "demo-uni", version: 1 }).ok, true);
  assert.equal(validateManifest(makeManifest(), { offerId: "other" }).ok, false);
  const m = makeManifest();
  const bad: [string, unknown][] = [
    ["traversal key", makeManifest({ assets: [{ key: "../evil.webp", object: ref("e", "webp") }] })],
    ["duplicate key", makeManifest({ assets: [{ key: "a/b.webp", object: ref("1", "webp") }, { key: "a/b.webp", object: ref("2", "webp") }] })],
    ["duplicate batch", makeManifest({ packs: [m.packs[0]!, m.packs[0]!] })],
    ["pack not json", makeManifest({ packs: [{ ...m.packs[0]!, object: ref("p", "zip") }] })],
    ["asset not image", makeManifest({ assets: [{ key: "a/b.webp", object: ref("p", "json") }] })],
    ["bad object hash", { ...m, packs: [{ ...m.packs[0]!, object: { sha256: "ABC", bytes: 1, ext: "json" } }] }],
    ["wrong counts", { ...m, counts: { ...m.counts, questions: 99 } }],
    ["tampered fingerprint", { ...m, fingerprint: hex("nope") }],
    ["university without packs", makeManifest({ packs: [], counts: { packs: 0, questions: 0, papers: 0, assets: 0, assetBytes: 0, totalBytes: 0 }, assets: [] })],
    ["paper in two packs", makeManifest({ packs: [{ ...m.packs[0]!, batchId: "b1" }, { ...m.packs[0]!, batchId: "b2", signature: "s2", object: ref("p2") }] })]
  ];
  for (const [name, input] of bad) assert.equal(validateManifest(input).ok, false, name);
  const book = makeManifest({ offerKind: "publisher_book", packs: [], assets: [], archive: { bookId: "b", packageId: "p", contentVersion: 2, object: ref("zip", "zip", 900) } });
  assert.equal(validateManifest(book).ok, true, validateManifest(book).errors.join("; "));
});

test("signature: valid, tampered, wrong key, unsigned, rollback and dev mode", () => {
  const { envelope, trusted, payload } = signedCatalogue(makeCatalogue([makeOffer()], 5));
  const good = verifyEnvelope(JSON.stringify(envelope), { trustedKeys: trusted });
  assert.equal(good.ok, true);
  assert.equal(good.verified, true);
  assert.equal(good.catalogue?.catalogueVersion, 5);

  const tampered = { ...envelope, payload: payload.replace("Demo University", "Evil University") };
  assert.equal(verifyEnvelope(tampered, { trustedKeys: trusted }).failure, "bad_signature");

  const other = generateKeyPair();
  assert.equal(verifyEnvelope(envelope, { trustedKeys: [{ keyId: "test-key", publicKey: other.publicKey }] }).failure, "bad_signature");
  assert.equal(verifyEnvelope(envelope, { trustedKeys: [{ keyId: "other-id", publicKey: other.publicKey }] }).failure, "unknown_key");
  assert.equal(verifyEnvelope(unsignedEnvelope(payload), { trustedKeys: trusted }).failure, "unsigned");
  assert.equal(verifyEnvelope(envelope, { trustedKeys: trusted, minCatalogueVersion: 6 }).failure, "rollback");
  assert.equal(verifyEnvelope(envelope, { trustedKeys: trusted, minCatalogueVersion: 5 }).ok, true);

  // No key configured: refused unless the dev flag is on; then accepted but flagged unverified.
  assert.equal(verifyEnvelope(unsignedEnvelope(payload), { trustedKeys: [] }).failure, "unsigned");
  const dev = verifyEnvelope(unsignedEnvelope(payload), { trustedKeys: [], allowUnsignedWithoutKeys: true });
  assert.equal(dev.ok, true);
  assert.equal(dev.verified, false);
  assert.equal(verifyEnvelope("{not json", { trustedKeys: trusted }).failure, "malformed");
  assert.equal(verifyEnvelope({ format: 1, type: "store-envelope" }, { trustedKeys: trusted }).failure, "malformed");

  // A correctly signed but schema-invalid catalogue is still refused.
  const kp = generateKeyPair();
  const badEnv = signPayload(JSON.stringify({ ...makeCatalogue(), offers: [{ nope: true }] }), "k", kp.secretKey);
  assert.equal(verifyEnvelope(badEnv, { trustedKeys: [{ keyId: "k", publicKey: kp.publicKey }] }).failure, "invalid_catalogue");
});

test("v18 -> v19 adds the Store tables and keeps existing data byte-identical", async () => {
  assert.ok(LATEST_VERSION >= 19);
  assert.equal(MIGRATIONS.find((m) => m.version === 19)?.name, "content_store");
  const db = openMemoryDb();
  assert.equal(await migrate(db, V18), 18);
  await importQuestionPack(db, syntheticPack());
  await db.runAsync("INSERT INTO bookmarks (question_id, created_at) VALUES ('q-syn-1', 7)");
  const snap = async () => JSON.stringify([
    await db.getAllAsync("SELECT id, batch_id, text, content_hash FROM questions ORDER BY id"),
    await db.getAllAsync("SELECT * FROM exam_papers ORDER BY id"),
    await db.getAllAsync("SELECT * FROM bookmarks")
  ]);
  const before = await snap();
  assert.equal(await migrate(db), LATEST_VERSION);
  assert.equal(await snap(), before);
  for (const t of ["store_offers", "store_installs", "store_install_batches", "store_hidden", "store_assets", "store_install_assets", "store_events", "store_meta"]) {
    assert.ok(await db.getFirstAsync("SELECT name FROM sqlite_master WHERE type='table' AND name = ?", [t]), `${t} exists`);
  }
  assert.equal((await db.getAllAsync("PRAGMA foreign_key_list(store_installs)")).length, 0, "Store tables hold no foreign keys to content or learner data");
  assert.equal(await migrate(db), LATEST_VERSION, "idempotent");
});

test("importer afterImport hook runs inside the transaction and rolls the pack back when it throws", async () => {
  const db = openMemoryDb();
  await migrate(db);
  let sawRows = 0;
  const res = await importQuestionPack(db, syntheticPack(), 1000, undefined, undefined, {
    afterImport: async (tx) => { sawRows = Number((await tx.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM questions"))?.n ?? 0); throw new Error("boom"); }
  });
  assert.equal(sawRows, 3, "the hook sees the freshly written rows");
  assert.equal(res.ok, false);
  assert.match(res.errors.join(), /boom/);
  assert.equal(Number((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM questions"))?.n), 0, "nothing persisted");
  assert.equal(Number((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM exam_papers"))?.n), 0);

  const ok = await importQuestionPack(db, syntheticPack(), 2000, undefined, undefined, { afterImport: async (tx, pack) => { await store.hidePapers(tx, "demo", pack.papers.map((p) => p.id), 2000); } });
  assert.equal(ok.ok, true);
  const paper = await db.getFirstAsync<{ retired_at: number | null }>("SELECT retired_at FROM exam_papers WHERE id = 'paper-syn-2025'");
  assert.equal(paper?.retired_at, 2000, "hidden in the same transaction as the import");
});

test("hide/reveal only touches papers the Store hid and respects other offers", async () => {
  const db = openMemoryDb();
  await migrate(db);
  await importQuestionPack(db, syntheticPack());
  await db.runAsync("INSERT INTO exam_papers (id, institution_id, category, year, retired_at) VALUES ('paper-old', 'inst-syn', 'varsity', 2001, 50)");
  assert.equal(await store.hidePapers(db, "offer-a", ["paper-syn-2025", "paper-old"], 100), 1, "already-retired papers are not claimed");
  assert.equal(await store.hidePapers(db, "offer-b", ["paper-syn-2025"], 101), 0, "already hidden by offer-a");
  await store.revealPapers(db, "offer-a");
  assert.equal((await db.getFirstAsync<{ retired_at: number | null }>("SELECT retired_at FROM exam_papers WHERE id = 'paper-old'"))?.retired_at, 50, "foreign retirement untouched");
  assert.equal((await db.getFirstAsync<{ retired_at: number | null }>("SELECT retired_at FROM exam_papers WHERE id = 'paper-syn-2025'"))?.retired_at, null);
  assert.deepEqual(await store.hiddenPaperIds(db, "offer-a"), []);
});

test("repository: catalogue cache, install lifecycle rows, batches, assets and events", async () => {
  const db = openMemoryDb();
  await migrate(db);
  await store.replaceCatalogue(db, makeCatalogue([makeOffer(), makeOffer({ offerId: "b-two", sortOrder: 5 })], 7), true, 1);
  assert.deepEqual((await store.listOffers(db)).map((o) => o.offerId), ["b-two", "demo-uni"]);
  assert.equal(await store.getMeta(db, "catalogue_version"), "7");
  await store.replaceCatalogue(db, makeCatalogue([makeOffer()], 8), false, 2);
  assert.equal((await store.listOffers(db)).length, 1, "replaced, not merged");
  assert.equal(await store.getMeta(db, "catalogue_verified"), "0");

  await assert.rejects(store.upsertInstall(db, "demo-uni", { state: "installing" }, 1), /without offerKind/);
  await store.upsertInstall(db, "demo-uni", { offerKind: "university_collection", state: "installing", origin: "store", targetVersion: 1 }, 10);
  await store.upsertInstall(db, "demo-uni", { state: "installed", version: 1, fingerprint: "f", questionCount: 3, assetsState: "complete", targetVersion: null }, 11);
  const inst = await store.getInstall(db, "demo-uni");
  assert.equal(inst?.state, "installed");
  assert.equal(inst?.targetVersion, null);
  assert.equal(inst?.origin, "store");

  await store.upsertInstallBatch(db, "demo-uni", { batchId: "batch-a", packSignature: "s1", paperIds: ["p1", "p2"], questionCount: 3 });
  await store.upsertInstallBatch(db, "demo-uni", { batchId: "batch-a", packSignature: "s2", paperIds: ["p1"], questionCount: 3 });
  assert.deepEqual(await store.listInstallBatches(db, "demo-uni"), [{ batchId: "batch-a", packSignature: "s2", paperIds: ["p1"], questionCount: 3 }]);

  await store.recordAsset(db, { sha256: hex("a1"), ext: "webp", bytes: 5 }, 1);
  await store.recordAsset(db, { sha256: hex("a2"), ext: "png", bytes: 6 }, 1);
  await store.linkOfferAssets(db, "demo-uni", [{ key: "d/a1.webp", sha256: hex("a1") }]);
  assert.deepEqual((await store.listAssetMap(db)).map((a) => a.key), ["d/a1.webp"]);
  assert.deepEqual((await store.listUnreferencedAssets(db)).map((a) => a.sha256), [hex("a2")]);
  await store.upsertInstall(db, "demo-uni", { state: "removed" }, 12);
  assert.deepEqual(await store.listAssetMap(db), [], "removed offers do not resolve assets");

  await store.addEvent(db, { offerId: "demo-uni", action: "install", ok: true, toVersion: 1 }, 20);
  assert.equal((await store.listEvents(db, 5))[0]?.action, "install");
});
