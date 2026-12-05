import test from "node:test";
import assert from "node:assert/strict";
import { freshDb, syntheticPack } from "./helpers.ts";
import { importQuestionPack } from "../src/services/importer.ts";
import {
  catalogueSize, contentTotals, countEligible, countFlashPool, countPoolBySubject, countReviewCandidates, listExamPatterns, listInstitutions,
  listPapersByInstitutions, scopeRule
} from "../src/repositories/content.ts";
import { loadPoolIndex, poolIndexIfReady } from "../src/repositories/poolIndex.ts";
import { toggleBookmark } from "../src/repositories/userData.ts";
import type { SqlDb } from "../src/db/types.ts";
import type { PoolFilter } from "../src/types/domain.ts";
import type { QuestionPack, QuestionPackItem } from "../src/types/question-pack.ts";

type Opt = [string, string];
function item(id: string, o: {
  type?: "single_choice" | "multiple_choice"; options?: Opt[]; correct?: string[] | null; answer?: "verified" | "unverified" | "unknown";
  content?: "verified" | "unverified"; subject?: string | null; category?: "varsity" | "medical"; papers: string[];
}): QuestionPackItem {
  const options = (o.options ?? [["a", "Alpha"], ["b", "Bravo"], ["c", "Charlie"], ["d", "Delta"]]).map(([k, text], n) => ({ id: k, text, order: n + 1 }));
  return {
    id, text: `Question ${id}`, type: o.type ?? "single_choice", category: o.category ?? "varsity", subject: o.subject === undefined ? "Physics" : o.subject,
    options, correctOptionIds: o.correct === undefined ? ["b"] : o.correct, answerVerificationStatus: o.answer ?? "verified", contentVerificationStatus: o.content ?? "verified",
    appearances: o.papers.map((paperId, n) => ({ paperId, questionNumber: n + 1, pageNumber: 1, sourceDocumentId: "src-syn" })),
    source: { documentId: "src-syn", pageNumber: 1, questionNumber: 1 }
  };
}

function richPack(): QuestionPack {
  const base = syntheticPack();
  const paper = (id: string, institutionId: string, category: "varsity" | "medical", year: number) => ({ id, institutionId, category, year, unit: "A" });
  return {
    ...base,
    institutions: [{ id: "inst-a", code: "AAA", name: "A University" }, { id: "inst-b", code: "BBB", name: "B University" }],
    papers: [paper("pa1", "inst-a", "varsity", 2024), paper("pa2", "inst-a", "varsity", 2025), paper("pb1", "inst-b", "varsity", 2024), paper("pm1", "inst-b", "medical", 2024), paper("pr", "inst-a", "varsity", 2020)],
    examRules: [
      { id: "r-pa1", paperId: "pa1", correctMarks: 1, incorrectPenalty: 0.25, unansweredMarks: 0, totalQuestions: 2, durationSeconds: 600, verificationStatus: "verified" },
      { id: "r-pb1", paperId: "pb1", correctMarks: 1, incorrectPenalty: 0, unansweredMarks: 0, verificationStatus: "illustrative" }
    ],
    questions: [
      item("q1", { papers: ["pa1", "pb1"] }),
      item("q2", { subject: "Chemistry", papers: ["pa2"] }),
      item("q3", { type: "multiple_choice", correct: ["a", "b"], subject: null, papers: ["pa1"] }),
      item("q4", { answer: "unverified", papers: ["pa1"] }),
      item("q5", { options: [["a", "Same"], ["b", "Same"], ["c", "Other"], ["d", "More"]], papers: ["pa2"] }),
      item("q6", { answer: "unverified", options: [["a", "X"], ["b", "x "], ["c", "Y"], ["d", "Z"]], papers: ["pb1"] }),
      item("q7", { answer: "unknown", correct: null, papers: ["pb1"] }),
      item("q8", { category: "medical", subject: "Biology", papers: ["pm1"] }),
      item("q9", { papers: ["pr"] }),
      item("q10", { subject: "Chemistry", papers: ["pr", "pa2"] }),
      item("q11", { content: "unverified", subject: "Biology", papers: ["pb1"] })
    ]
  };
}

async function richDb(): Promise<SqlDb> {
  const db = await freshDb();
  await importQuestionPack(db, richPack());
  await db.runAsync("UPDATE exam_papers SET retired_at = 1 WHERE id = 'pr'");
  return db;
}

/** The same connection with the memo store removed: every repository function takes its original SQL path. */
const sqlOnly = (db: SqlDb): SqlDb => ({ ...db, contentMemo: undefined });

const FILTERS: PoolFilter[] = [
  {}, { category: "varsity" }, { category: "medical" }, { institutionId: "inst-a" }, { institutionIds: ["inst-a", "inst-b"] },
  { category: "varsity", institutionIds: ["inst-b"] }, { paperId: "pa1" }, { paperIds: ["pa1", "pb1"] }, { institutionId: "inst-a", paperId: "pb1" },
  { subject: "Physics" }, { subjects: ["Physics", "Chemistry"] }, { category: "varsity", institutionIds: ["inst-a"], subject: "Physics" },
  { paperId: "pr" }, { institutionIds: [] }, { institutionId: "inst-a", institutionIds: ["inst-b"] }
];

async function assertSameAsSql(db: SqlDb, label: string): Promise<void> {
  const sql = sqlOnly(db);
  for (const f of FILTERS) {
    const w = `${label} ${JSON.stringify(f)}`;
    assert.equal(await countEligible(db, f), await countEligible(sql, f), `countEligible ${w}`);
    assert.equal(await countReviewCandidates(db, f), await countReviewCandidates(sql, f), `countReviewCandidates ${w}`);
    for (const provisional of [false, true]) {
      assert.deepEqual(await countPoolBySubject(db, f, provisional), await countPoolBySubject(sql, f, provisional), `countPoolBySubject ${provisional} ${w}`);
      assert.deepEqual(await scopeRule(db, f, provisional), await scopeRule(sql, f, provisional), `scopeRule ${provisional} ${w}`);
    }
    assert.deepEqual(await countFlashPool(db, f), await countFlashPool(sql, f), `countFlashPool ${w}`);
  }
  for (const category of ["varsity", "medical"] as const) {
    assert.deepEqual(await listInstitutions(db, category), await listInstitutions(sql, category), `listInstitutions ${label} ${category}`);
    for (const ids of [["inst-a"], ["inst-b"], ["inst-a", "inst-b"]]) {
      assert.deepEqual(await listPapersByInstitutions(db, { institutionIds: ids, category }), await listPapersByInstitutions(sql, { institutionIds: ids, category }), `papers ${label} ${category} ${ids}`);
    }
  }
  assert.deepEqual(await listPapersByInstitutions(db, { institutionIds: ["inst-a", "inst-b"] }), await listPapersByInstitutions(sql, { institutionIds: ["inst-a", "inst-b"] }));
  for (const ids of [["inst-a"], ["inst-b"], ["inst-a", "inst-b"]]) {
    for (const provisional of [false, true]) {
      assert.deepEqual(await listExamPatterns(db, ids, provisional), await listExamPatterns(sql, ids, provisional), `patterns ${label} ${ids} ${provisional}`);
    }
  }
  assert.deepEqual(await contentTotals(db), await contentTotals(sql), `contentTotals ${label}`);
  assert.deepEqual(await catalogueSize(db), await catalogueSize(sql), `catalogueSize ${label}`);
}

test("pool index answers equal the SQL paths (index not built yet: narrow scopes use SQL, broad scopes build it)", async () => {
  const db = await richDb();
  await assertSameAsSql(db, "cold");
  assert.ok(poolIndexIfReady(db), "a broad scope built the index");
});

test("pool index answers equal the SQL paths on every scope once the index is built", async () => {
  const db = await richDb();
  await loadPoolIndex(db);
  await assertSameAsSql(db, "warm");
});

test("the fixture really exercises eligible, provisional, ineligible and retired-only questions", async () => {
  const db = await richDb();
  const sql = sqlOnly(db);
  assert.equal(await countEligible(sql, {}), 5, "q1 q2 q3 q8 q10");
  // SQL source of truth (REVIEW_CANDIDATE_SQL): a single-choice question with an open gate, one correct option and distinct options is a candidate
  // when EITHER the answer OR the content is unverified. q4 (answer unverified) and q11 (content unverified) qualify; q6 does not because
  // "X" and "x " are the same option once case/whitespace are ignored; q7 has no correct option; q5/q1/q2... are eligible, not candidates.
  assert.equal(await countReviewCandidates(sql, {}), 2, "q4 and q11");
  assert.equal(await countReviewCandidates(sql, { institutionId: "inst-b" }), 1, "only q11 (q4 sits on inst-a's pa1)");
});

test("retiring a paper and importing content retire the index", async () => {
  const db = await richDb();
  const before = await loadPoolIndex(db);
  assert.ok(before);
  assert.ok(poolIndexIfReady(db));
  await db.runAsync("UPDATE exam_papers SET retired_at = 1 WHERE id = 'pb1'");
  assert.equal(poolIndexIfReady(db), null, "a content write retires the index immediately");
  await assertSameAsSql(db, "after retire");
  await importQuestionPack(db, syntheticPack({}, 2));
  assert.equal(poolIndexIfReady(db), null);
  assert.equal(await countEligible(db, { institutionId: "inst-syn" }), await countEligible(sqlOnly(db), { institutionId: "inst-syn" }));
  assert.equal(await countEligible(db, { institutionId: "inst-syn" }), 2);
});

test("user-data writes and user-data transactions keep the index; content transactions retire it, even when rolled back", async () => {
  const db = await richDb();
  await loadPoolIndex(db);
  await toggleBookmark(db, "q1");
  await db.withTransactionAsync(async (tx) => { await tx.runAsync("INSERT INTO bookmarks (question_id, created_at) VALUES (?, ?)", ["q2", 1]).catch(() => undefined); });
  assert.ok(poolIndexIfReady(db), "bookmark writes never touch the catalogue index");
  await assert.rejects(db.withTransactionAsync(async (tx) => {
    await tx.runAsync("UPDATE questions SET subject = 'Zoology' WHERE id = 'q1'");
    throw new Error("rollback");
  }));
  assert.equal(poolIndexIfReady(db), null, "a transaction that wrote content retires the index at its boundary");
  await assertSameAsSql(db, "after rollback");
  assert.equal((await countPoolBySubject(db, { paperId: "pa1" })).bySubject.Zoology, undefined, "the rolled-back subject is not visible");
});

test("a load in flight while content changes is never served as current", async () => {
  const db = await richDb();
  const stale = loadPoolIndex(db)!;
  await db.runAsync("DELETE FROM question_appearances WHERE question_id = 'q1'");
  await stale;
  const fresh = await loadPoolIndex(db)!;
  assert.notEqual(await stale, fresh);
  assert.equal(await countEligible(db, { category: "varsity" }), await countEligible(sqlOnly(db), { category: "varsity" }));
});

test("concurrent first callers share one build", async () => {
  const db = await richDb();
  let builds = 0;
  const raw = db.getAllAsync.bind(db);
  const counting = { ...db, getAllAsync: <T>(sql: string, p?: never) => { if (sql.includes("active_a")) builds++; return raw<T>(sql, p); } } as SqlDb;
  const results = await Promise.all([countEligible(counting, { category: "varsity" }), countEligible(counting, { institutionId: "inst-a" }), contentTotals(counting)]);
  assert.equal(builds, 1);
  assert.equal(results[0], await countEligible(sqlOnly(db), { category: "varsity" }));
});

test("retry-session scopes always bypass the cache and see the session's answers", async () => {
  const db = await richDb();
  await loadPoolIndex(db);
  const withSession = (s: string): PoolFilter => ({ category: "varsity", retrySessionId: s });
  assert.equal(await countEligible(db, withSession("no-such-session")), 0);
  assert.equal(await countEligible(db, withSession("no-such-session")), 0);
});

// ---- edge cases: multiple choice, gates, option counts, transactions, failures -------------------------------------------------------------
async function edgeDb(): Promise<SqlDb> {
  const db = await freshDb();
  const base = syntheticPack();
  const res = await importQuestionPack(db, {
    ...base,
    institutions: [{ id: "inst-a", code: "AAA", name: "A University" }],
    papers: [{ id: "pe1", institutionId: "inst-a", category: "varsity", year: 2024, unit: "A" }],
    examRules: [],
    questions: [
      item("m-ok", { type: "multiple_choice", correct: ["a", "b"], papers: ["pe1"] }),
      item("m-one", { papers: ["pe1"] }),
      item("m-dupcorrect", { type: "multiple_choice", correct: ["a", "b"], options: [["a", "Same"], ["b", "Same"], ["c", "C"]], papers: ["pe1"] }),
      item("m-unverified", { type: "multiple_choice", correct: ["a", "b"], answer: "unverified", papers: ["pe1"] }),
      item("one-option", { options: [["a", "A"], ["b", "B"]], correct: ["b"], papers: ["pe1"] }),
      item("blocked", { papers: ["pe1"] }),
      item("s-ok", { papers: ["pe1"] }),
      item("s-candidate-dupwrong", { answer: "unverified", options: [["a", "A"], ["b", "B"], ["c", "B"]], correct: ["a"], papers: ["pe1"] })
    ]
  });
  // Records the importer would refuse can still exist (older data, damaged rows): build them with SQL so the classification is proven on them too.
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  await db.runAsync("UPDATE questions SET type = 'multiple_choice' WHERE id = 'm-one'"); // multiple choice with a single correct option
  await db.runAsync("DELETE FROM question_options WHERE question_id = 'one-option' AND option_key = 'a'"); // only one option left
  await db.runAsync("UPDATE questions SET practice_gate = 'blocked' WHERE id = 'blocked'");
  return db;
}

test("multiple-choice, single-option, blocked-gate and duplicate-option records classify exactly like SQL", async () => {
  const db = await edgeDb();
  const sql = sqlOnly(db);
  assert.equal(await countEligible(sql, {}), 2, "m-ok and s-ok only");
  assert.equal(await countReviewCandidates(sql, {}), 0, "unverified multiple choice is never a candidate; the duplicate-wrong-option record is excluded");
  await assertSameAsSql(db, "edge cold");
  await loadPoolIndex(db);
  await assertSameAsSql(db, "edge warm");
  assert.equal(await countEligible(db, { paperId: "pe1" }), 2);
});

test("a narrow scope never starts the index build by itself", async () => {
  const db = await edgeDb();
  assert.equal(await countEligible(db, { paperId: "pe1" }), 2);
  assert.equal(poolIndexIfReady(db), null);
});

test("reads inside a transaction see its uncommitted rows through SQL; the index only follows the committed state", async () => {
  const db = await richDb();
  await loadPoolIndex(db);
  const before = await countEligible(db, { category: "varsity" });
  await db.withTransactionAsync(async (tx) => {
    await tx.runAsync("UPDATE questions SET answer_status = 'unverified' WHERE id = 'q1'");
    assert.equal(await countEligible(tx, { category: "varsity" }), before - 1, "the transaction handle reads its own write (no memo store)");
  });
  assert.equal(poolIndexIfReady(db), null, "the commit retired the index");
  assert.equal(await countEligible(db, { category: "varsity" }), before - 1);
  assert.equal(await countEligible(db, { category: "varsity" }), await countEligible(sqlOnly(db), { category: "varsity" }));
});

test("un-retiring a paper brings its questions back into every aggregate", async () => {
  const db = await richDb();
  await loadPoolIndex(db);
  const before = await countEligible(db, { institutionId: "inst-a" });
  await db.runAsync("UPDATE exam_papers SET retired_at = NULL WHERE id = 'pr'");
  assert.equal(await countEligible(db, { institutionId: "inst-a" }), before + 1, "q9 lives only on the formerly retired paper");
  await assertSameAsSql(db, "after un-retire");
});

test("a failed index build is not cached and the next caller builds it", async () => {
  const db = await richDb();
  const failing = { ...db, getAllAsync: () => Promise.reject(new Error("disk")) } as unknown as SqlDb;
  await assert.rejects(loadPoolIndex(failing)!);
  assert.equal(poolIndexIfReady(db), null);
  assert.ok(await loadPoolIndex(db));
  await assertSameAsSql(db, "after failed build");
});

test("rule lookup for a whole scope equals the SQL path and follows rule edits", async () => {
  const db = await richDb();
  const sql = sqlOnly(db);
  const f: PoolFilter = { category: "varsity", institutionIds: ["inst-a", "inst-b"] };
  assert.deepEqual(await scopeRule(db, f, false), await scopeRule(sql, f, false));
  await db.runAsync("UPDATE exam_rules SET incorrect_penalty = 0.5 WHERE paper_id = 'pa1'");
  assert.deepEqual(await scopeRule(db, { paperId: "pa1" }, false), await scopeRule(sql, { paperId: "pa1" }, false));
  assert.equal((await scopeRule(db, { paperId: "pa1" }, false)).incorrectPenalty, 0.5, "the cached rule was retired by the exam_rules write");
});
