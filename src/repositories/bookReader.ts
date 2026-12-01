import type { SqlDb } from "../db/types.ts";
import { resolveResume, type ResumeTarget } from "../features/library/toc.ts";

/**
 * Book reader state and aggregates (docs/library/BOOK_READER.md). Learner tables (book_reading_progress,
 * book_question_seen) deliberately have no foreign keys: a book update, removal or reinstall must never delete or block
 * the learner's place, so every read re-validates against the CURRENT hierarchy.
 */
export interface ReadingPosition { bookId: string; unitId: string | null; questionId: string | null; sourcePage: number | null }

/** Records where the learner is and (when a question is open) that it was seen, in one transaction. */
export async function saveReadingPosition(db: SqlDb, pos: ReadingPosition, now: number = Date.now()): Promise<void> {
  await db.withTransactionAsync(async (tx) => {
    await tx.runAsync(
      `INSERT INTO book_reading_progress (book_id, unit_id, question_id, source_page, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(book_id) DO UPDATE SET unit_id = excluded.unit_id, question_id = excluded.question_id, source_page = excluded.source_page, updated_at = excluded.updated_at`,
      [pos.bookId, pos.unitId, pos.questionId, pos.sourcePage, now]
    );
    if (pos.questionId) {
      await tx.runAsync(
        `INSERT INTO book_question_seen (book_id, question_id, first_seen_at, last_seen_at, view_count) VALUES (?, ?, ?, ?, 1)
         ON CONFLICT(book_id, question_id) DO UPDATE SET last_seen_at = excluded.last_seen_at, view_count = view_count + 1`,
        [pos.bookId, pos.questionId, now, now]
      );
    }
  });
}

/** Stored resume point validated against the current book content; invalid parts degrade instead of failing. */
export async function getResumeTarget(db: SqlDb, bookId: string): Promise<ResumeTarget & { updatedAt: number | null }> {
  const p = await db.getFirstAsync<{ unit_id: string | null; question_id: string | null; source_page: number | null; updated_at: number }>(
    "SELECT unit_id, question_id, source_page, updated_at FROM book_reading_progress WHERE book_id = ?", [bookId]
  );
  if (!p?.unit_id) return { unitId: null, questionId: null, page: null, valid: false, updatedAt: p?.updated_at ?? null };
  const unit = await db.getFirstAsync<{ id: string }>("SELECT id FROM content_units WHERE id = ? AND book_id = ?", [p.unit_id, bookId]);
  let inUnit = false;
  if (unit && p.question_id) {
    inUnit = Boolean(await db.getFirstAsync("SELECT 1 AS x FROM content_unit_questions WHERE unit_id = ? AND question_id = ?", [p.unit_id, p.question_id]));
  }
  const r = resolveResume({ unitId: p.unit_id, questionId: p.question_id, page: p.source_page }, new Set(unit ? [unit.id] : []), inUnit);
  return { ...r, updatedAt: p.updated_at };
}

export interface BookOverview {
  total: number;
  withExplanation: number;
  /** Source-blocked records: shown in the reader with a flag, never offered in practice or tests. */
  blocked: number;
  practiceOpen: number;
  seen: number;
  unitCount: number;
}

/** One pass over the book's membership rows; counts are distinct questions. */
export async function getBookOverview(db: SqlDb, bookId: string): Promise<BookOverview> {
  const r = await db.getFirstAsync<{ total: number; expl: number; blocked: number }>(
    `SELECT COUNT(*) AS total,
       SUM(CASE WHEN q.explanation IS NOT NULL AND TRIM(q.explanation) <> '' THEN 1 ELSE 0 END) AS expl,
       SUM(CASE WHEN q.practice_gate = 'blocked' THEN 1 ELSE 0 END) AS blocked
     FROM (SELECT DISTINCT question_id FROM content_unit_questions WHERE book_id = ?) m JOIN questions q ON q.id = m.question_id`, [bookId]
  );
  const seen = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM book_question_seen s WHERE s.book_id = ? AND EXISTS (SELECT 1 FROM content_unit_questions c WHERE c.book_id = s.book_id AND c.question_id = s.question_id)`, [bookId]
  );
  const units = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM content_units WHERE book_id = ?", [bookId]);
  const total = Number(r?.total ?? 0);
  const blocked = Number(r?.blocked ?? 0);
  return { total, withExplanation: Number(r?.expl ?? 0), blocked, practiceOpen: total - blocked, seen: Number(seen?.n ?? 0), unitCount: Number(units?.n ?? 0) };
}

/** Seen/total per unit including descendants, one set-based query (drives chapter and subject progress bars). */
export async function getUnitProgress(db: SqlDb, bookId: string): Promise<Map<string, { total: number; seen: number }>> {
  const rows = await db.getAllAsync<{ root: string; total: number; seen: number }>(
    `WITH RECURSIVE closure(root, id) AS (
       SELECT id, id FROM content_units WHERE book_id = ?
       UNION ALL SELECT c.root, u.id FROM content_units u JOIN closure c ON u.parent_id = c.id
     )
     SELECT c.root AS root, COUNT(DISTINCT cq.question_id) AS total, COUNT(DISTINCT s.question_id) AS seen
     FROM closure c JOIN content_unit_questions cq ON cq.unit_id = c.id
     LEFT JOIN book_question_seen s ON s.book_id = ? AND s.question_id = cq.question_id
     GROUP BY c.root`, [bookId, bookId]
  );
  return new Map(rows.map((x) => [x.root, { total: Number(x.total), seen: Number(x.seen) }]));
}

export interface ReaderQuestionMeta {
  questionId: string;
  sourcePage: number | null;
  sourceTag: string | null;
  gate: "open" | "blocked";
  gateReasons: string[];
  answerConfidence: string | null;
  answerSourceState: "keyed" | "none_correct" | "missing" | null;
  explanationState: "present" | "absent" | null;
  flags: string[];
}

/** Provenance-derived reader facts for a page of questions (two set-based queries, no per-question loop). */
export async function getReaderQuestionMeta(db: SqlDb, ids: string[]): Promise<Map<string, ReaderQuestionMeta>> {
  const out = new Map<string, ReaderQuestionMeta>();
  if (ids.length === 0) return out;
  const ph = ids.map(() => "?").join(",");
  const rows = await db.getAllAsync<{ id: string; gate: "open" | "blocked"; conf: string | null; page: number | null; tag: string | null; ass: ReaderQuestionMeta["answerSourceState"]; es: ReaderQuestionMeta["explanationState"]; reasons: string | null }>(
    `SELECT q.id AS id, q.practice_gate AS gate, q.answer_confidence AS conf, p.source_page AS page, p.source_tag AS tag,
       p.answer_source_state AS ass, p.explanation_state AS es, p.gate_reasons_json AS reasons
     FROM questions q LEFT JOIN question_provenance p ON p.question_id = q.id WHERE q.id IN (${ph})`, ids
  );
  const flags = await db.getAllAsync<{ question_id: string; flag: string }>(`SELECT question_id, flag FROM question_flags WHERE question_id IN (${ph}) ORDER BY flag`, ids);
  const fm = new Map<string, string[]>();
  for (const f of flags) { const l = fm.get(f.question_id) ?? []; l.push(f.flag); fm.set(f.question_id, l); }
  for (const r of rows) {
    let reasons: string[] = [];
    try { const v = r.reasons ? JSON.parse(r.reasons) : []; if (Array.isArray(v)) reasons = v.filter((x): x is string => typeof x === "string"); } catch { /* tolerate */ }
    out.set(r.id, { questionId: r.id, sourcePage: r.page, sourceTag: r.tag, gate: r.gate, gateReasons: reasons, answerConfidence: r.conf, answerSourceState: r.ass, explanationState: r.es, flags: fm.get(r.id) ?? [] });
  }
  return out;
}

/** Most recently read questions of a book that still exist in it, newest first. */
export async function listRecentlyRead(db: SqlDb, bookId: string, limit = 8): Promise<{ questionId: string; unitId: string; lastSeenAt: number }[]> {
  const rows = await db.getAllAsync<{ question_id: string; unit_id: string; last_seen_at: number }>(
    `SELECT s.question_id, (SELECT c.unit_id FROM content_unit_questions c WHERE c.book_id = s.book_id AND c.question_id = s.question_id ORDER BY c.position LIMIT 1) AS unit_id, s.last_seen_at
     FROM book_question_seen s WHERE s.book_id = ? ORDER BY s.last_seen_at DESC LIMIT ?`, [bookId, limit * 2]
  );
  return rows.filter((r) => r.unit_id).slice(0, limit).map((r) => ({ questionId: r.question_id, unitId: r.unit_id, lastSeenAt: Number(r.last_seen_at) }));
}

/** Unit whose page range contains a printed page (deepest unit wins), for "jump to page". Null when no unit covers it. */
export async function findUnitByPage(db: SqlDb, bookId: string, page: number): Promise<{ unitId: string; questionId: string | null } | null> {
  const q = await db.getFirstAsync<{ question_id: string; unit_id: string }>(
    `SELECT p.question_id AS question_id, (SELECT c.unit_id FROM content_unit_questions c WHERE c.question_id = p.question_id AND c.book_id = p.book_id ORDER BY c.position LIMIT 1) AS unit_id
     FROM question_provenance p WHERE p.book_id = ? AND p.source_page >= ? ORDER BY p.source_page, p.question_id LIMIT 1`, [bookId, page]
  );
  if (q?.unit_id) return { unitId: q.unit_id, questionId: q.question_id };
  return null;
}
