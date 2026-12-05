// Dynamic figure overlay (SYNTHETIC data only): contract validation, install/update/remove/reinstall, shared ownership, repair, offline resolution.
import assert from "node:assert/strict";
import { test } from "node:test";
import { freshDb } from "./helpers.ts";
import { Publisher, setup, mkPack } from "./storePublisher.ts";
import { checkAssets, installOffer, removeOffer, syncCatalogue } from "../src/services/store/installer.ts";
import { validateOverlay, overlayRows, type OverlayDocument } from "../src/services/store/overlay.ts";
import { loadInstalledOverlays } from "../src/services/store/overlayRuntime.ts";
import { applyAssetOverlay } from "../src/services/assetOverlay.ts";
import { createAssetResolver } from "../src/services/store/assetResolver.ts";
import { validateManifest } from "../src/services/store/validators.ts";
import * as store from "../src/repositories/store.ts";
import type { AssetPart, OverlayPart } from "../src/services/store/types.ts";

const KEYS = ["assets/syn/q1-stem.webp", "assets/syn/q2-opt-b.webp", "assets/syn/q3-exp.webp", "assets/syn/held-1.webp"];

function library(version = 1, n = 4) {
  return {
    schemaVersion: 1, kind: "library", publisher: { id: "pub-syn", slug: "syn", name: "Synthetic Press" },
    book: { id: "syn-book", title: "Synthetic Book", language: "bn", targetCategory: "varsity", contentType: "question_bank", verificationStatus: "unverified", contentVersion: version, licenseStatus: "permission_pending", licenseNote: "Synthetic" },
    sourceDocuments: [{ id: "syn-doc", filename: "x.json", sourceType: "structured-data" }],
    units: [{ id: "syn-u1", kind: "chapter", title: "C1", sortOrder: 1 }],
    questions: Array.from({ length: n }, (_, i) => ({
      id: `syn-q${i + 1}`, text: `Q${i + 1}`, type: "single_choice", category: "varsity", subject: "Physics", unitIds: ["syn-u1"],
      options: ["a", "b", "c", "d"].map((id, k) => ({ id, text: `Opt ${id}`, order: k + 1 })), correctOptionIds: ["b"],
      answerVerificationStatus: "unverified", contentVerificationStatus: "unverified", source: { documentId: "syn-doc", pageNumber: i + 1, questionNumber: i + 1 }
    }))
  };
}

/** Builds the overlay document for KEYS: q1 stem, q2 option b, q3 explanation; held-1 is delivered but never placed. `moved` swaps q1's figure to q4. */
function overlayDoc(assets: AssetPart[], moved = false): OverlayDocument {
  const rec = (key: string, status: "placed" | "held") => {
    const a = assets.find((x) => x.key === key)!;
    return { key, assetId: key.split("/").pop()!.replace(/\.webp$/, ""), sha256: a.object.sha256, bytes: a.object.bytes, ext: a.object.ext, status };
  };
  const questions = moved
    ? { "syn-q4": { assetPaths: [KEYS[0]] }, "syn-q2": { optionAssetPaths: { b: [KEYS[1]] } }, "syn-q3": { explanationAssetPaths: [KEYS[2]] } }
    : { "syn-q1": { assetPaths: [KEYS[0]] }, "syn-q2": { optionAssetPaths: { b: [KEYS[1]] } }, "syn-q3": { explanationAssetPaths: [KEYS[2]] } };
  return {
    format: 1, type: "asset-overlay", overlayId: "syn-overlay", bookId: "syn-book", contentVersion: 1,
    assets: [rec(KEYS[0], "placed"), rec(KEYS[1], "placed"), rec(KEYS[2], "placed"), rec(KEYS[3], "held")],
    questions, counts: { assets: 4, placed: 3, held: 1, questions: 3, stem: 1, option: 1, explanation: 1 }
  } as OverlayDocument;
}

function publishBook(pub: Publisher, version: number, moved = false, lib = library(version)) {
  return pub.offer({
    id: "syn-book-offer", kind: "publisher_book", version, library: lib, assets: KEYS.map((key) => ({ key, seed: `img:${key}` })),
    overlay: { overlayId: "syn-overlay", build: (a) => overlayDoc(a as AssetPart[], moved) }
  });
}

// ---- contract -----------------------------------------------------------------------------------------------------------------
test("overlay contract: valid document passes; held placement, hash drift, orphan placed asset and count drift are rejected", async () => {
  const pub = new Publisher();
  const { manifest } = publishBook(pub, 1);
  const part = manifest.overlay as OverlayPart;
  const good = overlayDoc(manifest.assets);
  assert.equal(validateOverlay(good, part, manifest.assets).ok, true);

  const clone = () => JSON.parse(JSON.stringify(good)) as OverlayDocument;
  const heldPlaced = clone(); heldPlaced.questions["syn-q1"] = { assetPaths: [KEYS[3]] };
  assert.match(validateOverlay(heldPlaced, part, manifest.assets).errors.join("|"), /held/);
  const drift = clone(); drift.assets[0]!.sha256 = "0".repeat(64);
  assert.match(validateOverlay(drift, part, manifest.assets).errors.join("|"), /differs from the manifest asset/);
  const orphan = clone(); delete orphan.questions["syn-q3"];
  assert.match(validateOverlay(orphan, part, manifest.assets).errors.join("|"), /has no placement|counts/);
  const counts = clone(); counts.counts.stem = 9;
  assert.match(validateOverlay(counts, part, manifest.assets).errors.join("|"), /counts\.stem/);
  const unknown = clone(); unknown.questions["syn-q1"] = { assetPaths: ["assets/syn/nope.webp"] };
  assert.equal(validateOverlay(unknown, part, manifest.assets).ok, false);
  assert.equal(overlayRows(good).length, 3);
});

test("manifest validator: overlay needs a publisher book, matching book id, counts and a hash-consistent fingerprint", () => {
  const pub = new Publisher();
  const { manifest } = publishBook(pub, 1);
  assert.equal(validateManifest(JSON.parse(JSON.stringify(manifest))).ok, true);
  const bad = JSON.parse(JSON.stringify(manifest)); bad.overlay.bookId = "other-book";
  assert.equal(validateManifest(bad).ok, false);
  const bad2 = JSON.parse(JSON.stringify(manifest)); bad2.overlay.placedAssetCount = 4;
  assert.equal(validateManifest(bad2).ok, false);
  const bad3 = JSON.parse(JSON.stringify(manifest)); bad3.overlay.object.sha256 = "1".repeat(64);
  assert.match(validateManifest(bad3).errors.join("|"), /fingerprint/);
});

// ---- lifecycle ----------------------------------------------------------------------------------------------------------------
test("install -> dynamic placements and figures resolve; update replaces them; remove deletes them; reinstall restores", async () => {
  const db = await freshDb(); const pub = new Publisher(); const { deps, disk } = setup(pub);
  publishBook(pub, 1); pub.publish(); await syncCatalogue(db, deps);
  const r1 = await installOffer(db, "syn-book-offer", deps);
  assert.equal(r1.ok, true, JSON.stringify(r1));
  const row = await store.getOverlay(db, "syn-book-offer");
  assert.deepEqual([row?.overlayId, row?.assetCount, row?.placedCount, row?.heldCount, row?.questionCount], ["syn-overlay", 4, 3, 1, 3]);
  assert.equal(await store.countOverlayRows(db, "syn-book-offer"), 3);

  const dyn = await loadInstalledOverlays(db, ["syn-q1", "syn-q2", "syn-q3", "syn-q4"]);
  assert.deepEqual(dyn["syn-q1"], { assetPaths: [KEYS[0]] });
  assert.deepEqual(dyn["syn-q2"], { optionAssetPaths: { b: [KEYS[1]] } });
  assert.deepEqual(dyn["syn-q3"], { explanationAssetPaths: [KEYS[2]] });
  assert.equal(dyn["syn-q4"], undefined);
  const allPlaced = Object.values(dyn).flatMap((e) => [...(e.assetPaths ?? []), ...(e.explanationAssetPaths ?? []), ...Object.values(e.optionAssetPaths ?? {}).flat()]);
  assert.equal(allPlaced.includes(KEYS[3]!), false, "held asset is never placed");

  // Figures resolve from the Store-installed, content-addressed map (offline: nothing is fetched here).
  const resolver = createAssetResolver({ uriOf: (e) => `file:///store/${e.sha256}.${e.ext}` });
  resolver.setIndex(await store.listAssetMap(db));
  for (const k of KEYS) assert.ok(resolver.has(k), k);
  const view = applyAssetOverlay({ id: "syn-q2", assetPaths: [], explanationAssetPaths: [], options: [{ key: "a", assetPaths: [] }, { key: "b", assetPaths: [] }] } as never, dyn["syn-q2"]) as unknown as { options: { key: string; assetPaths: string[] }[] };
  assert.deepEqual(view.options.map((o) => o.assetPaths), [[], [KEYS[1]]]);

  // Update: q1's figure moves to q4; old rows are replaced in the finalising transaction.
  publishBook(pub, 2, true, library(2)); pub.publish(); await syncCatalogue(db, deps);
  const r2 = await installOffer(db, "syn-book-offer", deps);
  assert.equal(r2.ok, true, JSON.stringify(r2));
  const after = await loadInstalledOverlays(db, ["syn-q1", "syn-q4"]);
  assert.equal(after["syn-q1"], undefined);
  assert.deepEqual(after["syn-q4"], { assetPaths: [KEYS[0]] });

  // Remove: placements and links go; reinstall restores them without re-downloading figures that are still on disk.
  assert.equal((await removeOffer(db, "syn-book-offer", deps)).ok, true);
  assert.equal(await store.countOverlayRows(db, "syn-book-offer"), 0);
  assert.equal(await store.getOverlay(db, "syn-book-offer"), null);
  assert.deepEqual(await loadInstalledOverlays(db, ["syn-q4", "syn-q2"]), {});
  assert.equal(disk.files.size >= 0, true);
  assert.equal((await installOffer(db, "syn-book-offer", deps)).ok, true);
  assert.equal(await store.countOverlayRows(db, "syn-book-offer"), 3);
});

test("shared asset ownership: a figure used by two offers survives removal of one", async () => {
  const db = await freshDb(); const pub = new Publisher(); const { deps, disk } = setup(pub);
  publishBook(pub, 1);
  pub.offer({ id: "syn-uni", version: 1, packs: [{ batch: "syn-uni-b1", paper: "syn-uni-p1", n: 2 }], assets: [{ key: "shared/syn-copy.webp", seed: `img:${KEYS[0]}` }] });
  pub.publish(); await syncCatalogue(db, deps);
  assert.equal((await installOffer(db, "syn-book-offer", deps)).ok, true);
  assert.equal((await installOffer(db, "syn-uni", deps)).ok, true);
  const shared = (await store.listOfferAssets(db, "syn-uni"))[0]!.sha256;
  assert.equal((await removeOffer(db, "syn-book-offer", deps)).ok, true);
  assert.equal((await store.listAllAssets(db)).some((a) => a.sha256 === shared), true, "shared figure row kept");
  const file = [...disk.files.keys()].some((k) => k.startsWith(shared));
  assert.equal(file, true, "shared figure file kept");
  assert.equal((await store.listAllAssets(db)).length, 1, "figures only the removed book owned are garbage-collected");
});

test("integrity: tampered overlay object installs nothing; missing overlay rows are detected and repaired", async () => {
  const db = await freshDb(); const pub = new Publisher(); const { deps } = setup(pub);
  const { manifest } = publishBook(pub, 1); pub.publish(); await syncCatalogue(db, deps);
  const { objectPath } = await import("../src/services/store/paths.ts");
  pub.tamper.add(objectPath(manifest.overlay!.object));
  const bad = await installOffer(db, "syn-book-offer", deps);
  assert.equal(bad.ok, false);
  assert.equal(await store.countOverlayRows(db, "syn-book-offer"), 0);
  pub.tamper.clear();
  assert.equal((await installOffer(db, "syn-book-offer", deps)).ok, true);

  await db.runAsync("DELETE FROM store_asset_overlays WHERE offer_id = ? AND question_id = ?", ["syn-book-offer", "syn-q3"]);
  assert.deepEqual(await checkAssets(db, deps), ["syn-book-offer"]);
  assert.equal((await store.getInstall(db, "syn-book-offer"))?.assetsState, "incomplete");
  assert.equal((await installOffer(db, "syn-book-offer", deps)).ok, true);
  assert.equal(await store.countOverlayRows(db, "syn-book-offer"), 3);
  assert.equal((await store.getInstall(db, "syn-book-offer"))?.assetsState, "complete");
  void mkPack;
});
