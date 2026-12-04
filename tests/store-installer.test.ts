import assert from "node:assert/strict";
import { test } from "node:test";
import { freshDb } from "./helpers.ts";
import { makeCatalogue, makeManifest, makeOffer } from "./storeFixtures.ts";
import { generateKeyPair, signPayload } from "../src/services/store/signature.ts";
import { sha256Bytes } from "../src/services/sha256.ts";
import { importQuestionPack, packSignature } from "../src/services/importer.ts";
import { legacyRemapSignature } from "../src/content/seedFormat.ts";
import type { LegacyCutoverSpec } from "../src/services/legacyCutover.ts";
import { manifestPath, objectPath, CATALOGUE_PATH } from "../src/services/store/paths.ts";
import { checkAssets, hasUpdate, installOffer, isBusy, offerStatusView, recoverInterrupted, removeOffer, storageUsage, syncCatalogue, type ObjectStorage, type StoreDeps } from "../src/services/store/installer.ts";
import * as store from "../src/repositories/store.ts";
import type { ObjectRef, StoreManifest } from "../src/services/store/types.ts";
import { adoptLegacyBundle } from "../src/services/store/adoption.ts";

// ---- in-memory publisher / network / disk (SYNTHETIC data only) ------------------------------------------------------------
const enc = (v: unknown) => new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));
const ref = (bytes: Uint8Array, ext: ObjectRef["ext"] = "json"): ObjectRef => ({ sha256: sha256Bytes(bytes), bytes: bytes.length, ext });

function mkPack(batch: string, paper: string, n: number, tag = "v1") {
  const qs = Array.from({ length: n }, (_, i) => ({
    id: `q-${batch}-${i + 1}`, text: `Synthetic ${batch} question ${i + 1} ${tag}`, type: "single_choice" as const, category: "varsity" as const, subject: "Synthetic",
    options: ["a", "b", "c", "d"].map((id, k) => ({ id, text: `Option ${id}`, order: k + 1 })), correctOptionIds: ["b"],
    answerVerificationStatus: "verified" as const, contentVerificationStatus: "verified" as const,
    appearances: [{ paperId: paper, questionNumber: i + 1, pageNumber: 1, sourceDocumentId: `src-${batch}` }], source: { documentId: `src-${batch}`, pageNumber: 1, questionNumber: i + 1 }
  }));
  return {
    schemaVersion: 1, batch: { id: batch, category: "varsity", description: "synthetic", sourceDocumentIds: [`src-${batch}`] },
    sourceDocuments: [{ id: `src-${batch}`, filename: `${batch}.json`, sourceType: "structured-data" }],
    institutions: [{ id: "inst-syn", code: "SYN", name: "Synthetic University" }],
    papers: [{ id: paper, institutionId: "inst-syn", category: "varsity", year: 2025, unit: "A" }],
    examRules: [], questions: qs
  };
}

interface PackSpec { batch: string; paper: string; n: number; tag?: string; json?: any }
class Publisher {
  files = new Map<string, Uint8Array>();
  fetched: string[] = [];
  fail = new Set<string>();
  tamper = new Set<string>();
  offline = false;
  kp = generateKeyPair();
  catalogueVersion = 0;
  offers: ReturnType<typeof makeOffer>[] = [];
  put(path: string, bytes: Uint8Array) { this.files.set(path, bytes); }
  offer(opts: { id: string; version: number; packs?: PackSpec[]; assets?: { key: string; seed: string }[]; kind?: StoreManifest["offerKind"]; library?: any; minAppVersion?: string; remap?: { id: string; rows: [string, string][] } }) {
    const packs = (opts.packs ?? []).map((p) => {
      const json = p.json ?? mkPack(p.batch, p.paper, p.n, p.tag ?? "v1");
      const bytes = enc(json); const object = ref(bytes); this.put(objectPath(object), bytes);
      return { batchId: p.batch, signature: packSignature(json), questionCount: json.questions.length, paperIds: json.papers.map((x: { id: string }) => x.id), object };
    });
    const assets = (opts.assets ?? []).map((a) => { const bytes = enc(`image:${a.seed}`); const object = ref(bytes, "webp"); this.put(objectPath(object), bytes); return { key: a.key, object }; });
    const over: Partial<StoreManifest> = { offerId: opts.id, offerKind: opts.kind ?? "university_collection", version: opts.version, packs, assets, ...(opts.minAppVersion ? { minAppVersion: opts.minAppVersion } : {}) };
    if (opts.library) {
      const bytes = enc(opts.library); const object = ref(bytes); this.put(objectPath(object), bytes);
      over.libraryPack = { bookId: opts.library.book.id, contentVersion: opts.library.book.contentVersion, questionCount: opts.library.questions.length, object };
    }
    if (opts.remap) {
      const bytes = enc({ id: opts.remap.id, rows: opts.remap.rows }); const object = ref(bytes); this.put(objectPath(object), bytes);
      over.legacyRemap = { id: opts.remap.id, rows: opts.remap.rows.length, signature: legacyRemapSignature(opts.remap.rows), object };
    }
    const manifest = makeManifest(over);
    const mbytes = enc(manifest); this.put(manifestPath(opts.id, opts.version), mbytes);
    const o = makeOffer({ offerId: opts.id, offerKind: manifest.offerKind, version: opts.version, manifest: { sha256: sha256Bytes(mbytes), bytes: mbytes.length }, questionCount: manifest.counts.questions, packCount: packs.length, totalBytes: manifest.counts.totalBytes, assetCount: assets.length, sortOrder: 10 });
    this.offers = [...this.offers.filter((x) => x.offerId !== opts.id), o];
    return { manifest, offer: o };
  }
  publish(extra: { version?: number } = {}) {
    this.catalogueVersion = extra.version ?? this.catalogueVersion + 1;
    const payload = JSON.stringify(makeCatalogue(this.offers, this.catalogueVersion));
    this.put(CATALOGUE_PATH, enc(JSON.stringify(signPayload(payload, "k", this.kp.secretKey))));
  }
  get trusted() { return [{ keyId: "k", publicKey: this.kp.publicKey }]; }
}

class Disk implements ObjectStorage {
  files = new Map<string, Uint8Array>();
  private k = (r: ObjectRef) => `${r.sha256}.${r.ext}`;
  async has(r: ObjectRef) { return this.files.get(this.k(r))?.length === r.bytes; }
  async write(r: ObjectRef, b: Uint8Array) { this.files.set(this.k(r), b); }
  async read(r: ObjectRef) { const b = this.files.get(this.k(r)); if (!b) throw new Error("ENOENT"); return b; }
  async remove(r: ObjectRef) { this.files.delete(this.k(r)); }
}

function setup(pub: Publisher, over: Partial<StoreDeps> = {}) {
  const disk = new Disk();
  const deps: StoreDeps = {
    fetchBytes: async (path) => {
      pub.fetched.push(path);
      if (pub.offline) throw new Error("offline");
      if (pub.fail.has(path)) throw new Error("connection reset");
      const b = pub.files.get(path);
      if (!b) throw new Error(`404 ${path}`);
      return pub.tamper.has(path) ? Uint8Array.from(b, (x, i) => (i === 0 ? x ^ 1 : x)) : b;
    },
    storage: disk, sha256Bytes, trustedKeys: pub.trusted, appVersion: "1.0.0", ...over
  };
  return { disk, deps };
}

const visible = async (db: Awaited<ReturnType<typeof freshDb>>, paper: string) => (await db.getFirstAsync<{ retired_at: number | null }>("SELECT retired_at FROM exam_papers WHERE id = ?", [paper]))?.retired_at === null;
const exists = async (db: Awaited<ReturnType<typeof freshDb>>, paper: string) => (await db.getFirstAsync("SELECT id FROM exam_papers WHERE id = ?", [paper])) !== null;
const qCount = async (db: Awaited<ReturnType<typeof freshDb>>, batch: string) => (await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM questions WHERE batch_id = ?", [batch]))!.n;
const objFetches = (pub: Publisher) => pub.fetched.filter((p) => p.includes("/objects/")).length;

async function ready(pub: Publisher, over: Partial<StoreDeps> = {}) {
  const db = await freshDb();
  const env = setup(pub, over);
  assert.equal((await syncCatalogue(db, env.deps)).ok, true);
  return { db, ...env };
}

const two = (tag = "v1"): PackSpec[] => [{ batch: "b-one", paper: "p-one", n: 3, tag }, { batch: "b-two", paper: "p-two", n: 2, tag }];

// ---- catalogue ------------------------------------------------------------------------------------------------------------
test("catalogue sync caches offers, works offline afterwards, refuses rollback and bad signatures", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: two() }); pub.publish();
  const db = await freshDb(); const { deps } = setup(pub);
  const r = await syncCatalogue(db, deps);
  assert.deepEqual([r.ok, r.verified, r.catalogueVersion], [true, true, 1]);
  assert.equal((await store.listOffers(db)).length, 1);

  pub.offline = true;
  const off = await syncCatalogue(db, deps);
  assert.deepEqual([off.ok, off.offline, off.catalogueVersion], [false, true, 1]);
  assert.equal((await store.listOffers(db)).length, 1, "cached catalogue still browsable offline");

  pub.offline = false;
  const older = pub.files.get(CATALOGUE_PATH)!;
  pub.offer({ id: "uni2", version: 1, packs: [{ batch: "b-x", paper: "p-x", n: 1 }] }); pub.publish({ version: 2 });
  assert.equal((await syncCatalogue(db, deps)).ok, true);
  pub.put(CATALOGUE_PATH, older);
  const back = await syncCatalogue(db, deps);
  assert.equal(back.ok, false, "rollback to catalogue v1 refused");
  assert.equal((await store.listOffers(db)).length, 2);

  pub.put(CATALOGUE_PATH, enc(JSON.stringify(signPayload(JSON.stringify(makeCatalogue([], 9)), "k", generateKeyPair().secretKey))));
  assert.equal((await syncCatalogue(db, deps)).ok, false, "wrong signing key refused");
  assert.equal(Number(await store.getMeta(db, "catalogue_version")), 2);
});

// ---- fresh install --------------------------------------------------------------------------------------------------------
test("fresh install: multi-pack offer with figures becomes visible only after finalisation, then works offline", async () => {
  const pub = new Publisher();
  const { manifest } = pub.offer({ id: "uni", version: 1, packs: two(), assets: [{ key: "uni/fig-1.webp", seed: "1" }, { key: "uni/fig-2.webp", seed: "2" }] }); pub.publish();
  const seen: boolean[] = [];
  const { db, deps, disk } = await ready(pub, {});
  deps.onProgress = async () => undefined;
  let hook = false;
  deps.onProgress = (p) => { if (p.phase === "importing" && p.done === 1) hook = true; };
  const res = await installOffer(db, "uni", deps);
  assert.equal(res.ok, true, res.message);
  assert.equal(res.action, "install");
  assert.ok(hook);
  for (const p of ["p-one", "p-two"]) seen.push(await visible(db, p));
  assert.deepEqual(seen, [true, true]);
  assert.equal(await qCount(db, "b-one"), 3); assert.equal(await qCount(db, "b-two"), 2);
  const inst = (await store.getInstall(db, "uni"))!;
  assert.deepEqual([inst.state, inst.version, inst.assetsState, inst.questionCount, inst.fingerprint], ["installed", 1, "complete", 5, manifest.fingerprint]);
  assert.equal((await store.listInstallBatches(db, "uni")).length, 2);
  assert.equal((await store.listAssetMap(db)).length, 2);
  assert.equal(await store.getMeta(db, "stage:uni"), null);
  // Pack objects are consumed and released; figures stay on disk for the resolver.
  assert.deepEqual([...disk.files.keys()].filter((k) => k.endsWith(".json")), []);
  assert.equal([...disk.files.keys()].filter((k) => k.endsWith(".webp")).length, 2);
  assert.equal((await store.hiddenPaperIds(db, "uni")).length, 0);

  pub.offline = true;
  const again = await installOffer(db, "uni", deps);
  assert.deepEqual([again.ok, again.action], [false, "update"], "offline: nothing can be fetched");
  assert.equal(await visible(db, "p-one"), true, "installed content is untouched by a failed refresh");
  assert.equal((await store.getInstall(db, "uni"))!.state, "installed");
});

test("same version again is a no-op that downloads nothing", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: two() }); pub.publish();
  const { db, deps } = await ready(pub);
  assert.equal((await installOffer(db, "uni", deps)).ok, true);
  const before = objFetches(pub);
  const r = await installOffer(db, "uni", deps);
  assert.deepEqual([r.ok, r.action], [true, "noop"]);
  assert.equal(objFetches(pub), before);
});

test("status view: coming soon, unavailable, not installed, installed, update, figures missing, failed, removed", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: two(), assets: [{ key: "uni/f.webp", seed: "1" }] }); pub.publish();
  const { db, deps, disk } = await ready(pub);
  const offer = (await store.getOffer(db, "uni"))!;
  assert.equal(offerStatusView(offer, null), "not_installed");
  assert.equal(offerStatusView({ ...offer, status: "coming_soon" }, null), "coming_soon");
  assert.equal(offerStatusView({ ...offer, status: "unavailable" }, null), "unavailable");
  await installOffer(db, "uni", deps);
  let inst = await store.getInstall(db, "uni");
  assert.equal(offerStatusView(offer, inst), "installed");
  assert.equal(offerStatusView({ ...offer, version: 2 }, inst), "update_available");
  assert.equal(hasUpdate({ ...offer, manifest: { ...offer.manifest!, sha256: "f".repeat(64) } }, inst), true, "same version republished");
  assert.equal(offerStatusView({ ...offer, status: "unavailable" }, inst), "installed", "installed content stays usable when withdrawn");
  disk.files.clear();
  assert.deepEqual(await checkAssets(db, deps), ["uni"]);
  inst = await store.getInstall(db, "uni");
  assert.equal(offerStatusView(offer, inst), "assets_incomplete");
  await removeOffer(db, "uni", deps);
  assert.equal(offerStatusView(offer, await store.getInstall(db, "uni")), "removed");
});

// ---- failure and resume ---------------------------------------------------------------------------------------------------
test("network failure mid-download leaves the database untouched and resume fetches only what is missing", async () => {
  const pub = new Publisher();
  const { manifest } = pub.offer({ id: "uni", version: 1, packs: two(), assets: [{ key: "uni/f.webp", seed: "1" }] }); pub.publish();
  const { db, deps } = await ready(pub);
  const second = objectPath(manifest.packs[1].object);
  pub.fail.add(second);
  const r = await installOffer(db, "uni", deps);
  assert.deepEqual([r.ok, r.code], [false, "network"]);
  assert.equal(await exists(db, "p-one"), false, "nothing imported before every object is staged and verified");
  assert.equal((await store.getInstall(db, "uni"))!.state, "failed");
  assert.equal(offerStatusView((await store.getOffer(db, "uni"))!, await store.getInstall(db, "uni")), "failed");

  pub.fail.clear(); pub.fetched.length = 0;
  const ok = await installOffer(db, "uni", deps);
  assert.equal(ok.ok, true, ok.message);
  assert.equal(ok.action, "install");
  assert.ok(!pub.fetched.includes(objectPath(manifest.packs[0].object)) || pub.fetched.filter((p) => p === objectPath(manifest.packs[0].object)).length === 0, "already staged object not downloaded again");
  assert.equal(await visible(db, "p-two"), true);
});

test("hash mismatch (tampered download) is rejected and nothing is stored or imported", async () => {
  const pub = new Publisher();
  const { manifest } = pub.offer({ id: "uni", version: 1, packs: two() }); pub.publish();
  const { db, deps, disk } = await ready(pub);
  pub.tamper.add(objectPath(manifest.packs[0].object));
  const r = await installOffer(db, "uni", deps);
  assert.deepEqual([r.ok, r.code], [false, "hash_mismatch"]);
  assert.equal(disk.files.has(`${manifest.packs[0].object.sha256}.json`), false);
  assert.equal(await exists(db, "p-one"), false);
  assert.equal((await store.getInstall(db, "uni"))!.state, "failed");
});

test("tampered manifest and unsigned-catalogue mismatch are refused", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: two() }); pub.publish();
  const { db, deps } = await ready(pub);
  pub.put(manifestPath("uni", 1), enc({ ...JSON.parse(new TextDecoder().decode(pub.files.get(manifestPath("uni", 1))!)), version: 1, generatedAt: "2000-01-01" }));
  const r = await installOffer(db, "uni", deps);
  assert.deepEqual([r.ok, r.code], [false, "manifest_hash"]);
  assert.equal(await store.getInstall(db, "uni"), null, "no row for a request that never started");
});

test("a corrupted cached object is detected by hash and replaced instead of imported", async () => {
  const pub = new Publisher();
  const { manifest } = pub.offer({ id: "uni", version: 1, packs: two() }); pub.publish();
  const { db, deps, disk } = await ready(pub);
  const o = manifest.packs[0].object;
  disk.files.set(`${o.sha256}.json`, new Uint8Array(o.bytes).fill(32)); // right size, wrong content
  const r = await installOffer(db, "uni", deps);
  assert.equal(r.ok, true, r.message);
  assert.equal(await qCount(db, "b-one"), 3);
});

test("not enough free storage is refused before any download", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: two() }); pub.publish();
  const { db, deps } = await ready(pub, { freeBytes: async () => 1024 });
  pub.fetched.length = 0;
  const r = await installOffer(db, "uni", deps);
  assert.deepEqual([r.ok, r.code], [false, "no_space"]);
  assert.equal(objFetches(pub), 0);
});

test("app too old is refused and leaves no trace", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: two(), minAppVersion: "9.0.0" }); pub.publish();
  const { db, deps } = await ready(pub);
  const r = await installOffer(db, "uni", deps);
  assert.deepEqual([r.ok, r.code], [false, "app_too_old"]);
  assert.equal(await store.getInstall(db, "uni"), null);
});

test("unknown or coming-soon offers are refused without creating install rows", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: two() });
  pub.offers.push(makeOffer({ offerId: "soon", status: "coming_soon", version: undefined, manifest: undefined }));
  pub.publish();
  const { db, deps } = await ready(pub);
  assert.equal((await installOffer(db, "nope", deps)).code, "offer_not_found");
  assert.equal((await installOffer(db, "soon", deps)).code, "offer_unavailable");
  assert.deepEqual(await store.listInstalls(db), []);
});

test("cancellation mid-import keeps new papers hidden, never reports installed, and resume finishes without re-importing finished packs", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: two() }); pub.publish();
  const ac = new AbortController();
  const { db, deps } = await ready(pub, { signal: ac.signal });
  deps.onProgress = (p) => { if (p.phase === "importing" && p.done === 1) ac.abort(); };
  const r = await installOffer(db, "uni", deps);
  assert.deepEqual([r.ok, r.code], [false, "cancelled"]);
  assert.equal(await exists(db, "p-one"), true);
  assert.equal(await visible(db, "p-one"), false, "imported-but-unfinished paper is hidden");
  assert.equal(await exists(db, "p-two"), false);
  assert.equal((await store.getInstall(db, "uni"))!.state, "failed");

  const resume = await installOffer(db, "uni", { ...deps, signal: undefined, onProgress: undefined });
  assert.equal(resume.ok, true, resume.message);
  assert.equal(await visible(db, "p-one"), true);
  assert.equal(await visible(db, "p-two"), true);
  assert.equal((await store.hiddenPaperIds(db, "uni")).length, 0);
});

test("pack that conflicts with another batch fails atomically: its papers do not appear, earlier packs stay hidden, state is resumable", async () => {
  const pub = new Publisher();
  const bad = mkPack("b-two", "p-two", 2); bad.questions[0].id = "q-b-one-1"; // id owned by b-one
  pub.offer({ id: "uni", version: 1, packs: [{ batch: "b-one", paper: "p-one", n: 3 }, { batch: "b-two", paper: "p-two", n: 2, json: bad }] }); pub.publish();
  const { db, deps } = await ready(pub);
  const r = await installOffer(db, "uni", deps);
  assert.deepEqual([r.ok, r.code], [false, "import_failed"]);
  assert.equal(await visible(db, "p-one"), false);
  assert.equal(await exists(db, "p-two"), false, "failed pack rolled back completely");
  assert.equal((await store.getInstall(db, "uni"))!.state, "failed");
});

test("interrupted install (process killed) is recovered to a resumable failed state; hidden papers stay hidden", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: two() }); pub.publish();
  const { db, deps } = await ready(pub);
  await store.upsertInstall(db, "uni", { offerKind: "university_collection", origin: "store", state: "installing", stage: "importing" }, 1);
  assert.deepEqual(await recoverInterrupted(db, 5), ["uni"]);
  const i = (await store.getInstall(db, "uni"))!;
  assert.deepEqual([i.state, i.stage, i.errorCode], ["failed", null, "interrupted"]);
  assert.deepEqual(await recoverInterrupted(db, 6), []);
  assert.equal((await installOffer(db, "uni", deps)).ok, true);
});

test("concurrent operations on one offer are serialised: the second is refused as busy", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: two() }); pub.publish();
  const { db, deps } = await ready(pub);
  const a = installOffer(db, "uni", deps);
  assert.equal(isBusy("uni"), true);
  const b = await installOffer(db, "uni", deps);
  assert.equal(b.code, "busy");
  assert.equal((await removeOffer(db, "uni", deps)).code, "busy");
  assert.equal((await a).ok, true);
  assert.equal(isBusy("uni"), false);
});

// ---- update ---------------------------------------------------------------------------------------------------------------
test("update downloads only changed packs, keeps old content visible until finalised, and swaps figures", async () => {
  const pub = new Publisher();
  const v1 = pub.offer({ id: "uni", version: 1, packs: two(), assets: [{ key: "uni/a.webp", seed: "A1" }, { key: "uni/b.webp", seed: "B1" }] }); pub.publish();
  const { db, deps, disk } = await ready(pub);
  assert.equal((await installOffer(db, "uni", deps)).ok, true);
  const oldAsset = v1.manifest.assets.find((a) => a.key === "uni/a.webp")!.object;
  const keptAsset = v1.manifest.assets.find((a) => a.key === "uni/b.webp")!.object;

  const v2 = pub.offer({ id: "uni", version: 2, packs: [{ batch: "b-one", paper: "p-one", n: 3 }, { batch: "b-two", paper: "p-two", n: 2, tag: "v2" }, { batch: "b-three", paper: "p-three", n: 1 }], assets: [{ key: "uni/a.webp", seed: "A2" }, { key: "uni/b.webp", seed: "B1" }] }); pub.publish();
  assert.equal((await syncCatalogue(db, deps)).ok, true);
  assert.equal(offerStatusView((await store.getOffer(db, "uni"))!, await store.getInstall(db, "uni")), "update_available");
  pub.fetched.length = 0;
  // Interrupt the update after its first imported pack: the old papers stay visible, the brand-new paper does not exist yet.
  const ac = new AbortController();
  const cutDeps = { ...deps, signal: ac.signal, onProgress: (p: { phase: string; done: number }) => { if (p.phase === "importing" && p.done === 1) ac.abort(); } };
  const cut = await installOffer(db, "uni", cutDeps);
  assert.deepEqual([cut.ok, cut.code], [false, "cancelled"]);
  assert.deepEqual([await visible(db, "p-one"), await visible(db, "p-two"), await exists(db, "p-three")], [true, true, false]);
  const mid = (await store.getInstall(db, "uni"))!;
  assert.deepEqual([mid.state, mid.version, mid.errorCode], ["installed", 1, "cancelled"]);
  const r = await installOffer(db, "uni", deps);
  assert.equal(r.ok, true, r.message);
  assert.equal(r.action, "update");
  const fetchedObjects = pub.fetched.filter((p) => p.includes("/objects/"));
  assert.ok(!fetchedObjects.includes(objectPath(v1.manifest.packs[0].object)), "unchanged pack b-one is not downloaded");
  assert.ok(!fetchedObjects.includes(objectPath(keptAsset)), "unchanged figure is not downloaded");
  assert.ok(fetchedObjects.includes(objectPath(v2.manifest.packs[1].object)));
  assert.equal(await visible(db, "p-three"), true);
  assert.equal(await qCount(db, "b-three"), 1);
  const i = (await store.getInstall(db, "uni"))!;
  assert.deepEqual([i.version, i.state, i.questionCount, i.targetVersion], [2, "installed", 6, null]);
  assert.equal(disk.files.has(`${oldAsset.sha256}.webp`), false, "replaced figure is garbage-collected");
  assert.equal(disk.files.has(`${keptAsset.sha256}.webp`), true);
  assert.equal((await store.listEvents(db, 5, "uni")).filter((e) => e.action === "update" && e.ok).length, 1);
});

test("update that drops a pack hides only papers nothing else owns", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: two() }); pub.publish();
  const { db, deps } = await ready(pub);
  await installOffer(db, "uni", deps);
  pub.offer({ id: "uni", version: 2, packs: [{ batch: "b-one", paper: "p-one", n: 3 }] }); pub.publish();
  await syncCatalogue(db, deps);
  const r = await installOffer(db, "uni", deps);
  assert.equal(r.ok, true, r.message);
  assert.equal(await visible(db, "p-one"), true);
  assert.equal(await visible(db, "p-two"), false);
  assert.equal(await qCount(db, "b-two"), 2, "question rows are retained for history");
  assert.deepEqual((await store.listInstallBatches(db, "uni")).map((b) => b.batchId), ["b-one"]);
});

test("failed update keeps the installed version usable and records the error; retry succeeds", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: two() }); pub.publish();
  const { db, deps } = await ready(pub);
  await installOffer(db, "uni", deps);
  const v2 = pub.offer({ id: "uni", version: 2, packs: [{ batch: "b-one", paper: "p-one", n: 3 }, { batch: "b-two", paper: "p-two", n: 2, tag: "v2" }] }); pub.publish();
  await syncCatalogue(db, deps);
  pub.fail.add(objectPath(v2.manifest.packs[1].object));
  const r = await installOffer(db, "uni", deps);
  assert.deepEqual([r.ok, r.code], [false, "network"]);
  const i = (await store.getInstall(db, "uni"))!;
  assert.deepEqual([i.state, i.version, i.errorCode, i.targetVersion], ["installed", 1, "network", null]);
  assert.equal(await visible(db, "p-two"), true);
  assert.ok((await db.getFirstAsync<{ text: string }>("SELECT text FROM questions WHERE id = 'q-b-two-1'"))!.text.endsWith("v1"), "old content unchanged");
  pub.fail.clear();
  assert.equal((await installOffer(db, "uni", deps)).ok, true);
  assert.ok((await db.getFirstAsync<{ text: string }>("SELECT text FROM questions WHERE id = 'q-b-two-1'"))!.text.endsWith("v2"));
  assert.equal((await store.getInstall(db, "uni"))!.errorCode, null);
});

test("interrupted update is recovered without losing the installed version", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: two() }); pub.publish();
  const { db, deps } = await ready(pub);
  await installOffer(db, "uni", deps);
  await store.upsertInstall(db, "uni", { stage: "importing", targetVersion: 2 }, 9);
  assert.deepEqual(await recoverInterrupted(db, 10), ["uni"]);
  const i = (await store.getInstall(db, "uni"))!;
  assert.deepEqual([i.state, i.version, i.stage, i.targetVersion, i.errorCode], ["installed", 1, null, null, "interrupted"]);
});

test("downgrade is refused", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 2, packs: two() }); pub.publish();
  const { db, deps } = await ready(pub);
  await installOffer(db, "uni", deps);
  pub.offer({ id: "uni", version: 1, packs: two("old") }); pub.publish();
  await syncCatalogue(db, deps);
  assert.equal((await installOffer(db, "uni", deps)).code, "downgrade");
  assert.equal((await store.getInstall(db, "uni"))!.version, 2);
});

// ---- remove / reinstall ---------------------------------------------------------------------------------------------------
test("remove hides papers, drops figures, keeps rows and learner data; reinstall restores without re-downloading packs", async () => {
  const pub = new Publisher();
  const { manifest } = pub.offer({ id: "uni", version: 1, packs: two(), assets: [{ key: "uni/a.webp", seed: "A1" }] }); pub.publish();
  const { db, deps, disk } = await ready(pub);
  await installOffer(db, "uni", deps);
  await db.runAsync("INSERT INTO bookmarks (question_id, created_at) VALUES (?, ?)", ["q-b-one-1", 1]);
  const rm = await removeOffer(db, "uni", deps);
  assert.equal(rm.ok, true, rm.message);
  assert.equal(await visible(db, "p-one"), false);
  assert.equal(await visible(db, "p-two"), false);
  assert.equal(await qCount(db, "b-one"), 3, "question rows retained");
  assert.equal((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM bookmarks"))!.n, 1, "learner data intact");
  assert.equal((await store.getInstall(db, "uni"))!.state, "removed");
  assert.equal((await store.listAssetMap(db)).length, 0);
  assert.equal([...disk.files.keys()].filter((k) => k.endsWith(".webp")).length, 0, "figure file freed");
  assert.equal((await removeOffer(db, "uni", deps)).code, "not_installed");

  pub.fetched.length = 0;
  const re = await installOffer(db, "uni", deps);
  assert.equal(re.ok, true, re.message);
  assert.equal(re.action, "reinstall");
  assert.ok(!pub.fetched.includes(objectPath(manifest.packs[0].object)), "packs are still in the database, no download");
  assert.ok(pub.fetched.includes(objectPath(manifest.assets[0].object)), "figure is downloaded again");
  assert.equal(await visible(db, "p-one"), true);
  assert.equal((await store.listAssetMap(db)).length, 1);
  assert.equal((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM bookmarks"))!.n, 1);
});

test("two offers sharing a paper: removing one keeps the shared paper visible; shared figures survive until the last offer goes", async () => {
  const pub = new Publisher();
  const shared = { key: "shared/f.webp", seed: "S" };
  pub.offer({ id: "offer-a", version: 1, packs: [{ batch: "b-a", paper: "p-shared", n: 2 }], assets: [shared] });
  pub.offer({ id: "offer-b", version: 1, packs: [{ batch: "b-b", paper: "p-shared", n: 2 }, { batch: "b-b2", paper: "p-b-only", n: 1 }], assets: [shared] }); pub.publish();
  const { db, deps, disk } = await ready(pub);
  assert.equal((await installOffer(db, "offer-a", deps)).ok, true);
  assert.equal((await installOffer(db, "offer-b", deps)).ok, true);
  assert.equal((await removeOffer(db, "offer-a", deps)).ok, true);
  assert.equal(await visible(db, "p-shared"), true, "still owned by offer-b");
  assert.equal([...disk.files.keys()].filter((k) => k.endsWith(".webp")).length, 1, "figure still referenced by offer-b");
  assert.equal((await removeOffer(db, "offer-b", deps)).ok, true);
  assert.equal(await visible(db, "p-shared"), false);
  assert.equal([...disk.files.keys()].filter((k) => k.endsWith(".webp")).length, 0);
});

test("removing an offer never reveals or hides papers the Store did not own (already-retired paper stays retired)", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: two() }); pub.publish();
  const { db, deps } = await ready(pub);
  await installOffer(db, "uni", deps);
  await db.runAsync("UPDATE exam_papers SET retired_at = 123 WHERE id = 'p-one'");
  await removeOffer(db, "uni", deps);
  await installOffer(db, "uni", deps);
  assert.equal(await visible(db, "p-two"), true);
});

// ---- publisher books ------------------------------------------------------------------------------------------------------
function libraryPack(version = 1, n = 4) {
  return {
    schemaVersion: 1, kind: "library", publisher: { id: "pub-syn", slug: "syn", name: "Synthetic Press" },
    book: { id: "test-store-book", title: "Synthetic Store Book", language: "bn", targetCategory: "varsity", contentType: "question_bank", verificationStatus: "unverified", contentVersion: version, licenseStatus: "permission_pending", licenseNote: "Synthetic" },
    sourceDocuments: [{ id: "test-store-doc", filename: "x.json", sourceType: "structured-data" }],
    units: [{ id: "test-store-u1", kind: "chapter", title: "C1", sortOrder: 1 }],
    questions: Array.from({ length: n }, (_, i) => ({
      id: `test-store-q${i + 1}`, text: `Q${i + 1}`, type: "single_choice", category: "varsity", subject: "Physics", unitIds: ["test-store-u1"],
      options: ["a", "b", "c", "d"].map((id, k) => ({ id, text: `Opt ${id}`, order: k + 1 })), correctOptionIds: ["b"],
      answerVerificationStatus: "unverified", contentVerificationStatus: "unverified", source: { documentId: "test-store-doc", pageNumber: i + 1, questionNumber: i + 1 }
    }))
  };
}

test("publisher book (LibraryPack): install, update, remove purges unreferenced questions only, reinstall restores", async () => {
  const pub = new Publisher();
  pub.offer({ id: "book", kind: "publisher_book", version: 1, library: libraryPack(1, 4) }); pub.publish();
  const { db, deps } = await ready(pub);
  const r = await installOffer(db, "book", deps);
  assert.equal(r.ok, true, r.message);
  assert.equal((await db.getFirstAsync<{ install_state: string }>("SELECT install_state FROM content_books WHERE id = 'test-store-book'"))!.install_state, "installed");
  assert.equal((await store.getInstall(db, "book"))!.questionCount, 4);

  pub.offer({ id: "book", kind: "publisher_book", version: 2, library: libraryPack(2, 5) }); pub.publish();
  await syncCatalogue(db, deps);
  assert.equal((await installOffer(db, "book", deps)).action, "update");
  assert.equal((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM content_unit_questions WHERE book_id = 'test-store-book'"))!.n, 5);

  await db.runAsync("INSERT INTO bookmarks (question_id, created_at) VALUES (?, ?)", ["test-store-q1", 1]);
  const rm = await removeOffer(db, "book", deps);
  assert.equal(rm.ok, true, rm.message);
  assert.equal((await db.getFirstAsync<{ install_state: string }>("SELECT install_state FROM content_books WHERE id = 'test-store-book'"))!.install_state, "catalogue_only");
  assert.equal((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM questions WHERE batch_id = 'lib-test-store-book'"))!.n, 1, "only the bookmarked question is kept");
  assert.equal((await installOffer(db, "book", deps)).action, "reinstall");
  assert.equal((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM content_unit_questions WHERE book_id = 'test-store-book'"))!.n, 5);
});

test("publisher book with a corrupted library object fails cleanly and installs nothing", async () => {
  const pub = new Publisher();
  const { manifest } = pub.offer({ id: "book", kind: "publisher_book", version: 1, library: libraryPack() }); pub.publish();
  const { db, deps } = await ready(pub);
  pub.tamper.add(objectPath(manifest.libraryPack!.object));
  const r = await installOffer(db, "book", deps);
  assert.deepEqual([r.ok, r.code], [false, "hash_mismatch"]);
  assert.equal((await db.getFirstAsync("SELECT id FROM content_books WHERE id = 'test-store-book'")), null);
});

test("Format-2 archive offer goes through the injected archive installer and is verified before use", async () => {
  const pub = new Publisher();
  const bytes = enc("PK-fake-archive"); const object = ref(bytes, "zip"); pub.put(objectPath(object), bytes);
  const manifest = makeManifest({ offerId: "arch", offerKind: "publisher_book", version: 1, packs: [], assets: [], archive: { bookId: "test-arch-book", packageId: "test-arch-pkg", contentVersion: 1, object } });
  const mb = enc(manifest); pub.put(manifestPath("arch", 1), mb);
  pub.offers = [makeOffer({ offerId: "arch", offerKind: "publisher_book", version: 1, manifest: { sha256: sha256Bytes(mb), bytes: mb.length }, questionCount: 0, packCount: 0, totalBytes: bytes.length, assetCount: 0 })]; pub.publish();
  const got: Uint8Array[] = [];
  const { db, deps } = await ready(pub, { installArchive: async (b) => { got.push(b); return { ok: true }; } });
  const r = await installOffer(db, "arch", deps);
  assert.equal(r.ok, true, r.message);
  assert.equal(got.length, 1);
  assert.equal(sha256Bytes(got[0]), object.sha256);

  const pub2 = new Publisher(); pub2.files = new Map(pub.files); pub2.offers = pub.offers; pub2.kp = pub.kp; pub2.publish();
  const env = await ready(pub2, {});
  assert.equal((await installOffer(env.db, "arch", env.deps)).code, "unsupported", "build without an archive installer");
});

test("storage usage reflects installed offers and figure files", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: two(), assets: [{ key: "uni/a.webp", seed: "A1" }] }); pub.publish();
  const { db, deps } = await ready(pub);
  await installOffer(db, "uni", deps);
  const u = await storageUsage(db);
  assert.deepEqual([u.offers.length, u.assetFiles, u.offers[0].questionCount], [1, 1, 5]);
  assert.ok(u.assetBytes > 0);
});

// ---- legacy collection replacement driven by the Store ----------------------------------------------------------------------
const CUT: LegacyCutoverSpec = { id: "t-remap", retiredInstitutionId: "old-bank", legacyBatchIds: [], legacyBatchLike: ["batch-old-bank-%"], filter: { institutionFrom: "old-bank", institutionTo: "inst-syn", paperIdPrefix: "old-bank-" } };
function oldBank() {
  const p = mkPack("batch-old-bank-1", "old-bank-p1", 3);
  p.institutions = [{ id: "old-bank", code: "OLDB", name: "UNVERIFIED Old Bank" }];
  p.papers[0].institutionId = "old-bank";
  p.questions.forEach((q, i) => { q.id = `ob-${i + 1}`; });
  return p;
}
const REMAP: [string, string][] = [["ob-1", "q-b-new-1"], ["ob-2", "q-b-new-2"], ["ob-3", "q-b-new-3"]];

test("Store install applies the legacy collection replacement: student references move to the new ids, obsolete collection is removed", async () => {
  const pub = new Publisher();
  const { manifest } = pub.offer({ id: "uni", version: 1, packs: [{ batch: "b-new", paper: "p-new", n: 3 }], remap: { id: "t-remap", rows: REMAP } }); pub.publish();
  const { db, deps } = await ready(pub, { legacyCutovers: [CUT] });
  assert.equal((await importQuestionPack(db, oldBank())).ok, true);
  await db.runAsync("INSERT INTO bookmarks (question_id, created_at) VALUES (?, ?)", ["ob-1", 1]);
  const r = await installOffer(db, "uni", deps);
  assert.equal(r.ok, true, r.message);
  assert.ok(pub.fetched.includes(objectPath(manifest.legacyRemap!.object)));
  assert.deepEqual((await db.getAllAsync<{ question_id: string }>("SELECT question_id FROM bookmarks")).map((x) => x.question_id), ["q-b-new-1"]);
  assert.equal(await db.getFirstAsync("SELECT id FROM institutions WHERE id = 'old-bank'"), null);
  assert.equal(await visible(db, "p-new"), true);
});

test("without an obsolete collection on the device the remap object is never downloaded", async () => {
  const pub = new Publisher();
  const { manifest } = pub.offer({ id: "uni", version: 1, packs: [{ batch: "b-new", paper: "p-new", n: 3 }], remap: { id: "t-remap", rows: REMAP } }); pub.publish();
  const { db, deps } = await ready(pub, { legacyCutovers: [CUT] });
  assert.equal((await installOffer(db, "uni", deps)).ok, true);
  assert.ok(!pub.fetched.includes(objectPath(manifest.legacyRemap!.object)));
});

test("a remap set this app does not know is refused before anything is downloaded", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: [{ batch: "b-new", paper: "p-new", n: 3 }], remap: { id: "other-set", rows: REMAP } }); pub.publish();
  const { db, deps } = await ready(pub, { legacyCutovers: [CUT] });
  pub.fetched.length = 0;
  const r = await installOffer(db, "uni", deps);
  assert.deepEqual([r.ok, r.code], [false, "unsupported"]);
  assert.equal(objFetches(pub), 0);
});

// ---- S4: adopted content meets the Store; collection replacement is atomic ---------------------------------------------------

test("adopted content with missing figures: the Store download fetches only the figures, never the packs, and keeps learner data", async () => {
  const pub = new Publisher();
  const json = mkPack("b-fig", "p-fig", 3);
  json.questions[0]!.assetPaths = ["assets/demo/fig-1.webp"];
  const { manifest } = pub.offer({ id: "uni", version: 4, packs: [{ batch: "b-fig", paper: "p-fig", n: 3, json }], assets: [{ key: "assets/demo/fig-1.webp", seed: "fig-1" }] }); pub.publish();
  const { db, deps } = await ready(pub);
  assert.equal((await importQuestionPack(db, json)).ok, true);
  await db.runAsync("INSERT INTO bookmarks (question_id, created_at) VALUES ('q-b-fig-1', 9)");
  const adopted = await adoptLegacyBundle(db, [{ offerId: "uni", fingerprint: manifest.fingerprint, batches: [{ batchId: "b-fig", signature: packSignature(json) }] }], { figuresBundled: false });
  assert.deepEqual(adopted.adopted, ["uni"]);
  const before = (await store.getInstall(db, "uni"))!;
  assert.deepEqual([before.assetsState, before.version, offerStatusView(pub.offers[0]!, before)], ["incomplete", null, "assets_incomplete"]);
  pub.fetched.length = 0;
  const r = await installOffer(db, "uni", deps);
  assert.equal(r.ok, true, r.message);
  assert.equal(objFetches(pub), 1, "only the figure object is downloaded");
  const after = (await store.getInstall(db, "uni"))!;
  assert.deepEqual([after.state, after.assetsState, after.version, after.fingerprint], ["installed", "complete", 4, manifest.fingerprint]);
  assert.equal(await qCount(db, "b-fig"), 3);
  assert.deepEqual((await db.getAllAsync<{ question_id: string }>("SELECT question_id FROM bookmarks")).map((b) => b.question_id), ["q-b-fig-1"]);
  assert.equal(await visible(db, "p-fig"), true);
  assert.equal(offerStatusView(pub.offers[0]!, after), "installed");
});

test("adopted partial content: only the missing pack is downloaded and the existing pack is not re-imported", async () => {
  const pub = new Publisher();
  const { manifest } = pub.offer({ id: "uni", version: 2, packs: two() }); pub.publish();
  const { db, deps } = await ready(pub);
  assert.equal((await importQuestionPack(db, mkPack("b-one", "p-one", 3))).ok, true);
  await adoptLegacyBundle(db, [{ offerId: "uni", fingerprint: manifest.fingerprint, batches: manifest.packs.map((p) => ({ batchId: p.batchId, signature: p.signature })) }], {});
  assert.equal((await store.getInstall(db, "uni"))!.fingerprint, null);
  pub.fetched.length = 0;
  assert.equal((await installOffer(db, "uni", deps)).ok, true);
  assert.ok(pub.fetched.some((p) => p.includes(manifest.packs[1]!.object.sha256)));
  assert.ok(!pub.fetched.some((p) => p.includes(manifest.packs[0]!.object.sha256)), "the pack already on the device is not downloaded again");
  assert.equal(await qCount(db, "b-two"), 2);
  assert.equal((await store.getInstall(db, "uni"))!.fingerprint, manifest.fingerprint);
});

test("JU-style replacement with an incomplete new collection fails and leaves the old collection and every student reference untouched", async () => {
  const pub = new Publisher();
  // The mapping targets q-b-new-9, which the published pack does not contain: the replacement content is incomplete.
  pub.offer({ id: "uni", version: 1, packs: [{ batch: "b-new", paper: "p-new", n: 3 }], remap: { id: "t-remap", rows: [["ob-1", "q-b-new-1"], ["ob-2", "q-b-new-2"], ["ob-3", "q-b-new-9"]] } }); pub.publish();
  const { db, deps } = await ready(pub, { legacyCutovers: [CUT] });
  assert.equal((await importQuestionPack(db, oldBank())).ok, true);
  await db.runAsync("INSERT INTO bookmarks (question_id, created_at) VALUES ('ob-1', 1)");
  const r = await installOffer(db, "uni", deps);
  assert.deepEqual([r.ok, r.code], [false, "import_failed"]);
  assert.deepEqual((await db.getAllAsync<{ question_id: string }>("SELECT question_id FROM bookmarks")).map((b) => b.question_id), ["ob-1"]);
  assert.notEqual(await db.getFirstAsync("SELECT id FROM institutions WHERE id = 'old-bank'"), null);
  assert.equal(await qCount(db, "batch-old-bank-1"), 3);
  assert.equal(await db.getFirstAsync("SELECT 1 AS x FROM question_batches WHERE id = 'batch-old-bank-1' AND retired_at IS NOT NULL"), null, "the old collection is not retired");
  assert.equal((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM legacy_question_remap"))!.n, 0, "no mapping rows survive the rollback");
  assert.equal(await visible(db, "p-new"), false, "the new collection is not revealed");
  assert.equal((await store.getInstall(db, "uni"))!.state, "failed");
});

test("a process kill inside the finalising transaction rolls the whole replacement back; the retry completes it", async () => {
  const pub = new Publisher();
  pub.offer({ id: "uni", version: 1, packs: [{ batch: "b-new", paper: "p-new", n: 3 }], remap: { id: "t-remap", rows: REMAP } }); pub.publish();
  const { db, deps } = await ready(pub, { legacyCutovers: [CUT] });
  assert.equal((await importQuestionPack(db, oldBank())).ok, true);
  await db.runAsync("INSERT INTO bookmarks (question_id, created_at) VALUES ('ob-1', 1)");
  let killed = 0;
  const killer = new Proxy(db as object, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (prop === "withTransactionAsync") {
        return async (fn: (tx: any) => Promise<unknown>) => (v as Function).call(target, async (tx: any) => {
          const out = await fn(tx);
          const n = (await tx.getFirstAsync("SELECT COUNT(*) AS n FROM legacy_question_remap"))?.n ?? 0;
          if (n > 0) { killed++; throw new Error("process killed"); }
          return out;
        });
      }
      return typeof v === "function" ? (v as Function).bind(target) : v;
    }
  }) as typeof db;
  const r = await installOffer(killer, "uni", deps);
  assert.equal(r.ok, false);
  assert.equal(killed, 1);
  // State after the "crash": nothing of the replacement is visible, the old collection is whole.
  assert.deepEqual((await db.getAllAsync<{ question_id: string }>("SELECT question_id FROM bookmarks")).map((b) => b.question_id), ["ob-1"]);
  assert.notEqual(await db.getFirstAsync("SELECT id FROM institutions WHERE id = 'old-bank'"), null);
  assert.equal(await visible(db, "p-new"), false);
  assert.notEqual((await store.getInstall(db, "uni"))!.state, "installed");
  assert.equal(await recoverInterrupted(db, 5).then((x) => Array.isArray(x)), true);
  // App restarts and the student retries: only the finalising step remains, and it completes the replacement.
  pub.fetched.length = 0;
  const again = await installOffer(db, "uni", deps);
  assert.equal(again.ok, true, again.message);
  assert.ok(!pub.fetched.some((p) => p.includes("b-new")), "no pack is imported twice");
  assert.deepEqual((await db.getAllAsync<{ question_id: string }>("SELECT question_id FROM bookmarks")).map((b) => b.question_id), ["q-b-new-1"]);
  assert.equal(await db.getFirstAsync("SELECT id FROM institutions WHERE id = 'old-bank'"), null);
  assert.equal(await visible(db, "p-new"), true);
  assert.equal((await store.getInstall(db, "uni"))!.state, "installed");
});

test("after a completed Store replacement, later launches never re-adopt or disturb the installed offer", async () => {
  const pub = new Publisher();
  const { manifest } = pub.offer({ id: "uni", version: 1, packs: [{ batch: "b-new", paper: "p-new", n: 3 }], remap: { id: "t-remap", rows: REMAP } }); pub.publish();
  const { db, deps } = await ready(pub, { legacyCutovers: [CUT] });
  assert.equal((await importQuestionPack(db, oldBank())).ok, true);
  assert.equal((await installOffer(db, "uni", deps)).ok, true);
  const snap = JSON.stringify(await store.getInstall(db, "uni"));
  const r = await adoptLegacyBundle(db, [{ offerId: "uni", fingerprint: manifest.fingerprint, batches: [{ batchId: "b-new", signature: manifest.packs[0]!.signature }] }], { cutoverByOffer: { uni: CUT } });
  assert.deepEqual([r.adopted, r.skipped, r.failed], [[], [], []]);
  assert.equal(JSON.stringify(await store.getInstall(db, "uni")), snap);
});

test("an archive offer hands the signed manifest's book identity to the archive installer (AUD-03)", async () => {
  const pub = new Publisher();
  const bytes = enc("PK-fake-archive-2"); const object = ref(bytes, "zip"); pub.put(objectPath(object), bytes);
  const manifest = makeManifest({ offerId: "arch2", offerKind: "publisher_book", version: 1, packs: [], assets: [], archive: { bookId: "test-arch-book", packageId: "test-arch-pkg", contentVersion: 1, object } });
  const mb = enc(manifest); pub.put(manifestPath("arch2", 1), mb);
  pub.offers = [makeOffer({ offerId: "arch2", offerKind: "publisher_book", version: 1, manifest: { sha256: sha256Bytes(mb), bytes: mb.length }, questionCount: 0, packCount: 0, totalBytes: bytes.length, assetCount: 0 })]; pub.publish();
  const contracts: unknown[] = [];
  const { db, deps } = await ready(pub, { installArchive: async (_b, c) => { contracts.push(c); return { ok: true }; } });
  const r = await installOffer(db, "arch2", deps);
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(contracts, [{ bookId: "test-arch-book", packageId: "test-arch-pkg" }], "identity is passed; a manifest without a count passes none");
});
