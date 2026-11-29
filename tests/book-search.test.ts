import assert from "node:assert/strict";
import { test } from "node:test";
import { freshDb } from "./helpers.ts";
import { buildMatchQuery, dropBookSearchIndex, ensureBookSearchIndex, extendHits, searchBooks } from "../src/repositories/bookSearch.ts";

async function seed() {
  const db = await freshDb();
  await db.runAsync("INSERT INTO publishers (id, slug, name, kind, sort_order) VALUES ('pub','pub','Pub','publisher',1)");
  for (const [id, state] of [["bk", "installed"], ["bk2", "removed"]] as const) {
    await db.runAsync(`INSERT INTO content_books (id, publisher_id, title, language, target_category, content_type, verification_status, content_version, license_status, install_state, updated_at)
      VALUES (?, 'pub', ?, 'bn','varsity','book','unverified',1,'owner_created',?,1)`, [id, id, state]);
    await db.runAsync("INSERT INTO content_units (id, book_id, parent_id, kind, title, title_bn, sort_order) VALUES (?, ?, NULL,'chapter','Mechanics','বলবিদ্যা',1)", [`u-${id}`, id]);
  }
  await db.runAsync("INSERT INTO question_batches (id, category, schema_version, imported_at, updated_at) VALUES ('bt','varsity',2,1,1)");
  let pos = 0;
  const mk = async (book: string, id: string, text: string, expl: string | null, opt: string, gate = "open") => {
    await db.runAsync("INSERT INTO questions (id, batch_id, text, type, category, subject, answer_status, content_status, explanation, practice_gate, content_hash) VALUES (?, 'bt', ?, 'single_choice','varsity','Physics','unverified','unverified',?,?,?)", [id, text, expl, gate, id]);
    await db.runAsync("INSERT INTO question_options (question_id, option_key, text, sort_order, is_correct) VALUES (?, 'a', ?, 1, 0)", [id, opt]);
    await db.runAsync("INSERT INTO content_unit_questions (unit_id, book_id, question_id, position) VALUES (?, ?, ?, ?)", [`u-${book}`, book, id, ++pos]);
    await db.runAsync("INSERT INTO question_provenance (question_id, book_id, source_page, source_tag, answer_source_state, explanation_state) VALUES (?, ?, ?, 'DU-19', 'keyed', 'present')", [id, book, 10 + pos]);
  };
  await mk("bk", "q1", "নিউটনের দ্বিতীয় সূত্র অনুযায়ী বল কী?", "বল = ভর × ত্বরণ", "ভর");
  await mk("bk", "q2", "A body of mass 2 kg accelerates under Newton's law", "F = m a", "newton");
  await mk("bk", "q3", "তাপমাত্রা বাড়লে গ্যাসের আয়তন", null, "বাড়ে", "blocked");
  await mk("bk", "q4", "An electron moves in a field", null, "none");
  await mk("bk2", "q5", "নিউটন ভর (removed book)", null, "x");
  return db;
}

test("match query: quotes tokens, strips operators, prefix-matches, rejects empty", () => {
  assert.equal(buildMatchQuery("নিউটন ভর"), '"নিউটন"* "ভর"*');
  assert.equal(buildMatchQuery('a" OR b*'), '"a"* "OR"* "b"*');
  assert.equal(buildMatchQuery("x"), null);
  assert.equal(buildMatchQuery("   "), null);
  assert.equal(buildMatchQuery("-- ()"), null);
});

test("highlight extension pulls trailing Bengali marks into the hit", () => {
  const r = extendHits([{ text: "তাপমাত্র", hit: true }, { text: "ায় বাড়ে", hit: false }]);
  assert.deepEqual(r, [{ text: "তাপমাত্রা", hit: true }, { text: "য় বাড়ে", hit: false }]);
});

test("search: Bengali and English, ranked FTS hits validated against records, with unit and page", async () => {
  const db = await seed();
  const bn = await searchBooks(db, "নিউটন", { bookId: "bk" });
  assert.equal(bn.mode, "fts");
  assert.deepEqual(bn.hits.map((h) => h.questionId), ["q1"]);
  assert.equal(bn.hits[0].unitId, "u-bk");
  assert.equal(bn.hits[0].sourcePage, 11);
  assert.ok(bn.hits[0].snippet.some((s) => s.hit && s.text.startsWith("নিউটন")));
  const en = await searchBooks(db, "newton", { bookId: "bk" });
  assert.deepEqual(en.hits.map((h) => h.questionId).sort(), ["q2"]);
  // explanation, option and chapter-title text are indexed too
  assert.deepEqual((await searchBooks(db, "ত্বরণ", { bookId: "bk" })).hits.map((h) => h.questionId), ["q1"]);
  assert.deepEqual((await searchBooks(db, "বলবিদ্যা", { bookId: "bk" })).hits.length, 4);
  // prefix and multi-token AND
  assert.deepEqual((await searchBooks(db, "electr", { bookId: "bk" })).hits.map((h) => h.questionId), ["q4"]);
  assert.deepEqual((await searchBooks(db, "নিউটন ভর", { bookId: "bk" })).hits.map((h) => h.questionId), ["q1"]);
  // blocked records stay searchable in the book (reader flags them); verification state is untouched
  assert.deepEqual((await searchBooks(db, "তাপমাত্রা", { bookId: "bk" })).hits.map((h) => h.questionId), ["q3"]);
  assert.equal((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM questions WHERE answer_status = 'verified'"))!.n, 0);
});

test("search: removed books are excluded; all-books scope; unusable input returns nothing", async () => {
  const db = await seed();
  assert.deepEqual((await searchBooks(db, "নিউটন")).hits.map((h) => h.questionId), ["q1"]);
  assert.deepEqual((await searchBooks(db, "নিউটন", { bookId: "bk2" })).hits, []);
  assert.deepEqual((await searchBooks(db, "a")).hits, []);
});

test("search: LIKE fallback finds mid-word substrings FTS prefix search cannot", async () => {
  const db = await seed();
  const r = await searchBooks(db, "lectro", { bookId: "bk" });
  assert.equal(r.mode, "like");
  assert.deepEqual(r.hits.map((h) => h.questionId), ["q4"]);
  assert.ok(r.hits[0].snippet.some((s) => s.hit && s.text === "lectro"));
});

test("search index: lazy, stale-aware, rebuilt on change, dropped on purge", async () => {
  const db = await seed();
  assert.deepEqual(await ensureBookSearchIndex(db, "bk"), { mode: "fts", indexed: 4, rebuilt: true });
  assert.equal((await ensureBookSearchIndex(db, "bk")).rebuilt, false);
  await db.runAsync("UPDATE content_books SET content_version = 2 WHERE id = 'bk'");
  await db.runAsync("UPDATE questions SET text = 'নতুন প্রশ্ন গতি' WHERE id = 'q4'");
  assert.equal((await ensureBookSearchIndex(db, "bk")).rebuilt, true);
  assert.deepEqual((await searchBooks(db, "গতি", { bookId: "bk" })).hits.map((h) => h.questionId), ["q4"]);
  await dropBookSearchIndex(db, "bk");
  assert.equal((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM book_search WHERE book_id = 'bk'"))!.n, 0);
  await dropBookSearchIndex(await freshDb(), "never-indexed"); // no throw when the index was never created
});

test("formula search: ASCII and Unicode sub/superscript spellings find each other (FTS and LIKE)", async () => {
  const { formulaVariants } = await import("../src/repositories/bookSearch.ts");
  assert.deepEqual(formulaVariants("H2SO4"), ["H2SO4", "H₂SO₄", "H²SO⁴"]);
  assert.deepEqual(formulaVariants("H₂SO₄"), ["H₂SO₄", "H2SO4", "H²SO⁴"]);
  assert.deepEqual(formulaVariants("2024"), ["2024"], "plain numbers are untouched");
  assert.deepEqual(formulaVariants("force"), ["force"]);
  const db = await seed();
  await db.runAsync("INSERT INTO questions (id, batch_id, text, type, category, subject, answer_status, content_status, explanation, practice_gate, content_hash) VALUES ('qf', 'bt', 'H₂SO₄ এর অম্লত্ব', 'single_choice','varsity','Chemistry','unverified','unverified',NULL,'open','qf')");
  await db.runAsync("INSERT INTO question_options (question_id, option_key, text, sort_order, is_correct) VALUES ('qf','a','x',1,0)");
  await db.runAsync("INSERT INTO content_unit_questions (unit_id, book_id, question_id, position) VALUES ('u-bk','bk','qf',99)");
  for (const q of ["H2SO4", "H₂SO₄"]) {
    const fts = await searchBooks(db, q, { bookId: "bk" });
    assert.ok(fts.hits.some((h) => h.questionId === "qf"), `fts ${q}`);
  }
  // Make FTS genuinely unavailable (as on a device without FTS5): drop the index and refuse any CREATE VIRTUAL TABLE.
  await db.execAsync("DROP TABLE book_search");
  const noFts = { ...db, execAsync: async (sql: string) => { if (/CREATE VIRTUAL TABLE/i.test(sql)) throw new Error("no such module: fts5"); return db.execAsync(sql); } } as typeof db;
  for (const q of ["H2SO4", "H₂SO₄"]) {
    const like = await searchBooks(noFts, q, { bookId: "bk" });
    assert.equal(like.mode, "like", `FTS must be unavailable for ${q}`);
    assert.ok(like.hits.some((h) => h.questionId === "qf"), `like fallback ${q}`);
    assert.ok(like.hits.find((h) => h.questionId === "qf")!.snippet.some((s) => s.hit), "snippet marks the match");
  }
  assert.equal((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'book_search'"))?.n, 0, "no FTS table was recreated");
});
