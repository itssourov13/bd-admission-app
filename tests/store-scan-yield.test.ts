import assert from "node:assert/strict";
import { test } from "node:test";
import { freshDb } from "./helpers.ts";
import { createObjectStorage, SCAN_SLICE, type FileEntry, type FileOps } from "../src/services/store/objectStorage.ts";
import { measureDiskUsage, sweepOrphans } from "../src/services/store/housekeeping.ts";
import * as store from "../src/repositories/store.ts";
import { sha256Hex } from "../src/services/sha256.ts";

// RUNTIME-003: every FileOps call is a synchronous native call on the JS thread (Expo File/Directory). Walking the whole object tree in one
// uninterrupted run starves touch handling and navigation right after the Store opens (StorageCard measures on focus). These tests count
// native calls between event-loop yields, which is the host-measurable stand-in for "how long the JS thread is held".

class CountingFs implements FileOps {
  files = new Map<string, number>();
  calls = 0;
  /** Largest number of native calls issued without handing the thread back (a setTimeout yield). */
  maxRun = 0;
  private run = 0;
  onYield: (() => void) | null = null;
  hit(n = 1) { this.calls += n; this.run += n; if (this.run > this.maxRun) this.maxRun = this.run; }
  yielded() { this.run = 0; this.onYield?.(); }
  ensureDir() {}
  exists(rel: string) { this.hit(); return this.files.has(rel) || rel === "store/objects" || /^store\/objects\/[0-9a-f]{2}$/.test(rel); }
  size(rel: string) { this.hit(2); return this.files.get(rel) ?? null; } // fileAt().exists + .size
  write() {} move() {} read(): Uint8Array { return new Uint8Array(); }
  remove(rel: string) { this.hit(); this.files.delete(rel); }
  list(rel: string): FileEntry[] {
    this.hit();
    const out = new Map<string, FileEntry>();
    for (const k of this.files.keys()) if (k.startsWith(`${rel}/`)) { const [h, ...t] = k.slice(rel.length + 1).split("/"); out.set(h!, { name: h!, isDir: t.length > 0 }); }
    return [...out.values()];
  }
  uri(rel: string) { return rel; }
}

const objHex = (i: number) => sha256Hex(`scan-${i}`);
const relOfHex = (h: string) => `store/objects/${h.slice(0, 2)}/${h}.webp`;
function fill(fs: CountingFs, n: number) { for (let i = 0; i < n; i++) fs.files.set(relOfHex(objHex(i)), 4000); }

/** Runs `body` while counting every setTimeout(…, 0) yield the code under test performs. */
async function withYieldCounting<T>(fs: CountingFs, body: () => Promise<T>): Promise<{ result: T; yields: number }> {
  const real = globalThis.setTimeout;
  let yields = 0;
  (globalThis as { setTimeout: unknown }).setTimeout = ((fn: () => void, ms?: number, ...rest: unknown[]) => {
    if (!ms) { yields++; return real(() => { fs.yielded(); fn(); }, 0); }
    return real(fn, ms, ...rest);
  }) as typeof setTimeout;
  try { return { result: await body(), yields }; } finally { globalThis.setTimeout = real; }
}

// A slice is SCAN_SLICE walk steps; each step is at most one list + one size (3 native calls) plus a few shard-level calls.
const MAX_CALLS_PER_RUN = SCAN_SLICE * 3 + 8;

test("scan walks a large object tree in bounded synchronous runs and still returns every file", async () => {
  const fs = new CountingFs(); fill(fs, 700);
  const storage = createObjectStorage(fs);
  const { result, yields } = await withYieldCounting(fs, () => storage.scan());
  assert.equal(result.length, 700);
  assert.ok(result.every((f) => f.sha256 !== null && f.bytes === 4000));
  assert.ok(fs.maxRun <= MAX_CALLS_PER_RUN, `longest uninterrupted native run was ${fs.maxRun} calls (limit ${MAX_CALLS_PER_RUN}); it was ${fs.calls} before the fix`);
  assert.ok(yields >= 700 / SCAN_SLICE - 1, "the walk yielded to the event loop between slices");
});

test("measureDiskUsage (run by the Store screen on focus) stays correct and never holds the thread for the whole tree", async () => {
  const db = await freshDb();
  const fs = new CountingFs(); fill(fs, 700);
  fs.files.set(`${relOfHex(objHex(0))}.part`, 10); // a partial file counts as reclaimable
  const { result } = await withYieldCounting(fs, () => measureDiskUsage(db, createObjectStorage(fs)));
  assert.equal(result.objectFiles, 701);
  assert.equal(result.objectBytes, 700 * 4000 + 10);
  assert.equal(result.figureBytes, 0, "no asset rows: nothing is an installed figure");
  assert.equal(result.orphanBytes, 700 * 4000 + 10);
  assert.ok(fs.maxRun <= MAX_CALLS_PER_RUN, `longest uninterrupted native run was ${fs.maxRun} calls`);
});

test("sweepOrphans removes orphans in bounded runs", async () => {
  const db = await freshDb();
  const fs = new CountingFs(); fill(fs, 300);
  const { result } = await withYieldCounting(fs, () => sweepOrphans(db, createObjectStorage(fs)));
  assert.equal(result.removedFiles, 300);
  assert.equal(fs.files.size, 0);
  assert.ok(fs.maxRun <= MAX_CALLS_PER_RUN, `longest uninterrupted native run was ${fs.maxRun} calls`);
});

test("a Store job that starts while the sweep is walking aborts it without deleting anything", async () => {
  const db = await freshDb();
  const fs = new CountingFs(); fill(fs, 300);
  let busy = false;
  fs.onYield = () => { busy = true; }; // an install begins at the first yield (the user taps Download while the walk is running)
  const { result } = await withYieldCounting(fs, () => sweepOrphans(db, createObjectStorage(fs), { shouldStop: () => busy }));
  assert.equal(result.removedFiles, 0);
  assert.equal(fs.files.size, 300, "files an install may be staging are left alone");
});

test("a Store job that starts after the walk stops the removal part-way and leaves the rest untouched", async () => {
  const db = await freshDb();
  const fs = new CountingFs(); fill(fs, 300);
  let busy = false;
  const original = fs.remove.bind(fs);
  let removals = 0;
  fs.remove = (rel: string) => { original(rel); if (++removals === 40) busy = true; };
  const { result } = await withYieldCounting(fs, () => sweepOrphans(db, createObjectStorage(fs), { shouldStop: () => busy }));
  assert.ok(result.removedFiles >= 40 && result.removedFiles < 300, `stopped part-way (removed ${result.removedFiles})`);
  assert.equal(fs.files.size, 300 - result.removedFiles);
});

test("sweepOrphans keeps installed figures and staged objects even though the walk now yields", async () => {
  const db = await freshDb();
  const fs = new CountingFs(); fill(fs, 120);
  const keepAsset = objHex(3); const keepStaged = objHex(4);
  await store.recordAsset(db, { sha256: keepAsset, ext: "webp", bytes: 4000 }, 1);
  await store.setMeta(db, "stage:offer-x", JSON.stringify([{ sha256: keepStaged, ext: "webp", bytes: 4000 }]));
  const { result } = await withYieldCounting(fs, () => sweepOrphans(db, createObjectStorage(fs)));
  assert.ok(fs.files.has(relOfHex(keepAsset)), "installed figure kept");
  assert.ok(fs.files.has(relOfHex(keepStaged)), "staged object kept");
  assert.equal(result.removedFiles, 118);
});
