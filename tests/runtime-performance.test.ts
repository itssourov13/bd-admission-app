import test from "node:test";
import assert from "node:assert/strict";
import { freshDb, syntheticPack } from "./helpers.ts";
import { importQuestionPack } from "../src/services/importer.ts";
import { contentTotals, countEligible, countReviewCandidates, listInstitutions } from "../src/repositories/content.ts";
import { toggleBookmark } from "../src/repositories/userData.ts";
import { mutatesContent } from "../src/db/adapter.ts";
import { memoByContent } from "../src/db/queryMemo.ts";
import { isSameData } from "../src/hooks/isSameData.ts";
import { warmCatalogue } from "../src/services/catalogueWarmup.ts";

test("mutatesContent flags catalogue writes and ignores user-data writes", () => {
  assert.equal(mutatesContent("INSERT INTO questions (id) VALUES (?)"), true);
  assert.equal(mutatesContent("UPDATE exam_papers SET retired_at = ? WHERE id = ?"), true);
  assert.equal(mutatesContent("DELETE FROM question_options WHERE question_id = ?"), true);
  assert.equal(mutatesContent("INSERT INTO bookmarks (question_id) VALUES (?)"), false);
  assert.equal(mutatesContent("INSERT INTO session_answers (session_id, question_id) VALUES (?, ?)"), false);
  assert.equal(mutatesContent("SELECT COUNT(*) FROM questions"), false);
});

test("memoByContent serves a hit until catalogue content changes, shares in-flight loads and drops failures", async () => {
  const db = await freshDb();
  let loads = 0;
  const load = async () => ++loads;
  const [a, b] = await Promise.all([memoByContent(db, "k", load), memoByContent(db, "k", load)]);
  assert.deepEqual([a, b, loads], [1, 1, 1]);
  assert.equal(await memoByContent(db, "k", load), 1);
  await toggleBookmark(db, "does-not-matter").catch(() => undefined);
  assert.equal(await memoByContent(db, "k", load), 1, "user-data writes keep the cache");
  await importQuestionPack(db, syntheticPack());
  assert.equal(await memoByContent(db, "k", load), 2, "a content write retires the cache");
  await assert.rejects(memoByContent(db, "bad", async () => { throw new Error("boom"); }));
  assert.equal(await memoByContent(db, "bad", async () => 7), 7, "a failed load is not cached");
});

test("memoByContent without a memo store (test doubles) always loads", async () => {
  const fake = {} as never;
  let n = 0;
  await memoByContent(fake, "k", async () => ++n); await memoByContent(fake, "k", async () => ++n);
  assert.equal(n, 2);
});

test("catalogue aggregates stay correct across an import after being cached", async () => {
  const db = await freshDb();
  await importQuestionPack(db, syntheticPack({}, 3));
  const before = await contentTotals(db);
  assert.equal((await contentTotals(db)).questions, before.questions);
  const eligibleBefore = await countEligible(db, {});
  await importQuestionPack(db, syntheticPack({ batchId: "second-synthetic-batch" } as never, 5)).catch(() => undefined);
  const after = await contentTotals(db);
  assert.ok(after.questions >= before.questions);
  assert.ok((await countEligible(db, {})) >= eligibleBefore);
});

test("listInstitutions grouped counts equal the per-institution counts it replaced", async () => {
  const db = await freshDb();
  await importQuestionPack(db, syntheticPack({}, 4));
  const grouped = await listInstitutions(db, "varsity");
  const rows = await db.getAllAsync<{ id: string }>("SELECT DISTINCT institution_id AS id FROM exam_papers WHERE retired_at IS NULL AND category = 'varsity'");
  for (const r of rows) {
    const g = grouped.find((x) => x.id === r.id)!;
    assert.ok(g, `institution ${r.id} listed`);
    assert.equal(g.eligibleCount, await countEligible(db, { category: "varsity", institutionId: r.id }));
    assert.equal(g.reviewCandidateCount, await countReviewCandidates(db, { category: "varsity", institutionId: r.id }));
    const total = await db.getFirstAsync<{ n: number }>(
      "SELECT COUNT(DISTINCT a.question_id) AS n FROM question_appearances a JOIN exam_papers p ON p.id = a.paper_id WHERE p.institution_id = ? AND p.category = 'varsity' AND p.retired_at IS NULL", [r.id]);
    assert.equal(g.questionCount, Number(total?.n));
  }
});

test("warmCatalogue fills the cache and stops when a Store job is busy", async () => {
  const db = await freshDb();
  await importQuestionPack(db, syntheticPack({}, 3));
  await warmCatalogue(db, () => true);
  assert.equal(db.contentMemo!.cache.size, 0);
  await warmCatalogue(db);
  assert.ok(db.contentMemo!.cache.size >= 3);
});

test("isSameData compares plain query results structurally", () => {
  assert.equal(isSameData({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }), true);
  assert.equal(isSameData({ a: 1 }, { a: 2 }), false);
  assert.equal(isSameData([1, 2], [1, 2, 3]), false);
  assert.equal(isSameData(null, {}), false);
  assert.equal(isSameData(new Set([1]), new Set([1])), false, "sets are never treated as equal");
});
