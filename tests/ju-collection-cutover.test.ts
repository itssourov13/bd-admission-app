import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { openDbAt } from "./helpers.ts";
import { LATEST_VERSION, MIGRATIONS, migrate } from "../src/db/schema.ts";
import { importQuestionPack } from "../src/services/importer.ts";
import { NOOP_METRICS } from "../src/services/perf.ts";
import { buildSeedDatabase } from "../src/services/seedBuilder.ts";
import { syncFromSeed, type SeedHandle } from "../src/services/seedSync.ts";
import {
  JU_CUTOVER, JU_LEGACY_BATCH_IDS, isApprovedLegacyOwner, legacyCutoverPending, runLegacyCutover, type LegacyCutoverSpec
} from "../src/services/legacyCutover.ts";
import { SEED_FORMAT } from "../src/content/seedFormat.ts";
import { BUNDLED_MANIFEST } from "../src/content/bundledManifest.ts";
import type { QuestionPack } from "../src/types/question-pack.ts";
import { contentData } from "./contentRoot.ts";

/**
 * SYNTHETIC replacement scenario shaped like the JU one: a legacy batch whose records are adopted, an obsolete bank that is
 * remapped, an unrelated university. The migration under test is the REAL one: the installation starts at schema v13 (only the
 * v1..v13 migrations are applied, old content and student data are inserted into that database), then the real v14 migration,
 * the real seed sync and the real cutover run.
 */
const SPEC: LegacyCutoverSpec = {
  id: "t-remap", retiredInstitutionId: "old-bank", legacyBatchIds: ["batch-old-a"], legacyBatchLike: ["batch-old-bank-%"],
  filter: { institutionFrom: "old-bank", institutionTo: "newu", paperIdPrefix: "old-bank-" }
};
const NEWU = { id: "newu", code: "NEWU", name: "New University" };
const OLDB = { id: "old-bank", code: "OLDB", name: "UNVERIFIED — Old Bank" };
const OTHER = { id: "other", code: "OTH", name: "Other University" };
const RU = { id: "ru", code: "RU", name: "Rajshahi University" };

function pack(o: { batch: string; inst: typeof NEWU; paper: string; year: number; ids: string[]; rule: "verified" | "unconfigured"; doc: string; answer?: "verified" | "unverified" }): QuestionPack {
  return {
    schemaVersion: 1,
    batch: { id: o.batch, category: "varsity", description: "synthetic", sourceDocumentIds: [o.doc] },
    sourceDocuments: [{ id: o.doc, filename: o.doc + ".json", sourceType: "structured-data" }],
    institutions: [o.inst],
    papers: [{ id: o.paper, institutionId: o.inst.id, category: "varsity", year: o.year, unit: "A" }],
    examRules: [o.rule === "verified"
      ? { id: "rule-" + o.paper, paperId: o.paper, correctMarks: 1, incorrectPenalty: 0.25, unansweredMarks: 0, totalQuestions: o.ids.length, verificationStatus: "verified", sourceNote: "synthetic" }
      : { id: "rule-" + o.paper, paperId: o.paper, verificationStatus: "unconfigured" }],
    questions: o.ids.map((id, i) => ({
      id, text: "Synthetic " + id, type: "single_choice" as const, category: "varsity" as const, subject: "Synthetic",
      options: [{ id: "a", text: "A", order: 1 }, { id: "b", text: "B", order: 2 }],
      correctOptionIds: ["b"], answerVerificationStatus: o.answer ?? "verified", contentVerificationStatus: "verified" as const,
      extractionNote: "note-" + id, explanationSource: "ai_generated", explanationVerification: "unverified",
      appearances: [{ paperId: o.paper, questionNumber: i + 1, pageNumber: 1, sourceDocumentId: o.doc }],
      source: { documentId: o.doc, pageNumber: 1, questionNumber: i + 1 }
    }))
  } as QuestionPack;
}

const OLD_A = () => pack({ batch: "batch-old-a", inst: NEWU, paper: "newu-a-2020", year: 2020, ids: ["nu-1", "nu-2"], rule: "verified", doc: "src-a" });
const OLD_BANK = () => pack({ batch: "batch-old-bank-1", inst: OLDB, paper: "old-bank-p1", year: 2019, ids: ["ob-1", "ob-2", "ob-3"], rule: "unconfigured", doc: "src-ob", answer: "unverified" });
const OTHER_P = () => pack({ batch: "batch-other", inst: OTHER, paper: "other-a-2022", year: 2022, ids: ["ot-1", "ot-2"], rule: "verified", doc: "src-ot" });
const NEW_A = () => pack({ batch: "batch-new-a", inst: NEWU, paper: "newu-a-2020", year: 2020, ids: ["nu-1", "nu-2", "nu-3"], rule: "unconfigured", doc: "src-a" });
const NEW_B = () => pack({ batch: "batch-new-b", inst: NEWU, paper: "newu-b-2021", year: 2021, ids: ["nn-1", "nn-2", "nn-3"], rule: "unconfigured", doc: "src-nb" });
const MAPPING: [string, string][] = [["ob-1", "nn-1"], ["ob-2", "nn-2"], ["ob-3", "nn-3"]];
const MAP = new Map(MAPPING);
const remapId = (id: string): string => MAP.get(id) ?? id;

type FileDb = ReturnType<typeof openDbAt>;
const withTemp = (fn: (dir: string) => Promise<void>) => async () => {
  const dir = mkdtempSync(join(tmpdir(), "bd-cutover-"));
  try { await fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
};
const opener = (file: string) => async (): Promise<SeedHandle> => ({ path: file, release: async () => undefined });
async function buildSeed(dir: string, remaps = true, name = "seed.db") {
  const file = join(dir, name);
  const s = openDbAt(file);
  const manifest = await buildSeedDatabase(s, [NEW_A(), NEW_B(), OTHER_P()], 0, [], remaps ? [{ id: SPEC.id, rows: MAPPING }] : []);
  s.raw.close();
  return { file, manifest, openSeed: opener(file) };
}
const all = (db: FileDb, sql: string, ...p: (string | number)[]) => (db.raw.prepare(sql).all(...p) as Record<string, unknown>[]).map((r) => ({ ...r }));
const one = (db: FileDb, sql: string, ...p: (string | number)[]) => db.raw.prepare(sql).get(...p) as Record<string, number>;
const text = (db: FileDb, sql: string): string => String(Object.values(db.raw.prepare(sql).get() as Record<string, unknown>)[0]);
function integrity(db: FileDb, label: string): void {
  assert.equal(text(db, "PRAGMA quick_check"), "ok", label + " quick_check");
  assert.equal(all(db, "PRAGMA foreign_key_check").length, 0, label + " foreign_key_check");
  assert.equal(Number(text(db, "PRAGMA foreign_keys")), 1, label + " foreign keys stay enforced");
}
const USER_TABLES = ["bookmarks", "practice_sessions", "session_questions", "session_answers", "question_issue_reports", "content_unit_questions"];
const userSnapshot = (db: FileDb) => JSON.stringify(USER_TABLES.map((t) => all(db, `SELECT * FROM ${t} ORDER BY 1, 2`)));
const refCounts = (db: FileDb) => Object.fromEntries(["bookmarks", "practice_sessions", "session_questions", "session_answers", "question_issue_reports", "content_unit_questions"].map((t) => [t, one(db, `SELECT COUNT(*) n FROM ${t}`).n]));
const otherSnapshot = (db: FileDb) => JSON.stringify([
  all(db, "SELECT id, batch_id, category, text, type, subject, answer_status, content_status, explanation FROM questions WHERE batch_id = 'batch-other' ORDER BY id"), all(db, "SELECT * FROM question_options WHERE question_id LIKE 'ot-%' ORDER BY 1, 2"),
  all(db, "SELECT * FROM exam_rules WHERE id LIKE 'rule-other%'"), all(db, "SELECT id FROM question_batches WHERE id = 'batch-other'")
]);
const ruSnapshot = (db: FileDb) => JSON.stringify([
  all(db, "SELECT * FROM question_batches WHERE id LIKE 'batch-ru-%' ORDER BY id"), all(db, "SELECT * FROM questions WHERE batch_id LIKE 'batch-ru-%' ORDER BY id"),
  all(db, "SELECT * FROM source_documents WHERE batch_id LIKE 'batch-ru-%' ORDER BY id")
]);

interface LegacyShape {
  batch: { id: string; category: string; description?: string };
  sourceDocuments: { id: string; filename: string; sourceType: string }[];
  institutions: { id: string; code: string; name: string }[];
  papers: { id: string; institutionId: string; category: string; year: number; unit?: string }[];
  examRules: { id: string; paperId: string; correctMarks?: number; incorrectPenalty?: number; unansweredMarks?: number; totalQuestions?: number; verificationStatus: string; sourceNote?: string }[];
  questions: { id: string; text: string; type: string; category: string; subject?: string; answerVerificationStatus: string; contentVerificationStatus: string;
    options: { id: string; text: string; order: number }[]; correctOptionIds: string[];
    appearances: { paperId: string; questionNumber?: number; pageNumber?: number; sourceDocumentId?: string }[]; source: { documentId: string; pageNumber?: number; questionNumber?: number } }[];
}
/**
 * Inserts a pack the way a v13 build stored it: plain SQL, only columns that exist in schema v13 (no extraction_note /
 * explanation_* — the current importer cannot write to a v13 database, which is exactly why this is not the importer).
 */
function insertLegacyPack(db: FileDb, pk: QuestionPack, now: number): void {
  const L = pk as unknown as LegacyShape;
  const run = (sql: string, ...a: (string | number | null)[]) => db.raw.prepare(sql).run(...a);
  for (const i of L.institutions) run("INSERT OR IGNORE INTO institutions (id, code, name) VALUES (?, ?, ?)", i.id, i.code, i.name);
  run("INSERT INTO question_batches (id, category, description, schema_version, imported_at, updated_at, import_count, pack_signature) VALUES (?, ?, ?, 1, ?, ?, 1, ?)",
    L.batch.id, L.batch.category, L.batch.description ?? null, now, now, "legacy-sig-" + L.batch.id);
  for (const s of L.sourceDocuments) run("INSERT OR IGNORE INTO source_documents (id, batch_id, filename, source_type) VALUES (?, ?, ?, ?)", s.id, L.batch.id, s.filename, s.sourceType);
  for (const p of L.papers) run("INSERT OR IGNORE INTO exam_papers (id, institution_id, category, year, unit) VALUES (?, ?, ?, ?, ?)", p.id, p.institutionId, p.category, p.year, p.unit ?? null);
  for (const e of L.examRules) {
    run("INSERT OR IGNORE INTO exam_rules (id, paper_id, correct_marks, incorrect_penalty, unanswered_marks, total_questions, verification_status, source_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      e.id, e.paperId, e.correctMarks ?? null, e.incorrectPenalty ?? null, e.unansweredMarks ?? null, e.totalQuestions ?? null, e.verificationStatus, e.sourceNote ?? null);
  }
  for (const q of L.questions) {
    run("INSERT INTO questions (id, batch_id, category, text, type, subject, answer_status, content_status, content_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      q.id, L.batch.id, q.category, q.text, q.type, q.subject ?? null, q.answerVerificationStatus, q.contentVerificationStatus, "legacy-hash-" + q.id);
    for (const o of q.options) run("INSERT INTO question_options (question_id, option_key, text, sort_order, is_correct) VALUES (?, ?, ?, ?, ?)", q.id, o.id, o.text, o.order, q.correctOptionIds.includes(o.id) ? 1 : 0);
    run("INSERT INTO question_sources (question_id, source_document_id, page_number, question_number) VALUES (?, ?, ?, ?)", q.id, q.source.documentId, q.source.pageNumber ?? null, q.source.questionNumber ?? null);
    for (const a of q.appearances) run("INSERT INTO question_appearances (question_id, paper_id, question_number, page_number, source_document_id) VALUES (?, ?, ?, ?, ?)", q.id, a.paperId, a.questionNumber ?? null, a.pageNumber ?? null, a.sourceDocumentId ?? null);
  }
}

const V13 = MIGRATIONS.filter((m) => m.version <= 13);
const V14 = MIGRATIONS.filter((m) => m.version <= 14);
/** A GENUINE v13 installation: migrated only to v13, then old content and student data inserted. No v14 object exists yet. */
async function v13Install(dir: string, name = "user.db"): Promise<FileDb> {
  const db = openDbAt(join(dir, name));
  assert.equal(await migrate(db, V13), 13);
  assert.equal(Number(text(db, "PRAGMA user_version")), 13, "fixture really is schema v13");
  assert.ok(!all(db, "PRAGMA table_info(questions)").some((c) => c.name === "extraction_note"), "v14 column must not exist yet");
  assert.equal(all(db, "SELECT name FROM sqlite_master WHERE name IN ('legacy_question_remap', 'legacy_remap_conflicts', 'legacy_cutover_runs')").length, 0, "v14 tables must not exist yet");
  for (const p of [OLD_A(), OLD_BANK(), OTHER_P()]) insertLegacyPack(db, p, 100);
  db.raw.exec(`
    INSERT INTO bookmarks (question_id, created_at) VALUES ('ob-1', 10), ('ob-2', 20), ('nu-1', 30);
    INSERT INTO practice_sessions (id, mode, status, filter_json, started_at, ended_at, finish_reason, result_json) VALUES
      ('s1', 'exam', 'completed', '{"institutionId":"old-bank","paperId":"old-bank-p1","category":"varsity"}', 1000, 2000, 'submitted', '{"correct":1}'),
      ('s2', 'flash', 'completed', '{"institutionIds":["old-bank","other"],"paperIds":["old-bank-p1","other-a-2022"]}', 3000, 4000, 'exited', NULL),
      ('s3', 'flash', 'completed', '{"institutionId":"newu"}', 5000, 6000, 'exited', NULL);
    INSERT INTO session_questions (session_id, position, question_id) VALUES ('s1', 1, 'ob-1'), ('s1', 2, 'ob-3'), ('s1', 3, 'nu-1'), ('s2', 1, 'ob-2');
    INSERT INTO session_answers (session_id, position, question_id, selected_keys, outcome, time_spent_ms, answered_at) VALUES
      ('s1', 1, 'ob-1', '["b"]', 'correct', 1500, 1100), ('s1', 2, 'ob-3', '["a"]', 'incorrect', 900, 1200), ('s1', 3, 'nu-1', '[]', 'unanswered', NULL, NULL), ('s2', 1, 'ob-2', '["b"]', 'correct', 700, 3100);
    INSERT INTO question_issue_reports (id, question_id, issue_types_json, details, surface, question_snapshot_json, created_at, updated_at) VALUES
      ('r1', 'ob-1', '["wrong_answer"]', 'd1', 'flash', '{}', 1, 2), ('r2', 'ob-2', '["typo"]', 'd2-old', 'flash', '{}', 3, 4);
    INSERT INTO content_books (id, publisher_id, title) VALUES ('book1', 'pub-udvash', 'Synthetic Book');
    INSERT INTO content_units (id, book_id, title) VALUES ('u1', 'book1', 'Unit 1');
    INSERT INTO content_unit_questions (unit_id, book_id, question_id, position) VALUES ('u1', 'book1', 'ob-3', 1), ('u1', 'book1', 'nu-2', 2), ('u1', 'book1', 'ob-1', 3);
  `);
  integrity(db, "v13 fixture");
  return db;
}
/** The real v13 -> v14 step; student rows and content ownership must be byte-identical across it. */
async function upgradeToV14(db: FileDb): Promise<void> {
  const students = userSnapshot(db);
  const ownership = JSON.stringify(all(db, "SELECT id, batch_id FROM questions ORDER BY id"));
  const batches = JSON.stringify(all(db, "SELECT id, retired_at FROM question_batches ORDER BY id"));
  // This helper proves the v13 -> v14 step in isolation, so it stops at v14 (later migrations are covered by their own tests).
  assert.equal(await migrate(db, V14), 14);
  assert.equal(Number(text(db, "PRAGMA user_version")), 14);
  assert.ok(all(db, "PRAGMA table_info(questions)").some((c) => c.name === "extraction_note"), "v14 column exists after migration");
  assert.equal(all(db, "SELECT name FROM sqlite_master WHERE name IN ('legacy_question_remap', 'legacy_remap_conflicts', 'legacy_cutover_runs')").length, 3);
  assert.equal(userSnapshot(db), students, "v14 migration touches no student row");
  assert.equal(JSON.stringify(all(db, "SELECT id, batch_id FROM questions ORDER BY id")), ownership);
  assert.equal(JSON.stringify(all(db, "SELECT id, retired_at FROM question_batches ORDER BY id")), batches, "v14 migration retires nothing");
  integrity(db, "after v14 migration");
}
/** What the user did between a launch that imported the new packs and the launch that completes the cutover: collides with the legacy rows. */
function addCollidingState(db: FileDb): void {
  db.raw.exec(`
    INSERT INTO bookmarks (question_id, created_at) VALUES ('nn-2', 5);
    INSERT INTO question_issue_reports (id, question_id, issue_types_json, details, surface, question_snapshot_json, created_at, updated_at) VALUES ('r3', 'nn-2', '["typo"]', 'd3-new', 'browse', '{}', 7, 8);
    INSERT INTO content_unit_questions (unit_id, book_id, question_id, position) VALUES ('u1', 'book1', 'nn-1', 4);`);
}
const BOOM = "CREATE TRIGGER boom BEFORE DELETE ON exam_papers BEGIN SELECT RAISE(ABORT, 'simulated failure'); END;";
function assertOldCollectionGone(db: FileDb): void {
  for (const sql of [
    "SELECT COUNT(*) n FROM questions WHERE id LIKE 'ob-%'", "SELECT COUNT(*) n FROM question_options WHERE question_id LIKE 'ob-%'",
    "SELECT COUNT(*) n FROM question_appearances WHERE question_id LIKE 'ob-%'", "SELECT COUNT(*) n FROM question_sources WHERE question_id LIKE 'ob-%'",
    "SELECT COUNT(*) n FROM question_batches WHERE id IN ('batch-old-a', 'batch-old-bank-1')", "SELECT COUNT(*) n FROM question_batches WHERE retired_at IS NOT NULL",
    "SELECT COUNT(*) n FROM exam_papers WHERE institution_id = 'old-bank'", "SELECT COUNT(*) n FROM exam_rules WHERE paper_id LIKE 'old-bank-%'",
    "SELECT COUNT(*) n FROM institutions WHERE id = 'old-bank'", "SELECT COUNT(*) n FROM source_documents WHERE id = 'src-ob'"
  ]) assert.equal(one(db, sql).n, 0, sql);
}

test("A. fresh install: new collection only, latest schema, no legacy data, no cutover record", withTemp(async (dir) => {
  const seed = await buildSeed(dir);
  const db = openDbAt(join(dir, "fresh.db"));
  assert.equal(await migrate(db), LATEST_VERSION);
  const out = await syncFromSeed(db, { manifest: seed.manifest, openSeed: seed.openSeed, now: 1, legacyCutovers: [SPEC] });
  assert.equal(out.length, 3);
  assert.ok(out.every((o) => o.status === "imported"));
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE id LIKE 'nu-%' OR id LIKE 'nn-%'").n, 6);
  assert.equal(one(db, "SELECT COUNT(*) n FROM institutions WHERE id = 'old-bank'").n, 0);
  assert.equal(one(db, "SELECT COUNT(*) n FROM legacy_cutover_runs").n, 0);
  assert.equal(one(db, "SELECT COUNT(*) n FROM legacy_question_remap").n, 0);
  assert.equal(await legacyCutoverPending(db, SPEC), false);
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE answer_status = 'verified'").n, 8);
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE explanation_source = 'ai_generated' AND extraction_note IS NOT NULL AND explanation_verification = 'unverified'").n, 8);
  assert.equal(Number(text(db, "PRAGMA user_version")), LATEST_VERSION);
  integrity(db, "fresh");
  db.raw.close();
}));

test("B. genuine v13 -> v14 upgrade, one launch: every student reference is remapped, old collection removed, repeat launches are no-ops", withTemp(async (dir) => {
  const seed = await buildSeed(dir);
  const db = await v13Install(dir);
  const otherBefore = otherSnapshot(db);
  const before = {
    refs: refCounts(db),
    bookmarks: all(db, "SELECT question_id, created_at FROM bookmarks ORDER BY question_id"),
    sq: all(db, "SELECT session_id, position, question_id FROM session_questions ORDER BY 1, 2"),
    sa: all(db, "SELECT * FROM session_answers ORDER BY 1, 2"),
    reports: all(db, "SELECT id, question_id, issue_types_json, details FROM question_issue_reports ORDER BY id"),
    members: all(db, "SELECT unit_id, question_id, position FROM content_unit_questions ORDER BY 1, 2")
  };
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions").n, 7);
  assert.equal(one(db, "SELECT COUNT(*) n FROM question_batches WHERE retired_at IS NOT NULL").n, 0);

  await upgradeToV14(db);
  // After the v14 migration alone the old collection is still fully active and the cutover is pending.
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE id LIKE 'ob-%'").n, 3);
  assert.equal(await legacyCutoverPending(db, SPEC), true);

  const out = await syncFromSeed(db, { manifest: seed.manifest, openSeed: seed.openSeed, now: 5000, legacyCutovers: [SPEC] });
  assert.deepEqual(out.map((o) => o.status), ["imported", "imported", "imported"], JSON.stringify(out));

  // Identity: adopted ids keep their rows (now owned by the new batch); the legacy owner batch and the obsolete bank are gone.
  assert.deepEqual(all(db, "SELECT id, batch_id FROM questions WHERE id LIKE 'nu-%' ORDER BY id"), [
    { id: "nu-1", batch_id: "batch-new-a" }, { id: "nu-2", batch_id: "batch-new-a" }, { id: "nu-3", batch_id: "batch-new-a" }
  ]);
  assertOldCollectionGone(db);
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions").n, 8, "only the 3 obsolete questions were removed; 3 new + 2 adopted/new + 2 unrelated + nu-3");
  assert.equal(one(db, "SELECT COUNT(*) n FROM exam_rules WHERE id = 'rule-newu-a-2020' AND verification_status = 'verified' AND correct_marks = 1").n, 1, "verified rule not downgraded");

  // Student data: counts identical, every row equals its pre-migration row with the id remapped, nothing archived but the filters.
  assert.deepEqual(refCounts(db), before.refs);
  assert.deepEqual(all(db, "SELECT question_id, created_at FROM bookmarks ORDER BY question_id"), before.bookmarks.map((b) => ({ ...b, question_id: remapId(String(b.question_id)) })).sort((a, b) => String(a.question_id).localeCompare(String(b.question_id))));
  assert.deepEqual(all(db, "SELECT session_id, position, question_id FROM session_questions ORDER BY 1, 2"), before.sq.map((r) => ({ ...r, question_id: remapId(String(r.question_id)) })));
  assert.deepEqual(all(db, "SELECT * FROM session_answers ORDER BY 1, 2"), before.sa.map((r) => ({ ...r, question_id: remapId(String(r.question_id)) })), "answers, outcomes, timings and flags untouched");
  assert.deepEqual(all(db, "SELECT id, question_id, issue_types_json, details FROM question_issue_reports ORDER BY id"), before.reports.map((r) => ({ ...r, question_id: remapId(String(r.question_id)) })));
  assert.deepEqual(all(db, "SELECT unit_id, question_id, position FROM content_unit_questions ORDER BY 1, 2"), before.members.map((r) => ({ ...r, question_id: remapId(String(r.question_id)) })).sort((a, b) => String(a.question_id).localeCompare(String(b.question_id))));
  assert.deepEqual(all(db, "SELECT kind FROM legacy_remap_conflicts ORDER BY id").map((a) => a.kind), ["session_filter", "session_filter"]);
  // Filters: obsolete institution/papers rewritten, others kept; the original is preserved in the archive.
  assert.deepEqual(JSON.parse(String(one(db, "SELECT filter_json f FROM practice_sessions WHERE id = 's1'").f)), { institutionId: "newu", category: "varsity" });
  assert.deepEqual(JSON.parse(String(one(db, "SELECT filter_json f FROM practice_sessions WHERE id = 's2'").f)), { institutionIds: ["newu", "other"], paperIds: ["other-a-2022"] });
  assert.equal(one(db, "SELECT filter_json = '{\"institutionId\":\"newu\"}' ok FROM practice_sessions WHERE id = 's3'").ok, 1);
  assert.equal(one(db, "SELECT result_json = '{\"correct\":1}' ok FROM practice_sessions WHERE id = 's1'").ok, 1);
  assert.equal(otherSnapshot(db), otherBefore, "unrelated university untouched");
  assert.equal(one(db, "SELECT COUNT(*) n FROM legacy_question_remap WHERE applied_at IS NOT NULL").n, 3);
  const run = JSON.parse(String(one(db, "SELECT summary_json s FROM legacy_cutover_runs").s));
  assert.equal(run.deleted.questions, 3);
  assert.equal(run.remainingReferencesToObsoleteIds, 0);
  assert.equal(run.bookmarks.mergedIntoExisting, 0);
  assert.equal(await legacyCutoverPending(db, SPEC), false);
  integrity(db, "after cutover");

  // Idempotency: second and third launches change nothing (and the fast path does not even open the seed).
  const snap = userSnapshot(db);
  const archived = one(db, "SELECT COUNT(*) n FROM legacy_remap_conflicts").n;
  const counts = JSON.stringify(all(db, "SELECT (SELECT COUNT(*) FROM questions) q, (SELECT COUNT(*) FROM question_batches) b, (SELECT COUNT(*) FROM legacy_cutover_runs) r"));
  let opened = 0;
  const counting = async () => { opened++; return seed.openSeed(); };
  for (const now of [6000, 7000]) {
    const again = await syncFromSeed(db, { manifest: seed.manifest, openSeed: counting, now, legacyCutovers: [SPEC] });
    assert.ok(again.every((o) => o.status === "unchanged"));
  }
  assert.equal(opened, 0);
  assert.equal(userSnapshot(db), snap);
  assert.equal(one(db, "SELECT COUNT(*) n FROM legacy_remap_conflicts").n, archived);
  assert.equal(JSON.stringify(all(db, "SELECT (SELECT COUNT(*) FROM questions) q, (SELECT COUNT(*) FROM question_batches) b, (SELECT COUNT(*) FROM legacy_cutover_runs) r")), counts);
  // Direct re-run of the cutover is a clean no-op as well.
  const again = await runLegacyCutover(db, SPEC, { kind: "rows", rows: MAPPING }, 8000);
  assert.equal(again.legacyQuestionsPresent, 0);
  assert.equal(userSnapshot(db), snap);
  integrity(db, "after repeat launches");
  db.raw.close();
}));

test("B2. remap collisions: bookmark merge, issue-report conflict and library collision are archived in full, never dropped", withTemp(async (dir) => {
  const seed = await buildSeed(dir);
  const db = await v13Install(dir);
  await upgradeToV14(db);
  // Launch 1 imports the new collection but the cutover is interrupted; the user keeps using the app on the new ids meanwhile.
  db.raw.exec(BOOM);
  const first = await syncFromSeed(db, { manifest: seed.manifest, openSeed: seed.openSeed, now: 5000, legacyCutovers: [SPEC] });
  assert.deepEqual(first.filter((o) => o.status === "imported").length, 3);
  assert.equal(first.filter((o) => o.status === "failed").length, 1);
  addCollidingState(db);
  db.raw.exec("DROP TRIGGER boom");
  const refsBefore = refCounts(db);

  const out = await syncFromSeed(db, { manifest: seed.manifest, openSeed: seed.openSeed, now: 6000, legacyCutovers: [SPEC] });
  assert.deepEqual(out.map((o) => o.status), ["unchanged", "unchanged", "unchanged"], JSON.stringify(out));
  assertOldCollectionGone(db);
  assert.deepEqual(all(db, "SELECT question_id, created_at FROM bookmarks ORDER BY question_id"), [
    { question_id: "nn-1", created_at: 10 }, { question_id: "nn-2", created_at: 5 }, { question_id: "nu-1", created_at: 30 }
  ], "merged bookmark keeps the EARLIEST created_at");
  assert.deepEqual(all(db, "SELECT id, question_id FROM question_issue_reports ORDER BY id"), [{ id: "r1", question_id: "nn-1" }, { id: "r3", question_id: "nn-2" }]);
  assert.deepEqual(all(db, "SELECT unit_id, question_id, position FROM content_unit_questions ORDER BY question_id"), [
    { unit_id: "u1", question_id: "nn-1", position: 4 }, { unit_id: "u1", question_id: "nn-3", position: 1 }, { unit_id: "u1", question_id: "nu-2", position: 2 }
  ]);
  const archive = all(db, "SELECT kind, old_question_id, new_question_id, payload_json FROM legacy_remap_conflicts ORDER BY id");
  assert.deepEqual(archive.map((a) => a.kind).sort(), ["bookmark_merged", "issue_report_conflict", "library_membership_conflict", "session_filter", "session_filter"]);
  const rep = archive.find((a) => a.kind === "issue_report_conflict")!;
  assert.deepEqual([rep.old_question_id, rep.new_question_id], ["ob-2", "nn-2"]);
  assert.equal(JSON.parse(String(rep.payload_json)).details, "d2-old", "the colliding old report is archived in full");
  assert.equal(JSON.parse(String(archive.find((a) => a.kind === "library_membership_conflict")!.payload_json)).position, 3);
  // Conservation: every row that left a user table is in the archive.
  const refsAfter = refCounts(db);
  assert.equal(refsAfter.bookmarks, refsBefore.bookmarks - 1);
  assert.equal(refsAfter.question_issue_reports, refsBefore.question_issue_reports - 1);
  assert.equal(refsAfter.content_unit_questions, refsBefore.content_unit_questions - 1);
  assert.equal(refsAfter.session_questions, refsBefore.session_questions);
  assert.equal(refsAfter.session_answers, refsBefore.session_answers);
  const run = JSON.parse(String(one(db, "SELECT summary_json s FROM legacy_cutover_runs").s));
  assert.equal(run.bookmarks.mergedIntoExisting, 1);
  assert.equal(run.issueReports.archivedConflicts, 1);
  assert.equal(run.libraryMembership.archivedConflicts, 1);
  integrity(db, "after collisions");
  db.raw.close();
}));

test("C. failure inside the cutover rolls back everything (no partial cutover); the next launch reopens the seed and completes", withTemp(async (dir) => {
  const seed = await buildSeed(dir);
  const db = await v13Install(dir);
  await upgradeToV14(db);
  const students = userSnapshot(db);
  // Fails LATE in the cutover (after questions/references were already moved/deleted inside the transaction).
  db.raw.exec(BOOM);
  const out = await syncFromSeed(db, { manifest: seed.manifest, openSeed: seed.openSeed, now: 5000, legacyCutovers: [SPEC] });
  const failed = out.filter((o) => o.status === "failed");
  assert.equal(failed.length, 1);
  assert.equal(failed[0]!.batchId, "legacy-cutover:t-remap");
  assert.match(failed[0]!.errors[0]!, /simulated failure/);
  // New packs are present, but the old collection, the student rows and the audit tables are exactly as before the cutover began.
  assert.equal(out.filter((o) => o.status === "imported").length, 3);
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE id LIKE 'ob-%'").n, 3);
  assert.equal(one(db, "SELECT COUNT(*) n FROM question_batches WHERE id = 'batch-old-bank-1' AND retired_at IS NULL").n, 1);
  assert.equal(userSnapshot(db), students, "every student table is byte-identical to its pre-cutover state");
  assert.equal(one(db, "SELECT COUNT(*) n FROM bookmarks WHERE question_id IN ('ob-1', 'ob-2')").n, 2);
  assert.equal(one(db, "SELECT COUNT(*) n FROM session_questions WHERE question_id LIKE 'ob-%'").n, 3);
  assert.equal(one(db, "SELECT COUNT(*) n FROM question_issue_reports WHERE question_id LIKE 'ob-%'").n, 2);
  assert.equal(one(db, "SELECT COUNT(*) n FROM content_unit_questions WHERE question_id LIKE 'ob-%'").n, 2);
  assert.equal(one(db, "SELECT COUNT(*) n FROM practice_sessions WHERE filter_json LIKE '%old-bank%'").n, 2, "session filters not rewritten");
  assert.equal(one(db, "SELECT COUNT(*) n FROM legacy_remap_conflicts").n, 0);
  assert.equal(one(db, "SELECT COUNT(*) n FROM legacy_cutover_runs").n, 0);
  assert.equal(one(db, "SELECT COUNT(*) n FROM legacy_question_remap").n, 0);
  assert.equal(one(db, "SELECT COUNT(*) n FROM exam_papers WHERE institution_id = 'old-bank' AND retired_at IS NOT NULL").n, 0);
  assert.equal(await legacyCutoverPending(db, SPEC), true);
  integrity(db, "after rollback");

  // Retry: every pack signature is already current, yet the pending cutover forces the seed open and it completes.
  db.raw.exec("DROP TRIGGER boom");
  let opened = 0;
  const out2 = await syncFromSeed(db, { manifest: seed.manifest, openSeed: async () => { opened++; return seed.openSeed(); }, now: 6000, legacyCutovers: [SPEC] });
  assert.equal(opened, 1);
  assert.equal(out2.length, 3);
  assert.ok(out2.every((o) => o.status === "unchanged"));
  assertOldCollectionGone(db);
  assert.equal(one(db, "SELECT COUNT(*) n FROM legacy_cutover_runs").n, 1);
  assert.equal(await legacyCutoverPending(db, SPEC), false);
  integrity(db, "after retry");
  db.raw.close();
}));

test("C2. a failing v14 migration rolls back completely and leaves a usable v13 database", withTemp(async (dir) => {
  const db = await v13Install(dir);
  const students = userSnapshot(db);
  const broken = MIGRATIONS.map((m) => (m.version === 14 ? { ...m, sql: m.sql + "\nINSERT INTO table_that_does_not_exist VALUES (1);" } : m));
  await assert.rejects(migrate(db, broken), /table_that_does_not_exist/);
  assert.equal(Number(text(db, "PRAGMA user_version")), 13, "version not advanced");
  assert.ok(!all(db, "PRAGMA table_info(questions)").some((c) => c.name === "extraction_note"), "no partial v14 column");
  assert.equal(all(db, "SELECT name FROM sqlite_master WHERE name LIKE 'legacy_%'").length, 0, "no partial v14 table");
  assert.equal(userSnapshot(db), students);
  integrity(db, "after failed migration");
  await upgradeToV14(db); // the real migration then succeeds on the same database
  db.raw.close();
}));

test("D. a failed pack blocks the cutover: the old collection stays active and untouched; clearing the cause lets the next launch finish", withTemp(async (dir) => {
  const seed = await buildSeed(dir);
  const db = await v13Install(dir);
  await upgradeToV14(db);
  // An ACTIVE foreign owner of nn-1 (not a listed legacy batch) makes the new pack fail.
  const intruder = pack({ batch: "batch-intruder", inst: OTHER, paper: "other-x", year: 2018, ids: ["nn-1"], rule: "unconfigured", doc: "src-x" });
  assert.ok((await importQuestionPack(db, intruder, 100, NOOP_METRICS, [SPEC])).ok);
  const snap = userSnapshot(db);
  const out = await syncFromSeed(db, { manifest: seed.manifest, openSeed: seed.openSeed, now: 5000, legacyCutovers: [SPEC] });
  assert.ok(out.some((o) => o.batchId === "batch-new-b" && o.status === "failed"));
  assert.ok(!out.some((o) => o.batchId.startsWith("legacy-cutover")), "cutover must not run");
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE id LIKE 'ob-%'").n, 3);
  assert.equal(one(db, "SELECT COUNT(*) n FROM question_batches WHERE id = 'batch-old-bank-1' AND retired_at IS NULL").n, 1);
  assert.equal(one(db, "SELECT COUNT(*) n FROM question_batches WHERE id = 'batch-intruder' AND retired_at IS NULL").n, 1);
  assert.equal(one(db, "SELECT COUNT(*) n FROM legacy_cutover_runs").n, 0);
  assert.equal(userSnapshot(db), snap);
  integrity(db, "failed pack");
  // Retiring the intruder is NOT enough (it is not an approved legacy owner) ...
  db.raw.exec("UPDATE question_batches SET retired_at = 1 WHERE id = 'batch-intruder'");
  const stillBlocked = await syncFromSeed(db, { manifest: seed.manifest, openSeed: seed.openSeed, now: 5500, legacyCutovers: [SPEC] });
  assert.ok(stillBlocked.some((o) => o.batchId === "batch-new-b" && o.status === "failed"));
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE id LIKE 'ob-%'").n, 3);
  // ... removing the cause is, and then the cutover completes on the next launch.
  db.raw.exec(`DELETE FROM questions WHERE batch_id = 'batch-intruder'; DELETE FROM exam_rules WHERE id = 'rule-other-x'; DELETE FROM exam_papers WHERE id = 'other-x';
    DELETE FROM source_documents WHERE batch_id = 'batch-intruder'; DELETE FROM question_batches WHERE id = 'batch-intruder';`);
  const done = await syncFromSeed(db, { manifest: seed.manifest, openSeed: seed.openSeed, now: 6000, legacyCutovers: [SPEC] });
  assert.ok(done.every((o) => o.status !== "failed"), JSON.stringify(done));
  assertOldCollectionGone(db);
  assert.deepEqual(all(db, "SELECT question_id FROM bookmarks ORDER BY 1").map((r) => r.question_id), ["nn-1", "nn-2", "nu-1"]);
  integrity(db, "after unblock");
  db.raw.close();
}));

test("E. stored mapping rows and historical archives: compatible rows are kept, incompatible ones refuse and change nothing", withTemp(async (dir) => {
  const db = await v13Install(dir);
  await upgradeToV14(db);
  for (const p of [NEW_A(), NEW_B()]) assert.ok((await importQuestionPack(db, p, 200, NOOP_METRICS, [SPEC])).ok);
  db.raw.exec(`
    INSERT INTO legacy_remap_conflicts (remap_set, kind, old_question_id, new_question_id, payload_json, created_at) VALUES ('t-remap', 'bookmark_merged', 'x', 'y', '{}', 1), ('t-remap', 'issue_report_conflict', 'x', 'y', '{}', 1);
    INSERT INTO legacy_question_remap (remap_set, old_question_id, new_question_id) VALUES ('t-remap', 'ob-1', 'nn-1');`);
  db.raw.exec("INSERT INTO legacy_question_remap (remap_set, old_question_id, new_question_id) VALUES ('t-remap', 'ob-2', 'nn-3')"); // incompatible stored row
  const before = userSnapshot(db);
  await assert.rejects(runLegacyCutover(db, SPEC, { kind: "rows", rows: MAPPING }, 9000), /disagree|stored mapping for ob-2/);
  assert.equal(userSnapshot(db), before);
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE id LIKE 'ob-%'").n, 3);
  db.raw.exec("DELETE FROM legacy_question_remap WHERE old_question_id = 'ob-2'");
  addCollidingState(db);
  const summary = await runLegacyCutover(db, SPEC, { kind: "rows", rows: MAPPING }, 9000);
  assert.equal(summary.bookmarks.mergedIntoExisting, 1, "only this run's archive rows are counted");
  assert.equal(summary.deleted.questions, 3);
  assert.equal(one(db, "SELECT COUNT(*) n FROM legacy_remap_conflicts WHERE kind = 'bookmark_merged'").n, 2);
  const again = await runLegacyCutover(db, SPEC, { kind: "rows", rows: MAPPING }, 9500);
  assert.equal(again.legacyQuestionsPresent, 0);
  assert.equal(again.bookmarks.mergedIntoExisting, 0);
  integrity(db, "existing rows");
  db.raw.close();
}));

test("F. cutover refuses to delete an obsolete question that lives outside the legacy collection", withTemp(async (dir) => {
  const db = await v13Install(dir);
  await upgradeToV14(db);
  for (const p of [NEW_A(), NEW_B()]) assert.ok((await importQuestionPack(db, p, 200, NOOP_METRICS, [SPEC])).ok);
  const rows: [string, string][] = [["ob-1", "nn-1"], ["ob-2", "nn-2"], ["ot-1", "nu-3"]]; // ot-1 belongs to an unrelated university
  const before = userSnapshot(db);
  await assert.rejects(runLegacyCutover(db, SPEC, { kind: "rows", rows }, 9000), /outside the legacy collection|disagree/);
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE id = 'ot-1'").n, 1);
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE id LIKE 'ob-%'").n, 3);
  assert.equal(userSnapshot(db), before);
  db.raw.close();
}));

// ---------------------------------------------------------------------------------------------------------------------
// Ownership isolation: only approved JU legacy owners may hand records over.
// ---------------------------------------------------------------------------------------------------------------------
const RU_QUESTION_OWNER = () => pack({ batch: "batch-ru-old", inst: RU, paper: "ru-a-2015", year: 2015, ids: ["nn-2"], rule: "unconfigured", doc: "src-ru" });
const RU_SOURCE_OWNER = () => pack({ batch: "batch-ru-doc", inst: RU, paper: "ru-a-2016", year: 2016, ids: ["ru-1"], rule: "unconfigured", doc: "src-nb" });

test("O1. adoption from an approved legacy owner succeeds (importer and seed sync), retiring that owner in the same transaction", withTemp(async (dir) => {
  const db = await v13Install(dir);
  await upgradeToV14(db);
  const report = await importQuestionPack(db, NEW_A(), 300, NOOP_METRICS, [SPEC]);
  assert.ok(report.ok, JSON.stringify(report.errors));
  assert.deepEqual(report.adopted, { questions: 2, sourceDocuments: 1 });
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE batch_id = 'batch-new-a'").n, 3);
  assert.equal(one(db, "SELECT COUNT(*) n FROM question_batches WHERE id = 'batch-old-a' AND retired_at = 300").n, 1);
  assert.equal(one(db, "SELECT COUNT(*) n FROM bookmarks WHERE question_id = 'nu-1'").n, 1, "student reference to an adopted question stays valid");
  integrity(db, "importer adoption");
  db.raw.close();
  // Seed path: covered end-to-end by test B (batch-old-a -> batch-new-a).
}));

test("O2. a RETIRED owner outside the JU allowlist (RU question owner) is never adopted from — seed sync and importer", withTemp(async (dir) => {
  const seed = await buildSeed(dir);
  const db = await v13Install(dir);
  await upgradeToV14(db);
  insertLegacyPack(db, RU_QUESTION_OWNER(), 100);
  db.raw.exec("UPDATE question_batches SET retired_at = 50 WHERE id = 'batch-ru-old'");
  const ru = ruSnapshot(db);
  const students = userSnapshot(db);

  const out = await syncFromSeed(db, { manifest: seed.manifest, openSeed: seed.openSeed, now: 5000, legacyCutovers: [SPEC] });
  const nb = out.find((o) => o.batchId === "batch-new-b")!;
  assert.equal(nb.status, "failed");
  assert.match(nb.errors[0]!, /Question nn-2 already exists in batch batch-ru-old/);
  assert.ok(!out.some((o) => o.batchId.startsWith("legacy-cutover")), "cutover blocked by the failed pack");
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE id = 'nn-2' AND batch_id = 'batch-ru-old'").n, 1, "RU question still owned by RU");
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE batch_id = 'batch-new-b'").n, 0, "nothing of the failed pack was written");
  assert.equal(ruSnapshot(db), ru, "RU rows unchanged");
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE id LIKE 'ob-%'").n, 3);
  assert.equal(userSnapshot(db), students);

  for (const adoptFrom of [[SPEC], undefined]) {
    const r = adoptFrom ? await importQuestionPack(db, NEW_B(), 400, NOOP_METRICS, adoptFrom) : await importQuestionPack(db, NEW_B(), 400);
    assert.equal(r.ok, false);
    assert.match(r.errors.join(" "), /already exists in batch batch-ru-old/);
  }
  assert.equal(ruSnapshot(db), ru);
  integrity(db, "RU question owner");
  db.raw.close();
}));

test("O3. a RETIRED owner outside the JU allowlist (RU source-document owner) is never adopted from — seed sync and importer", withTemp(async (dir) => {
  const seed = await buildSeed(dir);
  const db = await v13Install(dir);
  await upgradeToV14(db);
  insertLegacyPack(db, RU_SOURCE_OWNER(), 100);
  db.raw.exec("UPDATE question_batches SET retired_at = 50 WHERE id = 'batch-ru-doc'");
  const ru = ruSnapshot(db);

  const out = await syncFromSeed(db, { manifest: seed.manifest, openSeed: seed.openSeed, now: 5000, legacyCutovers: [SPEC] });
  const nb = out.find((o) => o.batchId === "batch-new-b")!;
  assert.equal(nb.status, "failed");
  assert.match(nb.errors[0]!, /Source document src-nb already exists|Source document src-nb belongs|src-nb.*batch-ru-doc/);
  assert.equal(one(db, "SELECT COUNT(*) n FROM source_documents WHERE id = 'src-nb' AND batch_id = 'batch-ru-doc'").n, 1);
  assert.equal(ruSnapshot(db), ru);
  assert.ok(!out.some((o) => o.batchId.startsWith("legacy-cutover")));
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE id LIKE 'ob-%'").n, 3);

  const r = await importQuestionPack(db, NEW_B(), 400, NOOP_METRICS, [SPEC]);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(" "), /Source document src-nb belongs to another batch \(batch-ru-doc\)/);
  assert.equal(ruSnapshot(db), ru);
  integrity(db, "RU source owner");
  db.raw.close();
}));

test("O4. an ACTIVE foreign owner keeps being rejected, in both paths, even when its name looks like an approved one", withTemp(async (dir) => {
  const seed = await buildSeed(dir);
  const db = await v13Install(dir);
  await upgradeToV14(db);
  const intruder = pack({ batch: "batch-old-bankX", inst: OTHER, paper: "other-y", year: 2018, ids: ["nn-3"], rule: "unconfigured", doc: "src-y" }); // not "batch-old-bank-%"
  assert.ok((await importQuestionPack(db, intruder, 100, NOOP_METRICS, [SPEC])).ok);
  const r = await importQuestionPack(db, NEW_B(), 400, NOOP_METRICS, [SPEC]);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(" "), /Question nn-3 already exists in batch batch-old-bankX/);
  const out = await syncFromSeed(db, { manifest: seed.manifest, openSeed: seed.openSeed, now: 5000, legacyCutovers: [SPEC] });
  assert.equal(out.find((o) => o.batchId === "batch-new-b")!.status, "failed");
  assert.equal(one(db, "SELECT COUNT(*) n FROM question_batches WHERE id = 'batch-old-bankX' AND retired_at IS NULL").n, 1, "the foreign owner is not retired");
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE id = 'nn-3' AND batch_id = 'batch-old-bankX'").n, 1);
  db.raw.close();
}));

test("O5. the real JU allowlist: 37 exact ids + the JU-U prefix are approved; RU / HSTU / CU / DU and look-alikes are not", withTemp(async (dir) => {
  assert.equal(JU_LEGACY_BATCH_IDS.length, 37);
  assert.equal(new Set(JU_LEGACY_BATCH_IDS).size, 37);
  for (const id of JU_LEGACY_BATCH_IDS) assert.ok(isApprovedLegacyOwner(JU_CUTOVER, id), id);
  assert.ok(isApprovedLegacyOwner(JU_CUTOVER, "batch-ju-unverified-a-2010-2011-set1"));
  for (const id of ["batch-ru-a-2019", "batch-hstu-a-2020", "batch-cu-a-2021", "batch-du-a-2018", "batch-ju-a-2010-2011-set1", "ju-a-2017-2018-set3x", "xbatch-ju-unverified-1", "batch-ju-unverified", "ru-ju-a-2017-2018-set3"]) {
    assert.ok(!isApprovedLegacyOwner(JU_CUTOVER, id), id);
  }

  // The importer's DEFAULT allowlist is the JU one: a listed legacy JU batch is adopted from, a retired RU/HSTU/CU batch is not.
  const db = openDbAt(join(dir, "ju.db"));
  await migrate(db);
  const legacyJu = pack({ batch: "ju-a-2017-2018-set3", inst: { id: "ju", code: "JU", name: "Jahangirnagar University" }, paper: "ju-a-2017-2018-x", year: 2017, ids: ["ju-x-1"], rule: "unconfigured", doc: "ju-doc-1" });
  assert.ok((await importQuestionPack(db, legacyJu, 10)).ok);
  const adopter = pack({ batch: "batch-ju-new", inst: { id: "ju", code: "JU", name: "Jahangirnagar University" }, paper: "ju-a-2017-2018-x", year: 2017, ids: ["ju-x-1"], rule: "unconfigured", doc: "ju-doc-1" });
  const ok = await importQuestionPack(db, adopter, 20);
  assert.ok(ok.ok, JSON.stringify(ok.errors));
  assert.deepEqual(ok.adopted, { questions: 1, sourceDocuments: 1 });
  assert.equal(one(db, "SELECT COUNT(*) n FROM question_batches WHERE id = 'ju-a-2017-2018-set3' AND retired_at = 20").n, 1);
  for (const uni of ["ru", "hstu", "cu"]) {
    const inst = { id: uni, code: uni.toUpperCase(), name: uni };
    const old = pack({ batch: `batch-${uni}-retired`, inst, paper: `${uni}-a-2019`, year: 2019, ids: [`${uni}-q-1`], rule: "unconfigured", doc: `${uni}-doc` });
    assert.ok((await importQuestionPack(db, old, 30)).ok);
    db.raw.prepare("UPDATE question_batches SET retired_at = 31 WHERE id = ?").run(`batch-${uni}-retired`);
    const grab = pack({ batch: `batch-ju-grab-${uni}`, inst: { id: "ju", code: "JU", name: "Jahangirnagar University" }, paper: "ju-a-2017-2018-x", year: 2017, ids: [`${uni}-q-1`], rule: "unconfigured", doc: `ju-grab-${uni}` });
    const r = await importQuestionPack(db, grab, 40);
    assert.equal(r.ok, false, uni);
    assert.match(r.errors.join(" "), new RegExp(`already exists in batch batch-${uni}-retired`));
    assert.equal(one(db, `SELECT COUNT(*) n FROM questions WHERE id = '${uni}-q-1' AND batch_id = 'batch-${uni}-retired'`).n, 1);
    const grabDoc = pack({ batch: `batch-ju-grabdoc-${uni}`, inst: { id: "ju", code: "JU", name: "Jahangirnagar University" }, paper: "ju-a-2017-2018-x", year: 2017, ids: [`ju-d-${uni}`], rule: "unconfigured", doc: `${uni}-doc` });
    const rd = await importQuestionPack(db, grabDoc, 40);
    assert.equal(rd.ok, false, uni + " doc");
    assert.match(rd.errors.join(" "), new RegExp(`Source document ${uni}-doc belongs to another batch`));
  }
  integrity(db, "default allowlist");
  db.raw.close();
}));

// ---------------------------------------------------------------------------------------------------------------------
// Seed format / seed contract.
// ---------------------------------------------------------------------------------------------------------------------
test("S. seed format: bumped to 2, stale / inconsistent seeds are rejected clearly and change nothing", withTemp(async (dir) => {
  assert.equal(SEED_FORMAT, 2);
  assert.equal(BUNDLED_MANIFEST.seedFormat, SEED_FORMAT, "the generated manifest matches the format constant");
  const seed = await buildSeed(dir);
  assert.equal(seed.manifest.seedFormat, 2);
  const meta = openDbAt(seed.file);
  assert.equal(text(meta, "SELECT value FROM seed_meta WHERE key = 'format'"), "2");
  meta.raw.close();

  const db = await v13Install(dir);
  await upgradeToV14(db);
  const students = userSnapshot(db);
  const questions = one(db, "SELECT COUNT(*) n FROM questions").n;
  // (1) a seed asset still stamped format 1 (built before the remap table existed).
  const stale = await buildSeed(dir, true, "stale.db");
  const edit = openDbAt(stale.file);
  edit.raw.exec("UPDATE seed_meta SET value = '1' WHERE key = 'format'");
  edit.raw.close();
  await assert.rejects(syncFromSeed(db, { manifest: stale.manifest, openSeed: stale.openSeed, legacyCutovers: [SPEC] }), /seed format 1 is not supported \(expected 2\)/);
  // (2) a manifest from an older build (format 1) against a current seed.
  await assert.rejects(syncFromSeed(db, { manifest: { ...seed.manifest, seedFormat: 1 }, openSeed: seed.openSeed, legacyCutovers: [SPEC] }), /not supported/);
  // (3) a seed without the remap set the manifest promises.
  const noRemap = await buildSeed(dir, false, "noremap.db");
  await assert.rejects(syncFromSeed(db, { manifest: { ...seed.manifest, seedId: noRemap.manifest.seedId }, openSeed: noRemap.openSeed, legacyCutovers: [SPEC] }), /legacy remap sets do not match/);
  // (4) a remap whose fingerprint was tampered with.
  const tampered = { ...seed.manifest, legacyRemaps: seed.manifest.legacyRemaps!.map((r) => ({ ...r, signature: "deadbeef" })) };
  await assert.rejects(syncFromSeed(db, { manifest: tampered, openSeed: seed.openSeed, legacyCutovers: [SPEC] }), /legacy remap t-remap is incomplete or mismatched/);
  // Nothing was touched by any of the rejected seeds.
  assert.equal(userSnapshot(db), students);
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions").n, questions);
  assert.equal(one(db, "SELECT COUNT(*) n FROM questions WHERE id LIKE 'ob-%'").n, 3);
  assert.ok(!all(db, "PRAGMA database_list").some((r) => r.name === "seed"), "seed detached after every rejection");
  db.raw.close();
}));

// ---------------------------------------------------------------------------------------------------------------------
// Real JU data consistency (source packs + bundled mapping).
// ---------------------------------------------------------------------------------------------------------------------
test("R. the real JU packs and the legacy mapping are consistent", () => {
  const dir = contentData("question-packs");
  const files = readdirSync(dir).filter((f) => /^ju-.*\.json$/.test(f)).sort();
  const batchIds = new Set<string>();
  const ids = new Set<string>();
  const status: Record<string, number> = {};
  let total = 0;
  for (const f of files) {
    const p = JSON.parse(readFileSync(join(dir, f), "utf8")) as { batch: { id: string }; questions: { id: string; answerVerificationStatus: string }[] };
    assert.ok(!batchIds.has(p.batch.id), "duplicate batch " + p.batch.id);
    batchIds.add(p.batch.id);
    for (const q of p.questions) {
      assert.ok(!ids.has(q.id), "duplicate question id " + q.id);
      ids.add(q.id);
      status[q.answerVerificationStatus] = (status[q.answerVerificationStatus] ?? 0) + 1;
      total++;
    }
  }
  assert.equal(files.length, 86);
  assert.equal(total, 7253);
  assert.deepEqual(status, { verified: 7150, unverified: 96, unknown: 7 });
  for (const legacy of JU_LEGACY_BATCH_IDS) assert.ok(!batchIds.has(legacy), "legacy batch id reused by the new collection: " + legacy);
  const map = JSON.parse(readFileSync(contentData("legacy-remap", "ju-unverified-to-ju.json"), "utf8")) as { id: string; rows: [string, string][] };
  assert.equal(map.id, JU_CUTOVER.id);
  assert.equal(map.rows.length, 5011);
  assert.equal(new Set(map.rows.map((r) => r[0])).size, 5011, "one row per old id");
  assert.equal(new Set(map.rows.map((r) => r[1])).size, 5011, "one row per new id");
  for (const [oldId, newId] of map.rows) {
    assert.ok(ids.has(newId), "mapping target missing from the new packs: " + newId);
    assert.ok(!ids.has(oldId), "obsolete id is also a live new question: " + oldId);
  }
});
