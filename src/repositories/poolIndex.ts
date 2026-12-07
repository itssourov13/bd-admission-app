// In-memory "pool index": one pass over the catalogue that classifies every active question (eligible / provisional candidate / neither) and
// records which active papers/institutions it appears on. Every count the catalogue screens need (Home totals, university cards, per-paper
// counts, Flash/Exam setup pool sizes, exam-pattern sizes) is then a cheap loop over this snapshot instead of its own full-catalogue SQL scan.
//
// Why: the eligibility predicate (poolSql.ts) must inspect every question and its options. That costs ~100 ms per pass on a laptop for a fully
// installed Store (several times that on a phone), and each screen used to pay it again for its own aggregate: Home -> Varsity -> university ->
// Flash setup ran it five times on the student's first visit. The classification is computed ONCE per content epoch (src/db/queryMemo.ts), with
// the very same SQL predicate, so the rules can never diverge from the SQL paths, which remain the fallback (book/retry scopes, test doubles,
// transaction handles) and the oracle in tests/pool-index.test.ts.
//
// The snapshot never contains user data (answers, bookmarks, sessions), so answering a question does not invalidate it.
import type { SqlDb } from "../db/types.ts";
import type { PoolFilter } from "../types/domain.ts";
import { memoByContent } from "../db/queryMemo.ts";
import { ELIGIBLE_SQL, REVIEW_CANDIDATE_SQL } from "./poolSql.ts";

export const KIND_NONE = 0;
export const KIND_ELIGIBLE = 1;
export const KIND_CANDIDATE = 2;

export interface PoolIndex {
  /** Active questions: those with at least one appearance on an active (non-retired) paper. */
  readonly size: number;
  readonly ids: readonly string[];
  readonly category: readonly string[];
  readonly subject: readonly (string | null)[];
  /** KIND_ELIGIBLE (verified, scoreable), KIND_CANDIDATE (provisional single-choice) or KIND_NONE, per question. The two kinds are mutually exclusive. */
  readonly kind: Uint8Array;
  /** One entry per appearance on an ACTIVE paper (parallel arrays). */
  readonly apQuestion: Int32Array;
  readonly apPaper: readonly string[];
  readonly apInstitution: readonly string[];
  readonly apPaperCategory: readonly string[];
}

/** Rows processed between two hand-backs to the event loop: one build is ~15k questions, so a phone gets several frames instead of one long stall. */
const BUILD_SLICE = 2048;
const yieldTurn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

async function buildPoolIndex(db: SqlDb): Promise<PoolIndex> {
  // `active_*` mirrors filterClauses(): a question belongs to the catalogue only through an appearance on a non-retired paper.
  const questions = await db.getAllAsync<{ id: string; category: string; subject: string | null; k: number }>(
    `SELECT q.id AS id, q.category AS category, q.subject AS subject,
       CASE WHEN (${ELIGIBLE_SQL}) THEN ${KIND_ELIGIBLE} WHEN (${REVIEW_CANDIDATE_SQL}) THEN ${KIND_CANDIDATE} ELSE ${KIND_NONE} END AS k
     FROM questions q
     WHERE EXISTS (SELECT 1 FROM question_appearances active_a JOIN exam_papers active_p ON active_p.id = active_a.paper_id
       WHERE active_a.question_id = q.id AND active_p.retired_at IS NULL)`
  );
  const appearances = await db.getAllAsync<{ q: string; p: string; i: string; c: string }>(
    `SELECT a.question_id AS q, a.paper_id AS p, ep.institution_id AS i, ep.category AS c
     FROM question_appearances a JOIN exam_papers ep ON ep.id = a.paper_id AND ep.retired_at IS NULL`
  );
  const position = new Map<string, number>();
  const ids: string[] = []; const category: string[] = []; const subject: (string | null)[] = [];
  const kind = new Uint8Array(questions.length);
  for (let n = 0; n < questions.length; n++) {
    const r = questions[n]!;
    position.set(r.id, n); ids.push(r.id); category.push(r.category); subject.push(r.subject); kind[n] = Number(r.k);
    if ((n + 1) % BUILD_SLICE === 0) await yieldTurn();
  }
  const apQuestion: number[] = []; const apPaper: string[] = []; const apInstitution: string[] = []; const apPaperCategory: string[] = [];
  for (let n = 0; n < appearances.length; n++) {
    const a = appearances[n]!;
    const at = position.get(a.q);
    if (at !== undefined) { apQuestion.push(at); apPaper.push(a.p); apInstitution.push(a.i); apPaperCategory.push(a.c); }
    if ((n + 1) % BUILD_SLICE === 0) await yieldTurn();
  }
  return { size: ids.length, ids, category, subject, kind, apQuestion: Int32Array.from(apQuestion), apPaper, apInstitution, apPaperCategory };
}

const KEY = "poolIndex";
const settled = new WeakSet<Promise<PoolIndex>>();

/** The index for the current catalogue content, built on first use and shared until content next changes. Null when the db has no memo store. */
export function loadPoolIndex(db: SqlDb): Promise<PoolIndex> | null {
  if (!db.contentMemo) return null;
  const p = memoByContent(db, KEY, () => buildPoolIndex(db));
  if (!settled.has(p)) p.then(() => { settled.add(p); }, () => undefined);
  return p;
}

/** The index only when it is already built for the current content (never starts a build, never waits for one). */
export function poolIndexIfReady(db: SqlDb): Promise<PoolIndex> | null {
  const memo = db.contentMemo;
  if (!memo) return null;
  const hit = memo.cache.get(KEY);
  if (!hit || hit.epoch !== memo.epoch()) return null;
  const p = hit.value as Promise<PoolIndex>;
  return settled.has(p) ? p : null;
}

/** Scopes the index cannot answer (they depend on book membership or on a session's answers): callers use their SQL path. */
export function indexSupports(f: PoolFilter): boolean {
  return !f.bookId && !f.unitId && !f.retrySessionId;
}

/** Whether a filter selects one paper or one pattern's papers: such scopes are cheap in SQL, so they never trigger an index build by themselves. */
export function isNarrowScope(f: PoolFilter): boolean {
  return !!f.paperId || !!f.paperIds?.length;
}

type RowTest = (ix: PoolIndex, row: number) => boolean;

/** The appearance-row conditions of a filter. They apply to ONE appearance row together (as the SQL join does), or null when there are none. */
function rowTest(f: PoolFilter): RowTest | null {
  const institutions = f.institutionIds?.length ? new Set(f.institutionIds) : null;
  const papers = f.paperIds?.length ? new Set(f.paperIds) : null;
  if (!f.institutionId && !institutions && !f.paperId && !papers) return null;
  return (ix, r) =>
    (!f.institutionId || ix.apInstitution[r] === f.institutionId) &&
    (!institutions || institutions.has(ix.apInstitution[r]!)) &&
    (!f.paperId || ix.apPaper[r] === f.paperId) &&
    (!papers || papers.has(ix.apPaper[r]!));
}

/** One flag per question: 1 when it is in the filter's scope (DISTINCT by construction). Mirrors filterClauses() for the non-book, non-retry scopes. */
export function matchScope(ix: PoolIndex, f: PoolFilter): Uint8Array {
  const mask = new Uint8Array(ix.size);
  const row = rowTest(f);
  if (row) { for (let r = 0; r < ix.apQuestion.length; r++) if (row(ix, r)) mask[ix.apQuestion[r]!] = 1; } else mask.fill(1);
  const subjects = f.subjects?.length ? new Set(f.subjects) : null;
  if (f.category || f.subject || subjects) {
    for (let i = 0; i < ix.size; i++) {
      if (!mask[i]) continue;
      const s = ix.subject[i];
      if ((f.category && ix.category[i] !== f.category) || (f.subject && s !== f.subject) || (subjects && (s === null || !subjects.has(s)))) mask[i] = 0;
    }
  }
  return mask;
}

const wanted = (kind: number, includeCandidates: boolean): boolean => kind === KIND_ELIGIBLE || (includeCandidates && kind === KIND_CANDIDATE);

/** Questions in the mask that are eligible (or, with `includeCandidates`, eligible or provisional). */
export function countInScope(ix: PoolIndex, mask: Uint8Array, includeCandidates = false): number {
  let n = 0;
  for (let i = 0; i < ix.size; i++) if (mask[i] && wanted(ix.kind[i]!, includeCandidates)) n++;
  return n;
}

export function countCandidatesInScope(ix: PoolIndex, mask: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < ix.size; i++) if (mask[i] && ix.kind[i] === KIND_CANDIDATE) n++;
  return n;
}

/** Pool size per subject (questions without a subject count toward `total` only), as countPoolBySubject returns it. */
export function poolBySubject(ix: PoolIndex, mask: Uint8Array, includeCandidates: boolean): { total: number; bySubject: Record<string, number> } {
  const bySubject: Record<string, number> = {};
  let total = 0;
  for (let i = 0; i < ix.size; i++) {
    if (!mask[i] || !wanted(ix.kind[i]!, includeCandidates)) continue;
    total++;
    const s = ix.subject[i];
    if (s) bySubject[s] = (bySubject[s] ?? 0) + 1;
  }
  return { total, bySubject };
}

/** Active papers that contribute at least one pool question to the scope (what resolveRuleForQuestions derived from the pool ids). */
export function poolPaperIds(ix: PoolIndex, f: PoolFilter, mask: Uint8Array, includeCandidates: boolean): string[] {
  const row = rowTest(f);
  const out = new Set<string>();
  for (let r = 0; r < ix.apQuestion.length; r++) {
    const q = ix.apQuestion[r]!;
    if (mask[q] && wanted(ix.kind[q]!, includeCandidates) && (!row || row(ix, r))) out.add(ix.apPaper[r]!);
  }
  return [...out];
}

/** Per-institution card numbers for a category (see listInstitutions for the exact semantics each one keeps). */
export function institutionCounts(ix: PoolIndex, category: string): Map<string, { total: number; eligible: number; review: number }> {
  const totals = new Map<string, Set<number>>();
  const pools = new Map<string, Set<number>>();
  for (let r = 0; r < ix.apQuestion.length; r++) {
    const inst = ix.apInstitution[r]!; const q = ix.apQuestion[r]!;
    if (ix.apPaperCategory[r] === category) { let s = totals.get(inst); if (!s) totals.set(inst, s = new Set()); s.add(q); }
    if (ix.category[q] === category) { let s = pools.get(inst); if (!s) pools.set(inst, s = new Set()); s.add(q); }
  }
  const out = new Map<string, { total: number; eligible: number; review: number }>();
  for (const inst of new Set([...totals.keys(), ...pools.keys()])) {
    let eligible = 0; let review = 0;
    for (const q of pools.get(inst) ?? []) { if (ix.kind[q] === KIND_ELIGIBLE) eligible++; else if (ix.kind[q] === KIND_CANDIDATE) review++; }
    out.set(inst, { total: totals.get(inst)?.size ?? 0, eligible, review });
  }
  return out;
}

/** Eligible / candidate question counts per active paper of the given institutions (optionally one paper category). */
export function paperCounts(ix: PoolIndex, institutionIds: readonly string[], category?: string): Map<string, { eligible: number; review: number }> {
  const wantedInstitutions = new Set(institutionIds);
  const perPaper = new Map<string, Set<number>>();
  for (let r = 0; r < ix.apQuestion.length; r++) {
    if (!wantedInstitutions.has(ix.apInstitution[r]!) || (category && ix.apPaperCategory[r] !== category)) continue;
    const paper = ix.apPaper[r]!;
    let s = perPaper.get(paper); if (!s) perPaper.set(paper, s = new Set());
    s.add(ix.apQuestion[r]!);
  }
  const out = new Map<string, { eligible: number; review: number }>();
  for (const [paper, qs] of perPaper) {
    let eligible = 0; let review = 0;
    for (const q of qs) { if (ix.kind[q] === KIND_ELIGIBLE) eligible++; else if (ix.kind[q] === KIND_CANDIDATE) review++; }
    out.set(paper, { eligible, review });
  }
  return out;
}
