// S4: existing-user adoption of previously bundled content, startup maintenance and the bundle-policy hook. SYNTHETIC data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { freshDb } from "./helpers.ts";
import { hex, makeOffer } from "./storeFixtures.ts";
import { importQuestionPack, packSignature } from "../src/services/importer.ts";
import { installLibraryPack } from "../src/services/libraryImporter.ts";
import { adoptLegacyBundle, type LegacyOfferEntry } from "../src/services/store/adoption.ts";
import { runStoreMaintenance } from "../src/services/store/maintenance.ts";
import { checkAssets, hasUpdate, offerStatusView, type ObjectStorage } from "../src/services/store/installer.ts";
import { runStartup } from "../src/services/startup.ts";
import { runLegacyCutover, type LegacyCutoverSpec } from "../src/services/legacyCutover.ts";
import * as store from "../src/repositories/store.ts";
import type { SqlDb } from "../src/db/types.ts";

type Db = Awaited<ReturnType<typeof freshDb>>;

function mkPack(batch: string, paper: string, n: number, opts: { tag?: string; figure?: boolean } = {}) {
  const qs = Array.from({ length: n }, (_, i) => ({
    id: `q-${batch}-${i + 1}`, text: `Synthetic ${batch} question ${i + 1} ${opts.tag ?? "v1"}`, type: "single_choice" as const, category: "varsity" as const, subject: "Synthetic",
    options: ["a", "b", "c", "d"].map((id, k) => ({ id, text: `Option ${id}`, order: k + 1 })), correctOptionIds: ["b"],
    ...(opts.figure && i === 0 ? { assetPaths: ["assets/demo/fig-1.webp"] } : {}),
    answerVerificationStatus: "verified" as const, contentVerificationStatus: "verified" as const,
    appearances: [{ paperId: paper, questionNumber: i + 1, pageNumber: 1, sourceDocumentId: `src-${batch}` }], source: { documentId: `src-${batch}`, pageNumber: i + 1, questionNumber: i + 1 }
  }));
  return {
    schemaVersion: 1, batch: { id: batch, category: "varsity", description: "synthetic", sourceDocumentIds: [`src-${batch}`] },
    sourceDocuments: [{ id: `src-${batch}`, filename: `${batch}.json`, sourceType: "structured-data" }],
    institutions: [{ id: "inst-syn", code: "SYN", name: "Synthetic University" }],
    papers: [{ id: paper, institutionId: "inst-syn", category: "varsity", year: 2025, unit: "A" }],
    examRules: [], questions: qs
  };
}

const FP = hex("bundled-snapshot");
const sigOf = (p: ReturnType<typeof mkPack>) => packSignature(p as never);
function uniEntry(offerId: string, packs: ReturnType<typeof mkPack>[], fingerprint = FP): LegacyOfferEntry {
  return { offerId, fingerprint, batches: packs.map((p) => ({ batchId: p.batch.id, signature: sigOf(p) })) };
}
const P1 = () => mkPack("b-one", "p-one", 3);
const P2 = () => mkPack("b-two", "p-two", 2);
async function seed(db: Db, ...packs: ReturnType<typeof mkPack>[]) { for (const p of packs) assert.equal((await importQuestionPack(db, p as never)).ok, true); }
const count = async (db: Db, table: string) => Number((await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))!.n);
/** Order-stable digest of every content and learner table, to prove adoption/maintenance never writes them. */
async function digest(db: Db): Promise<string> {
  const tables = ["questions", "question_options", "question_appearances", "exam_papers", "question_batches", "bookmarks", "session_questions", "session_answers", "source_documents"];
  const out: string[] = [];
  for (const t of tables) out.push(t, JSON.stringify(await db.getAllAsync(`SELECT * FROM ${t} ORDER BY 1, 2`)));
  return out.join("\n");
}
function failOnce(db: Db, match: (sql: string) => boolean, method: "withTransactionAsync" | "getAllAsync" = "withTransactionAsync"): { db: Db; hits: () => number } {
  let hits = 0;
  const proxy = new Proxy(db as object, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (prop === method && method === "withTransactionAsync") return async (fn: never) => { if (hits++ === 0) throw new Error("disk I/O error"); return (v as (f: never) => Promise<unknown>).call(target, fn); };
      if (prop === method) return async (sql: string, ...rest: never[]) => { if (match(sql) && hits++ === 0) throw new Error("database is locked"); return (v as (...a: unknown[]) => Promise<unknown>).call(target, sql, ...rest); };
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    }
  });
  return { db: proxy as Db, hits: () => hits };
}

// ---- fresh install / empty bundle ------------------------------------------------------------------------------------------
test("fresh database: empty bundled manifest and empty map adopt nothing and create no Store rows", async () => {
  const db = await freshDb();
  const r = await runStoreMaintenance(db, { map: [], figuresBundled: false });
  assert.deepEqual([r.recovered, r.errors, r.adoption?.adopted], [[], [], []]);
  assert.equal(await count(db, "store_installs"), 0);
  assert.equal(await count(db, "questions"), 0);
});

test("fresh database with a populated map still adopts nothing (the content is simply not there)", async () => {
  const db = await freshDb();
  const r = await adoptLegacyBundle(db, [uniEntry("ru-x", [P1(), P2()])], {});
  assert.deepEqual([r.adopted, r.skipped, r.failed], [[], [], []]);
  assert.equal(await count(db, "store_installs"), 0);
});

// ---- existing database: exact / partial / changed --------------------------------------------------------------------------
test("existing database, exact match: adopted as installed with the snapshot fingerprint; nothing else is written", async () => {
  const db = await freshDb();
  await seed(db, P1(), P2());
  await db.runAsync("INSERT INTO bookmarks (question_id, created_at) VALUES (?, ?)", ["q-b-one-1", 5]);
  const before = await digest(db);
  const r = await adoptLegacyBundle(db, [uniEntry("uni", [P1(), P2()])], { now: 1000 });
  assert.deepEqual(r.adopted, ["uni"]);
  assert.equal(await digest(db), before, "content and learner tables must be byte-identical");
  const i = (await store.getInstall(db, "uni"))!;
  assert.deepEqual([i.state, i.origin, i.version, i.fingerprint, i.questionCount, i.assetsState, i.offerKind], ["installed", "legacy_bundle", null, FP, 5, "none", "university_collection"]);
  const batches = await store.listInstallBatches(db, "uni");
  assert.deepEqual(batches.map((b) => [b.batchId, b.questionCount, b.paperIds]), [["b-one", 3, ["p-one"]], ["b-two", 2, ["p-two"]]]);
  assert.equal((await store.listEvents(db, 10, "uni"))[0]!.action, "adopt");
  // The catalogue offers identical content: the Store shows it as installed, not as an update.
  const offer = makeOffer({ offerId: "uni", fingerprint: FP, version: 4 });
  assert.equal(hasUpdate(offer, i), false);
  assert.equal(offerStatusView(offer, i), "installed");
});

test("existing database, partial content: adopted without a fingerprint, so the Store offers the update that restores the missing packs", async () => {
  const db = await freshDb();
  await seed(db, P1());
  const r = await adoptLegacyBundle(db, [uniEntry("uni", [P1(), P2()])], {});
  assert.deepEqual(r.adopted, ["uni"]);
  const i = (await store.getInstall(db, "uni"))!;
  assert.equal(i.fingerprint, null);
  assert.equal(i.questionCount, 3);
  assert.deepEqual((await store.listInstallBatches(db, "uni")).map((b) => b.batchId), ["b-one"]);
  const offer = makeOffer({ offerId: "uni", fingerprint: FP, version: 2 });
  assert.equal(hasUpdate(offer, i), true);
  assert.equal(offerStatusView(offer, i), "update_available");
});

test("existing database, changed bundled content (different pack signature): adopted but flagged as an update", async () => {
  const db = await freshDb();
  await seed(db, mkPack("b-one", "p-one", 3, { tag: "old" }), P2());
  await adoptLegacyBundle(db, [uniEntry("uni", [P1(), P2()])], {});
  const i = (await store.getInstall(db, "uni"))!;
  assert.equal(i.fingerprint, null);
  assert.equal(hasUpdate(makeOffer({ offerId: "uni", fingerprint: FP, version: 2 }), i), true);
});

test("retired batches are not adopted (a retired pack is not content the student can use)", async () => {
  const db = await freshDb();
  await seed(db, P1(), P2());
  await db.runAsync("UPDATE question_batches SET retired_at = 1 WHERE id = 'b-two'");
  await adoptLegacyBundle(db, [uniEntry("uni", [P1(), P2()])], {});
  assert.deepEqual((await store.listInstallBatches(db, "uni")).map((b) => b.batchId), ["b-one"]);
  assert.equal((await store.getInstall(db, "uni"))!.fingerprint, null);
});

// ---- existing Store decisions are final ------------------------------------------------------------------------------------
test("an offer that already has a Store row (installed from the Store) is never touched", async () => {
  const db = await freshDb();
  await seed(db, P1(), P2());
  await store.upsertInstall(db, "uni", { offerKind: "university_collection", state: "installed", origin: "store", version: 3, fingerprint: hex("newer"), questionCount: 99, installedAt: 7 }, 7);
  const r = await adoptLegacyBundle(db, [uniEntry("uni", [P1(), P2()])], {});
  assert.deepEqual(r.adopted, []);
  const i = (await store.getInstall(db, "uni"))!;
  assert.deepEqual([i.origin, i.version, i.fingerprint, i.questionCount], ["store", 3, hex("newer"), 99]);
  assert.equal((await store.listInstallBatches(db, "uni")).length, 0);
});

test("a removed offer is not silently re-adopted, even though its rows are still in the database", async () => {
  const db = await freshDb();
  await seed(db, P1(), P2());
  await store.upsertInstall(db, "uni", { offerKind: "university_collection", state: "removed", origin: "legacy_bundle", version: null, fingerprint: null, questionCount: 0 }, 5);
  const r = await adoptLegacyBundle(db, [uniEntry("uni", [P1(), P2()])], {});
  assert.deepEqual([r.adopted, r.failed], [[], []]);
  assert.equal((await store.getInstall(db, "uni"))!.state, "removed");
  assert.equal((await store.listEvents(db, 10, "uni")).filter((e) => e.action === "adopt").length, 0);
});

test("a failed or interrupted Store row is also left alone by adoption (recovery owns it)", async () => {
  const db = await freshDb();
  await seed(db, P1(), P2());
  await store.upsertInstall(db, "uni", { offerKind: "university_collection", state: "installing", origin: "store" }, 1);
  const r = await runStoreMaintenance(db, { map: [uniEntry("uni", [P1(), P2()])], figuresBundled: false, now: 9 });
  assert.deepEqual(r.recovered, ["uni"]);
  assert.deepEqual(r.adoption?.adopted, []);
  assert.equal((await store.getInstall(db, "uni"))!.state, "failed");
});

// ---- JU cutover interplay --------------------------------------------------------------------------------------------------
const CUT: LegacyCutoverSpec = { id: "t-remap", retiredInstitutionId: "old-bank", legacyBatchIds: [], legacyBatchLike: ["batch-old-bank-%"], filter: { institutionFrom: "old-bank", institutionTo: "inst-syn", paperIdPrefix: "old-bank-" } };
function oldBank() {
  const p = mkPack("batch-old-bank-1", "old-bank-p1", 3);
  p.institutions = [{ id: "old-bank", code: "OLDB", name: "UNVERIFIED Old Bank" }];
  p.papers[0]!.institutionId = "old-bank";
  p.questions.forEach((q, i) => { q.id = `ob-${i + 1}`; });
  return p;
}

test("an offer that replaces a legacy collection is not adopted while that collection is still on the device", async () => {
  const db = await freshDb();
  await seed(db, oldBank(), P1());
  const before = await digest(db);
  const r = await adoptLegacyBundle(db, [uniEntry("ju", [P1()])], { cutoverByOffer: { ju: CUT } });
  assert.deepEqual([r.adopted, r.skipped, r.failed], [[], [{ offerId: "ju", reason: "legacy_cutover_pending" }], []]);
  assert.equal(await store.getInstall(db, "ju"), null);
  assert.equal(await digest(db), before, "the old collection stays fully usable");
});

test("the default specs include JU: a pending JU-U collection blocks JU adoption", async () => {
  const db = await freshDb();
  await db.runAsync("INSERT INTO institutions (id, code, name) VALUES ('ju-unverified-bank', 'JUU', 'UNVERIFIED JU')");
  await seed(db, P1());
  const r = await adoptLegacyBundle(db, [uniEntry("ju", [P1()])], {});
  assert.deepEqual(r.skipped.map((s) => s.reason), ["legacy_cutover_pending"]);
});

test("after the old collection is gone (cutover finished) the replacement offer is adopted normally and later launches stay quiet", async () => {
  const db = await freshDb();
  const target = mkPack("b-new", "p-new", 3);
  await seed(db, oldBank(), target);
  const rows: [string, string][] = [["ob-1", "q-b-new-1"], ["ob-2", "q-b-new-2"], ["ob-3", "q-b-new-3"]];
  await db.runAsync("INSERT INTO bookmarks (question_id, created_at) VALUES ('ob-1', 1)");
  assert.deepEqual((await adoptLegacyBundle(db, [uniEntry("ju", [target])], { cutoverByOffer: { ju: CUT } })).adopted, []);
  await runLegacyCutover(db, CUT, { kind: "rows", rows });
  const r1 = await adoptLegacyBundle(db, [uniEntry("ju", [target])], { cutoverByOffer: { ju: CUT } });
  assert.deepEqual(r1.adopted, ["ju"]);
  assert.deepEqual((await db.getAllAsync<{ question_id: string }>("SELECT question_id FROM bookmarks")).map((b) => b.question_id), ["q-b-new-1"]);
  const events = (await store.listEvents(db, 50)).length;
  const r2 = await adoptLegacyBundle(db, [uniEntry("ju", [target])], { cutoverByOffer: { ju: CUT } });
  assert.deepEqual([r2.adopted, r2.skipped, r2.failed], [[], [], []]);
  assert.equal((await store.listEvents(db, 50)).length, events);
});

// ---- idempotence -----------------------------------------------------------------------------------------------------------
test("repeated startup is idempotent: second and third runs change nothing", async () => {
  const db = await freshDb();
  await seed(db, P1(), P2());
  const map = [uniEntry("uni", [P1(), P2()])];
  const first = await runStoreMaintenance(db, { map, figuresBundled: false, now: 100 });
  assert.deepEqual(first.adoption?.adopted, ["uni"]);
  const snapshot = JSON.stringify([await store.listInstalls(db), await store.listInstallBatches(db, "uni"), await store.listEvents(db, 50)]);
  for (let k = 0; k < 2; k++) {
    const again = await runStoreMaintenance(db, { map, figuresBundled: false, now: 200 + k });
    assert.deepEqual([again.adoption?.adopted, again.recovered, again.errors], [[], [], []]);
  }
  assert.equal(JSON.stringify([await store.listInstalls(db), await store.listInstallBatches(db, "uni"), await store.listEvents(db, 50)]), snapshot);
});

// ---- figures ---------------------------------------------------------------------------------------------------------------
test("adopted content whose figures are no longer bundled is marked assets_incomplete; the questions themselves stay intact", async () => {
  const db = await freshDb();
  const p = mkPack("b-fig", "p-fig", 3, { figure: true });
  await seed(db, p);
  const before = await digest(db);
  await adoptLegacyBundle(db, [uniEntry("uni", [p])], { figuresBundled: false });
  const i = (await store.getInstall(db, "uni"))!;
  assert.deepEqual([i.state, i.assetsState], ["installed", "incomplete"]);
  assert.equal(offerStatusView(makeOffer({ offerId: "uni", fingerprint: FP, version: 1 }), i), "assets_incomplete");
  assert.equal(await digest(db), before);
});

test("figures still bundled by this build (--bundle all) or absent from the content do not make an offer incomplete", async () => {
  const db = await freshDb();
  const withFig = mkPack("b-fig", "p-fig", 2, { figure: true });
  const plain = P1();
  await seed(db, withFig, plain);
  await adoptLegacyBundle(db, [uniEntry("fig", [withFig]), uniEntry("plain", [plain])], { figuresBundled: true });
  assert.equal((await store.getInstall(db, "fig"))!.assetsState, "none");
  const db2 = await freshDb();
  await seed(db2, plain);
  await adoptLegacyBundle(db2, [uniEntry("plain", [plain])], { figuresBundled: false });
  assert.equal((await store.getInstall(db2, "plain"))!.assetsState, "none");
});

test("option figures count too, and checkAssets never promotes an adopted offer that has no downloaded figures", async () => {
  const db = await freshDb();
  const p = mkPack("b-opt", "p-opt", 2);
  (p.questions[1]!.options[0] as { assetPaths?: string[] }).assetPaths = ["assets/demo/opt-a.webp"];
  await seed(db, p);
  await adoptLegacyBundle(db, [uniEntry("uni", [p])], { figuresBundled: false });
  assert.equal((await store.getInstall(db, "uni"))!.assetsState, "incomplete");
  const storage: ObjectStorage = { has: async () => true, write: async () => undefined, read: async () => new Uint8Array(), remove: async () => undefined };
  assert.deepEqual(await checkAssets(db, { storage }), []);
  assert.equal((await store.getInstall(db, "uni"))!.assetsState, "incomplete");
});

// ---- learner data / removal ------------------------------------------------------------------------------------------------
test("removing an adopted offer hides its papers but keeps every question row and learner reference", async () => {
  const db = await freshDb();
  await seed(db, P1(), P2());
  await db.runAsync("INSERT INTO bookmarks (question_id, created_at) VALUES ('q-b-one-1', 1)");
  await adoptLegacyBundle(db, [uniEntry("uni", [P1(), P2()])], {});
  const { removeOffer } = await import("../src/services/store/installer.ts");
  const storage: ObjectStorage = { has: async () => false, write: async () => undefined, read: async () => new Uint8Array(), remove: async () => undefined };
  const r = await removeOffer(db, "uni", { fetchBytes: async () => { throw new Error("offline"); }, storage, sha256Bytes: () => "", trustedKeys: [] });
  assert.equal(r.ok, true, r.message);
  const paper = await db.getFirstAsync<{ retired_at: number | null }>("SELECT retired_at FROM exam_papers WHERE id = 'p-one'");
  assert.notEqual(paper!.retired_at, null);
  assert.equal(await count(db, "questions"), 5);
  assert.equal(await count(db, "bookmarks"), 1);
  assert.equal((await store.getInstall(db, "uni"))!.state, "removed");
  // A later launch must not resurrect the removed offer.
  const again = await adoptLegacyBundle(db, [uniEntry("uni", [P1(), P2()])], {});
  assert.deepEqual(again.adopted, []);
  assert.equal((await store.getInstall(db, "uni"))!.state, "removed");
});

// ---- failure / retry -------------------------------------------------------------------------------------------------------
test("an adoption failure writes nothing for that offer, is reported, does not block other offers, and succeeds on retry", async () => {
  const db = await freshDb();
  await seed(db, P1(), P2());
  const map = [uniEntry("one", [P1()]), uniEntry("two", [P2()])];
  const flaky = failOnce(db, () => true);
  const r = await adoptLegacyBundle(flaky.db, map, {});
  assert.deepEqual(r.failed.map((f) => f.offerId), ["one"]);
  assert.match(r.failed[0]!.message, /disk I\/O/);
  assert.deepEqual(r.adopted, ["two"]);
  assert.equal(await store.getInstall(db, "one"), null);
  assert.equal((await store.listEvents(db, 20, "one")).length, 0);
  const retry = await adoptLegacyBundle(db, map, {});
  assert.deepEqual([retry.adopted, retry.failed], [["one"], []]);
  assert.equal((await store.getInstall(db, "one"))!.state, "installed");
});

test("a recovery failure does not stop adoption, is reported, and both retry cleanly", async () => {
  const db = await freshDb();
  await seed(db, P1());
  await store.upsertInstall(db, "stuck", { offerKind: "university_collection", state: "installing", origin: "store" }, 1);
  const flaky = failOnce(db, (sql) => /FROM store_installs/.test(sql), "getAllAsync");
  const r = await runStoreMaintenance(flaky.db, { map: [uniEntry("uni", [P1()])], figuresBundled: false });
  assert.deepEqual(r.errors.map((e) => e.step), ["recover"]);
  assert.deepEqual(r.recovered, []);
  assert.deepEqual(r.adoption?.adopted, ["uni"], "adoption is independent of the failed recovery step");
  assert.equal((await store.getInstall(db, "stuck"))!.state, "installing");
  const retry = await runStoreMaintenance(db, { map: [uniEntry("uni", [P1()])], figuresBundled: false });
  assert.deepEqual([retry.errors, retry.recovered, retry.adoption?.adopted], [[], ["stuck"], []]);
  assert.equal((await store.getInstall(db, "stuck"))!.state, "failed");
});

test("per-offer adoption error surfaces as a maintenance error with its offer id (content still usable)", async () => {
  const db = await freshDb();
  await seed(db, P1());
  const flaky = failOnce(db, () => true);
  const r = await runStoreMaintenance(flaky.db, { map: [uniEntry("uni", [P1()])], figuresBundled: false });
  assert.deepEqual(r.errors.map((e) => [e.step, e.offerId]), [["adopt", "uni"]]);
  assert.equal(await count(db, "questions"), 3);
});

// ---- books -----------------------------------------------------------------------------------------------------------------
function libraryPack(version = 1, n = 4, figure = false) {
  return {
    schemaVersion: 1, kind: "library", publisher: { id: "pub-syn", slug: "syn", name: "Synthetic Press" },
    book: { id: "test-adopt-book", title: "Synthetic Adopt Book", language: "bn", targetCategory: "varsity", contentType: "question_bank", verificationStatus: "unverified", contentVersion: version, licenseStatus: "permission_pending", licenseNote: "Synthetic" },
    sourceDocuments: [{ id: "test-adopt-doc", filename: "x.json", sourceType: "structured-data" }],
    units: [{ id: "test-adopt-u1", kind: "chapter", title: "C1", sortOrder: 1 }],
    questions: Array.from({ length: n }, (_, i) => ({
      id: `test-adopt-q${i + 1}`, text: `Q${i + 1}`, type: "single_choice", category: "varsity", subject: "Physics", unitIds: ["test-adopt-u1"],
      options: ["a", "b", "c", "d"].map((id, k) => ({ id, text: `Opt ${id}`, order: k + 1 })), correctOptionIds: ["b"],
      ...(figure && i === 0 ? { assetPaths: ["assets/demo/book-fig.webp"] } : {}),
      answerVerificationStatus: "unverified", contentVerificationStatus: "unverified", source: { documentId: "test-adopt-doc", pageNumber: i + 1, questionNumber: i + 1 }
    }))
  };
}
const bookEntry = (version = 1, questions = 4): LegacyOfferEntry => ({ offerId: "book", fingerprint: FP, batches: [], bookId: "test-adopt-book", bookVersion: version, bookQuestions: questions });

test("publisher book: an installed book is adopted; exact version/count gets the snapshot fingerprint", async () => {
  const db = await freshDb();
  assert.equal((await installLibraryPack(db, libraryPack() as never)).ok, true);
  const before = await digest(db);
  const r = await adoptLegacyBundle(db, [bookEntry()], {});
  assert.deepEqual(r.adopted, ["book"]);
  const i = (await store.getInstall(db, "book"))!;
  assert.deepEqual([i.offerKind, i.state, i.origin, i.fingerprint, i.questionCount, i.assetsState], ["publisher_book", "installed", "legacy_bundle", FP, 4, "none"]);
  assert.equal(await digest(db), before);
});

test("publisher book: a different edition or question count is adopted without a fingerprint (update available)", async () => {
  const db = await freshDb();
  assert.equal((await installLibraryPack(db, libraryPack(1, 3) as never)).ok, true);
  await adoptLegacyBundle(db, [bookEntry(1, 4)], {});
  assert.equal((await store.getInstall(db, "book"))!.fingerprint, null);
});

test("publisher book with figures is assets_incomplete; a book that is not installed is not adopted", async () => {
  const db = await freshDb();
  assert.deepEqual((await adoptLegacyBundle(db, [bookEntry()], {})).adopted, []);
  assert.equal((await installLibraryPack(db, libraryPack(1, 4, true) as never)).ok, true);
  await adoptLegacyBundle(db, [bookEntry()], { figuresBundled: false });
  assert.equal((await store.getInstall(db, "book"))!.assetsState, "incomplete");
});

// ---- startup wiring --------------------------------------------------------------------------------------------------------
function startupHooks(db: SqlDb, calls: string[], maintenance: (db: SqlDb, now: number) => Promise<unknown>) {
  const counters: Record<string, number> = {};
  return {
    counters,
    hooks: {
      report: () => undefined, yieldToUi: async () => undefined, waitForSetupScreen: async () => undefined,
      syncContent: async () => { calls.push("content"); return []; },
      storeMaintenance: async (d: SqlDb, now: number) => { calls.push("store"); return maintenance(d, now); },
      syncCatalogue: async () => { calls.push("catalogue"); },
      metrics: { span: async (_n: string, fn: () => Promise<unknown>) => fn(), count: (n: string, k = 1) => { counters[n] = (counters[n] ?? 0) + k; }, mark: () => undefined }
    }
  };
}

test("startup runs Store maintenance after the content sync and before the catalogue sync; reported errors are counted, never fatal", async () => {
  const db = await freshDb();
  const calls: string[] = [];
  const t = startupHooks(db, calls, async () => ({ errors: [{ step: "adopt", message: "x" }, { step: "recover", message: "y" }] }));
  const r = await runStartup(db, t.hooks as never);
  assert.deepEqual(calls, ["content", "store", "catalogue"]);
  assert.equal(t.counters["store.maintenance.failed"], 2);
  assert.deepEqual(r.importIssues, []);
});

test("a throwing maintenance hook is counted and the catalogue sync still runs", async () => {
  const db = await freshDb();
  const calls: string[] = [];
  const t = startupHooks(db, calls, async () => { throw new Error("boom"); });
  await runStartup(db, t.hooks as never);
  assert.deepEqual(calls, ["content", "store", "catalogue"]);
  assert.equal(t.counters["store.maintenance.failed"], 1);
});

test("the Store maintenance hook is optional (older callers and tools keep working)", async () => {
  const db = await freshDb();
  const calls: string[] = [];
  const t = startupHooks(db, calls, async () => undefined);
  delete (t.hooks as { storeMaintenance?: unknown }).storeMaintenance;
  await runStartup(db, t.hooks as never);
  assert.deepEqual(calls, ["content", "catalogue"]);
});
