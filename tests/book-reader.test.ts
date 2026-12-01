import assert from "node:assert/strict";
import { test } from "node:test";
import { freshDb } from "./helpers.ts";
import { adjacentLeaves, ancestorIds, breadcrumb, initialExpanded, leafSequence, pageRangeLabel, visibleTocRows } from "../src/features/library/toc.ts";
import { findUnitByPage, getBookOverview, getReaderQuestionMeta, getResumeTarget, getUnitProgress, listRecentlyRead, saveReadingPosition } from "../src/repositories/bookReader.ts";
import { listUnits } from "../src/repositories/library.ts";
import type { UnitRow } from "../src/types/domain.ts";

const u = (id: string, parentId: string | null, depth: number, n: number, title = id): UnitRow => ({ id, bookId: "b", parentId, kind: "chapter", title, titleBn: null, sortOrder: 0, questionCount: n, depth });
const TREE: UnitRow[] = [u("s1", null, 0, 5, "Physics"), u("p1", "s1", 1, 5, "Paper 1"), u("c1", "p1", 2, 3, "Newton laws"), u("c2", "p1", 2, 2, "Heat"), u("s2", null, 0, 2, "Chemistry"), u("c3", "s2", 1, 2, "Anthracene")];

test("toc: collapsed roots hide descendants; expansion reveals them in order", () => {
  assert.deepEqual(visibleTocRows(TREE, new Set()).map((r) => r.unit.id), ["s1", "s2"]);
  assert.deepEqual(visibleTocRows(TREE, new Set(["s1", "p1"])).map((r) => r.unit.id), ["s1", "p1", "c1", "c2", "s2"]);
  // a collapsed grandparent hides an expanded grandchild
  assert.deepEqual(visibleTocRows(TREE, new Set(["p1"])).map((r) => r.unit.id), ["s1", "s2"]);
  assert.equal(visibleTocRows(TREE, new Set(["s1"]))[0].hasChildren, true);
});

test("toc: filter shows matches with ancestors, auto-expanded, and matches Bangla/code", () => {
  const rows = visibleTocRows(TREE, new Set(), "heat");
  assert.deepEqual(rows.map((r) => r.unit.id), ["s1", "p1", "c2"]);
  assert.equal(rows.find((r) => r.unit.id === "c2")!.matched, true);
  assert.equal(rows.find((r) => r.unit.id === "s1")!.matched, false);
  assert.equal(rows.find((r) => r.unit.id === "s1")!.expanded, true);
  assert.deepEqual(visibleTocRows(TREE, new Set(), "zzz"), []);
  const bn = [{ ...TREE[0], titleBn: "পদার্থবিজ্ঞান", code: "P-01" }];
  assert.equal(visibleTocRows(bn, new Set(), "পদার্থ").length, 1);
  assert.equal(visibleTocRows(bn, new Set(), "p-01").length, 1);
});

test("toc: ancestors, initial expansion, leaves, adjacency, breadcrumb, cycle safety", () => {
  assert.deepEqual(ancestorIds(TREE, "c1"), ["s1", "p1"]);
  assert.deepEqual([...initialExpanded(TREE, "c3")], ["s2"]);
  assert.deepEqual([...initialExpanded(TREE)], ["s1"]);
  assert.deepEqual(leafSequence(TREE).map((x) => x.id), ["c1", "c2", "c3"]);
  assert.equal(adjacentLeaves(TREE, "c2").prev!.id, "c1");
  assert.equal(adjacentLeaves(TREE, "c2").next!.id, "c3");
  assert.equal(adjacentLeaves(TREE, "c1").prev, null);
  assert.deepEqual(breadcrumb(TREE, "c1", "en"), ["Physics", "Paper 1", "Newton laws"]);
  const cyc = [u("a", "b", 0, 1), u("b", "a", 0, 1)];
  assert.ok(ancestorIds(cyc, "a").length <= 1);
  assert.equal(pageRangeLabel(12, 18), "12–18");
  assert.equal(pageRangeLabel(12, 12), "12");
  assert.equal(pageRangeLabel(null), null);
});

async function seedBook() {
  const db = await freshDb();
  await db.runAsync("INSERT INTO publishers (id, slug, name, kind, sort_order) VALUES ('pub','pub','Pub','publisher',1)");
  await db.runAsync(`INSERT INTO content_books (id, publisher_id, title, language, target_category, content_type, verification_status, content_version, license_status, install_state, updated_at)
    VALUES ('bk','pub','Book','bn','varsity','book','unverified',1,'owner_created','installed',1)`);
  await db.runAsync("INSERT INTO content_units (id, book_id, parent_id, kind, title, sort_order, role, page_start, page_end) VALUES ('u1','bk',NULL,'chapter','Root',1,'subject',1,20)");
  await db.runAsync("INSERT INTO content_units (id, book_id, parent_id, kind, title, sort_order, role, page_start, page_end) VALUES ('u2','bk','u1','chapter','Child',1,'chapter',5,10)");
  await db.runAsync("INSERT INTO question_batches (id, category, schema_version, imported_at, updated_at) VALUES ('bt','varsity',2,1,1)");
  const mk = async (id: string, expl: string | null, gate: "open" | "blocked", page: number, pos: number) => {
    await db.runAsync(`INSERT INTO questions (id, batch_id, text, type, category, subject, answer_status, content_status, explanation, practice_gate, content_hash) VALUES (?, 'bt', ?, 'single_choice','varsity','Physics','unverified','unverified',?,?,?)`, [id, `Q ${id}`, expl, gate, id]);
    await db.runAsync("INSERT INTO content_unit_questions (unit_id, book_id, question_id, position) VALUES ('u2','bk',?,?)", [id, pos]);
    await db.runAsync("INSERT INTO question_provenance (question_id, book_id, source_page, source_tag, answer_source_state, explanation_state, gate_reasons_json) VALUES (?, 'bk', ?, 'DU-19', 'keyed', ?, ?)", [id, page, expl ? "present" : "absent", gate === "blocked" ? '["flag:x"]' : null]);
  };
  await mk("qa", "because", "open", 5, 1);
  await mk("qb", null, "blocked", 7, 2);
  await mk("qc", "yes", "open", 9, 3);
  await db.runAsync("INSERT INTO question_flags (question_id, flag) VALUES ('qb','x')");
  return db;
}

test("reader repo: overview, units carry v15 hierarchy fields, gate counts are exact", async () => {
  const db = await seedBook();
  const o = await getBookOverview(db, "bk");
  assert.deepEqual(o, { total: 3, withExplanation: 2, blocked: 1, practiceOpen: 2, seen: 0, unitCount: 2 });
  const units = await listUnits(db, "bk");
  assert.equal(units[0].role, "subject");
  assert.equal(units[1].pageStart, 5);
  assert.equal(units[0].questionCount, 3);
});

test("reader repo: progress saves, resumes, tracks seen, survives reinstall, degrades on missing content", async () => {
  const db = await seedBook();
  assert.equal((await getResumeTarget(db, "bk")).valid, false);
  await saveReadingPosition(db, { bookId: "bk", unitId: "u2", questionId: "qa", sourcePage: 5 }, 100);
  await saveReadingPosition(db, { bookId: "bk", unitId: "u2", questionId: "qb", sourcePage: 7 }, 200);
  await saveReadingPosition(db, { bookId: "bk", unitId: "u2", questionId: "qb", sourcePage: 7 }, 300);
  const r = await getResumeTarget(db, "bk");
  assert.deepEqual([r.valid, r.unitId, r.questionId, r.page], [true, "u2", "qb", 7]);
  const seen = await db.getFirstAsync<{ view_count: number }>("SELECT view_count FROM book_question_seen WHERE question_id = 'qb'");
  assert.equal(seen!.view_count, 2);
  assert.equal((await getBookOverview(db, "bk")).seen, 2);
  const prog = await getUnitProgress(db, "bk");
  assert.deepEqual(prog.get("u1"), { total: 3, seen: 2 });
  assert.deepEqual((await listRecentlyRead(db, "bk")).map((x) => x.questionId), ["qb", "qa"]);
  // question moved out of the unit: resume keeps the unit but drops the question
  await db.runAsync("DELETE FROM content_unit_questions WHERE question_id = 'qb'");
  const r2 = await getResumeTarget(db, "bk");
  assert.deepEqual([r2.valid, r2.unitId, r2.questionId], [true, "u2", null]);
  // unit gone (book updated): not resumable, but learner rows are untouched
  await db.runAsync("DELETE FROM content_unit_questions"); await db.runAsync("DELETE FROM content_units");
  assert.equal((await getResumeTarget(db, "bk")).valid, false);
  assert.equal((await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM book_reading_progress"))!.n, 1);
});

test("reader repo: question meta exposes gate, reasons, flags and pages; page jump finds the right place", async () => {
  const db = await seedBook();
  const m = await getReaderQuestionMeta(db, ["qa", "qb"]);
  assert.equal(m.get("qa")!.gate, "open");
  assert.equal(m.get("qb")!.gate, "blocked");
  assert.deepEqual(m.get("qb")!.gateReasons, ["flag:x"]);
  assert.deepEqual(m.get("qb")!.flags, ["x"]);
  assert.equal(m.get("qa")!.sourcePage, 5);
  assert.equal(m.get("qb")!.explanationState, "absent");
  assert.deepEqual(await findUnitByPage(db, "bk", 6), { unitId: "u2", questionId: "qb" });
  assert.equal(await findUnitByPage(db, "bk", 99), null);
  assert.equal((await getReaderQuestionMeta(db, [])).size, 0);
});
