// Host-side benchmark of the work the Store runs after an install / remove / catalogue sync.
//
// HOST ONLY. Wall time here is this machine's Node + in-memory SQLite, NOT an Android device. What transfers is the OPERATION COUNT: on a phone
// every size/exists/uri call is a synchronous native call on the JS thread. Nothing in this file is hardcoded: every number printed is counted.
//
// Baseline fidelity: the "legacy" flow runs the ORIGINAL code of the baseline commit (default: HEAD of the branch point, via `git archive` into a temp
// dir): its checkAssets (no scope, no per-call de-duplication of shared figures) followed by its loadAssetIndex (a uriOf stat per index row).
// The "current" flow is the real production decision (`createStoreChangeHandler` + `createAssetIndexRefresher`). Both run on TWIN databases built by
// the same code, so they start from identical state, and the benchmark asserts both end in the same index.
//
// Usage: node scripts/bench-store-afterchange.ts [--base <git-rev>] [--json <file>] [--immediate-yields] [assets...]     (default assets: 500 2000 8000 15000)
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { openMemoryDb } from "../tests/helpers.ts";
import { migrate } from "../src/db/schema.ts";
import * as store from "../src/repositories/store.ts";
import { createObjectStorage, type FileOps } from "../src/services/store/objectStorage.ts";
import { createAssetIndexRefresher, createStoreChangeHandler } from "../src/services/store/assetIndexRefresher.ts";
import type { DynamicAssetEntry } from "../src/services/store/assetResolver.ts";
import type { SqlDb } from "../src/db/types.ts";

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const baseRev = flag("--base") ?? "f182bb1";
const jsonOut = flag("--json");
const positional = args.filter((a, i) => !a.startsWith("--") && !["--base", "--json"].includes(args[i - 1] ?? "")).map(Number).filter((n) => n > 0);
const SIZES = positional.length ? positional : [500, 2000, 8000, 15000];
const REPS = 5;
// Cooperative yields (`setTimeout(r, 0)`, added so a device never runs a long burst of native stat calls without letting a frame through) are COUNTED here.
// Node clamps setTimeout(…, 0) to ~1 ms, which inflates HOST wall time; `--immediate-yields` swaps them for setImmediate to separate that artefact from real work.
let yieldCount = 0;
const immediateYields = args.includes("--immediate-yields");
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = ((fn: (...a: unknown[]) => void, ms?: number, ...rest: unknown[]) => {
  if (ms === 0) { yieldCount++; if (immediateYields) return setImmediate(fn, ...rest) as unknown as ReturnType<typeof setTimeout>; }
  return realSetTimeout(fn, ms, ...rest);
}) as typeof setTimeout;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

// ---- the baseline: original sources of the base commit ------------------------------------------------------------------------
const repoRoot = execFileSync("git", ["rev-parse", "--show-toplevel"]).toString().trim();
const baseSha = execFileSync("git", ["rev-parse", baseRev], { cwd: repoRoot }).toString().trim();
const legacyDir = mkdtempSync(join(tmpdir(), "bd-bench-legacy-"));
execFileSync("sh", ["-c", `git archive ${baseSha} src | tar -x -C ${legacyDir}`], { cwd: repoRoot });
symlinkSync(join(repoRoot, "node_modules"), join(legacyDir, "node_modules")); // package resolution only
const legacyInstaller = await import(pathToFileURL(join(legacyDir, "src/services/store/installer.ts")).href);
const legacyHousekeeping = await import(pathToFileURL(join(legacyDir, "src/services/store/housekeeping.ts")).href);

// ---- instrumented in-memory disk ----------------------------------------------------------------------------------------------
interface Counters { size: number; exists: number; uri: number; hasCalls: number; uriOfCalls: number; hasShas: Set<string>; uriShas: Set<string>; sql: number }
function makeWorld() {
  const files = new Map<string, number>();
  const c: Counters = { size: 0, exists: 0, uri: 0, hasCalls: 0, uriOfCalls: 0, hasShas: new Set(), uriShas: new Set(), sql: 0 };
  const ops: FileOps = {
    ensureDir() {}, exists(rel) { c.exists++; return files.has(rel); }, size(rel) { c.size++; return files.get(rel) ?? null; },
    write() {}, move() {}, read: () => new Uint8Array(0), remove(rel) { files.delete(rel); }, list: () => [], uri: (rel) => { c.uri++; return `file:///${rel}`; }
  };
  const base = createObjectStorage(ops);
  const storage = {
    ...base,
    has: (r: Parameters<typeof base.has>[0]) => { c.hasCalls++; c.hasShas.add(r.sha256); return base.has(r); },
    uriOf: (r: Parameters<typeof base.uriOf>[0]) => { c.uriOfCalls++; c.uriShas.add(r.sha256); return base.uriOf(r); }
  } as typeof base;
  const reset = () => { yieldCount = 0; c.size = c.exists = c.uri = c.hasCalls = c.uriOfCalls = c.sql = 0; c.hasShas.clear(); c.uriShas.clear(); };
  return { files, c, storage, reset };
}
type World = ReturnType<typeof makeWorld>;

interface Topology { name: string; offers: number; /** fraction of a base offer's own figures that the NEXT offer in the ring also links */ ringShare: number; newFigures: number; newShared: number }
/** "dense-ring": the original benchmark (4 big offers, each sharing 10% with the next). "sparse": 20 offers, one sharing pair, closer to separate university bundles. */
const TOPOLOGIES: Topology[] = [
  { name: "dense-ring (original)", offers: 4, ringShare: 0.1, newFigures: 200, newShared: 20 },
  { name: "sparse (20 offers)", offers: 20, ringShare: 0, newFigures: 200, newShared: 20 }
];

async function build(assets: number, topo: Topology) {
  const db = openMemoryDb(); await migrate(db);
  const w = makeWorld();
  const seen = new Set<string>();
  const addFigure = async (seed: string) => {
    const h = sha(seed);
    if (!seen.has(h)) {
      // The size is fixed BEFORE the first await: figures are registered concurrently (Promise.all), and reading `seen.size` after an await
      // gave the database and the fake disk different sizes, so nearly every file looked missing (the defect of the first version of this benchmark).
      seen.add(h);
      const bytes = 1000 + seen.size;
      w.files.set(`store/objects/${h.slice(0, 2)}/${h}.png`, bytes);
      await store.recordAsset(db, { sha256: h, ext: "png", bytes }, 1);
    }
    return h;
  };
  const install = async (id: string, seeds: string[]) => {
    await store.upsertInstall(db, id, { offerKind: "university_collection", origin: "store", state: "installed", assetsState: "complete", version: 1, questionCount: seeds.length }, 1);
    await store.linkOfferAssets(db, id, await Promise.all(seeds.map(async (s) => ({ key: `${id}/${s}.png`, sha256: await addFigure(s) }))));
  };
  const per = Math.floor(assets / topo.offers);
  const own = (n: number) => Array.from({ length: per }, (_, i) => `o${n}-${i}`);
  for (let n = 0; n < topo.offers; n++) {
    const next = topo.ringShare > 0 ? own((n + 1) % topo.offers).slice(0, Math.floor(per * topo.ringShare)) : [];
    await install(`offer-${n}`, [...own(n), ...next]);
  }
  // The offer being installed LATER (after the startup index is built, like a real install): new figures + `newShared` figures offer-0 already owns.
  const installNew = () => install("offer-new", [...Array.from({ length: topo.newFigures }, (_, i) => `new-${i}`), ...own(0).slice(0, topo.newShared)]);
  const raw = db.raw as unknown as { prepare: (s: string) => unknown };
  const prepare = raw.prepare.bind(raw);
  raw.prepare = (s: string) => { w.c.sql++; return prepare(s); };
  return { db, w, installNew, uniqueFigures: () => seen.size, installedOffers: topo.offers + 1 };
}

const snap = (c: Counters) => ({ size: c.size, exists: c.exists, uri: c.uri, total: c.size + c.exists + c.uri, has: c.hasCalls, hasDistinct: c.hasShas.size, uriOf: c.uriOfCalls, uriOfDistinct: c.uriShas.size, sql: c.sql, yields: yieldCount });

async function timed<T>(fn: () => Promise<T>): Promise<{ ms: number; out: T }> { const t = performance.now(); const out = await fn(); return { ms: performance.now() - t, out }; }

/** What afterChange did at the base commit for EVERY change (operation or catalogue sync): full check, full index (without brand/warm-up, identical in both). */
async function legacyAfterChange(db: SqlDb, w: World): Promise<DynamicAssetEntry[]> {
  await legacyInstaller.checkAssets(db, { storage: w.storage }).catch(() => []);
  return legacyHousekeeping.loadAssetIndex(db, w.storage);
}

async function scenario(assets: number, topo: Topology) {
  // ---- twin worlds, warmed exactly like startup (full index, not measured) ----
  const L = await build(assets, topo); const C = await build(assets, topo);
  const lIndexStart = await legacyHousekeeping.loadAssetIndex(L.db, L.w.storage);
  // Sanity (fails loudly instead of benchmarking a broken world): every offer complete, every linked figure resolvable.
  for (const world of [L, C]) {
    const incomplete = (await store.listInstalls(world.db)).filter((i) => i.assetsState !== "complete");
    const links = (await store.listAssetMap(world.db)).length;
    if (incomplete.length > 0 || (world === L && lIndexStart.length !== links)) throw new Error(`benchmark fixture is unhealthy: ${incomplete.length} incomplete offers, index ${lIndexStart.length}/${links}`);
  }
  let applied: readonly DynamicAssetEntry[] = [];
  const refresher = createAssetIndexRefresher({ storage: C.w.storage, apply: (e) => { applied = e; } });
  await refresher.rebuild(C.db, { full: true });
  const handle = createStoreChangeHandler(refresher);
  const startIndex = applied.length;
  await L.installNew(); await C.installNew(); // the install under test happens now, on top of the warmed startup index

  const result: Record<string, unknown> = { topology: topo.name, baseAssets: assets, uniqueFiguresOnDisk: C.uniqueFigures(), installedOffers: C.installedOffers, indexEntriesAtStart: startIndex, sameStartIndex: lIndexStart.length === startIndex };
  const rowsOf = (label: string, legacy: ReturnType<typeof snap> & { ms: number }, cur: ReturnType<typeof snap> & { ms: number }, extra: Record<string, unknown> = {}) => ({ scenario: label, legacy, current: cur, ...extra });
  const rows: ReturnType<typeof rowsOf>[] = [];

  // A) install of offer-new -------------------------------------------------------------------------------------------------------
  {
    L.w.reset(); const lms: number[] = []; let lSnap = snap(L.w.c); let lIdx: DynamicAssetEntry[] = [];
    for (let r = 0; r < REPS; r++) { L.w.reset(); const t = await timed(() => legacyAfterChange(L.db, L.w)); lms.push(t.ms); if (r === 0) lSnap = snap(L.w.c); lIdx = t.out; }
    let cSnap = snap(C.w.c); const cms: number[] = []; let report: Awaited<ReturnType<typeof refresher.afterOperation>> | null = null;
    // the current flow runs through the real handler; a spy on the refresher result gives offers/full/missing
    const spy = { afterOperation: async (db: SqlDb, id: string | undefined) => { const rep = await refresher.afterOperation(db, id); report = rep; return rep; } };
    const h2 = createStoreChangeHandler(spy);
    for (let r = 0; r < REPS; r++) { C.w.reset(); const t = await timed(() => h2(C.db, { kind: "operation", offerId: "offer-new" })); cms.push(t.ms); if (r === 0) cSnap = snap(C.w.c); }
    const rep = report as unknown as { checked: string[]; changed: string[]; missing: string[]; full: boolean };
    const keys = (xs: readonly DynamicAssetEntry[]) => xs.map((e) => `${e.key}|${e.sha256}`).sort().join();
    rows.push(rowsOf("install offer-new (200 new figures, 20 shared with offer-0)", { ...lSnap, ms: +median(lms).toFixed(1) }, { ...cSnap, ms: +median(cms).toFixed(1) }, {
      legacyOffersChecked: C.installedOffers, currentOffersChecked: rep.checked.length, currentFullRebuild: rep.full, currentMissing: rep.missing.length,
      currentIndexReusedEntries: applied.length - cSnap.uriOfDistinct, sameFinalIndex: keys(lIdx) === keys(applied)
    }));
  }
  // B) catalogue sync (no file changes) ---------------------------------------------------------------------------------------------
  {
    const lms: number[] = []; let lSnap = snap(L.w.c);
    for (let r = 0; r < REPS; r++) { L.w.reset(); const t = await timed(() => legacyAfterChange(L.db, L.w)); lms.push(t.ms); if (r === 0) lSnap = snap(L.w.c); }
    const cms: number[] = []; let cSnap = snap(C.w.c);
    for (let r = 0; r < REPS; r++) { C.w.reset(); const t = await timed(() => handle(C.db, { kind: "catalogue" })); cms.push(t.ms); if (r === 0) cSnap = snap(C.w.c); }
    rows.push(rowsOf("catalogue sync (metadata only)", { ...lSnap, ms: +median(lms).toFixed(1) }, { ...cSnap, ms: +median(cms).toFixed(1) }, { note: "current numbers are MEASURED through createStoreChangeHandler, not assumed" }));
  }
  // C) removal of offer-new ---------------------------------------------------------------------------------------------------------
  {
    for (const world of [L, C]) { await store.unlinkOfferAssets(world.db, "offer-new"); await store.upsertInstall(world.db, "offer-new", { state: "removed", assetsState: "none" }, 2); }
    const lms: number[] = []; let lSnap = snap(L.w.c);
    for (let r = 0; r < REPS; r++) { L.w.reset(); const t = await timed(() => legacyAfterChange(L.db, L.w)); lms.push(t.ms); if (r === 0) lSnap = snap(L.w.c); }
    const cms: number[] = []; let cSnap = snap(C.w.c);
    for (let r = 0; r < REPS; r++) { C.w.reset(); const t = await timed(() => handle(C.db, { kind: "operation", offerId: "offer-new" })); cms.push(t.ms); if (r === 0) cSnap = snap(C.w.c); }
    rows.push(rowsOf("remove offer-new", { ...lSnap, ms: +median(lms).toFixed(1) }, { ...cSnap, ms: +median(cms).toFixed(1) }));
  }
  // D) integrity path: a figure of offer-0 vanished behind the database, then an operation on offer-0 --------------------------------
  {
    const victim = [...C.w.files.keys()].find((k) => k.includes(sha("o0-1")));
    for (const world of [L, C]) world.w.files.delete(victim!);
    const lms: number[] = []; let lSnap = snap(L.w.c);
    for (let r = 0; r < REPS; r++) { L.w.reset(); const t = await timed(() => legacyAfterChange(L.db, L.w)); lms.push(t.ms); if (r === 0) lSnap = snap(L.w.c); }
    let report: { full: boolean; missing: string[] } | null = null;
    const spy = { afterOperation: async (db: SqlDb, id: string | undefined) => { const rep = await refresher.afterOperation(db, id); if (!report) report = rep; return rep; } };
    const h3 = createStoreChangeHandler(spy);
    C.w.reset(); const t0 = await timed(() => h3(C.db, { kind: "operation", offerId: "offer-0" })); const cSnap = snap(C.w.c);
    const stale = applied.some((e) => e.sha256 === sha("o0-1"));
    rows.push(rowsOf("integrity: one figure of offer-0 vanished, operation on offer-0", { ...lSnap, ms: +median(lms).toFixed(1) }, { ...cSnap, ms: +t0.ms.toFixed(1) }, { currentFullRebuild: (report as unknown as { full: boolean }).full, vanishedFigureStillInIndex: stale }));
  }
  result.rows = rows;
  return result;
}

const all: Record<string, unknown>[] = [];
for (const topo of TOPOLOGIES) for (const n of SIZES) all.push(await scenario(n, topo));

const flat = all.flatMap((s) => (s.rows as { scenario: string; legacy: Record<string, number>; current: Record<string, number> }[]).map((r) => ({
  topology: s.topology, baseAssets: s.baseAssets, scenario: r.scenario.split(" (")[0],
  "legacy size/exists/uri": `${r.legacy.size}/${r.legacy.exists}/${r.legacy.uri}`, "current size/exists/uri": `${r.current.size}/${r.current.exists}/${r.current.uri}`,
  legacyTotal: r.legacy.total, currentTotal: r.current.total, "has L→C": `${r.legacy.has}→${r.current.has}`, "uriOf L→C": `${r.legacy.uriOf}→${r.current.uriOf}`,
  "sql L→C": `${r.legacy.sql}→${r.current.sql}`, "yields L→C": `${r.legacy.yields}→${r.current.yields}`, "host ms L→C": `${r.legacy.ms}→${r.current.ms}`
})));
console.table(flat);
const meta = { baselineCommit: baseSha, reps: REPS, immediateYields, note: "HOST-ONLY measurement (Node + in-memory SQLite). Not an Android measurement.", node: process.version };
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ meta, scenarios: all }, (_k, v) => (v instanceof Set ? [...v] : v), 2));
console.log(JSON.stringify(meta));
