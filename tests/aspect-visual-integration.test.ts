// ASPECT Master QB 2026 visual integration: bundled WebP assets + placement overlay applied to installed package questions.
// The unit tests always run; the real-package round trip is skipped where the external data workspace is absent (CI).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { freshDb } from "./helpers.ts";
import { applyAssetOverlay, applyAssetOverlays } from "../src/services/assetOverlay.ts";
import { replaceOverlay } from "../src/repositories/store.ts";
import { installBookPackage } from "../src/services/bookPackage.ts";
import { sha256Hex } from "../src/services/sha256.ts";
import { countEligible, loadQuestions, practiceQuestionIds } from "../src/repositories/content.ts";
import { finalizeStandardExam, loadExam, persistSelection, startStandardExam } from "../src/services/practiceService.ts";
import type { QuestionView } from "../src/types/domain.ts";
import { contentData } from "./contentRoot.ts";

const ROOT = join(import.meta.dirname, "..");
const OVERLAY = JSON.parse(readFileSync(contentData("asset-overlays", "aspect-master-qb-2026.json"), "utf8"));

/** Placed references per question, exactly what the publisher ships as the offer overlay document (held assets never appear). */
const QUESTION_ASSET_OVERLAYS: Record<string, { assetPaths?: string[]; optionAssetPaths?: Record<string, string[]>; explanationAssetPaths?: string[] }> = Object.fromEntries(
  Object.entries((OVERLAY as { questions: Record<string, Record<string, unknown>> }).questions).map(([id, e]) => [id, Object.fromEntries(Object.entries(e).filter(([k]) => k !== "sourceRecordSha256"))]));
const ASSET_DIR = contentData("question-packs", "assets", "aspect-master-qb-2026");
const PKG = process.env.BD_MASTER_QB_PACKAGE ?? "/home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026/package-v3/aspect-master-qb-2026";
const BOOK_ID = "aspect-varsity-solution-master-qb-science-2026";
const RU09 = "ASP-CHEM2-C02-P379-RU-09";
const COU01 = "ASP-CHEM2-C02-P409-CoU-01";

function view(over: Partial<QuestionView> = {}): QuestionView {
  return {
    id: "Q1", text: "stem", type: "single_choice", category: "varsity", subject: "Chemistry", topic: null,
    answerStatus: "unverified", contentStatus: "unverified", explanation: null, assetPaths: [], explanationAssetPaths: [],
    options: ["a", "b", "c", "d"].map((key, i) => ({ key, text: key.toUpperCase(), order: i + 1, isCorrect: key === "b", assetPaths: [] })),
    appearances: [], ...over
  };
}

test("overlay attaches option images by option id, never by array position, and leaves everything else untouched", () => {
  // Options stored out of display order: the overlay must still land on the option whose key matches.
  const base = view({ options: view().options.slice().reverse() });
  const out = applyAssetOverlay(base, {
    assetPaths: ["assets/ns/stem.webp"], explanationAssetPaths: ["assets/ns/exp.webp"],
    optionAssetPaths: { c: ["assets/ns/c.webp"], z: ["assets/ns/nope.webp"] }
  });
  assert.deepEqual(out.assetPaths, ["assets/ns/stem.webp"]);
  assert.deepEqual(out.explanationAssetPaths, ["assets/ns/exp.webp"]);
  assert.deepEqual(out.options.map((o) => [o.key, o.assetPaths]), [["d", []], ["c", ["assets/ns/c.webp"]], ["b", []], ["a", []]]);
  assert.equal(JSON.stringify(out).includes("nope"), false, "unknown option ids are ignored, not re-homed");
  for (const k of ["id", "text", "answerStatus", "contentStatus", "explanation", "type"] as const) assert.equal(out[k], base[k]);
  assert.deepEqual(out.options.map((o) => [o.key, o.text, o.order, o.isCorrect]), base.options.map((o) => [o.key, o.text, o.order, o.isCorrect]));
  assert.deepEqual(base.assetPaths, [], "input view is not mutated");
});

test("overlay appends after the record's own assets without duplicates; questions without an entry are unchanged", () => {
  const own = view({ assetPaths: ["assets/ns/own.png"] });
  const out = applyAssetOverlay(own, { assetPaths: ["assets/ns/own.png", "assets/ns/new.webp"] });
  assert.deepEqual(out.assetPaths, ["assets/ns/own.png", "assets/ns/new.webp"]);
  const other = view({ id: "OTHER" });
  assert.equal(applyAssetOverlays([other], { Q1: { assetPaths: ["assets/ns/x.webp"] } })[0], other);
});

test("bundled collection: 668 WebP files match the overlay checksums; 662 placed, 6 held, counts as documented", () => {
  const files = readdirSync(ASSET_DIR).sort();
  assert.equal(files.length, 668);
  assert.ok(files.every((f) => f.endsWith(".webp")), "runtime collection holds WebP only (SVG/PNG stay external)");
  const assets = OVERLAY.assets as Record<string, { sha256: string; status: string; placement: string; questionId: string; optionId: string | null }>;
  assert.equal(Object.keys(assets).length, 668);
  for (const [path, meta] of Object.entries(assets)) {
    const buf = readFileSync(contentData("question-packs", path));
    assert.equal(createHash("sha256").update(buf).digest("hex"), meta.sha256, path);
    assert.equal(buf.subarray(0, 4).toString("ascii"), "RIFF", path);
    assert.equal(buf.subarray(8, 12).toString("ascii"), "WEBP", path);
  }
  const held = Object.entries(assets).filter(([, m]) => m.status === "held").map(([p]) => p).sort();
  assert.deepEqual(held, [
    "assets/aspect-master-qb-2026/AVR-CHEM2-C02-P379-RU-09-opt-a.webp", "assets/aspect-master-qb-2026/AVR-CHEM2-C02-P379-RU-09-opt-b.webp",
    "assets/aspect-master-qb-2026/AVR-CHEM2-C02-P379-RU-09-opt-c.webp", "assets/aspect-master-qb-2026/AVR-CHEM2-C02-P379-RU-09-opt-d.webp",
    "assets/aspect-master-qb-2026/AVR-CHEM2-C02-P409-CoU-01-opt-a.webp", "assets/aspect-master-qb-2026/AVR-CHEM2-C02-P409-CoU-01-opt-d.webp"
  ]);
  assert.deepEqual(OVERLAY.counts, { assets: 668, placed: 662, held: 6, stem: 297, option: 128, explanation: 237, questionsWithPlacements: 543, questionsInCollection: 544 });

  // The generated runtime module carries exactly the placed references, and held ones never.
  assert.equal(Object.keys(QUESTION_ASSET_OVERLAYS).length, 543);
  const emitted = Object.values(QUESTION_ASSET_OVERLAYS).flatMap((e) => [...(e.assetPaths ?? []), ...(e.explanationAssetPaths ?? []), ...Object.values(e.optionAssetPaths ?? {}).flat()]);
  assert.equal(emitted.length, 662);
  assert.equal(new Set(emitted).size, 662);
  for (const p of held) assert.equal(emitted.includes(p), false, p);
  assert.equal(QUESTION_ASSET_OVERLAYS[RU09], undefined);
  assert.deepEqual(Object.keys(QUESTION_ASSET_OVERLAYS[COU01]?.optionAssetPaths ?? {}).sort(), ["b", "c"]);
  // No static registry exists any more: placements reach the app only through the Store overlay document (tests/store-overlay.test.ts).
  assert.equal(existsSync(join(ROOT, "src/content/questionAssets.ts")), false);
  assert.equal(existsSync(join(ROOT, "src/content/questionAssetOverlays.ts")), false);
});

const pkgPresent = existsSync(join(PKG, "manifest.json"));

test("real Master QB v3 install: visuals reach Browse views for every state; statuses and practice/exam eligibility unchanged",
  { skip: pkgPresent ? false : "external package not present", timeout: 300_000 }, async () => {
  const db = await freshDb();
  const r = await installBookPackage(db, { readText: (p) => readFile(join(PKG, p), "utf8") }, sha256Hex);
  assert.deepEqual(r.errors, []);
  const n = async (sql: string): Promise<number> => Number((await db.getFirstAsync<{ n: number }>(sql))?.n ?? 0);

  // Source package records stay asset-free; visuals come from the bundled overlay at read time.
  assert.equal(await n("SELECT COUNT(*) AS n FROM questions WHERE asset_paths IS NOT NULL OR explanation_asset_paths IS NOT NULL"), 0);
  const ids = Object.keys(OVERLAY.questions).concat(RU09).sort();
  // The Store installs the overlay as SQLite rows (store_asset_overlays); the read path below resolves them dynamically.
  await replaceOverlay(db, { offerId: "aspect-master-qb-2026", overlayId: "aspect-master-qb-2026-overlay", bookId: BOOK_ID, contentVersion: 3, sha256: "0".repeat(64), assetCount: 668, placedCount: 662, heldCount: 6, questionCount: 543 },
    Object.keys(QUESTION_ASSET_OVERLAYS).sort().map((questionId) => ({ questionId, json: JSON.stringify(QUESTION_ASSET_OVERLAYS[questionId]) })));
  const views = new Map((await loadQuestions(db, ids)).map((v) => [v.id, v]));
  assert.equal(views.size, 544);

  const raw = new Map<string, { answer_status: string; content_status: string; practice_gate: string; explanation_verification: string | null }>();
  for (const row of await db.getAllAsync<{ id: string; answer_status: string; content_status: string; practice_gate: string; explanation_verification: string | null }>(
    `SELECT id, answer_status, content_status, practice_gate, explanation_verification FROM questions WHERE id IN (${ids.map(() => "?").join(",")})`, ids)) raw.set(row.id, row);

  let stem = 0, option = 0, explanation = 0, blockedWithVisuals = 0;
  for (const [id, entry] of Object.entries(OVERLAY.questions as Record<string, { assetPaths?: string[]; explanationAssetPaths?: string[]; optionAssetPaths?: Record<string, string[]> }>)) {
    const v = views.get(id)!;
    assert.deepEqual(v.assetPaths, entry.assetPaths ?? [], id);
    assert.deepEqual(v.explanationAssetPaths, entry.explanationAssetPaths ?? [], id);
    for (const o of v.options) assert.deepEqual(o.assetPaths, entry.optionAssetPaths?.[o.key] ?? [], `${id} option ${o.key}`);
    stem += v.assetPaths.length; explanation += v.explanationAssetPaths.length; option += v.options.reduce((s, o) => s + o.assetPaths.length, 0);
    assert.equal(v.answerStatus, raw.get(id)!.answer_status);
    assert.equal(v.contentStatus, raw.get(id)!.content_status);
    if (raw.get(id)!.practice_gate === "blocked") blockedWithVisuals++;
  }
  assert.deepEqual([stem, option, explanation], [297, 128, 237]);
  assert.ok(blockedWithVisuals >= 530, `blocked questions still get their visuals (${blockedWithVisuals})`);

  // Held mappings: nothing placed for RU-09; CoU-01 only on B and C.
  const ru09 = views.get(RU09)!;
  assert.deepEqual([ru09.assetPaths, ru09.explanationAssetPaths, ru09.options.map((o) => o.assetPaths.length)], [[], [], [0, 0, 0, 0]]);
  assert.deepEqual(views.get(COU01)!.options.map((o) => [o.key, o.assetPaths.length]), [["a", 0], ["b", 1], ["c", 1], ["d", 0]]);
  // Explanation image for a question whose source explanation is a figure only: shown, and no text is fabricated.
  const fig = views.get("ASP-MATH2-C06-P669-RU-04")!;
  assert.equal(fig.explanation, null);
  assert.equal(fig.explanationAssetPaths.length, 1);

  // Status/gate totals are exactly the v3 baseline.
  assert.equal(await n("SELECT COUNT(*) AS n FROM questions WHERE answer_status = 'verified'"), 14165);
  assert.equal(await n("SELECT COUNT(*) AS n FROM questions WHERE content_status = 'verified'"), 14104);
  assert.equal(await n("SELECT COUNT(*) AS n FROM questions WHERE practice_gate = 'blocked'"), 1334);
  assert.equal(await n("SELECT COUNT(*) AS n FROM questions WHERE explanation_verification = 'verified'"), 10418);

  // Practice pools (verified-only and provisional) never contain a blocked question, visual or not.
  const blocked = new Set((await db.getAllAsync<{ id: string }>("SELECT id FROM questions WHERE practice_gate = 'blocked'")).map((x) => x.id));
  for (const includeUnverified of [false, true]) {
    const pool = await practiceQuestionIds(db, { bookId: BOOK_ID }, includeUnverified);
    assert.equal(pool.filter((id) => blocked.has(id)).length, 0, `pool includeUnverified=${includeUnverified}`);
  }
  assert.equal(await countEligible(db, { bookId: BOOK_ID }), 13230);

  // Standard Exam / custom practice over the whole book: no blocked question is selected, and an answer for a blocked
  // question cannot be submitted into the session.
  let started = await startStandardExam(db, { bookId: BOOK_ID }, 1_000, undefined, { includeUnverified: true });
  if (!started.ok) started = await startStandardExam(db, { bookId: BOOK_ID }, 1_000, undefined, { includeUnverified: true, custom: { questions: 100, seconds: 3600 } });
  assert.equal(started.ok, true);
  if (!started.ok) return;
  const exam = (await loadExam(db, started.sessionId))!;
  assert.ok(exam.questions.length > 0);
  assert.equal(exam.questions.filter((q) => blocked.has(q.id)).length, 0);
  const blockedVisual = [...blocked].find((id) => QUESTION_ASSET_OVERLAYS[id])!;
  assert.equal(await persistSelection(db, started.sessionId, blockedVisual, ["a"], 2_000), false);
  assert.equal(await persistSelection(db, started.sessionId, exam.questions[0]!.id, [exam.questions[0]!.options[0]!.key], 2_000), true);
  const result = await finalizeStandardExam(db, started.sessionId, "submitted", 3_000);
  assert.ok(result);
});
