import type { SqlDb, SqlParam } from "../db/types.ts";
import { likePattern, normalizeSearch } from "./search.ts";

/**
 * Offline in-book search (docs/library/BOOK_SEARCH.md). An FTS5 index is created LAZILY (never in a migration, so a
 * device without FTS5 can still open the app) and rebuilt per book when its content changed. Every failure path degrades
 * to a LIKE scan, so search always works. Only books that are available (bundled/installed) are searchable.
 */
const HIT_START = "\u0001";
const HIT_END = "\u0002";

export type SearchMode = "fts" | "like";
export interface SearchHit {
  questionId: string;
  bookId: string;
  unitId: string | null;
  unitTitle: string | null;
  sourcePage: number | null;
  /** Snippet split into plain/highlighted runs. */
  snippet: { text: string; hit: boolean }[];
}
export interface SearchResult { mode: SearchMode; hits: SearchHit[] }

/** Bumped when the indexed text changes shape; folded into the stored version so older indexes rebuild lazily. */
const INDEX_REV = 2;

/** SQL expression that folds Unicode sub/superscript digits to ASCII (H₂SO₄ → H2SO4) so formulae index as one token. */
function foldSql(col: string): string {
  const digits = "0123456789";
  let e = col;
  for (let i = 0; i < 10; i++) e = `REPLACE(REPLACE(${e}, '${"₀₁₂₃₄₅₆₇₈₉"[i]}', '${digits[i]}'), '${"⁰¹²³⁴⁵⁶⁷⁸⁹"[i]}', '${digits[i]}')`;
  return e;
}

async function ftsReady(db: SqlDb): Promise<boolean> {
  try {
    await db.execAsync(`CREATE VIRTUAL TABLE IF NOT EXISTS book_search USING fts5(
      question_id UNINDEXED, book_id UNINDEXED, body, expl, opts, loc,
      tokenize = 'unicode61 remove_diacritics 0', prefix = '2 3 4');
      CREATE TABLE IF NOT EXISTS book_search_state (book_id TEXT PRIMARY KEY NOT NULL, content_version INTEGER NOT NULL, indexed_count INTEGER NOT NULL, indexed_at INTEGER NOT NULL);`);
    return true;
  } catch { return false; }
}

/** Builds (or refreshes) the index of one book when stale. Returns the usable mode and indexed question count. */
export async function ensureBookSearchIndex(db: SqlDb, bookId: string, now: number = Date.now()): Promise<{ mode: SearchMode; indexed: number; rebuilt: boolean }> {
  if (!(await ftsReady(db))) return { mode: "like", indexed: 0, rebuilt: false };
  try {
    const book = await db.getFirstAsync<{ v: number }>("SELECT content_version * 10 + ? AS v FROM content_books WHERE id = ?", [INDEX_REV, bookId]);
    if (!book) return { mode: "fts", indexed: 0, rebuilt: false };
    const expected = Number((await db.getFirstAsync<{ n: number }>("SELECT COUNT(DISTINCT question_id) AS n FROM content_unit_questions WHERE book_id = ?", [bookId]))?.n ?? 0);
    const st = await db.getFirstAsync<{ content_version: number; indexed_count: number }>("SELECT content_version, indexed_count FROM book_search_state WHERE book_id = ?", [bookId]);
    if (st && st.content_version === Number(book.v) && st.indexed_count === expected) return { mode: "fts", indexed: expected, rebuilt: false };
    await db.withTransactionAsync(async (tx) => {
      await tx.runAsync("DELETE FROM book_search WHERE book_id = ?", [bookId]);
      await tx.runAsync(
        `INSERT INTO book_search (question_id, book_id, body, expl, opts, loc)
         SELECT q.id, m.book_id, ${foldSql("q.text")}, ${foldSql("COALESCE(q.explanation, '')")},
           ${foldSql("COALESCE((SELECT group_concat(o.text, ' ') FROM question_options o WHERE o.question_id = q.id), '')")},
           TRIM(COALESCE(u.title, '') || ' ' || COALESCE(u.title_bn, '') || ' ' || COALESCE(p.source_tag, ''))
         FROM (SELECT question_id, book_id, unit_id, MIN(position) AS pos FROM content_unit_questions WHERE book_id = ? GROUP BY question_id) m
         JOIN questions q ON q.id = m.question_id
         LEFT JOIN content_units u ON u.id = m.unit_id
         LEFT JOIN question_provenance p ON p.question_id = q.id`, [bookId]
      );
      await tx.runAsync("INSERT OR REPLACE INTO book_search_state (book_id, content_version, indexed_count, indexed_at) VALUES (?, ?, ?, ?)", [bookId, Number(book.v), expected, now]);
    });
    return { mode: "fts", indexed: expected, rebuilt: true };
  } catch { return { mode: "like", indexed: 0, rebuilt: false }; }
}

/** Removes a book's index rows (package purge / removal). Safe when the index was never created. */
export async function dropBookSearchIndex(db: SqlDb, bookId: string): Promise<void> {
  try {
    await db.runAsync("DELETE FROM book_search WHERE book_id = ?", [bookId]);
    await db.runAsync("DELETE FROM book_search_state WHERE book_id = ?", [bookId]);
  } catch { /* index never created */ }
}

/**
 * FTS5 MATCH expression from free text: every token is quoted (operators/punctuation cannot break the query) and
 * prefix-matched, tokens are ANDed. Returns null when nothing searchable remains.
 */
const SUB = "₀₁₂₃₄₅₆₇₈₉";
const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const toAscii = (t: string) => t.replace(/[₀-₉]/g, (c) => String(SUB.indexOf(c))).replace(/[⁰¹²³⁴-⁹]/g, (c) => String(SUP.indexOf(c)));
const toScript = (t: string, set: string) => t.replace(/[0-9]/g, (c) => set[Number(c)]);

/**
 * Chemical formulae are printed with Unicode sub/superscript digits (H₂SO₄, Fe³⁺) while learners type ASCII (H2SO4).
 * The FTS index folds those digits to ASCII at build time and queries fold the same way; the LIKE fallback (raw text)
 * searches all three spellings through these variants.
 * Plain words and plain numbers are returned unchanged.
 */
export function formulaVariants(token: string): string[] {
  if (!/\p{L}/u.test(token) || !/[0-9₀-₉⁰¹²³⁴-⁹]/.test(token)) return [token];
  const ascii = toAscii(token);
  return [...new Set([token, ascii, toScript(ascii, SUB), toScript(ascii, SUP)])];
}

/**
 * FTS5 MATCH expression from free text: every token is quoted (operators/punctuation cannot break the query) and
 * prefix-matched, tokens are ANDed. Returns null when nothing searchable remains.
 */
export function buildMatchQuery(raw: string): string | null {
  const term = normalizeSearch(raw);
  if (!term) return null;
  const tokens = term.split(/\s+/).map((t) => t.replace(/["*^:()\-+]/g, "")).filter((t) => t.length > 0);
  if (tokens.length === 0) return null;
  return tokens.map((t) => `"${toAscii(t)}"*`).join(" ");
}

function parseSnippet(s: string): { text: string; hit: boolean }[] {
  const out: { text: string; hit: boolean }[] = [];
  let hit = false;
  let buf = "";
  for (const ch of s) {
    if (ch === HIT_START || ch === HIT_END) { if (buf) out.push({ text: buf, hit }); buf = ""; hit = ch === HIT_START; } else buf += ch;
  }
  if (buf) out.push({ text: buf, hit });
  return extendHits(out);
}

/**
 * unicode61 splits Bengali words at spacing vowel signs, so FTS highlights can stop before a word's trailing marks.
 * Pull leading combining marks of the next plain run into the hit so the highlight covers whole letters.
 */
export function extendHits(runs: { text: string; hit: boolean }[]): { text: string; hit: boolean }[] {
  const out = runs.map((r) => ({ ...r }));
  for (let i = 0; i < out.length - 1; i++) {
    if (!out[i].hit || out[i + 1].hit) continue;
    const m = /^\p{M}+/u.exec(out[i + 1].text);
    if (m) { out[i].text += m[0]; out[i + 1].text = out[i + 1].text.slice(m[0].length); }
  }
  return out.filter((r) => r.text.length > 0);
}

const AVAILABLE_BOOK = "b.install_state IN ('bundled','installed')";

/** Search one book (bookId) or every available book. FTS first (ranked), LIKE fallback when FTS is unavailable or finds nothing. */
export async function searchBooks(db: SqlDb, query: string, opts: { bookId?: string; limit?: number; offset?: number } = {}): Promise<SearchResult> {
  const limit = Math.max(1, Math.min(100, opts.limit ?? 30));
  const offset = Math.max(0, opts.offset ?? 0);
  const match = buildMatchQuery(query);
  if (!match) return { mode: "fts", hits: [] };
  if (opts.bookId) await ensureBookSearchIndex(db, opts.bookId);
  else {
    const ids = await db.getAllAsync<{ id: string }>(`SELECT b.id FROM content_books b WHERE ${AVAILABLE_BOOK}`);
    for (const b of ids) await ensureBookSearchIndex(db, b.id);
  }
  try {
    const params: SqlParam[] = [HIT_START, HIT_END, match];
    if (opts.bookId) params.push(opts.bookId);
    params.push(limit, offset);
    const rows = await db.getAllAsync<{ question_id: string; book_id: string; snip: string }>(
      `SELECT s.question_id AS question_id, s.book_id AS book_id,
         snippet(book_search, -1, ?, ?, '…', 14) AS snip
       FROM book_search s JOIN content_books b ON b.id = s.book_id
       WHERE book_search MATCH ? AND ${AVAILABLE_BOOK}${opts.bookId ? " AND s.book_id = ?" : ""}
       ORDER BY bm25(book_search, 0, 0, 10.0, 4.0, 1.0, 2.0), s.question_id LIMIT ? OFFSET ?`, params
    );
    if (rows.length > 0 || offset > 0) return { mode: "fts", hits: await decorate(db, rows.map((r) => ({ id: r.question_id, bookId: r.book_id, snippet: parseSnippet(r.snip) }))) };
  } catch { /* fall through to LIKE */ }
  return likeSearch(db, query, opts.bookId, limit, offset);
}

async function likeSearch(db: SqlDb, query: string, bookId: string | undefined, limit: number, offset: number): Promise<SearchResult> {
  const pattern = likePattern(query);
  if (!pattern) return { mode: "like", hits: [] };
  const term0 = normalizeSearch(query) ?? "";
  const forms = formulaVariants(term0);
  const patterns = forms.length === 1 ? [pattern] : forms.map((f) => likePattern(f)).filter((x): x is string => x !== null);
  const params: SqlParam[] = [...patterns, ...patterns];
  if (bookId) params.push(bookId);
  params.push(limit, offset);
  const rows = await db.getAllAsync<{ id: string; book_id: string; text: string; expl: string | null }>(
    `SELECT q.id AS id, m.book_id AS book_id, q.text AS text, q.explanation AS expl
     FROM (SELECT question_id, book_id, MIN(position) AS pos FROM content_unit_questions GROUP BY question_id, book_id) m
     JOIN questions q ON q.id = m.question_id JOIN content_books b ON b.id = m.book_id
     WHERE ((${patterns.map(() => "q.text LIKE ? ESCAPE '\\'").join(" OR ")}) OR (${patterns.map(() => "q.explanation LIKE ? ESCAPE '\\'").join(" OR ")})) AND ${AVAILABLE_BOOK}${bookId ? " AND m.book_id = ?" : ""}
     ORDER BY m.pos, q.id LIMIT ? OFFSET ?`, params
  );
  const pick = (text: string) => forms.find((f) => text.includes(f)) ?? term0;
  return { mode: "like", hits: await decorate(db, rows.map((r) => { const src = forms.some((f) => r.text.includes(f)) ? r.text : r.expl ?? r.text; return { id: r.id, bookId: r.book_id, snippet: likeSnippet(src, pick(src)) }; })) };
}

function likeSnippet(text: string, term: string): { text: string; hit: boolean }[] {
  const lower = text.toLowerCase();
  const i = lower.indexOf(term.toLowerCase());
  if (i < 0) return [{ text: text.slice(0, 120), hit: false }];
  const start = Math.max(0, i - 40);
  const out: { text: string; hit: boolean }[] = [];
  if (start > 0) out.push({ text: "…", hit: false });
  if (i > start) out.push({ text: text.slice(start, i), hit: false });
  out.push({ text: text.slice(i, i + term.length), hit: true });
  out.push({ text: text.slice(i + term.length, i + term.length + 80), hit: false });
  return out;
}

async function decorate(db: SqlDb, rows: { id: string; bookId: string; snippet: { text: string; hit: boolean }[] }[]): Promise<SearchHit[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const ph = ids.map(() => "?").join(",");
  const info = await db.getAllAsync<{ question_id: string; book_id: string; unit_id: string; title: string; title_bn: string | null; page: number | null }>(
    `SELECT c.question_id AS question_id, c.book_id AS book_id, c.unit_id AS unit_id, u.title AS title, u.title_bn AS title_bn, p.source_page AS page
     FROM content_unit_questions c JOIN content_units u ON u.id = c.unit_id LEFT JOIN question_provenance p ON p.question_id = c.question_id
     WHERE c.question_id IN (${ph}) ORDER BY c.position`, ids
  );
  const first = new Map<string, (typeof info)[number]>();
  for (const r of info) { const k = `${r.book_id}|${r.question_id}`; if (!first.has(k)) first.set(k, r); }
  return rows.map((r) => {
    const i = first.get(`${r.bookId}|${r.id}`);
    return { questionId: r.id, bookId: r.bookId, unitId: i?.unit_id ?? null, unitTitle: i?.title ?? null, sourcePage: i?.page ?? null, snippet: r.snippet };
  });
}
