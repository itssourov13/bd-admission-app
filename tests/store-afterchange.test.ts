// Store post-operation housekeeping: scoped completeness check, shared-figure ownership, incremental index rebuild (assetIndexRefresher.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { freshDb } from "./helpers.ts";
import * as store from "../src/repositories/store.ts";
import { createObjectStorage, type FileOps } from "../src/services/store/objectStorage.ts";
import { checkAssets, inspectAssets } from "../src/services/store/installer.ts";
import { loadAssetIndex, sameAssetIndex } from "../src/services/store/housekeeping.ts";
import { createAssetIndexRefresher, createStoreChangeHandler } from "../src/services/store/assetIndexRefresher.ts";
import type { DynamicAssetEntry } from "../src/services/store/assetResolver.ts";
import type { SqlDb } from "../src/db/types.ts";

const sha = (seed: string) => createHash("sha256").update(seed).digest("hex");
const relOf = (s: string) => `store/objects/${s.slice(0, 2)}/${s}.png`;

/** In-memory file ops that count every synchronous primitive (on a device each one is a native call on the JS thread). */
function memoryDisk() {
  const files = new Map<string, number>();
  const calls = { size: 0, exists: 0, uri: 0 };
  const ops: FileOps = {
    ensureDir() {}, exists(rel) { calls.exists++; return files.has(rel); }, size(rel) { calls.size++; return files.get(rel) ?? null; },
    write() {}, move() {}, read: () => new Uint8Array(0), remove(rel) { files.delete(rel); }, list: () => [], uri: (rel) => { calls.uri++; return `file:///${rel}`; }
  };
  const storage = createObjectStorage(ops);
  const total = () => calls.size + calls.exists + calls.uri;
  const reset = () => { calls.size = 0; calls.exists = 0; calls.uri = 0; };
  return { files, storage, total, reset, calls };
}

/** Registers figure files (`seeds`) as stored + on disk, and an installed offer that links them under `<offer>/<seed>.png` keys. */
async function installFigures(db: SqlDb, disk: ReturnType<typeof memoryDisk>, offerId: string, seeds: string[], state: "installed" | "removed" = "installed") {
  for (const seed of seeds) {
    const bytes = 100 + seed.length;
    await store.recordAsset(db, { sha256: sha(seed), ext: "png", bytes }, 1);
    disk.files.set(relOf(sha(seed)), bytes);
  }
  await store.upsertInstall(db, offerId, { offerKind: "university_collection", origin: "store", state, assetsState: seeds.length ? "complete" : "none", version: 1, questionCount: 1 }, 1);
  await store.linkOfferAssets(db, offerId, seeds.map((s) => ({ key: `${offerId}/${s}.png`, sha256: sha(s) })));
}

test("offersSharingAssets returns the operated offers plus every offer that shares one of their figures, and no one else", async () => {
  const db = await freshDb(); const disk = memoryDisk();
  await installFigures(db, disk, "a", ["x", "shared"]);
  await installFigures(db, disk, "b", ["shared", "y"]);
  await installFigures(db, disk, "c", ["z"]);
  await installFigures(db, disk, "plain", []);
  assert.deepEqual((await store.offersSharingAssets(db, ["a"])).sort(), ["a", "b"]);
  assert.deepEqual((await store.offersSharingAssets(db, ["c"])).sort(), ["c"]);
  assert.deepEqual((await store.offersSharingAssets(db, ["plain"])).sort(), ["plain"], "an offer without figures touches nobody");
  assert.deepEqual((await store.offersSharingAssets(db, [])).sort(), []);
});

test("checkAssets with offerIds examines only those offers; unscoped it covers all", async () => {
  const db = await freshDb(); const disk = memoryDisk();
  await installFigures(db, disk, "a", ["a1"]);
  await installFigures(db, disk, "b", ["b1"]);
  disk.files.delete(relOf(sha("b1"))); // b lost a file, a is fine
  disk.reset();
  assert.deepEqual(await checkAssets(db, { storage: disk.storage }, { offerIds: ["a"] }), [], "b is outside the scope and is not touched");
  assert.equal((await store.getInstall(db, "b"))?.assetsState, "complete");
  assert.equal(disk.total(), 1, "one file check for a's single figure");
  assert.deepEqual(await checkAssets(db, { storage: disk.storage }), ["b"]);
  assert.equal((await store.getInstall(db, "b"))?.assetsState, "incomplete");
});

test("a shared figure is checked once per call, however many offers own it", async () => {
  const db = await freshDb(); const disk = memoryDisk();
  await installFigures(db, disk, "a", ["s"]); await installFigures(db, disk, "b", ["s"]); await installFigures(db, disk, "c", ["s"]);
  disk.reset();
  assert.deepEqual(await checkAssets(db, { storage: disk.storage }), []);
  assert.equal(disk.total(), 1, "three owners, one file check");
  // ...and a missing shared file is reported for every owner from that single check
  disk.files.delete(relOf(sha("s")));
  assert.deepEqual((await checkAssets(db, { storage: disk.storage })).sort(), ["a", "b", "c"]);
});

test("completing one offer restores an offer that shares its figure, because the scope includes sharing offers", async () => {
  const db = await freshDb(); const disk = memoryDisk(); const refresher = createAssetIndexRefresher({ storage: disk.storage, apply: () => undefined });
  await installFigures(db, disk, "a", ["own-a", "shared"]);
  await installFigures(db, disk, "b", ["shared", "own-b"]);
  disk.files.delete(relOf(sha("shared")));
  assert.deepEqual((await checkAssets(db, { storage: disk.storage })).sort(), ["a", "b"]);
  // the shared file is repaired while installing/repairing offer "a": only "a" was operated on
  disk.files.set(relOf(sha("shared")), 100 + "shared".length);
  const report = await refresher.afterOperation(db, "a");
  assert.deepEqual(report.checked.sort(), ["a", "b"]);
  assert.deepEqual(report.changed.sort(), ["a", "b"], "b is restored although the operation was on a");
  assert.equal((await store.getInstall(db, "b"))?.assetsState, "complete");
});

test("after an install only the NEW figures are stat'd (incremental index), and the resolver receives the complete index", async () => {
  const db = await freshDb(); const disk = memoryDisk();
  let applied: readonly DynamicAssetEntry[] = []; let applies = 0;
  const refresher = createAssetIndexRefresher({ storage: disk.storage, apply: (e) => { applied = e; applies++; } });
  const old = Array.from({ length: 200 }, (_, i) => `old${i}`);
  await installFigures(db, disk, "base", old);
  await refresher.rebuild(db, { full: true }); // startup: full pass
  assert.equal(applied.length, 200);
  await installFigures(db, disk, "added", ["n1", "n2", "n3"]);
  disk.reset();
  const report = await refresher.afterOperation(db, "added");
  assert.equal(report.full, false);
  assert.equal(report.applied, true);
  assert.equal(applied.length, 203);
  assert.equal(disk.calls.size, 3 /* has() of the new offer */ + 3 /* uriOf of the new figures */, "no stat for the 200 already verified figures, and base is outside the scope");
  assert.equal(applies, 2);
});

test("an operation that changes no figure does not replace the index (no needless re-render of every figure)", async () => {
  const db = await freshDb(); const disk = memoryDisk(); let applies = 0;
  const refresher = createAssetIndexRefresher({ storage: disk.storage, apply: () => { applies++; } });
  await installFigures(db, disk, "a", ["a1", "a2"]);
  await refresher.rebuild(db, { full: true });
  await installFigures(db, disk, "plain", []); // a question-only offer
  const report = await refresher.afterOperation(db, "plain");
  assert.deepEqual([report.applied, report.full], [false, false]);
  assert.equal(applies, 1, "only the initial build was published");
});

test("removing an offer drops only its own figures from the index, keeps shared ones, and stats nothing", async () => {
  const db = await freshDb(); const disk = memoryDisk(); let applied: readonly DynamicAssetEntry[] = [];
  const refresher = createAssetIndexRefresher({ storage: disk.storage, apply: (e) => { applied = e; } });
  await installFigures(db, disk, "a", ["only-a", "shared"]);
  await installFigures(db, disk, "b", ["shared", "only-b"]);
  await refresher.rebuild(db, { full: true });
  assert.equal(applied.length, 4);
  // what removeOffer does to the database: unlink the offer's figures and mark it removed
  await store.unlinkOfferAssets(db, "a");
  await store.upsertInstall(db, "a", { state: "removed", assetsState: "none" }, 2);
  disk.reset();
  const report = await refresher.afterOperation(db, "a");
  assert.equal(disk.total(), 0, "nothing to stat: the removed offer is skipped and every remaining entry was already verified");
  assert.equal(report.full, false);
  assert.deepEqual(applied.map((e) => e.key).sort(), ["b/only-b.png", "b/shared.png"], "the shared figure stays for b");
});

test("a completeness change forces a FULL rebuild with fresh file checks; an incremental rebuild never invents a figure", async () => {
  const db = await freshDb(); const disk = memoryDisk(); let applied: readonly DynamicAssetEntry[] = [];
  const refresher = createAssetIndexRefresher({ storage: disk.storage, apply: (e) => { applied = e; } });
  await installFigures(db, disk, "a", ["a1", "a2", "a3"]);
  await installFigures(db, disk, "b", ["b1"]);
  await refresher.rebuild(db, { full: true });
  disk.files.delete(relOf(sha("a2"))); // the OS cleared a figure of the operated offer behind the database
  disk.files.delete(relOf(sha("b1"))); // ...and one of an unrelated offer
  disk.reset();
  const report = await refresher.afterOperation(db, "a");
  assert.deepEqual(report.changed, ["a"]);
  assert.equal(report.full, true);
  const keys = applied.map((e) => e.key);
  assert.ok(!keys.includes("a/a2.png"), "the missing figure of the operated offer is out of the index");
  assert.ok(!keys.includes("b/b1.png"), "a full rebuild also catches the unrelated offer's missing file (fresh stat for every figure)");
  assert.deepEqual(keys.sort(), ["a/a1.png", "a/a3.png"]);
});

test("loadAssetIndex reuse skips stats for verified figures but still drops figures whose row is gone", async () => {
  const db = await freshDb(); const disk = memoryDisk();
  await installFigures(db, disk, "a", ["f1", "f2"]);
  const first = await loadAssetIndex(db, disk.storage);
  assert.equal(first.length, 2);
  disk.reset();
  assert.equal((await loadAssetIndex(db, disk.storage, { reuse: first })).length, 2);
  assert.equal(disk.total(), 0);
  await store.unlinkOfferAssets(db, "a", ["a/f1.png"]);
  assert.deepEqual((await loadAssetIndex(db, disk.storage, { reuse: first })).map((e) => e.key), ["a/f2.png"]);
});

test("sameAssetIndex compares keys and files, not object identity", () => {
  const e = (key: string, s: string): DynamicAssetEntry => ({ key, sha256: s, ext: "png", bytes: 1 });
  assert.equal(sameAssetIndex([e("a", "1")], [e("a", "1")]), true);
  assert.equal(sameAssetIndex([e("a", "1")], [e("a", "2")]), false);
  assert.equal(sameAssetIndex([e("a", "1")], [e("a", "1"), e("b", "2")]), false);
  assert.equal(sameAssetIndex(null, []), false);
});

// ---- regression: a missing file is an integrity finding on its own, not a status transition ----------------------------------

test("REGRESSION: a figure that disappears while the offer is ALREADY incomplete is dropped from the index (no stale file URI)", async () => {
  const db = await freshDb(); const disk = memoryDisk(); let applied: readonly DynamicAssetEntry[] = [];
  const refresher = createAssetIndexRefresher({ storage: disk.storage, apply: (e) => { applied = e; } });
  await installFigures(db, disk, "a", ["a1", "a2", "a3"]);
  await refresher.rebuild(db, { full: true });
  assert.equal(applied.length, 3);
  // 1. first loss: complete -> incomplete (a status transition, always handled)
  disk.files.delete(relOf(sha("a1")));
  await refresher.afterOperation(db, "a");
  assert.equal((await store.getInstall(db, "a"))?.assetsState, "incomplete");
  assert.deepEqual(applied.map((e) => e.key).sort(), ["a/a2.png", "a/a3.png"]);
  // 2. second loss while the offer stays incomplete: NO status transition, the old index still lists a2
  disk.files.delete(relOf(sha("a2")));
  const report = await refresher.afterOperation(db, "a");
  assert.equal((await store.getInstall(db, "a"))?.assetsState, "incomplete");
  assert.deepEqual(report.changed, [], "the status did not change, which is exactly why a status-only decision is wrong");
  assert.equal(report.full, true, "a missing file requires a fresh rebuild even without a status change");
  assert.deepEqual(applied.map((e) => e.key), ["a/a3.png"], "the resolver must not keep a URI for the vanished file");
});

test("REGRESSION: the same loss of a SHARED figure is dropped for every owner, including an already-incomplete one", async () => {
  const db = await freshDb(); const disk = memoryDisk(); let applied: readonly DynamicAssetEntry[] = [];
  const refresher = createAssetIndexRefresher({ storage: disk.storage, apply: (e) => { applied = e; } });
  await installFigures(db, disk, "a", ["own-a", "shared"]);
  await installFigures(db, disk, "b", ["own-b", "shared"]);
  await refresher.rebuild(db, { full: true });
  disk.files.delete(relOf(sha("own-a")));
  await refresher.afterOperation(db, "a");
  assert.equal((await store.getInstall(db, "a"))?.assetsState, "incomplete");
  disk.files.delete(relOf(sha("shared"))); // a is already incomplete; b was complete until now
  const report = await refresher.afterOperation(db, "a");
  assert.equal(report.full, true);
  assert.equal((await store.getInstall(db, "b"))?.assetsState, "incomplete", "shared ownership: b loses the figure too");
  assert.deepEqual(applied.map((e) => e.key), ["b/own-b.png"], "neither owner keeps a URI for the shared file that is gone");
});

test("an operation whose scope has no missing file stays incremental (the fix does not turn every operation into a full rebuild)", async () => {
  const db = await freshDb(); const disk = memoryDisk();
  const refresher = createAssetIndexRefresher({ storage: disk.storage, apply: () => undefined });
  await installFigures(db, disk, "a", ["a1", "a2"]);
  await installFigures(db, disk, "far", ["f1"]);
  await refresher.rebuild(db, { full: true });
  disk.files.delete(relOf(sha("a1")));
  await refresher.afterOperation(db, "a"); // a is now incomplete
  await installFigures(db, disk, "n", ["n1"]);
  disk.reset();
  const report = await refresher.afterOperation(db, "n"); // unrelated to a's missing file
  assert.equal(report.full, false);
  // n's one new figure costs has() + uriOf() = 2 stats; the already-missing a1 is not in the verified index, so the incremental rebuild
  // re-stats it once (negative results are not cached, which is what keeps a vanished file from ever being trusted again).
  assert.equal(disk.calls.size, 3, "2 stats for n's new figure + 1 re-check of the known-missing a1; nothing else (the 200-figure style full pass did not happen)");
});

test("inspectAssets reports vanished figure files separately from status changes", async () => {
  const db = await freshDb(); const disk = memoryDisk();
  await installFigures(db, disk, "a", ["a1", "a2"]);
  disk.files.delete(relOf(sha("a1")));
  const first = await inspectAssets(db, { storage: disk.storage });
  assert.deepEqual(first.changed, ["a"]);
  assert.deepEqual(first.missing, [sha("a1")]);
  const second = await inspectAssets(db, { storage: disk.storage });
  assert.deepEqual(second.changed, [], "no transition the second time...");
  assert.deepEqual(second.missing, [sha("a1")], "...but the missing file is still reported");
  assert.deepEqual(await checkAssets(db, { storage: disk.storage }), [], "checkAssets keeps its status-transition contract");
});

test("the change handler: an operation checks files and refreshes the index, a catalogue sync touches NO file at all (measured)", async () => {
  const db = await freshDb(); const disk = memoryDisk(); let afters = 0;
  const refresher = createAssetIndexRefresher({ storage: disk.storage, apply: () => undefined });
  const handle = createStoreChangeHandler(refresher, { after: () => { afters++; } });
  await installFigures(db, disk, "a", ["a1", "a2", "a3"]);
  await refresher.rebuild(db, { full: true });
  disk.reset();
  await handle(db, { kind: "catalogue" });
  assert.equal(disk.total(), 0, "a catalogue sync changes no file, so it must cost no file operation");
  assert.equal(afters, 1, "brand refresh / warm-up still run");
  await installFigures(db, disk, "b", ["b1"]);
  disk.reset();
  await handle(db, { kind: "operation", offerId: "b" });
  assert.ok(disk.total() > 0, "an operation does check the files of its scope");
  assert.equal(afters, 2);
});
