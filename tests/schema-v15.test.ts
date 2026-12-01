import assert from "node:assert/strict";
import { test } from "node:test";
import { openMemoryDb, syntheticPack } from "./helpers.ts";
import { LATEST_VERSION, MIGRATIONS, migrate } from "../src/db/schema.ts";
import { importQuestionPack } from "../src/services/importer.ts";
import { ELIGIBLE_SQL, REVIEW_CANDIDATE_SQL } from "../src/repositories/content.ts";

const V14 = MIGRATIONS.filter((m) => m.version <= 14);
const V15 = MIGRATIONS.filter((m) => m.version <= 15);
const n = async (db: ReturnType<typeof openMemoryDb>, sql: string): Promise<number> => Number((await db.getFirstAsync<{ n: number }>(sql))?.n ?? 0);

test("v15 is the latest migration and is named library_book_platform", () => {
  assert.ok(LATEST_VERSION >= 15);
  assert.equal(MIGRATIONS.find((m) => m.version === 15)?.name, "library_book_platform");
});

test("v14 -> v15 upgrade keeps content and learner data byte-identical and adds only additive objects", async () => {
  const db = openMemoryDb();
  assert.equal(await migrate(db, V14), 14);
  await importQuestionPack(db, syntheticPack());
  await db.runAsync("INSERT INTO bookmarks (question_id, created_at) VALUES ('q-syn-1', 7)");
  const snap = async () => JSON.stringify([
    await db.getAllAsync("SELECT id, batch_id, text, answer_status, content_status, content_hash FROM questions ORDER BY id"),
    await db.getAllAsync("SELECT * FROM question_options ORDER BY question_id, option_key"),
    await db.getAllAsync("SELECT * FROM bookmarks")
  ]);
  const before = await snap();
  assert.equal(await migrate(db, V15), 15);
  assert.equal(await snap(), before, "v15 must not change existing rows");
  // Existing rows take the previous behaviour: gate open, no confidence, no hierarchy role.
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE practice_gate = 'open' AND answer_confidence IS NULL"), 3);
  for (const t of ["question_provenance", "question_flags", "question_source_refs", "book_reading_progress", "book_test_templates", "book_installations"]) {
    assert.equal(await n(db, `SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = '${t}'`), 1, t);
  }
  const unitCols = (await db.getAllAsync<{ name: string }>("PRAGMA table_info(content_units)")).map((c) => c.name);
  for (const c of ["role", "code", "page_start", "page_end", "subject_key"]) assert.ok(unitCols.includes(c), c);
  assert.equal(await migrate(db, V15), 15, "re-running is a no-op");
  assert.deepEqual(await db.getAllAsync("PRAGMA foreign_key_check"), []);
});

test("a blocked practice gate removes a question from eligible pools without touching its verification status", async () => {
  const db = openMemoryDb();
  await migrate(db);
  await importQuestionPack(db, syntheticPack());
  const before = await n(db, "SELECT COUNT(*) AS n FROM questions q WHERE q.answer_status = 'verified' AND q.practice_gate = 'open'");
  assert.equal(before, 3);
  await db.runAsync("UPDATE questions SET practice_gate = 'blocked' WHERE id = 'q-syn-2'");
  assert.equal(await n(db, `SELECT COUNT(*) AS n FROM questions q WHERE ${ELIGIBLE_SQL}`), 2);
  assert.equal(await n(db, "SELECT COUNT(*) AS n FROM questions WHERE id = 'q-syn-2' AND answer_status = 'verified'"), 1);
  await db.runAsync("UPDATE questions SET answer_status = 'unverified' WHERE id IN ('q-syn-1','q-syn-2')");
  assert.equal(await n(db, `SELECT COUNT(*) AS n FROM questions q WHERE ${REVIEW_CANDIDATE_SQL}`), 1, "only the open record stays a provisional candidate");
});
