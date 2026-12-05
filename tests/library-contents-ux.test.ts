import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { translations } from "../src/i18n/translations.ts";
import { initialExpanded, tocBodyAction, tocIndentLevel, toggleExpanded, TOC_MAX_INDENT_LEVEL, visibleTocRows } from "../src/features/library/toc.ts";
import type { UnitRow } from "../src/types/domain.ts";

const u = (id: string, parentId: string | null, depth: number, n = 1, title = id, titleBn: string | null = null): UnitRow => ({ id, bookId: "b", parentId, kind: "chapter", title, titleBn, sortOrder: 0, questionCount: n, depth });
const ids = (rows: { unit: UnitRow }[]) => rows.map((r) => r.unit.id);

// Subject -> Paper -> Chapter -> Topic (the ASPECT-style shape, but nothing here depends on any book).
const FOUR_LEVEL: UnitRow[] = [
  u("s1", null, 0), u("p1", "s1", 1), u("c1", "p1", 2), u("t1", "c1", 3), u("t2", "c1", 3), u("c2", "p1", 2), u("p2", "s1", 1), u("s2", null, 0)
];
// Legacy session -> set shape: two levels, different vocabulary.
const TWO_LEVEL: UnitRow[] = [u("sess1", null, 0), u("set1", "sess1", 1), u("set2", "sess1", 1), u("sess2", null, 0)];
// A flat imported book with no hierarchy at all.
const FLAT: UnitRow[] = [u("a", null, 0), u("b", null, 0), u("c", null, 0)];

test("toc rows: childCount counts direct children only, for any hierarchy shape", () => {
  const rows = visibleTocRows(FOUR_LEVEL, new Set(["s1", "p1", "c1"]));
  const count = (id: string) => rows.find((r) => r.unit.id === id)!.childCount;
  assert.equal(count("s1"), 2, "paper rows only, not grandchildren");
  assert.equal(count("p1"), 2);
  assert.equal(count("c1"), 2);
  assert.equal(count("t1"), 0);
  assert.equal(count("s2"), 0);
  assert.deepEqual(visibleTocRows(TWO_LEVEL, new Set()).map((r) => r.childCount), [2, 0]);
  assert.ok(visibleTocRows(FLAT, new Set()).every((r) => r.childCount === 0 && !r.hasChildren));
});

test("toc rows: hasChildren and childCount agree in filter mode too", () => {
  const rows = visibleTocRows(FOUR_LEVEL, new Set(), "t2");
  assert.deepEqual(ids(rows), ["s1", "p1", "c1", "t2"]);
  for (const r of rows) assert.equal(r.hasChildren, r.childCount > 0);
  assert.equal(rows.find((r) => r.unit.id === "c1")!.childCount, 2, "count reflects the real tree, not only visible matches");
});

test("toc body action: expandable rows only toggle, leaves only open", () => {
  for (const r of visibleTocRows(FOUR_LEVEL, new Set(["s1", "p1", "c1"]))) {
    assert.equal(tocBodyAction(r), r.hasChildren ? "toggle" : "open", r.unit.id);
  }
  assert.deepEqual([...new Set(visibleTocRows(FLAT, new Set()).map(tocBodyAction))], ["open"]);
});

test("toc toggle: immutable, reversible, independent per node", () => {
  const start: ReadonlySet<string> = new Set(["s1"]);
  const opened = toggleExpanded(start, "p1");
  assert.deepEqual([...start], ["s1"], "input set untouched");
  assert.deepEqual([...opened].sort(), ["p1", "s1"]);
  assert.deepEqual([...toggleExpanded(opened, "p1")], ["s1"]);
  assert.notEqual(opened, start);
});

test("toc toggle drives the visible rows: expand then collapse restores the previous view", () => {
  let expanded: Set<string> = new Set();
  assert.deepEqual(ids(visibleTocRows(FOUR_LEVEL, expanded)), ["s1", "s2"]);
  expanded = toggleExpanded(expanded, "s1");
  assert.deepEqual(ids(visibleTocRows(FOUR_LEVEL, expanded)), ["s1", "p1", "p2", "s2"]);
  const row = visibleTocRows(FOUR_LEVEL, expanded)[0];
  assert.equal(row.expanded, true);
  expanded = toggleExpanded(expanded, "s1");
  assert.deepEqual(ids(visibleTocRows(FOUR_LEVEL, expanded)), ["s1", "s2"]);
  assert.equal(visibleTocRows(FOUR_LEVEL, expanded)[0].expanded, false);
});

test("toc indent: clamped, never negative, tolerant of bad depth data", () => {
  assert.equal(tocIndentLevel(0), 0);
  assert.equal(tocIndentLevel(2), 2);
  assert.equal(tocIndentLevel(TOC_MAX_INDENT_LEVEL + 7), TOC_MAX_INDENT_LEVEL);
  assert.equal(tocIndentLevel(-3), 0);
  assert.equal(tocIndentLevel(Number.NaN), 0);
  assert.equal(tocIndentLevel(1.9), 1);
});

test("toc compatibility: deep, orphaned, cyclic and Bangla hierarchies stay renderable", () => {
  const deep: UnitRow[] = [u("d0", null, 0), u("d1", "d0", 1), u("d2", "d1", 2), u("d3", "d2", 3), u("d4", "d3", 4), u("d5", "d4", 5), u("d6", "d5", 6)];
  const all = new Set(deep.map((x) => x.id));
  const rows = visibleTocRows(deep, all);
  assert.equal(rows.length, 7);
  assert.ok(rows.every((r) => tocIndentLevel(r.unit.depth) <= TOC_MAX_INDENT_LEVEL));
  assert.equal(rows[6].childCount, 0);

  const orphan: UnitRow[] = [u("o1", "missing", 1), u("o2", null, 0)];
  assert.deepEqual(visibleTocRows(orphan, new Set()).map((r) => [r.unit.id, r.childCount]), [["o1", 0], ["o2", 0]]);

  const cyc: UnitRow[] = [u("x", "y", 0), u("y", "x", 1), u("z", "z", 0)];
  assert.doesNotThrow(() => visibleTocRows(cyc, new Set(["x", "y", "z"])));
  assert.doesNotThrow(() => initialExpanded(cyc, "x"));

  const bn: UnitRow[] = [u("b1", null, 0, 3, "Chemistry", "রসায়ন"), u("b2", "b1", 1, 3, "Paper 1", "প্রথম পত্র")];
  const found = visibleTocRows(bn, new Set(), "প্রথম");
  assert.deepEqual(ids(found), ["b1", "b2"]);
  assert.equal(found[0].childCount, 1);
});

test("toc translations: every new Contents key has Bangla and English with matching placeholders", () => {
  const keys = ["reader.tocLegend", "reader.tocOpen", "reader.tocOpenA11y", "reader.tocOpenHint", "reader.tocExpandHint", "reader.tocCollapseHint", "reader.tocSectionOne", "reader.tocSections"] as const;
  const tokens = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");
  for (const k of keys) {
    const entry = translations[k];
    assert.ok(entry.bn.trim() && entry.en.trim(), k);
    assert.equal(tokens(entry.bn), tokens(entry.en), `${k} placeholders`);
  }
  assert.equal(translations["reader.tocSections"].en.includes("{n}"), true);
  assert.equal(translations["reader.tocOpenA11y"].bn.includes("{title}"), true);
});

test("TocPanel: row body toggles branches, Open button and leaf rows navigate, no publication-specific logic", () => {
  const src = readFileSync(new URL("../src/components/library/TocPanel.tsx", import.meta.url), "utf8");
  assert.match(src, /tocBodyAction\(r\)/);
  assert.match(src, /onPress=\{\(\) => toggle\(u\.id\)\}/);
  assert.equal((src.match(/onPress=\{\(\) => onSelect\(u\)\}/g) ?? []).length, 2, "Open button + leaf row");
  assert.match(src, /accessibilityState=\{\{ expanded: r\.expanded/);
  assert.match(src, /reader\.tocOpenA11y/);
  assert.doesNotMatch(src, /ASPECT|aspect|master-qb|bookId ===|publisher/i);
});
