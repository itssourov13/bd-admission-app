// Host-side runtime benchmark for the screens a student actually opens (node:sqlite, real repository functions, real content).
// The database is built ONCE from the sibling content repository (every question pack, imported with the app's own importer) and cached at
// $BENCH_DB (default /tmp/bd-bench/realistic.db); each run copies it, so the numbers describe a fully installed Store, not an empty seed.
// Absolute milliseconds are NOT phone numbers (a phone is several times slower); use the before/after RATIOS.
//
//   node scripts/bench-runtime.ts --build            # (re)build the realistic database, print its size
//   node scripts/bench-runtime.ts [--runs=7] [--out=file.json]
//
// "cold" = first execution on a freshly opened connection (statement + page cache empty, i.e. the first visit after launch or after an
// install); "warm" = median of the following runs on the same connection (a later visit).
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { contentDataPath } from "./lib/content-root.mjs";
import { openNodeDb } from "./lib/node-sqlite-db.mjs";
import { migrate } from "../src/db/schema.ts";
import { importQuestionPack } from "../src/services/importer.ts";
import * as content from "../src/repositories/content.ts";
import * as library from "../src/repositories/library.ts";
import * as sessions from "../src/repositories/sessions.ts";
import * as userData from "../src/repositories/userData.ts";
import * as issueReports from "../src/repositories/issueReports.ts";

const arg = (n: string, d: string) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? "").split("=")[1] ?? d;
const runs = Number(arg("runs", "7"));
const outFile = arg("out", "");
const dbPath = process.env.BENCH_DB ?? "/tmp/bd-bench/realistic.db";

async function build(): Promise<void> {
  mkdirSync(join(dbPath, ".."), { recursive: true });
  for (const f of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) rmSync(f, { force: true });
  const db = openNodeDb(dbPath);
  db.raw.exec("PRAGMA journal_mode = WAL");
  await migrate(db);
  const dir = contentDataPath("question-packs");
  const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  const t0 = performance.now();
  let questions = 0;
  for (const f of files) {
    const pack = JSON.parse(readFileSync(join(dir, f), "utf8"));
    await importQuestionPack(db, pack, 1);
    questions += pack.questions?.length ?? 0;
  }
  const ms = performance.now() - t0;
  const n = (sql: string) => Number((db.raw.prepare(sql).get() as { n: number }).n);
  console.log(JSON.stringify({
    packs: files.length, questionsInPacks: questions, importMs: Math.round(ms),
    questions: n("SELECT COUNT(*) AS n FROM questions"), options: n("SELECT COUNT(*) AS n FROM question_options"),
    papers: n("SELECT COUNT(*) AS n FROM exam_papers WHERE retired_at IS NULL"), appearances: n("SELECT COUNT(*) AS n FROM question_appearances")
  }));
  db.raw.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  db.raw.close();
}

if (process.argv.includes("--build") || !existsSync(dbPath)) await build();
if (process.argv.includes("--build")) process.exit(0);

const tmp = mkdtempSync(join(tmpdir(), "bench-runtime-"));
const file = join(tmp, "app.db");
copyFileSync(dbPath, file);
const probe = openNodeDb(file);
const pick = (sql: string) => (probe.raw.prepare(sql).get() as Record<string, string | number> | undefined);
// Representative scopes, chosen from the data: the biggest varsity institution and its biggest paper.
const bigInst = pick(`SELECT p.institution_id AS id, COUNT(DISTINCT a.question_id) AS n FROM question_appearances a JOIN exam_papers p ON p.id = a.paper_id WHERE p.retired_at IS NULL AND p.category = 'varsity' GROUP BY p.institution_id ORDER BY n DESC LIMIT 1`);
const bigPaper = pick(`SELECT a.paper_id AS id, COUNT(*) AS n FROM question_appearances a JOIN exam_papers p ON p.id = a.paper_id WHERE p.retired_at IS NULL AND p.institution_id = '${bigInst?.id}' GROUP BY a.paper_id ORDER BY n DESC LIMIT 1`);
const allInst = (probe.raw.prepare(`SELECT DISTINCT p.institution_id AS id FROM exam_papers p WHERE p.retired_at IS NULL AND p.category = 'varsity'`).all() as { id: string }[]).map((r) => r.id);
probe.raw.close();
const instId = String(bigInst?.id); const paperId = String(bigPaper?.id);

type Db = ReturnType<typeof openNodeDb>;
const journeys: Record<string, (db: Db) => Promise<unknown>> = {
  "HOME  contentTotals+active+profile": async (db) => { await content.contentTotals(db); await sessions.getActiveExam(db); await userData.getProfile(db); },
  "PROFILE  profile+activity+reports": async (db) => { await userData.getProfile(db); await userData.activitySummary(db); await issueReports.countIssueReports(db); },
  "VARSITY  base (eligible + institutions)": async (db) => { await content.countEligible(db, { category: "varsity" }); await content.listInstitutions(db, "varsity"); },
  "UNIVERSITY  papers of biggest university": (db) => content.listPapersByInstitutions(db, { institutionIds: [instId], category: "varsity" }),
  "UNIVERSITY  exam patterns of biggest university": (db) => content.listExamPatterns(db, [instId], false),
  "UNIVERSITY  all-universities eligible count": (db) => content.countEligible(db, { category: "varsity", institutionIds: allInst }),
  "PAPER  browse entry (first page+bookmarks+subject counts)": async (db) => {
    const ids = await content.listPaperQuestionIds(db, paperId, 20, 0);
    await content.loadQuestions(db, ids); await userData.bookmarkedIds(db, ids);
    await content.countQuestionsBySubject(db, { paperId });
  },
  "PAPER  flash setup counts": (db) => content.countFlashPool(db, { paperId }),
  "UNIVERSITY  flash setup counts (university scope)": (db) => content.countFlashPool(db, { category: "varsity", institutionIds: [instId] }),
  "LIBRARY  landing (publishers+books)": async (db) => { await library.listPublishers(db); await library.listAllBooks(db); }
};

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]!;
const r2 = (n: number) => Math.round(n * 100) / 100;
const result: Record<string, { coldMs: number; warmMedianMs: number }> = {};
for (const [name, fn] of Object.entries(journeys)) {
  const db = openNodeDb(file); // fresh connection => cold statement/page caches for this journey
  const t = performance.now(); await fn(db); const cold = performance.now() - t;
  const warm: number[] = [];
  for (let i = 0; i < runs; i++) { const s = performance.now(); await fn(db); warm.push(performance.now() - s); }
  result[name] = { coldMs: r2(cold), warmMedianMs: r2(median(warm)) };
  db.raw.close();
}
const out = { runs, instId, paperId, result };
console.log(JSON.stringify(out, null, 2));
if (outFile) writeFileSync(outFile, JSON.stringify(out, null, 2));
rmSync(tmp, { recursive: true, force: true });
