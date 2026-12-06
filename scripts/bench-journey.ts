// Host-side NAVIGATION-JOURNEY benchmark: Home -> Varsity -> University -> Paper -> Flash setup, run SEQUENTIALLY on ONE connection, the way a
// student actually moves through the app (node:sqlite, the real repository functions, the realistic Store-sized database).
//
// scripts/bench-runtime.ts measures each screen on its own fresh connection, so every screen there pays the shared index build as "cold".
// That overstates what a student sees: the build is paid ONCE and shared. This script measures the journey as a whole and separates:
//
//   COLD     first visit on a fresh connection (statement/page caches empty, nothing memoised): the first launch, or the first visit after a Store install.
//   WARMED   the same first visit, but the background warm-up (src/services/catalogueWarmup.ts) already ran while the student was reading Home.
//            The warm-up itself is reported separately as BACKGROUND time: it is off the critical path but not free.
//   REVISIT  the same journey again on the same connection (a later visit).
//   AFTER-USER-WRITE / AFTER-CONTENT-WRITE   what a bookmark (user data) or an install (content) does to the caches.
//
// Every number is HOST time on this machine. A phone is several times slower (and each uriOf/has is a synchronous native call there): read the
// RATIOS and the step shape, not the absolute milliseconds. No device was measured; `environment` records that in the output.
//
//   node scripts/bench-runtime.ts --build          # once: build the realistic database (BENCH_DB, default /tmp/bd-bench/realistic.db)
//   node scripts/bench-journey.ts [--runs=5] [--out=file.json]
//
// The script only uses functions that exist in the checkout it runs in, so it can also be run against an older revision for a true "before".
import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, cpus, platform, arch, tmpdir } from "node:os";
import { join } from "node:path";
import { openNodeDb } from "./lib/node-sqlite-db.mjs";
import * as content from "../src/repositories/content.ts";
import * as sessions from "../src/repositories/sessions.ts";
import * as userData from "../src/repositories/userData.ts";

const arg = (n: string, d: string) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? "").split("=")[1] ?? d;
const runs = Number(arg("runs", "5"));
const outFile = arg("out", "");
const dbPath = process.env.BENCH_DB ?? "/tmp/bd-bench/realistic.db";
if (!existsSync(dbPath)) { console.error(`No realistic database at ${dbPath}. Run: node scripts/bench-runtime.ts --build`); process.exit(2); }

type Db = ReturnType<typeof openNodeDb>;
const c = content as unknown as Record<string, ((...a: unknown[]) => Promise<unknown>) | undefined>;
const fn = (name: string) => { const f = c[name]; if (!f) throw new Error(`content.${name} missing`); return f; };

const tmp = mkdtempSync(join(tmpdir(), "bench-journey-"));
const file = join(tmp, "app.db");
copyFileSync(dbPath, file);
const probe = openNodeDb(file);
const pick = (sql: string) => (probe.raw.prepare(sql).get() as Record<string, string | number> | undefined);
const bigInst = pick(`SELECT p.institution_id AS id, COUNT(DISTINCT a.question_id) AS n FROM question_appearances a JOIN exam_papers p ON p.id = a.paper_id WHERE p.retired_at IS NULL AND p.category = 'varsity' GROUP BY p.institution_id ORDER BY n DESC LIMIT 1`);
const bigPaper = pick(`SELECT a.paper_id AS id, COUNT(*) AS n FROM question_appearances a JOIN exam_papers p ON p.id = a.paper_id WHERE p.retired_at IS NULL AND p.institution_id = '${bigInst?.id}' GROUP BY a.paper_id ORDER BY n DESC LIMIT 1`);
const aQuestion = String(pick("SELECT id FROM questions LIMIT 1")?.id);
probe.raw.close();
const instId = String(bigInst?.id); const paperId = String(bigPaper?.id);

// ---- the journey: one entry per screen, in the order a student opens them -------------------------------------------------------------------
const homeFirst = c.catalogueSize ? "catalogueSize" : "contentTotals"; // HEAD's Home waited for contentTotals (the full eligibility pass)
const STEPS: [string, (db: Db) => Promise<unknown>][] = [
  ["1 HOME first paint", async (db) => { await fn(homeFirst)(db); await sessions.getActiveExam(db); await userData.getProfile(db); }],
  ["2 HOME eligible count (deferred)", async (db) => { if (c.eligibleTotal) await fn("eligibleTotal")(db); }],
  ["3 VARSITY list", async (db) => { await fn("countEligible")(db, { category: "varsity" }); await fn("listInstitutions")(db, "varsity"); }],
  ["4 UNIVERSITY papers + patterns", async (db) => { await fn("listPapersByInstitutions")(db, { institutionIds: [instId], category: "varsity" }); await fn("listExamPatterns")(db, [instId], false); }],
  ["5 PAPER open", async (db) => {
    await fn("listPapers")(db, { paperId }); await fn("getPaperRule")(db, paperId); await fn("countReviewCandidates")(db, { paperId });
    const ids = (await fn("listPaperQuestionIds")(db, paperId, 20, 0)) as string[];
    await fn("loadQuestions")(db, ids); await userData.bookmarkedIds(db, ids); await fn("countQuestionsBySubject")(db, { paperId });
  }],
  ["6 FLASH setup (paper scope)", async (db) => { await fn("countFlashPool")(db, { paperId }); await fn("scopeRule")(db, { paperId }, false); await userData.getProfile(db); }],
  ["7 FLASH setup (university scope)", async (db) => { await fn("countFlashPool")(db, { category: "varsity", institutionIds: [instId] }); await fn("scopeRule")(db, { category: "varsity", institutionIds: [instId] }, false); }]
];

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
const r1 = (n: number) => Math.round(n * 10) / 10;
async function timed(db: Db, step: (typeof STEPS)[number]): Promise<number> { const t = performance.now(); await step[1](db); return performance.now() - t; }
async function pass(db: Db, from = 0): Promise<number[]> { const out: number[] = []; for (const s of STEPS.slice(from)) out.push(await timed(db, s)); return out; }

const hasWarmup = await import("../src/services/catalogueWarmup.ts").then((m) => m.warmCatalogue as (db: Db, busy?: () => boolean, idle?: () => Promise<void>) => Promise<void>).catch(() => null);

const acc = { cold: [] as number[][], warmed: [] as number[][], backgroundWarmupMs: [] as number[], revisit: [] as number[][], afterBookmark: [] as number[], afterContentWrite: [] as number[] };
for (let run = 0; run < runs; run++) {
  // COLD: nothing warm, the student taps through at once.
  const cold = openNodeDb(file);
  acc.cold.push(await pass(cold));
  acc.revisit.push(await pass(cold)); // REVISIT on the same connection
  // A user-data write (bookmark) must not cost the catalogue caches anything: re-run Varsity + University.
  await userData.toggleBookmark(cold, aQuestion).catch(() => undefined);
  { const t = performance.now(); await STEPS[2]![1](cold); await STEPS[3]![1](cold); acc.afterBookmark.push(performance.now() - t); }
  // A content write (an install/remove) retires them: the next Varsity visit pays the rebuild (the warm-up is scheduled right after a change).
  await cold.runAsync("UPDATE exam_papers SET title = title WHERE id = ?", [paperId]);
  { const t = performance.now(); await STEPS[2]![1](cold); await STEPS[3]![1](cold); acc.afterContentWrite.push(performance.now() - t); }
  cold.raw.close();

  // WARMED: Home paints, the warm-up runs in the background while the student reads, then the same taps.
  if (hasWarmup) {
    const warmed = openNodeDb(file);
    const first = await timed(warmed, STEPS[0]!); // Home first paint
    const w = performance.now(); await hasWarmup(warmed); acc.backgroundWarmupMs.push(performance.now() - w);
    const rest = await pass(warmed, 1);
    acc.warmed.push([first, ...rest]);
    warmed.raw.close();
  }
}

const col = (rows: number[][], i: number) => median(rows.map((r) => r[i]!));
const table = STEPS.map(([name], i) => ({
  step: name,
  coldMs: r1(col(acc.cold, i)),
  warmedMs: acc.warmed.length ? r1(col(acc.warmed, i)) : null,
  revisitMs: r1(col(acc.revisit, i))
}));
const total = (rows: number[][]) => r1(median(rows.map((r) => r.reduce((a, b) => a + b, 0))));
const summary = {
  environment: { kind: "host (NOT a device)", node: process.version, platform: `${platform()}-${arch()}`, cpu: cpus()[0]?.model ?? "unknown (os.cpus() reports nothing on this host)", cores: availableParallelism(), device: "not measured: a phone is several times slower; compare ratios" },
  database: dbPath, runs, scope: { instId, paperId },
  steps: table,
  journeyTotalMs: { cold: total(acc.cold), warmed: acc.warmed.length ? total(acc.warmed) : null, revisit: total(acc.revisit) },
  homeFirstPaintMs: { cold: r1(col(acc.cold, 0)), warmed: acc.warmed.length ? r1(col(acc.warmed, 0)) : null },
  backgroundWarmupMs: acc.backgroundWarmupMs.length ? r1(median(acc.backgroundWarmupMs)) : null,
  afterBookmarkVarsityPlusUniversityMs: r1(median(acc.afterBookmark)),
  afterContentWriteVarsityPlusUniversityMs: r1(median(acc.afterContentWrite))
};
console.table(table);
console.log(JSON.stringify({ ...summary, steps: undefined }, null, 2));
if (outFile) writeFileSync(outFile, JSON.stringify(summary, null, 2));
rmSync(tmp, { recursive: true, force: true });
