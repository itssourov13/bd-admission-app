import type { SqlDb } from "../db/types.ts";

/**
 * Legacy question-id replacement ("cutover"). Used when an obsolete question collection is replaced by a new one whose
 * questions already exist in the database (imported by the bundled-seed sync): every user reference to an old question id is
 * moved to its new id, and only then are the obsolete records deleted. One transaction, all-or-nothing: any failed
 * precondition or verification throws, the transaction rolls back and NOTHING is retired, moved or deleted.
 *
 * Ordering guarantee (see docs/JU_COLLECTION_MIGRATION.md): the cutover is only ever run after every pack of the new
 * collection has been imported, and it is the step that retires the obsolete JU-U records, so an existing install keeps its
 * old collection fully active until the new one is complete. (A legacy JU batch whose records are handed to a new batch is
 * retired by the seed sync in the very transaction that performs the hand-over; see retireLegacyOwnersForSeedBatch.)
 *
 * User-owned tables handled: bookmarks, session_questions, session_answers, question_issue_reports and the ids/papers quoted
 * in practice_sessions.filter_json. Library membership (content_unit_questions) is remapped, never silently dropped. Anything
 * that cannot be moved without loss (a bookmark/report/membership that collides with an existing row on the new id, a session
 * filter that is rewritten) is first archived in legacy_remap_conflicts.
 */
export interface LegacyCutoverSpec {
  /** Remap set id (key in legacy_question_remap / seed_legacy_remap). */
  id: string;
  /** Institution of the obsolete collection; its retired papers/rules are removed once unreferenced. */
  retiredInstitutionId: string;
  /** Exact ids of obsolete batches that are not part of the new collection (their records are adopted or removed). */
  legacyBatchIds: readonly string[];
  /** SQL LIKE patterns of further obsolete batch ids (the whole obsolete collection). */
  legacyBatchLike: readonly string[];
  /** Session-filter rewrite: institution id replacement and the prefix of paper ids that no longer exist. */
  filter: { institutionFrom: string; institutionTo: string; paperIdPrefix: string };
}

/** The 37 previous JU batches whose batch id does not exist in the new 86-pack collection. */
export const JU_LEGACY_BATCH_IDS = [
  "batch-ju-a-2014-2015-set1-drivepdf",
  "batch-ju-d-2015-2016-set3-drivepdf",
  "batch-ju-d-2015-2016-set5-drivepdf",
  "batch-ju-d-2016-2017-set1-drivepdf",
  "batch-ju-d-2016-2017-set3-drivepdf",
  "batch-ju-d2-2013-2014-set3",
  "ju-a-2015-2016-set3",
  "ju-a-2015-2016-set5-drivepdf",
  "ju-a-2017-2018-set3",
  "ju-a-2017-2018-set6",
  "ju-a-2017-2018-set7",
  "ju-a-2018-2019-setc",
  "ju-a-2018-2019-setp",
  "ju-a-2019-2020-seta",
  "ju-a-2019-2020-setp",
  "ju-a-2020-2021-setb",
  "ju-a-2021-2022-setf",
  "ju-a-2021-2022-seti",
  "ju-a-2022-2023-set1",
  "ju-a-2022-2023-setN",
  "ju-a-2023-2024-seto",
  "ju-a-2024-2025-set02",
  "ju-d-2017-2018-set1",
  "ju-d-2017-2018-set10",
  "ju-d-2018-2019-setn",
  "ju-d-2019-2020-seta",
  "ju-d-2019-2020-setf",
  "ju-d-2021-2022-setg",
  "ju-d-2021-2022-seth",
  "ju-d-2022-2023-seto",
  "ju-d-2022-2023-setu",
  "ju-d-2023-2024-setk",
  "ju-d-2023-2024-setp",
  "ju-d-2024-2025-set12",
  "ju-d-2024-2025-set13",
  "ju-h-2016-2017-set1",
  "ju-h-2018-2019-seta"
] as const;

/** JU-U (ju-unverified-bank) -> the new JU collection. */
export const JU_CUTOVER: LegacyCutoverSpec = {
  id: "ju-unverified-to-ju",
  retiredInstitutionId: "ju-unverified-bank",
  legacyBatchIds: JU_LEGACY_BATCH_IDS,
  legacyBatchLike: ["batch-ju-unverified-%"],
  filter: { institutionFrom: "ju-unverified-bank", institutionTo: "ju", paperIdPrefix: "ju-unverified-" }
};

export type RemapSource = { kind: "seed" } | { kind: "rows"; rows: readonly (readonly [string, string])[] };

export interface LegacyCutoverSummary {
  remapSet: string;
  mappingRows: number;
  legacyQuestionsPresent: number;
  retired: { batches: number; papers: number };
  bookmarks: { moved: number; mergedIntoExisting: number };
  sessionQuestionsMoved: number;
  sessionAnswersMoved: number;
  issueReports: { moved: number; archivedConflicts: number };
  libraryMembership: { moved: number; archivedConflicts: number };
  sessionFiltersRewritten: number;
  deleted: { questions: number; papers: number; examRules: number; sourceDocuments: number; batches: number; institutions: number };
  remainingReferencesToObsoleteIds: number;
}

const ph = (n: number): string => Array.from({ length: n }, () => "?").join(",");
/** WHERE-fragment (and params) selecting the batches of the obsolete collection. */
function scope(spec: LegacyCutoverSpec, col: string): { sql: string; params: string[] } {
  const parts = [`${col} IN (${ph(spec.legacyBatchIds.length)})`, ...spec.legacyBatchLike.map(() => `${col} LIKE ?`)];
  return { sql: "(" + parts.join(" OR ") + ")", params: [...spec.legacyBatchIds, ...spec.legacyBatchLike] };
}

/**
 * ADOPTION POLICY (the only place that decides who may hand records over). A question or source document may change owner
 * batch ONLY when its current owner is an approved legacy owner of a replacement spec: one of spec.legacyBatchIds or a batch
 * matching spec.legacyBatchLike (for JU: the exact 37 JU_LEGACY_BATCH_IDS and the "batch-ju-unverified-" prefix). "Retired"
 * alone is NOT enough: a retired RU / HSTU / CU / ... batch, or any other owner, is never adopted from. Used by both the
 * importer and the seed sync so the two paths cannot drift apart.
 */
export function isApprovedLegacyOwner(spec: LegacyCutoverSpec, batchId: string): boolean {
  if (spec.legacyBatchIds.includes(batchId)) return true;
  return spec.legacyBatchLike.some((pattern) => likeMatches(pattern, batchId));
}
export function isApprovedLegacyOwnerOfAny(specs: readonly LegacyCutoverSpec[], batchId: string): LegacyCutoverSpec | undefined {
  return specs.find((spec) => isApprovedLegacyOwner(spec, batchId));
}
/** SQL LIKE semantics for the patterns used here (% = any run, _ = one char), case-sensitive like the exact-id list. */
function likeMatches(pattern: string, value: string): boolean {
  const re = new RegExp("^" + pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".") + "$", "s");
  return re.test(value);
}
/** SQL fragment: `col` is an approved legacy owner of ANY of the specs (always false for an empty list). */
export function approvedOwnerSql(specs: readonly LegacyCutoverSpec[], col: string): { sql: string; params: string[] } {
  if (specs.length === 0) return { sql: "(0)", params: [] };
  const parts = specs.map((spec) => scope(spec, col));
  return { sql: "(" + parts.map((p) => p.sql).join(" OR ") + ")", params: parts.flatMap((p) => p.params) };
}

/** Cheap check used at startup: is there anything of the obsolete collection (or an empty retired legacy batch) left to clean up? */
export async function legacyCutoverPending(db: SqlDb, spec: LegacyCutoverSpec): Promise<boolean> {
  if (await db.getFirstAsync("SELECT 1 AS x FROM institutions WHERE id = ?", [spec.retiredInstitutionId])) return true;
  const s = scope(spec, "b.id");
  const row = await db.getFirstAsync(
    `SELECT 1 AS x FROM question_batches b WHERE ${s.sql} LIMIT 1`,
    s.params
  );
  return row !== null;
}

/**
 * Seed-sync hook (the seed must be attached as `seed`). Retires the legacy batches that currently own a question or source
 * document the incoming seed batch carries, so the importer-style adoption rule ("only a retired owner may hand records over")
 * holds. Runs inside the same transaction as the hand-over: the old batch is hidden only together with its records moving.
 * Only batches listed in the spec are ever retired this way; any other owner stays active and the copy is rejected.
 */
export async function retireLegacyOwnersForSeedBatch(tx: SqlDb, spec: LegacyCutoverSpec, seedBatchId: string, now: number): Promise<number> {
  const owners = scope(spec, "question_batches.id");
  return (await tx.runAsync(
    `UPDATE question_batches SET retired_at = ?
      WHERE retired_at IS NULL AND ${owners.sql} AND id <> ?
        AND (EXISTS (SELECT 1 FROM questions m JOIN seed.questions s ON s.id = m.id WHERE m.batch_id = question_batches.id AND s.batch_id = ?)
          OR EXISTS (SELECT 1 FROM source_documents m JOIN seed.source_documents s ON s.id = m.id WHERE m.batch_id = question_batches.id AND s.batch_id = ?))`,
    [now, ...owners.params, seedBatchId, seedBatchId, seedBatchId]
  )).changes;
}

async function n(tx: SqlDb, sql: string, params: (string | number)[] = []): Promise<number> {
  const r = await tx.getFirstAsync<{ n: number }>(sql, params);
  return Number(r?.n ?? 0);
}

export async function runLegacyCutover(db: SqlDb, spec: LegacyCutoverSpec, source: RemapSource, now: number = Date.now()): Promise<LegacyCutoverSummary> {
  let summary: LegacyCutoverSummary | undefined;
  await db.withTransactionAsync(async (tx) => { summary = await cutover(tx, spec, source, now); });
  return summary!;
}

/**
 * Same cutover, for a caller that already owns a transaction (the Store installer applies it in the transaction that also reveals the new
 * collection and marks the offer installed, so the two can never be observed separately). Throws on any failed precondition or check; the
 * caller's transaction must then roll back.
 */
export async function runLegacyCutoverInTransaction(tx: SqlDb, spec: LegacyCutoverSpec, source: RemapSource, now: number = Date.now()): Promise<LegacyCutoverSummary> {
  return cutover(tx, spec, source, now);
}

/** Loads the mapping into legacy_question_remap. An existing row that disagrees with the incoming mapping is an error, never ignored. */
async function loadMapping(tx: SqlDb, set: string, source: RemapSource): Promise<void> {
  if (source.kind === "seed") {
    const dup = await n(tx, "SELECT COUNT(*) - COUNT(DISTINCT new_question_id) AS n FROM seed.seed_legacy_remap WHERE remap_set = ?", [set]);
    if (dup > 0) throw new Error(`Legacy remap ${set}: the bundled mapping is not one-to-one.`);
    await tx.runAsync(
      "INSERT OR IGNORE INTO legacy_question_remap (remap_set, old_question_id, new_question_id) SELECT remap_set, old_question_id, new_question_id FROM seed.seed_legacy_remap WHERE remap_set = ?",
      [set]
    );
    const mismatch = await n(
      tx,
      `SELECT COUNT(*) AS n FROM legacy_question_remap r JOIN seed.seed_legacy_remap s ON s.remap_set = r.remap_set AND s.old_question_id = r.old_question_id
        WHERE r.remap_set = ? AND r.new_question_id <> s.new_question_id`, [set]
    );
    if (mismatch > 0) throw new Error(`Legacy remap ${set}: ${mismatch} stored mapping row(s) disagree with the bundled mapping; refusing to continue.`);
    const stale = await n(
      tx,
      `SELECT COUNT(*) AS n FROM legacy_question_remap r WHERE r.remap_set = ?
          AND NOT EXISTS (SELECT 1 FROM seed.seed_legacy_remap s WHERE s.remap_set = r.remap_set AND s.old_question_id = r.old_question_id)`, [set]
    );
    if (stale > 0) throw new Error(`Legacy remap ${set}: ${stale} stored mapping row(s) are not in the bundled mapping; refusing to continue.`);
    return;
  }
  const newIds = new Set<string>();
  for (const [, nw] of source.rows) {
    if (newIds.has(nw)) throw new Error(`Legacy remap ${set}: the mapping is not one-to-one (${nw}).`);
    newIds.add(nw);
  }
  const olds = new Set<string>();
  for (const [o, nw] of source.rows) {
    olds.add(o);
    const existing = await tx.getFirstAsync<{ new_question_id: string }>("SELECT new_question_id FROM legacy_question_remap WHERE remap_set = ? AND old_question_id = ?", [set, o]);
    if (existing && existing.new_question_id !== nw) throw new Error(`Legacy remap ${set}: stored mapping for ${o} is ${existing.new_question_id}, incoming is ${nw}; refusing to continue.`);
    if (!existing) await tx.runAsync("INSERT INTO legacy_question_remap (remap_set, old_question_id, new_question_id) VALUES (?, ?, ?)", [set, o, nw]);
  }
  const stored = await tx.getAllAsync<{ old_question_id: string }>("SELECT old_question_id FROM legacy_question_remap WHERE remap_set = ?", [set]);
  const stale = stored.filter((r) => !olds.has(r.old_question_id)).length;
  if (stale > 0) throw new Error(`Legacy remap ${set}: ${stale} stored mapping row(s) are not in the incoming mapping; refusing to continue.`);
}

async function cutover(tx: SqlDb, spec: LegacyCutoverSpec, source: RemapSource, now: number): Promise<LegacyCutoverSummary> {
  const set = spec.id;
  const OLD = "SELECT old_question_id FROM legacy_question_remap WHERE remap_set = ?";
  const inScope = scope(spec, "b.id");

  await loadMapping(tx, set, source);
  const mappingRows = await n(tx, "SELECT COUNT(*) AS n FROM legacy_question_remap WHERE remap_set = ?", [set]);
  const present = await n(tx, `SELECT COUNT(*) AS n FROM questions WHERE id IN (${OLD})`, [set]);

  // ---- Preconditions: refuse (roll back) rather than risk student data or a live question. ----
  if (await n(tx, "SELECT COUNT(*) AS n FROM legacy_question_remap WHERE remap_set = ? AND old_question_id IN (SELECT new_question_id FROM legacy_question_remap WHERE remap_set = ?)", [set, set]) > 0) {
    throw new Error(`Legacy remap ${set}: an old question id is also a target id.`);
  }
  const missingTargets = await n(
    tx,
    `SELECT COUNT(*) AS n FROM legacy_question_remap r
       LEFT JOIN questions t ON t.id = r.new_question_id LEFT JOIN question_batches tb ON tb.id = t.batch_id
      WHERE r.remap_set = ? AND EXISTS (SELECT 1 FROM questions o WHERE o.id = r.old_question_id)
        AND (t.id IS NULL OR tb.retired_at IS NOT NULL)`,
    [set]
  );
  if (missingTargets > 0) throw new Error(`Legacy remap ${set}: ${missingTargets} target question(s) are missing or retired; the new collection is not fully imported.`);
  const outOfScope = await n(
    tx,
    `SELECT COUNT(*) AS n FROM questions q JOIN question_batches b ON b.id = q.batch_id WHERE q.id IN (${OLD}) AND NOT ${inScope.sql}`,
    [set, ...inScope.params]
  );
  if (outOfScope > 0) throw new Error(`Legacy remap ${set}: ${outOfScope} obsolete question(s) belong to a batch outside the legacy collection; refusing to delete.`);

  // ---- Retire the obsolete collection (now that the new one is verified present). Idempotent. ----
  const retiredBatches = (await tx.runAsync(
    `UPDATE question_batches SET retired_at = ? WHERE retired_at IS NULL AND ${scope(spec, "question_batches.id").sql}`,
    [now, ...inScope.params]
  )).changes;
  const retiredPapers = (await tx.runAsync("UPDATE exam_papers SET retired_at = ? WHERE institution_id = ? AND retired_at IS NULL", [now, spec.retiredInstitutionId])).changes;

  const unmapped = await n(
    tx,
    `SELECT COUNT(*) AS n FROM questions q JOIN question_batches b ON b.id = q.batch_id
      WHERE b.retired_at IS NOT NULL AND ${inScope.sql} AND q.id NOT IN (${OLD})`,
    [...inScope.params, set]
  );
  if (unmapped > 0) throw new Error(`Legacy remap ${set}: ${unmapped} question(s) in retired legacy batches have no mapping; refusing to delete.`);

  const before = {
    bookmarks: await n(tx, "SELECT COUNT(*) AS n FROM bookmarks"),
    sq: await n(tx, "SELECT COUNT(*) AS n FROM session_questions"),
    sa: await n(tx, "SELECT COUNT(*) AS n FROM session_answers"),
    reports: await n(tx, "SELECT COUNT(*) AS n FROM question_issue_reports"),
    members: await n(tx, "SELECT COUNT(*) AS n FROM content_unit_questions")
  };
  // Conflict-archive rows are counted per run (id watermark), never cumulatively, so a retry or a pre-existing archive cannot skew the checks.
  const watermark = await n(tx, "SELECT COALESCE(MAX(id), 0) AS n FROM legacy_remap_conflicts");
  const archived = (kind: string): Promise<number> => n(tx, "SELECT COUNT(*) AS n FROM legacy_remap_conflicts WHERE id > ? AND remap_set = ? AND kind = ?", [watermark, set, kind]);

  // ---- Bookmarks: archive collisions, move, keep the earliest created_at on a merge, drop the old rows. ----
  const oldBookmarks = await n(tx, `SELECT COUNT(*) AS n FROM bookmarks WHERE question_id IN (${OLD})`, [set]);
  await tx.runAsync(
    `INSERT INTO legacy_remap_conflicts (remap_set, kind, old_question_id, new_question_id, payload_json, created_at)
     SELECT r.remap_set, 'bookmark_merged', r.old_question_id, r.new_question_id, json_object('created_at', b.created_at), ?
       FROM bookmarks b JOIN legacy_question_remap r ON r.old_question_id = b.question_id AND r.remap_set = ?
      WHERE EXISTS (SELECT 1 FROM bookmarks nb WHERE nb.question_id = r.new_question_id)`,
    [now, set]
  );
  const merged = await archived("bookmark_merged");
  await tx.runAsync(
    `UPDATE bookmarks SET created_at = MIN(created_at, (SELECT b2.created_at FROM bookmarks b2 JOIN legacy_question_remap r ON r.old_question_id = b2.question_id AND r.remap_set = ? WHERE r.new_question_id = bookmarks.question_id))
      WHERE question_id IN (SELECT r.new_question_id FROM legacy_question_remap r JOIN bookmarks b3 ON b3.question_id = r.old_question_id WHERE r.remap_set = ?)`,
    [set, set]
  );
  await tx.runAsync(
    `INSERT OR IGNORE INTO bookmarks (question_id, created_at)
     SELECT r.new_question_id, b.created_at FROM bookmarks b JOIN legacy_question_remap r ON r.old_question_id = b.question_id AND r.remap_set = ?`,
    [set]
  );
  await tx.runAsync(`DELETE FROM bookmarks WHERE question_id IN (${OLD})`, [set]);

  // ---- Practice sessions: question references only; answers, outcomes, timestamps and payloads are untouched. ----
  const remapTo = "(SELECT r.new_question_id FROM legacy_question_remap r WHERE r.remap_set = ? AND r.old_question_id = ";
  const sqMoved = (await tx.runAsync(`UPDATE session_questions SET question_id = ${remapTo}session_questions.question_id) WHERE question_id IN (${OLD})`, [set, set])).changes;
  const saMoved = (await tx.runAsync(`UPDATE session_answers SET question_id = ${remapTo}session_answers.question_id) WHERE question_id IN (${OLD})`, [set, set])).changes;

  // ---- Issue reports (UNIQUE per question): archive a colliding report completely, then move the rest unchanged. ----
  await tx.runAsync(
    `INSERT INTO legacy_remap_conflicts (remap_set, kind, old_question_id, new_question_id, payload_json, created_at)
     SELECT r.remap_set, 'issue_report_conflict', r.old_question_id, r.new_question_id,
            json_object('id', ir.id, 'issue_types_json', ir.issue_types_json, 'details', ir.details, 'surface', ir.surface,
                        'question_snapshot_json', ir.question_snapshot_json, 'created_at', ir.created_at, 'updated_at', ir.updated_at, 'exported_at', ir.exported_at), ?
       FROM question_issue_reports ir JOIN legacy_question_remap r ON r.old_question_id = ir.question_id AND r.remap_set = ?
      WHERE EXISTS (SELECT 1 FROM question_issue_reports nr WHERE nr.question_id = r.new_question_id)`,
    [now, set]
  );
  const archivedReports = await archived("issue_report_conflict");
  const reportsMoved = (await tx.runAsync(`UPDATE OR IGNORE question_issue_reports SET question_id = ${remapTo}question_issue_reports.question_id) WHERE question_id IN (${OLD})`, [set, set])).changes;
  await tx.runAsync(`DELETE FROM question_issue_reports WHERE question_id IN (${OLD})`, [set]); // only the archived conflicts remain here

  // ---- Library membership (PK unit_id+question_id): remap; archive a collision before dropping it. Never silently discarded. ----
  await tx.runAsync(
    `INSERT INTO legacy_remap_conflicts (remap_set, kind, old_question_id, new_question_id, payload_json, created_at)
     SELECT r.remap_set, 'library_membership_conflict', r.old_question_id, r.new_question_id,
            json_object('unit_id', m.unit_id, 'book_id', m.book_id, 'position', m.position), ?
       FROM content_unit_questions m JOIN legacy_question_remap r ON r.old_question_id = m.question_id AND r.remap_set = ?
      WHERE EXISTS (SELECT 1 FROM content_unit_questions x WHERE x.unit_id = m.unit_id AND x.question_id = r.new_question_id)`,
    [now, set]
  );
  const archivedMembers = await archived("library_membership_conflict");
  const membersMoved = (await tx.runAsync(`UPDATE OR IGNORE content_unit_questions SET question_id = ${remapTo}content_unit_questions.question_id) WHERE question_id IN (${OLD})`, [set, set])).changes;
  await tx.runAsync(`DELETE FROM content_unit_questions WHERE question_id IN (${OLD})`, [set]); // only the archived conflicts remain here

  // ---- Session filters that name the obsolete institution / papers: rewrite, keeping the original in the archive. ----
  let filtersRewritten = 0;
  const f = spec.filter;
  const filterRows = await tx.getAllAsync<{ id: string; filter_json: string }>(
    "SELECT id, filter_json FROM practice_sessions WHERE instr(filter_json, ?) > 0 OR instr(filter_json, ?) > 0", [f.institutionFrom, f.paperIdPrefix]
  );
  for (const row of filterRows) {
    let filter: Record<string, unknown>;
    try { filter = JSON.parse(row.filter_json) as Record<string, unknown>; } catch { continue; }
    const next: Record<string, unknown> = { ...filter };
    if (next.institutionId === f.institutionFrom) next.institutionId = f.institutionTo;
    if (Array.isArray(next.institutionIds)) next.institutionIds = [...new Set((next.institutionIds as string[]).map((i) => (i === f.institutionFrom ? f.institutionTo : i)))];
    if (typeof next.paperId === "string" && next.paperId.startsWith(f.paperIdPrefix)) delete next.paperId;
    if (Array.isArray(next.paperIds)) {
      const kept = (next.paperIds as string[]).filter((p) => !p.startsWith(f.paperIdPrefix));
      if (kept.length > 0) next.paperIds = kept; else delete next.paperIds;
    }
    const json = JSON.stringify(next);
    if (json === row.filter_json) continue;
    await tx.runAsync(
      "INSERT INTO legacy_remap_conflicts (remap_set, kind, old_question_id, new_question_id, payload_json, created_at) VALUES (?, 'session_filter', NULL, NULL, ?, ?)",
      [set, JSON.stringify({ session_id: row.id, filter_json: row.filter_json }), now]
    );
    await tx.runAsync("UPDATE practice_sessions SET filter_json = ? WHERE id = ?", [json, row.id]);
    filtersRewritten++;
  }

  // ---- Verify every student reference was transferred BEFORE anything is deleted. ----
  const remaining =
    await n(tx, `SELECT COUNT(*) AS n FROM bookmarks WHERE question_id IN (${OLD})`, [set]) +
    await n(tx, `SELECT COUNT(*) AS n FROM session_questions WHERE question_id IN (${OLD})`, [set]) +
    await n(tx, `SELECT COUNT(*) AS n FROM session_answers WHERE question_id IN (${OLD})`, [set]) +
    await n(tx, `SELECT COUNT(*) AS n FROM question_issue_reports WHERE question_id IN (${OLD})`, [set]) +
    await n(tx, `SELECT COUNT(*) AS n FROM content_unit_questions WHERE question_id IN (${OLD})`, [set]);
  if (remaining > 0) throw new Error(`Legacy remap ${set}: ${remaining} user reference(s) still point at obsolete questions.`);
  const after = {
    bookmarks: await n(tx, "SELECT COUNT(*) AS n FROM bookmarks"),
    sq: await n(tx, "SELECT COUNT(*) AS n FROM session_questions"),
    sa: await n(tx, "SELECT COUNT(*) AS n FROM session_answers"),
    reports: await n(tx, "SELECT COUNT(*) AS n FROM question_issue_reports"),
    members: await n(tx, "SELECT COUNT(*) AS n FROM content_unit_questions")
  };
  if (
    after.bookmarks !== before.bookmarks - merged || after.sq !== before.sq || after.sa !== before.sa ||
    after.reports !== before.reports - archivedReports || after.members !== before.members - archivedMembers
  ) {
    throw new Error(`Legacy remap ${set}: user row counts changed unexpectedly (${JSON.stringify({ before, after, merged, archivedReports, archivedMembers })}).`);
  }
  if (merged > oldBookmarks) throw new Error(`Legacy remap ${set}: inconsistent bookmark merge count.`);

  // ---- Delete the obsolete records (options, appearances and sources cascade from questions). ----
  const del = { questions: 0, papers: 0, examRules: 0, sourceDocuments: 0, batches: 0, institutions: 0 };
  del.questions = (await tx.runAsync(`DELETE FROM questions WHERE id IN (${OLD})`, [set])).changes;
  if (await n(tx, `SELECT COUNT(*) AS n FROM questions WHERE id IN (${OLD})`, [set]) > 0) throw new Error(`Legacy remap ${set}: obsolete questions survived deletion.`);
  const papersOf = "SELECT p.id FROM exam_papers p WHERE p.institution_id = ? AND p.retired_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM question_appearances a WHERE a.paper_id = p.id)";
  del.examRules = (await tx.runAsync(`DELETE FROM exam_rules WHERE paper_id IN (${papersOf})`, [spec.retiredInstitutionId])).changes;
  del.papers = (await tx.runAsync(`DELETE FROM exam_papers WHERE id IN (${papersOf})`, [spec.retiredInstitutionId])).changes;
  const docScope = scope(spec, "b.id");
  del.sourceDocuments = (await tx.runAsync(
    `DELETE FROM source_documents WHERE batch_id IN (SELECT b.id FROM question_batches b WHERE b.retired_at IS NOT NULL AND ${docScope.sql})
       AND NOT EXISTS (SELECT 1 FROM question_sources s WHERE s.source_document_id = source_documents.id)
       AND NOT EXISTS (SELECT 1 FROM question_appearances a WHERE a.source_document_id = source_documents.id)`,
    docScope.params
  )).changes;
  const batchScope = scope(spec, "question_batches.id");
  del.batches = (await tx.runAsync(
    `DELETE FROM question_batches WHERE retired_at IS NOT NULL AND ${batchScope.sql}
       AND NOT EXISTS (SELECT 1 FROM questions q WHERE q.batch_id = question_batches.id)
       AND NOT EXISTS (SELECT 1 FROM source_documents d WHERE d.batch_id = question_batches.id)`,
    batchScope.params
  )).changes;
  del.institutions = (await tx.runAsync(
    "DELETE FROM institutions WHERE id = ? AND NOT EXISTS (SELECT 1 FROM exam_papers p WHERE p.institution_id = institutions.id)", [spec.retiredInstitutionId]
  )).changes;

  await tx.runAsync("UPDATE legacy_question_remap SET applied_at = ? WHERE remap_set = ? AND applied_at IS NULL", [now, set]);
  const summary: LegacyCutoverSummary = {
    remapSet: set, mappingRows, legacyQuestionsPresent: present,
    retired: { batches: retiredBatches, papers: retiredPapers },
    bookmarks: { moved: oldBookmarks - merged, mergedIntoExisting: merged },
    sessionQuestionsMoved: sqMoved, sessionAnswersMoved: saMoved,
    issueReports: { moved: reportsMoved, archivedConflicts: archivedReports },
    libraryMembership: { moved: membersMoved, archivedConflicts: archivedMembers },
    sessionFiltersRewritten: filtersRewritten, deleted: del, remainingReferencesToObsoleteIds: remaining
  };
  // The first completed run is the authoritative record; later clean-up-only runs do not overwrite it.
  await tx.runAsync("INSERT OR IGNORE INTO legacy_cutover_runs (remap_set, completed_at, summary_json) VALUES (?, ?, ?)", [set, now, JSON.stringify(summary)]);
  return summary;
}
