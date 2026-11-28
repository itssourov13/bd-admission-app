// Real-data rehearsal of the JU collection replacement (read-only for the repo; works on a throw-away SQLite file in /tmp).
//   node scripts/ju-cutover-rehearsal.mjs
// 1. Builds a GENUINE schema-v13 database (only migrations v1..v13) holding the OLD collection exactly as committed at git HEAD
//    (old JU + JU-U packs, inserted with plain v13 SQL) plus synthetic student data on old JU-U and kept JU question ids.
// 2. Runs the real v14 migration, then the real seed sync against the real bundled seed + manifest (assets/content/content_seed.db,
//    run `pnpm content:build` first) which performs the real JU cutover.
// 3. Prints measured before/after counts and exits non-zero if any invariant fails. Never touches a production database.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
import { openDbAt } from "../tests/helpers.ts";
import { LATEST_VERSION, MIGRATIONS, migrate } from "../src/db/schema.ts";
import { syncFromSeed } from "../src/services/seedSync.ts";
import { JU_CUTOVER, legacyCutoverPending } from "../src/services/legacyCutover.ts";
import { BUNDLED_MANIFEST } from "../src/content/bundledManifest.ts";

const root = resolve(import.meta.dirname, "..");
const seedFile = join(root, "assets/content/content_seed.db");
if (!existsSync(seedFile)) { console.error("seed missing; run pnpm content:build"); process.exit(2); }
const git = (...a) => execFileSync("git", a, { cwd: root, maxBuffer: 1 << 28 }).toString("utf8");

const files = git("ls-tree", "-r", "--name-only", "HEAD", "data/question-packs").split("\n").filter((f) => /\/ju-[^/]*\.json$/.test(f));
const oldPacks = files.map((f) => JSON.parse(git("show", "HEAD:" + f)));
const oldJuU = oldPacks.filter((p) => p.batch.id.startsWith("batch-ju-unverified-"));
const oldJu = oldPacks.filter((p) => !p.batch.id.startsWith("batch-ju-unverified-"));
const count = (pk) => pk.reduce((n, p) => n + p.questions.length, 0);
console.log(`HEAD old collection: JU ${oldJu.length} packs / ${count(oldJu)} q, JU-U ${oldJuU.length} packs / ${count(oldJuU)} q`);

const dir = mkdtempSync(join(tmpdir(), "ju-rehearsal-"));
try {
  const db = openDbAt(join(dir, "user.db"));
  assert.equal(await migrate(db, MIGRATIONS.filter((m) => m.version <= 13)), 13);
  const run = (sql, ...a) => db.raw.prepare(sql).run(...a);
  const all = (sql, ...a) => db.raw.prepare(sql).all(...a).map((r) => ({ ...r }));
  const n = (sql, ...a) => Number(Object.values(db.raw.prepare(sql).get(...a))[0]);
  db.raw.exec("BEGIN");
  for (const p of oldPacks) {
    for (const i of p.institutions ?? []) run("INSERT OR IGNORE INTO institutions (id, code, name) VALUES (?, ?, ?)", i.id, i.code, i.name);
    run("INSERT INTO question_batches (id, category, description, schema_version, imported_at, updated_at, import_count, pack_signature) VALUES (?, ?, ?, 1, 1, 1, 1, ?)", p.batch.id, p.batch.category, p.batch.description ?? null, "old-" + p.batch.id);
    for (const s of p.sourceDocuments ?? []) run("INSERT OR IGNORE INTO source_documents (id, batch_id, filename, source_type) VALUES (?, ?, ?, ?)", s.id, p.batch.id, s.filename, s.sourceType);
    for (const x of p.papers ?? []) run("INSERT OR IGNORE INTO exam_papers (id, institution_id, category, year, academic_session, unit, title) VALUES (?, ?, ?, ?, ?, ?, ?)", x.id, x.institutionId, x.category, x.year, x.academicSession ?? null, x.unit ?? null, x.title ?? null);
    for (const e of p.examRules ?? []) run("INSERT OR IGNORE INTO exam_rules (id, paper_id, correct_marks, incorrect_penalty, unanswered_marks, duration_seconds, total_questions, verification_status, source_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", e.id, e.paperId, e.correctMarks ?? null, e.incorrectPenalty ?? null, e.unansweredMarks ?? null, e.durationSeconds ?? null, e.totalQuestions ?? null, e.verificationStatus, e.sourceNote ?? null);
    for (const q of p.questions) {
      run("INSERT INTO questions (id, batch_id, category, text, type, subject, topic, answer_status, content_status, explanation, content_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", q.id, p.batch.id, q.category, q.text, q.type, q.subject ?? null, q.topic ?? null, q.answerVerificationStatus, q.contentVerificationStatus, q.explanation ?? null, "old-hash");
      const correct = new Set(q.correctOptionIds ?? []);
      for (const o of q.options) run("INSERT INTO question_options (question_id, option_key, text, sort_order, is_correct) VALUES (?, ?, ?, ?, ?)", q.id, o.id, o.text, o.order, correct.has(o.id) ? 1 : 0);
      if (q.source) run("INSERT INTO question_sources (question_id, source_document_id, page_number, question_number) VALUES (?, ?, ?, ?)", q.id, q.source.documentId, q.source.pageNumber ?? null, q.source.questionNumber ?? null);
      for (const a of q.appearances ?? []) run("INSERT OR IGNORE INTO question_appearances (question_id, paper_id, question_number, page_number, source_document_id) VALUES (?, ?, ?, ?, ?)", q.id, a.paperId, a.questionNumber ?? null, a.pageNumber ?? null, a.sourceDocumentId ?? null);
    }
  }
  db.raw.exec("COMMIT");

  // Synthetic student data: JU-U ids (to be remapped) and old JU ids (which keep their identity when the new pack reuses them).
  const juU = oldJuU.flatMap((p) => p.questions.map((q) => q.id));
  const ju = oldJu.flatMap((p) => p.questions.map((q) => q.id));
  const picks = [...juU.filter((_, i) => i % 11 === 0), ...ju.filter((_, i) => i % 7 === 0)];
  db.raw.exec("BEGIN");
  picks.forEach((id, i) => {
    run("INSERT INTO bookmarks (question_id, created_at) VALUES (?, ?)", id, 1000 + i);
    if (i % 3 === 0) run("INSERT INTO question_issue_reports (id, question_id, issue_types_json, details, surface, question_snapshot_json, created_at, updated_at) VALUES (?, ?, '[\"typo\"]', 'd', 'flash', '{}', 1, 2)", "r" + i, id);
  });
  run("INSERT INTO practice_sessions (id, mode, status, filter_json, started_at) VALUES ('sA', 'flash', 'completed', '{\"institutionId\":\"ju-unverified-bank\"}', 1), ('sB', 'exam', 'completed', '{\"institutionId\":\"ju\"}', 2)");
  picks.slice(0, 400).forEach((id, i) => {
    const sid = i % 2 ? "sA" : "sB";
    run("INSERT INTO session_questions (session_id, position, question_id) VALUES (?, ?, ?)", sid, i, id);
    run("INSERT INTO session_answers (session_id, position, question_id, selected_keys, outcome) VALUES (?, ?, ?, '[\"a\"]', 'correct')", sid, i, id);
  });
  db.raw.exec("COMMIT");

  const before = {
    packsJu: n("SELECT COUNT(*) FROM question_batches WHERE id NOT LIKE 'batch-ju-unverified-%'"),
    packsJuU: n("SELECT COUNT(*) FROM question_batches WHERE id LIKE 'batch-ju-unverified-%'"),
    questions: n("SELECT COUNT(*) FROM questions"), juU: n("SELECT COUNT(*) FROM questions WHERE id LIKE 'ju-unverified-%'"),
    bookmarks: n("SELECT COUNT(*) FROM bookmarks"), sq: n("SELECT COUNT(*) FROM session_questions"), sa: n("SELECT COUNT(*) FROM session_answers"), reports: n("SELECT COUNT(*) FROM question_issue_reports")
  };
  assert.equal(before.packsJuU, 84); assert.equal(before.juU, 5011);
  console.log("v13 before:", JSON.stringify(before));

  assert.equal(await migrate(db), LATEST_VERSION);
  assert.equal(n("SELECT COUNT(*) FROM question_batches WHERE retired_at IS NOT NULL"), 0, "v14 migration retires nothing");
  assert.equal(await legacyCutoverPending(db, JU_CUTOVER), true);

  const outcomes = await syncFromSeed(db, { manifest: BUNDLED_MANIFEST, openSeed: async () => ({ path: seedFile, release: async () => undefined }), now: Date.now() });
  const failed = outcomes.filter((o) => o.status === "failed");
  assert.equal(failed.length, 0, JSON.stringify(failed.slice(0, 3)));

  const after = {
    juBatchesActive: n("SELECT COUNT(*) FROM question_batches WHERE id LIKE 'batch-ju-%' AND id NOT LIKE 'batch-ju-unverified-%' AND retired_at IS NULL"),
    juQuestions: n("SELECT COUNT(*) FROM questions q JOIN question_batches b ON b.id = q.batch_id WHERE q.id LIKE 'ju-%' AND b.retired_at IS NULL"),
    juUbatches: n("SELECT COUNT(*) FROM question_batches WHERE id LIKE 'batch-ju-unverified-%'"),
    juUquestions: n("SELECT COUNT(*) FROM questions WHERE id LIKE 'ju-unverified-%'"),
    juUinstitution: n("SELECT COUNT(*) FROM institutions WHERE id = 'ju-unverified-bank'"),
    juUpapers: n("SELECT COUNT(*) FROM exam_papers WHERE id LIKE 'ju-unverified-%' OR institution_id = 'ju-unverified-bank'"),
    juUoptions: n("SELECT COUNT(*) FROM question_options WHERE question_id LIKE 'ju-unverified-%'"),
    juUappearances: n("SELECT COUNT(*) FROM question_appearances WHERE question_id LIKE 'ju-unverified-%'"),
    retiredBatches: n("SELECT COUNT(*) FROM question_batches WHERE retired_at IS NOT NULL"),
    oldJuBatchesLeft: n(`SELECT COUNT(*) FROM question_batches WHERE id IN (${oldJu.map(() => "?").join(",")}) AND id NOT IN (SELECT batch_id FROM questions)`, ...oldJu.map((p) => p.batch.id)),
    answerStatus: all("SELECT answer_status s, COUNT(*) n FROM questions WHERE id LIKE 'ju-%' GROUP BY 1 ORDER BY 1"),
    bookmarks: n("SELECT COUNT(*) FROM bookmarks"), sq: n("SELECT COUNT(*) FROM session_questions"), sa: n("SELECT COUNT(*) FROM session_answers"), reports: n("SELECT COUNT(*) FROM question_issue_reports"),
    refsToMissingQuestions: n("SELECT (SELECT COUNT(*) FROM bookmarks WHERE question_id NOT IN (SELECT id FROM questions)) + (SELECT COUNT(*) FROM session_questions WHERE question_id NOT IN (SELECT id FROM questions)) + (SELECT COUNT(*) FROM session_answers WHERE question_id NOT IN (SELECT id FROM questions))"),
    archived: all("SELECT kind, COUNT(*) n FROM legacy_remap_conflicts GROUP BY 1 ORDER BY 1"),
    userVersion: n("PRAGMA user_version"), foreignKeyViolations: all("PRAGMA foreign_key_check").length, quickCheck: Object.values(db.raw.prepare("PRAGMA quick_check").get())[0],
    cutoverRuns: n("SELECT COUNT(*) FROM legacy_cutover_runs"), pending: await legacyCutoverPending(db, JU_CUTOVER)
  };
  console.log("after launch 1:", JSON.stringify(after));
  assert.equal(after.juBatchesActive, 86); assert.equal(after.juQuestions, 7253);
  for (const k of ["juUbatches", "juUquestions", "juUinstitution", "juUpapers", "juUoptions", "juUappearances", "retiredBatches", "oldJuBatchesLeft", "refsToMissingQuestions", "foreignKeyViolations"]) assert.equal(after[k], 0, k);
  assert.equal(after.bookmarks, before.bookmarks); assert.equal(after.sq, before.sq); assert.equal(after.sa, before.sa); assert.equal(after.reports, before.reports);
  assert.equal(after.userVersion, 14); assert.equal(after.quickCheck, "ok"); assert.equal(after.cutoverRuns, 1); assert.equal(after.pending, false);
  const sf = all("SELECT filter_json f FROM practice_sessions WHERE id = 'sA'")[0].f;
  assert.ok(!sf.includes("ju-unverified"), "session filter rewritten: " + sf);

  // Launch 2: idempotent, seed not needed.
  const snap = JSON.stringify([all("SELECT * FROM bookmarks ORDER BY 1"), all("SELECT * FROM session_questions ORDER BY 1, 2"), n("SELECT COUNT(*) FROM questions")]);
  const again = await syncFromSeed(db, { manifest: BUNDLED_MANIFEST, openSeed: async () => { throw new Error("seed must not be opened"); }, now: Date.now() });
  assert.ok(again.every((o) => o.status === "unchanged"));
  assert.equal(JSON.stringify([all("SELECT * FROM bookmarks ORDER BY 1"), all("SELECT * FROM session_questions ORDER BY 1, 2"), n("SELECT COUNT(*) FROM questions")]), snap);
  console.log("REHEARSAL PASS (launch 2 is a no-op)");
  db.raw.close();
} finally { rmSync(dir, { recursive: true, force: true }); }
