import type { UnitRow } from "../../types/domain.ts";

/**
 * Pure, data-driven table-of-contents logic for the book reader (docs/library/BOOK_READER.md). Works on the ordered flat
 * unit rows the repository already returns (depth-first, siblings ordered), so it is independent of any publication's
 * hierarchy vocabulary (subject/paper/chapter/topic or session/set).
 */
export interface TocRow {
  unit: UnitRow;
  hasChildren: boolean;
  /** Number of direct child units (0 for a leaf); lets the UI say "N sections" without naming the hierarchy level. */
  childCount: number;
  expanded: boolean;
  /** True when a filter matched this unit directly (not only because a descendant did). */
  matched: boolean;
}

const norm = (s: string | null | undefined) => (s ?? "").normalize("NFC").trim().toLowerCase();

export function childrenIndex(units: readonly UnitRow[]): Map<string | null, UnitRow[]> {
  const ids = new Set(units.map((u) => u.id));
  const m = new Map<string | null, UnitRow[]>();
  for (const u of units) {
    const key = u.parentId && ids.has(u.parentId) && u.parentId !== u.id ? u.parentId : null;
    const list = m.get(key) ?? [];
    list.push(u);
    m.set(key, list);
  }
  return m;
}

/** Root-to-unit chain of ancestors (excluding the unit itself). Empty for roots/unknown ids; cycle-safe. */
export function ancestorIds(units: readonly UnitRow[], unitId: string): string[] {
  const byId = new Map(units.map((u) => [u.id, u]));
  const out: string[] = [];
  const seen = new Set<string>([unitId]);
  let cur = byId.get(unitId)?.parentId ?? null;
  while (cur && byId.has(cur) && !seen.has(cur)) {
    out.unshift(cur);
    seen.add(cur);
    cur = byId.get(cur)!.parentId;
  }
  return out;
}

/** Initial expansion: the path to the current unit, else the first root so a fresh book is never a closed wall of rows. */
export function initialExpanded(units: readonly UnitRow[], currentUnitId?: string | null): Set<string> {
  const open = new Set<string>();
  if (currentUnitId && units.some((u) => u.id === currentUnitId)) {
    for (const a of ancestorIds(units, currentUnitId)) open.add(a);
    return open;
  }
  const first = units.find((u) => u.depth === 0);
  if (first && units.some((u) => u.parentId === first.id)) open.add(first.id);
  return open;
}

/**
 * Visible rows for the current expansion state. With a filter, every matching unit and all of its ancestors are shown
 * (ancestors auto-expanded), descendants of a match stay collapsed unless the learner opens them.
 */
export function visibleTocRows(units: readonly UnitRow[], expanded: ReadonlySet<string>, filter?: string): TocRow[] {
  const needle = norm(filter);
  const kids = childrenIndex(units);
  const kidCount = (id: string) => kids.get(id)?.length ?? 0;
  const base = (u: UnitRow) => ({ unit: u, hasChildren: kidCount(u.id) > 0, childCount: kidCount(u.id) });
  if (!needle) {
    const out: TocRow[] = [];
    const hidden = new Set<string>();
    const known = new Set(units.map((x) => x.id));
    for (const u of units) {
      if (u.parentId && hidden.has(u.parentId)) { hidden.add(u.id); continue; }
      if (u.parentId && known.has(u.parentId) && !expanded.has(u.parentId)) { hidden.add(u.id); continue; }
      out.push({ ...base(u), expanded: expanded.has(u.id), matched: false });
    }
    return out;
  }
  const matched = new Set<string>();
  const show = new Set<string>();
  for (const u of units) {
    const hay = `${norm(u.title)} ${norm(u.titleBn)} ${norm(u.code)}`;
    if (hay.includes(needle)) {
      matched.add(u.id);
      show.add(u.id);
      for (const a of ancestorIds(units, u.id)) show.add(a);
    }
  }
  const forced = new Set<string>();
  for (const id of matched) for (const a of ancestorIds(units, id)) forced.add(a);
  return units.filter((u) => show.has(u.id)).map((u) => ({ ...base(u), expanded: forced.has(u.id) || expanded.has(u.id), matched: matched.has(u.id) }));
}

/** Immutable expand/collapse toggle: returns a new set so React state updates are never in-place mutations. */
export function toggleExpanded(expanded: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(expanded);
  if (next.has(id)) next.delete(id); else next.add(id);
  return next;
}

/** Deepest indentation step; deeper levels keep the last indent so long hierarchies never squeeze titles off-screen. */
export const TOC_MAX_INDENT_LEVEL = 4;

/** Indentation level (0-based) for a unit depth, clamped to [0, TOC_MAX_INDENT_LEVEL]; tolerates bad depth data. */
export function tocIndentLevel(depth: number): number {
  return Number.isFinite(depth) ? Math.min(Math.max(Math.trunc(depth), 0), TOC_MAX_INDENT_LEVEL) : 0;
}

/**
 * What a tap on the row body does. A row with nested content only expands/collapses (a separate explicit Open control
 * navigates); a leaf row has nothing to expand, so its whole body opens it. Keeping this rule in one pure place keeps
 * the two actions from ever being conflated again, for any hierarchy depth or vocabulary.
 */
export function tocBodyAction(row: Pick<TocRow, "hasChildren">): "toggle" | "open" {
  return row.hasChildren ? "toggle" : "open";
}

/** Leaf units (no children) in reading order: the sequence previous/next chapter navigation walks. */
export function leafSequence(units: readonly UnitRow[]): UnitRow[] {
  const parents = new Set(units.map((u) => u.parentId).filter((p): p is string => Boolean(p)));
  return units.filter((u) => !parents.has(u.id) && u.questionCount > 0);
}

export function adjacentLeaves(units: readonly UnitRow[], unitId: string): { prev: UnitRow | null; next: UnitRow | null } {
  const leaves = leafSequence(units);
  const i = leaves.findIndex((u) => u.id === unitId);
  if (i < 0) return { prev: null, next: leaves[0] ?? null };
  return { prev: leaves[i - 1] ?? null, next: leaves[i + 1] ?? null };
}

/** Breadcrumb titles root-to-unit for display. */
export function breadcrumb(units: readonly UnitRow[], unitId: string, lang: "bn" | "en"): string[] {
  const byId = new Map(units.map((u) => [u.id, u]));
  return [...ancestorIds(units, unitId), unitId].map((id) => byId.get(id)).filter((u): u is UnitRow => Boolean(u)).map((u) => (lang === "bn" && u.titleBn ? u.titleBn : u.title));
}

/** Printed-page label: "p. 12" / "pp. 12–18", null when the source gives no page. */
export function pageRangeLabel(start?: number | null, end?: number | null): string | null {
  if (start == null) return null;
  return end != null && end !== start ? `${start}–${end}` : String(start);
}

export interface ResumeTarget { unitId: string | null; questionId: string | null; page: number | null; valid: boolean }

/**
 * Resume destination from stored progress validated against the CURRENT hierarchy. A unit or question that no longer
 * exists (book updated/reinstalled) degrades to the nearest valid place: the unit if known, else not resumable.
 */
export function resolveResume(
  progress: { unitId: string | null; questionId: string | null; page: number | null } | null,
  unitIds: ReadonlySet<string>,
  questionStillInUnit: boolean
): ResumeTarget {
  if (!progress || !progress.unitId || !unitIds.has(progress.unitId)) return { unitId: null, questionId: null, page: null, valid: false };
  return { unitId: progress.unitId, questionId: questionStillInUnit ? progress.questionId : null, page: progress.page, valid: true };
}
