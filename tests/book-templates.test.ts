import assert from "node:assert/strict";
import { test } from "node:test";
import { freshDb } from "./helpers.ts";
import { listBookTemplates, templateLabelKind, templateScope } from "../src/repositories/bookTests.ts";

async function seed() {
  const db = await freshDb();
  await db.runAsync("INSERT INTO publishers (id, slug, name, kind, sort_order) VALUES ('pub','pub','Pub','publisher',1)");
  await db.runAsync(`INSERT INTO content_books (id, publisher_id, title, language, target_category, content_type, verification_status, content_version, license_status, install_state, updated_at) VALUES ('bk','pub','Book','bn','varsity','book','unverified',1,'owner_created','installed',1)`);
  await db.runAsync("INSERT INTO content_units (id, book_id, parent_id, kind, title, sort_order) VALUES ('u','bk',NULL,'chapter','U',1)");
  await db.runAsync("INSERT INTO question_batches (id, category, schema_version, imported_at, updated_at) VALUES ('bt','varsity',2,1,1)");
  const mk = async (id: string, subject: string, gate: string, status = "unverified") => {
    await db.runAsync("INSERT INTO questions (id, batch_id, text, type, category, subject, answer_status, content_status, practice_gate, content_hash) VALUES (?, 'bt', ?, 'single_choice','varsity',?,?, ?, ?, ?)", [id, id, subject, status, status, gate, id]);
    await db.runAsync("INSERT INTO question_options (question_id, option_key, text, sort_order, is_correct) VALUES (?, 'a','x',1,1),(?, 'b','y',2,0)", [id, id]);
    await db.runAsync("INSERT INTO content_unit_questions (unit_id, book_id, question_id, position) VALUES ('u','bk',?,1)", [id]);
  };
  await mk("p1", "Physics", "open"); await mk("p2", "Physics", "open"); await mk("p3", "Physics", "blocked"); await mk("c1", "Chemistry", "open");
  const tpl = (id: string, kind: string, key: string | null, official = 0, order = 0) => db.runAsync("INSERT INTO book_test_templates (id, book_id, kind, title, subject_key, official, sort_order) VALUES (?, 'bk', ?, ?, ?, ?, ?)", [id, kind, id, key, official, order]);
  await tpl("full", "full", null, 0, 0); await tpl("phys", "subject", "physics", 0, 1); await tpl("bio", "subject", "biology", 0, 2); await tpl("model", "model", null, 1, 3);
  return db;
}

test("templates: pools exclude blocked questions, resolve subject case-insensitively, hide unresolved subjects", async () => {
  const db = await seed();
  const t = Object.fromEntries((await listBookTemplates(db, "bk")).map((x) => [x.id, x]));
  assert.equal(t.full.poolSize, 3, "blocked p3 must not count");
  assert.equal(t.full.provisional, true, "no verified question: provisional only");
  assert.equal(t.phys.poolSize, 2);
  assert.equal(t.phys.subject, "Physics");
  assert.equal(t.bio.resolved, false);
  assert.equal(t.bio.poolSize, 0);
  assert.deepEqual(templateScope(t.phys, "bk"), { bookId: "bk", subject: "Physics" });
  assert.deepEqual(templateScope(t.full, "bk"), { bookId: "bk" });
});

test("templates: never labelled official unless publisher-declared official model; verification untouched", async () => {
  const db = await seed();
  const t = Object.fromEntries((await listBookTemplates(db, "bk")).map((x) => [x.id, x]));
  assert.equal(templateLabelKind(t.full), "practice");
  assert.equal(templateLabelKind(t.phys), "practice");
  assert.equal(templateLabelKind(t.model), "official_model");
  assert.equal(templateLabelKind({ official: true, kind: "full" }), "practice");
  assert.equal((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM questions WHERE answer_status = 'verified'"))!.n, 0);
  assert.deepEqual(await listBookTemplates(db, "none"), []);
});
