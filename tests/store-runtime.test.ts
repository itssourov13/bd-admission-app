import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDbAt, freshDb } from "./helpers.ts";
import { migrate } from "../src/db/schema.ts";
import { Publisher, setup, enc } from "./storePublisher.ts";
import { parseStoreConfig } from "../src/services/store/config.ts";
import { createObjectStorage, type FileEntry, type FileOps } from "../src/services/store/objectStorage.ts";
import { createAssetResolver } from "../src/services/store/assetResolver.ts";
import { auditObjects, loadAssetIndex, measureDiskUsage, sweepOrphans } from "../src/services/store/housekeeping.ts";
import { createFetchBytes } from "../src/services/store/httpClient.ts";
import { createStoreJobs } from "../src/services/store/jobs.ts";
import { checkAssets, installOffer, removeOffer, syncCatalogue, type StoreDeps } from "../src/services/store/installer.ts";
import { objectPath } from "../src/services/store/paths.ts";
import { sha256Bytes } from "../src/services/sha256.ts";
import * as store from "../src/repositories/store.ts";
import type { ObjectRef } from "../src/services/store/types.ts";

// ---- in-memory file system behind the same FileOps contract the Expo binding implements -------------------------------------
class MemFs implements FileOps {
  files = new Map<string, Uint8Array>();
  dirs = new Set<string>();
  /** When set, writes are truncated to this many bytes (simulates a full disk). */
  truncateTo: number | null = null;
  ensureDir(rel: string) { this.dirs.add(rel); }
  exists(rel: string) { return this.files.has(rel) || this.dirs.has(rel) || [...this.files.keys()].some((k) => k.startsWith(`${rel}/`)); }
  size(rel: string) { return this.files.get(rel)?.length ?? null; }
  write(rel: string, bytes: Uint8Array) { this.files.set(rel, this.truncateTo === null ? bytes : bytes.slice(0, this.truncateTo)); }
  move(from: string, to: string) { this.files.set(to, this.files.get(from)!); this.files.delete(from); }
  read(rel: string) { const b = this.files.get(rel); if (!b) throw new Error("ENOENT"); return b; }
  remove(rel: string) { this.files.delete(rel); }
  list(rel: string): FileEntry[] {
    const out = new Map<string, FileEntry>();
    for (const k of this.files.keys()) if (k.startsWith(`${rel}/`)) { const rest = k.slice(rel.length + 1); const [head, ...tail] = rest.split("/"); out.set(head!, { name: head!, isDir: tail.length > 0 }); }
    return [...out.values()];
  }
  uri(rel: string) { return `file:///app/${rel}`; }
}

const hexRef = (seed: string, ext: ObjectRef["ext"] = "webp"): { ref: ObjectRef; bytes: Uint8Array } => { const bytes = enc(`img:${seed}`); return { ref: { sha256: sha256Bytes(bytes), bytes: bytes.length, ext }, bytes }; };

// ---- configuration ----------------------------------------------------------------------------------------------------------
test("store config: https only in production, http allowed in dev, keys validated, unsigned only in dev without keys", () => {
  assert.equal(parseStoreConfig({}, { dev: false }).baseUrl, null);
  assert.equal(parseStoreConfig({ baseUrl: "https://cdn.example.com/x/" }, { dev: false }).baseUrl, "https://cdn.example.com/x");
  const insecure = parseStoreConfig({ baseUrl: "http://10.0.2.2:8787" }, { dev: false });
  assert.equal(insecure.baseUrl, null); assert.ok(insecure.problems.length > 0);
  const dev = parseStoreConfig({ baseUrl: "http://10.0.2.2:8787" }, { dev: true });
  assert.equal(dev.baseUrl, "http://10.0.2.2:8787"); assert.equal(dev.allowUnsigned, true);
  const key = Buffer.alloc(32, 7).toString("base64");
  const withKey = parseStoreConfig({ baseUrl: "https://a.example", publicKeys: JSON.stringify([{ keyId: "prod", publicKey: key }]) }, { dev: true });
  assert.equal(withKey.trustedKeys.length, 1); assert.equal(withKey.allowUnsigned, false, "unsigned is never accepted once a key exists");
  const bad = parseStoreConfig({ baseUrl: "https://a.example", publicKeys: JSON.stringify([{ keyId: "x", publicKey: "AAAA" }]) }, { dev: false });
  assert.equal(bad.trustedKeys.length, 0); assert.ok(bad.problems.length >= 2, "invalid key and missing-trusted-key problems both reported");
  assert.ok(parseStoreConfig({ baseUrl: "https://a.example", publicKeys: "not json" }, { dev: false }).problems.length > 0);
});

// ---- object storage ---------------------------------------------------------------------------------------------------------
test("object storage: atomic write, size-checked has(), uri only when fully present, unsafe refs refused", async () => {
  const fs = new MemFs(); const st = createObjectStorage(fs);
  const { ref, bytes } = hexRef("a");
  assert.equal(await st.has(ref), false); assert.equal(st.uriOf(ref), null);
  await st.write(ref, bytes);
  assert.equal(await st.has(ref), true);
  assert.equal(st.uriOf(ref), `file:///app/store/objects/${ref.sha256.slice(0, 2)}/${ref.sha256}.webp`);
  assert.deepEqual([...await st.read(ref)], [...bytes]);
  assert.ok(![...fs.files.keys()].some((k) => k.endsWith(".part")), "no temp file left behind");

  // A short write (storage full) must throw and must not look stored.
  const other = hexRef("b"); fs.truncateTo = 3;
  await assert.rejects(() => st.write(other.ref, other.bytes));
  fs.truncateTo = null;
  assert.equal(await st.has(other.ref), false); assert.equal([...fs.files.keys()].some((k) => k.endsWith(".part")), false);

  // A truncated file that survived a crash is not "present".
  fs.files.set(`store/objects/${other.ref.sha256.slice(0, 2)}/${other.ref.sha256}.webp`, other.bytes.slice(0, 2));
  assert.equal(await st.has(other.ref), false); assert.equal(st.uriOf(other.ref), null);

  await assert.rejects(() => st.write({ sha256: "../../etc/passwd", ext: "webp", bytes: 1 }, new Uint8Array(1)));
  assert.equal(await st.has({ sha256: ref.sha256, ext: "exe" as never, bytes: ref.bytes }), false);
});

// ---- asset resolver ---------------------------------------------------------------------------------------------------------
test("asset resolver: resolves renderable installed figures, never svg, marks broken, notifies subscribers", () => {
  const r = createAssetResolver({ uriOf: (e) => `file:///x/${e.sha256}.${e.ext}` });
  let calls = 0; r.subscribe(() => calls++);
  assert.equal(r.resolve("assets/a.png"), null);
  r.setIndex([{ key: "assets/a.png", sha256: "aa", ext: "png", bytes: 1 }, { key: "assets/b.svg", sha256: "bb", ext: "svg", bytes: 1 }]);
  assert.deepEqual(r.resolve("assets/a.png"), { uri: "file:///x/aa.png" });
  assert.equal(r.resolve("assets/b.svg"), null, "svg cannot be drawn by <Image>: shown as the visible placeholder, never blank");
  r.markBroken("assets/a.png");
  assert.equal(r.resolve("assets/a.png"), null);
  r.setIndex([{ key: "assets/a.png", sha256: "aa", ext: "png", bytes: 1 }]);
  assert.notEqual(r.resolve("assets/a.png"), null, "a rebuilt index (after repair) clears the broken flag");
  assert.equal(calls, 3);
  const gone = createAssetResolver({ uriOf: () => null });
  gone.setIndex([{ key: "k", sha256: "aa", ext: "webp", bytes: 1 }]);
  assert.equal(gone.resolve("k"), null, "file missing on disk -> placeholder");
});

// ---- full runtime path: install -> files -> resolver -> restart -> offline -> shared figures -> remove --------------------------
test("store figures survive an app restart, work offline, and shared figures outlive the removal of one offer", async () => {
  const dir = mkdtempSync(join(tmpdir(), "store-rt-"));
  try {
    const file = join(dir, "app.db");
    const fs = new MemFs();
    const pub = new Publisher();
    const shared = { key: "assets/shared/fig.webp", seed: "shared-figure" };
    pub.offer({ id: "uni-a", version: 1, packs: [{ batch: "b-a", paper: "p-a", n: 2 }], assets: [shared, { key: "assets/a/only.webp", seed: "a-only" }] });
    pub.offer({ id: "uni-b", version: 1, packs: [{ batch: "b-b", paper: "p-b", n: 2 }], assets: [shared] });
    pub.publish();

    let db = openDbAt(file); await migrate(db);
    const storage = createObjectStorage(fs);
    const { deps } = setup(pub, { storage });
    assert.equal((await syncCatalogue(db, deps)).ok, true);
    assert.equal((await installOffer(db, "uni-a", deps)).ok, true);
    assert.equal((await installOffer(db, "uni-b", deps)).ok, true);

    let resolver = createAssetResolver({ uriOf: (e) => (e.bytes === undefined ? null : storage.uriOf({ sha256: e.sha256, ext: e.ext, bytes: e.bytes })) });
    resolver.setIndex(await loadAssetIndex(db, storage));
    assert.ok(resolver.resolve(shared.key)?.uri.startsWith("file:///app/store/objects/"));
    assert.ok(resolver.resolve("assets/a/only.webp"));
    const sharedFiles = [...fs.files.keys()].filter((k) => k.startsWith("store/objects/")).length;
    assert.equal(sharedFiles, 2, "the shared figure is stored once (content-addressed) next to the offer-specific one");

    // "Restart": new DB connection, new storage and resolver instances over the same files, and NO network at all.
    pub.offline = true;
    db = openDbAt(file);
    const storage2 = createObjectStorage(fs);
    resolver = createAssetResolver({ uriOf: (e) => (e.bytes === undefined ? null : storage2.uriOf({ sha256: e.sha256, ext: e.ext, bytes: e.bytes })) });
    resolver.setIndex(await loadAssetIndex(db, storage2));
    assert.ok(resolver.resolve(shared.key), "figure renders after restart with the network down");
    assert.deepEqual(await checkAssets(db, { storage: storage2 }), []);

    // Removing one offer keeps the shared figure for the other, and drops only the figure nobody else references.
    const { deps: offDeps } = setup(pub, { storage: storage2 });
    assert.equal((await removeOffer(db, "uni-a", offDeps)).ok, true);
    resolver.setIndex(await loadAssetIndex(db, storage2));
    assert.ok(resolver.resolve(shared.key), "uni-b still owns the shared figure");
    assert.equal(resolver.resolve("assets/a/only.webp"), null);
    assert.equal([...fs.files.keys()].filter((k) => k.startsWith("store/objects/")).length, 1);

    assert.equal((await removeOffer(db, "uni-b", offDeps)).ok, true);
    resolver.setIndex(await loadAssetIndex(db, storage2));
    assert.equal(resolver.resolve(shared.key), null);
    assert.equal([...fs.files.keys()].filter((k) => k.startsWith("store/objects/")).length, 0, "nothing orphaned after the last owner is removed");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a figure file the OS lost turns the offer into assets_incomplete and the resolver into a placeholder; re-download repairs both", async () => {
  const fs = new MemFs(); const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: [{ batch: "b", paper: "p", n: 1 }], assets: [{ key: "assets/u/f.webp", seed: "f" }] }); pub.publish();
  const db = await freshDb(); const storage = createObjectStorage(fs); const { deps } = setup(pub, { storage });
  await syncCatalogue(db, deps); await installOffer(db, "uni", deps);
  for (const k of [...fs.files.keys()]) fs.files.delete(k);
  assert.deepEqual(await checkAssets(db, { storage }), ["uni"]);
  assert.equal((await store.getInstall(db, "uni"))?.assetsState, "incomplete");
  assert.deepEqual(await loadAssetIndex(db, storage), []);
  const again = await installOffer(db, "uni", deps);
  assert.equal(again.ok, true);
  assert.equal((await store.getInstall(db, "uni"))?.assetsState, "complete");
  assert.equal((await loadAssetIndex(db, storage)).length, 1);
});

// ---- cleanup and accounting -------------------------------------------------------------------------------------------------
test("sweepOrphans removes temp/orphan files but keeps installed figures and objects staged by a resumable install", async () => {
  const fs = new MemFs(); const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: [{ batch: "b", paper: "p", n: 1 }], assets: [{ key: "assets/u/f.webp", seed: "f" }] }); pub.publish();
  const db = await freshDb(); const storage = createObjectStorage(fs); const { deps } = setup(pub, { storage });
  await syncCatalogue(db, deps); await installOffer(db, "uni", deps);
  const orphan = hexRef("orphan"); await storage.write(orphan.ref, orphan.bytes);
  const staged = hexRef("staged", "json"); await storage.write(staged.ref, staged.bytes);
  await store.setMeta(db, "stage:other", JSON.stringify([staged.ref]));
  fs.files.set(`store/objects/ab/${"ab".repeat(32)}.webp.part`, new Uint8Array(5));
  const usage = await measureDiskUsage(db, storage);
  assert.equal(usage.figureBytes > 0, true); assert.equal(usage.stagedBytes, staged.bytes.length); assert.equal(usage.orphanBytes, orphan.bytes.length + 5);
  const res = await sweepOrphans(db, storage);
  assert.equal(res.removedFiles, 2);
  assert.equal(await storage.has(orphan.ref), false); assert.equal(await storage.has(staged.ref), true);
  assert.equal((await loadAssetIndex(db, storage)).length, 1);
});

// ---- integrity audit (S7) ---------------------------------------------------------------------------------------------------
const audited = (fs: MemFs) => ({ sha256Bytes });
const figureFile = (fs: MemFs) => [...fs.files.keys()].filter((k) => k.endsWith(".webp"));

test("same-size corruption evades size checks but the bounded audit finds it, removes only that file, and a re-download repairs it", async () => {
  const fs = new MemFs(); const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: [{ batch: "b", paper: "p", n: 1 }], assets: [{ key: "assets/u/f.webp", seed: "f" }] }); pub.publish();
  const db = await freshDb(); const storage = createObjectStorage(fs); const { deps } = setup(pub, { storage });
  await syncCatalogue(db, deps); await installOffer(db, "uni", deps);
  const [rel] = figureFile(fs); assert.ok(rel);
  const good = fs.files.get(rel!)!.slice();
  const bad = good.slice(); bad[0] = bad[0]! ^ 0xff; fs.files.set(rel!, bad);
  // The documented limitation: a size-only check still believes the file.
  assert.deepEqual(await checkAssets(db, { storage }), []);
  assert.equal((await loadAssetIndex(db, storage)).length, 1);
  const res = await auditObjects(db, storage, audited(fs));
  assert.deepEqual(res, { checked: 1, bytesRead: good.length, corrupt: 1, skipped: 0 });
  assert.equal(fs.files.has(rel!), false);
  assert.equal(await store.hasAsset(db, (await store.listAllAssets(db))[0]!.sha256), true, "asset row and links are kept");
  assert.deepEqual(await checkAssets(db, { storage }), ["uni"]);
  assert.equal((await store.getInstall(db, "uni"))?.assetsState, "incomplete");
  assert.deepEqual(await loadAssetIndex(db, storage), []);
  assert.equal((await installOffer(db, "uni", deps)).ok, true);
  assert.deepEqual([...fs.files.get(rel!)!], [...good]);
  assert.equal((await store.getInstall(db, "uni"))?.assetsState, "complete");
  assert.equal((await loadAssetIndex(db, storage)).length, 1);
});

test("audit keeps shared figure ownership: one corrupt shared file marks every owner incomplete, and one repair restores both", async () => {
  const fs = new MemFs(); const pub = new Publisher();
  pub.offer({ id: "uni-a", version: 1, packs: [{ batch: "b", paper: "p", n: 1 }], assets: [{ key: "assets/a/f.webp", seed: "shared" }] });
  pub.offer({ id: "uni-b", version: 1, packs: [{ batch: "b2", paper: "p2", n: 1 }], assets: [{ key: "assets/b/f.webp", seed: "shared" }] }); pub.publish();
  const db = await freshDb(); const storage = createObjectStorage(fs); const { deps } = setup(pub, { storage });
  await syncCatalogue(db, deps); const ra = await installOffer(db, "uni-a", deps); const rb = await installOffer(db, "uni-b", deps);
  assert.deepEqual([ra.ok, rb.ok], [true, true]);
  const files = figureFile(fs); assert.equal(files.length, 1, "one shared object on disk");
  const bad = fs.files.get(files[0]!)!.slice(); bad[bad.length - 1] = bad[bad.length - 1]! ^ 0x01; fs.files.set(files[0]!, bad);
  assert.equal((await auditObjects(db, storage, audited(fs))).corrupt, 1);
  assert.deepEqual((await checkAssets(db, { storage })).sort(), ["uni-a", "uni-b"]);
  assert.equal((await store.listAllAssets(db)).length, 1);
  assert.equal((await installOffer(db, "uni-a", deps)).ok, true);
  assert.deepEqual((await checkAssets(db, { storage })).sort(), ["uni-b"], "the repaired file is shared, so uni-b is restored by the next check");
  assert.equal((await store.getInstall(db, "uni-a"))?.assetsState, "complete");
  assert.equal((await store.getInstall(db, "uni-b"))?.assetsState, "complete");
});

test("audit is bounded: byte/object budget, rotation by least-recently-verified, re-check interval, stop signal, unreadable files kept", async () => {
  const fs = new MemFs(); const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: [{ batch: "b", paper: "p", n: 1 }], assets: [{ key: "assets/u/1.webp", seed: "s1" }, { key: "assets/u/2.webp", seed: "s2" }, { key: "assets/u/3.webp", seed: "s3" }] }); pub.publish();
  const db = await freshDb(); const storage = createObjectStorage(fs); const { deps } = setup(pub, { storage });
  await syncCatalogue(db, deps); await installOffer(db, "uni", deps);
  const size = fs.files.get(figureFile(fs)[0]!)!.length;
  let clock = 1_000_000; const base = { sha256Bytes, now: () => clock, recheckMs: 10_000 };
  // Budget fits two objects: the first run covers two, the second run covers the remaining one (rotation), the third reads nothing.
  const r1 = await auditObjects(db, storage, { ...base, budgetBytes: size * 2 + 1 }); assert.equal(r1.checked, 2);
  clock += 1; const r2 = await auditObjects(db, storage, { ...base, budgetBytes: size * 2 + 1 }); assert.equal(r2.checked, 1);
  clock += 1; const r3 = await auditObjects(db, storage, base); assert.deepEqual([r3.checked, r3.bytesRead], [0, 0]);
  clock += 10_000; assert.equal((await auditObjects(db, storage, { ...base, maxObjects: 1 })).checked, 1, "due again after the interval, capped by maxObjects");
  clock += 10_000; assert.equal((await auditObjects(db, storage, { ...base, shouldStop: () => true })).checked, 0, "stops before reading when a job is running");
  // An object larger than the budget is still audited (first object always allowed).
  clock += 10_000; assert.equal((await auditObjects(db, storage, { ...base, budgetBytes: 1 })).checked, 1);
  // A read failure must not delete a good file.
  clock += 10_000;
  const flaky = { ...storage, read: async () => { throw new Error("EIO"); } };
  const r6 = await auditObjects(db, flaky as typeof storage, base); assert.equal(r6.corrupt, 0); assert.equal(r6.skipped, 3);
  assert.equal(figureFile(fs).length, 3);
});

// ---- http client ------------------------------------------------------------------------------------------------------------
const okRes = (body: Uint8Array, headers: Record<string, string> = {}) => ({ ok: true, status: 200, arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer, headers: { get: (n: string) => headers[n.toLowerCase()] ?? null } });
const errRes = (status: number) => ({ ok: false, status, arrayBuffer: async () => new ArrayBuffer(0), headers: { get: () => null } });

test("http client: retries transient failures, never retries 4xx, honours cancel, refuses unsafe paths and oversized bodies", async () => {
  let n = 0; const urls: string[] = [];
  const seq = [errRes(503), errRes(429)];
  const get = createFetchBytes({ baseUrl: "https://cdn.example/s", sleep: async () => undefined, fetchImpl: async (url) => { urls.push(url); n++; return seq[n - 1] ?? okRes(new Uint8Array([1, 2, 3])); } });
  assert.deepEqual([...await get("v1/objects/ab/x.json")], [1, 2, 3]);
  assert.equal(n, 3); assert.equal(urls[0], "https://cdn.example/s/v1/objects/ab/x.json");

  let calls = 0;
  const notFound = createFetchBytes({ baseUrl: "https://cdn.example", sleep: async () => undefined, fetchImpl: async () => { calls++; return errRes(404); } });
  await assert.rejects(() => notFound("v1/catalogue.json"), /404/); assert.equal(calls, 1);

  const flaky = createFetchBytes({ baseUrl: "https://cdn.example", attempts: 2, sleep: async () => undefined, fetchImpl: async () => { throw new Error("network down"); } });
  await assert.rejects(() => flaky("v1/catalogue.json"), /network down/);

  const ctl = new AbortController(); ctl.abort();
  await assert.rejects(() => get("v1/catalogue.json", ctl.signal), /Cancelled/);
  await assert.rejects(() => get("../secret"), /unsafe/);
  await assert.rejects(() => get("v1/a b"), /unsafe/);
  const big = createFetchBytes({ baseUrl: "https://cdn.example", maxBytes: 4, fetchImpl: async () => okRes(new Uint8Array(9), { "content-length": "9" }) });
  await assert.rejects(() => big("v1/objects/ab/x.json"), /large/);
});

// ---- job controller ---------------------------------------------------------------------------------------------------------
async function jobsRig(over: Partial<StoreDeps> = {}) {
  const fs = new MemFs(); const pub = new Publisher();
  pub.offer({ id: "uni-a", version: 1, packs: [{ batch: "b-a", paper: "p-a", n: 2 }], assets: [{ key: "assets/a/f.webp", seed: "fa" }, { key: "assets/a/g.webp", seed: "ga" }] });
  pub.offer({ id: "uni-b", version: 1, packs: [{ batch: "b-b", paper: "p-b", n: 1 }] });
  pub.publish();
  const db = await freshDb(); const storage = createObjectStorage(fs);
  let changes = 0;
  const jobs = createStoreJobs({
    db: () => db, configured: () => true, deps: () => setup(pub, { storage, ...over }).deps, progressIntervalMs: 0,
    afterChange: async () => { changes++; }
  });
  return { db, pub, fs, storage, jobs, changes: () => changes };
}

test("jobs: installs queue in order, one at a time, with real progress, and refresh data after each", async () => {
  const { db, jobs, changes } = await jobsRig();
  assert.equal((await jobs.refreshCatalogue()).status, "ok");
  const phases: string[] = []; const active: (string | null)[] = [];
  jobs.subscribe(() => { const a = jobs.getState().active; active.push(a ? a.offerId : null); if (a && a.phase === "downloading") phases.push(`${a.offerId}:${a.done}/${a.total}`); });
  assert.equal(jobs.install("uni-a"), true);
  assert.equal(jobs.install("uni-b"), true);
  assert.equal(jobs.install("uni-b"), false, "a duplicate request for a queued offer is ignored");
  assert.deepEqual(jobs.getState().queue, ["uni-b"]);
  await jobs.idle();
  const s = jobs.getState();
  assert.equal(s.active, null); assert.deepEqual(s.queue, []);
  assert.equal(s.outcomes["uni-a"]?.ok, true); assert.equal(s.outcomes["uni-b"]?.ok, true);
  assert.ok(phases.some((p) => p.startsWith("uni-a:")), "download progress was reported");
  assert.ok(active.indexOf("uni-b") > active.lastIndexOf("uni-a") - 1);
  assert.equal(changes() >= 3, true, "asset index refreshed after catalogue sync and after each operation");
  assert.equal((await store.getInstall(db, "uni-a"))?.state, "installed");
  assert.ok(s.dataRevision >= 3);
});

test("jobs: cancel stops the transfer, leaves a resumable offer without an error banner, and the retry re-downloads nothing", async () => {
  let jobsRef: ReturnType<typeof createStoreJobs> | null = null; let seen = 0;
  const rig = await jobsRig({ fetchBytes: undefined as never });
  const origDeps = rig.pub; void origDeps;
  const pub = rig.pub; const fetched: string[] = [];
  const jobs = createStoreJobs({
    db: () => rig.db, configured: () => true, progressIntervalMs: 0,
    deps: () => ({ ...setup(pub, { storage: rig.storage }).deps, fetchBytes: async (path: string, signal?: AbortSignal) => {
      fetched.push(path);
      if (path.includes("/objects/") && ++seen === 2) { jobsRef!.cancel("uni-a"); if (signal?.aborted) throw new Error("aborted"); }
      const b = pub.files.get(path); if (!b) throw new Error(`404 ${path}`); return b;
    } })
  });
  jobsRef = jobs;
  await jobs.refreshCatalogue();
  jobs.install("uni-a"); await jobs.idle();
  assert.equal(jobs.getState().outcomes["uni-a"], undefined, "a student-requested stop is not reported as an error");
  const row = await store.getInstall(rig.db, "uni-a");
  assert.equal(row?.state, "failed"); assert.equal(row?.errorCode, "cancelled");
  const before = fetched.filter((p) => p.includes("/objects/")).length;
  jobs.install("uni-a"); await jobs.idle();
  assert.equal(jobs.getState().outcomes["uni-a"]?.ok, true);
  assert.equal((await store.getInstall(rig.db, "uni-a"))?.state, "installed");
  const after = fetched.filter((p) => p.includes("/objects/")).length - before;
  assert.ok(after < 4, `verified objects were kept: only ${after} of 4 objects fetched on retry`);
  assert.equal(jobs.getState().queue.length, 0);
});

test("jobs: cancelling a queued request just dequeues it; remove runs through the same queue; failures surface as outcomes with retry", async () => {
  const { jobs, pub } = await jobsRig();
  await jobs.refreshCatalogue();
  jobs.install("uni-a"); jobs.install("uni-b");
  jobs.cancel("uni-b");
  assert.deepEqual(jobs.getState().queue, []);
  await jobs.idle();
  assert.equal(jobs.getState().outcomes["uni-b"], undefined);
  jobs.remove("uni-a"); await jobs.idle();
  assert.equal(jobs.getState().outcomes["uni-a"]?.action, "remove");

  pub.offline = true;
  jobs.install("uni-b"); await jobs.idle();
  const failed = jobs.getState().outcomes["uni-b"];
  assert.equal(failed?.ok, false); assert.equal(failed?.code, "network");
  jobs.dismiss("uni-b"); assert.equal(jobs.getState().outcomes["uni-b"], undefined);
  pub.offline = false;
  jobs.install("uni-b"); await jobs.idle();
  assert.equal(jobs.getState().outcomes["uni-b"]?.ok, true);
});

test("jobs: catalogue refresh reports offline/unconfigured, keeps the cached catalogue, and is throttled by minAgeMs", async () => {
  const { jobs, pub, db } = await jobsRig();
  assert.equal((await jobs.refreshCatalogue()).status, "ok");
  let t = 0; void t;
  pub.offline = true;
  const off = await jobs.refreshCatalogue();
  assert.equal(off.status, "offline"); assert.equal((await store.listOffers(db)).length, 2, "cached catalogue still browsable offline");
  pub.offline = false;
  assert.equal((await jobs.refreshCatalogue()).status, "ok");
  const fetchedBefore = pub.fetched.length;
  await jobs.refreshCatalogue({ minAgeMs: 60_000 });
  assert.equal(pub.fetched.length, fetchedBefore, "a fresh catalogue is not re-fetched");

  const none = createStoreJobs({ db: () => db, configured: () => false, deps: () => { throw new Error("must not be called"); } });
  assert.equal(none.getState().catalogue.status, "unconfigured");
  assert.equal((await none.refreshCatalogue()).status, "unconfigured");
});

test("installer concurrency option downloads in parallel yet fails fast and keeps results identical", async () => {
  const pub = new Publisher(); const fs = new MemFs();
  pub.offer({ id: "uni", version: 1, packs: [{ batch: "b", paper: "p", n: 1 }], assets: Array.from({ length: 12 }, (_, i) => ({ key: `assets/u/${i}.webp`, seed: `f${i}` })) }); pub.publish();
  const db = await freshDb(); const storage = createObjectStorage(fs);
  let inFlight = 0; let peak = 0;
  const { deps } = setup(pub, { storage, downloadConcurrency: 4 });
  const slow: StoreDeps = { ...deps, fetchBytes: async (p, s) => { if (p.includes("/objects/")) { inFlight++; peak = Math.max(peak, inFlight); await new Promise((r) => setTimeout(r, 5)); inFlight--; } return deps.fetchBytes(p, s); } };
  await syncCatalogue(db, slow);
  assert.equal((await installOffer(db, "uni", slow)).ok, true);
  assert.ok(peak > 1 && peak <= 4, `peak concurrency ${peak}`);
  assert.equal((await loadAssetIndex(db, storage)).length, 12);

  const pub2 = new Publisher(); const fs2 = new MemFs();
  pub2.offer({ id: "bad", version: 1, packs: [{ batch: "b2", paper: "p2", n: 1 }], assets: Array.from({ length: 6 }, (_, i) => ({ key: `assets/b/${i}.webp`, seed: `g${i}` })) }); pub2.publish();
  const first = [...pub2.files.keys()].filter((k) => k.includes("/objects/"))[2]!; pub2.fail.add(first);
  const db2 = await freshDb(); const env2 = setup(pub2, { storage: createObjectStorage(fs2), downloadConcurrency: 3 });
  await syncCatalogue(db2, env2.deps);
  const r = await installOffer(db2, "bad", env2.deps);
  assert.equal(r.ok, false); assert.equal(r.code, "network");
  assert.equal((await store.getInstall(db2, "bad"))?.state, "failed");
  void objectPath;
});
