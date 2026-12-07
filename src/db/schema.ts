import type { SqlDb } from "./types.ts";

/**
 * Ordered, append-only migrations. Never edit a shipped migration; add a new one.
 * Content tables (institutions … question_sources) are written only by the importer.
 * User-owned tables (user_profile, bookmarks, practice_*, session_*) are never
 * touched by imports, so content updates cannot destroy progress.
 */
export interface Migration { version: number; name: string; sql: string }

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: "initial_schema",
    sql: `
CREATE TABLE institutions (
  id TEXT PRIMARY KEY NOT NULL,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

CREATE TABLE question_batches (
  id TEXT PRIMARY KEY NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('varsity','medical','engineering')),
  description TEXT,
  schema_version INTEGER NOT NULL,
  imported_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  import_count INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE source_documents (
  id TEXT PRIMARY KEY NOT NULL,
  batch_id TEXT NOT NULL REFERENCES question_batches(id),
  filename TEXT NOT NULL,
  title TEXT,
  sha256 TEXT,
  source_type TEXT NOT NULL CHECK (source_type IN ('pdf','image','structured-data','other')),
  notes TEXT
);

CREATE TABLE exam_papers (
  id TEXT PRIMARY KEY NOT NULL,
  institution_id TEXT NOT NULL REFERENCES institutions(id),
  category TEXT NOT NULL CHECK (category IN ('varsity','medical','engineering')),
  year INTEGER NOT NULL,
  academic_session TEXT,
  unit TEXT,
  title TEXT
);
CREATE INDEX idx_papers_inst_year ON exam_papers(institution_id, year DESC);
CREATE INDEX idx_papers_category ON exam_papers(category, year DESC);

CREATE TABLE exam_rules (
  id TEXT PRIMARY KEY NOT NULL,
  paper_id TEXT NOT NULL REFERENCES exam_papers(id),
  correct_marks REAL,
  incorrect_penalty REAL,
  unanswered_marks REAL,
  duration_seconds INTEGER,
  total_questions INTEGER,
  verification_status TEXT NOT NULL CHECK (verification_status IN ('verified','illustrative','unconfigured')),
  source_note TEXT
);
CREATE INDEX idx_rules_paper ON exam_rules(paper_id);

CREATE TABLE questions (
  id TEXT PRIMARY KEY NOT NULL,
  batch_id TEXT NOT NULL REFERENCES question_batches(id),
  category TEXT NOT NULL CHECK (category IN ('varsity','medical','engineering')),
  text TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('single_choice','multiple_choice')),
  subject TEXT,
  topic TEXT,
  answer_status TEXT NOT NULL CHECK (answer_status IN ('verified','unverified','unknown')),
  content_status TEXT NOT NULL CHECK (content_status IN ('verified','unverified')),
  explanation TEXT,
  asset_paths TEXT,
  content_hash TEXT NOT NULL
);
CREATE INDEX idx_questions_category ON questions(category, answer_status);
CREATE INDEX idx_questions_subject ON questions(subject);
CREATE INDEX idx_questions_batch ON questions(batch_id);

CREATE TABLE question_options (
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  option_key TEXT NOT NULL,
  text TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  is_correct INTEGER NOT NULL DEFAULT 0 CHECK (is_correct IN (0,1)),
  PRIMARY KEY (question_id, option_key)
);
CREATE INDEX idx_options_question_order ON question_options(question_id, sort_order);

CREATE TABLE question_appearances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  paper_id TEXT NOT NULL REFERENCES exam_papers(id),
  question_number INTEGER,
  page_number INTEGER,
  source_document_id TEXT REFERENCES source_documents(id)
);
CREATE UNIQUE INDEX uq_appearance ON question_appearances(question_id, paper_id, IFNULL(question_number, 0), IFNULL(page_number, 0));
CREATE INDEX idx_appearance_paper ON question_appearances(paper_id, question_number);

CREATE TABLE question_sources (
  question_id TEXT PRIMARY KEY NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  source_document_id TEXT NOT NULL REFERENCES source_documents(id),
  page_number INTEGER,
  question_number INTEGER
);

CREATE TABLE user_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  display_name TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'bn' CHECK (language IN ('bn','en')),
  target_category TEXT CHECK (target_category IN ('varsity','medical','engineering')),
  flash_seconds INTEGER NOT NULL DEFAULT 30 CHECK (flash_seconds BETWEEN 5 AND 600),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE bookmarks (
  question_id TEXT PRIMARY KEY NOT NULL REFERENCES questions(id),
  created_at INTEGER NOT NULL
);

CREATE TABLE practice_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('flash','exam')),
  status TEXT NOT NULL CHECK (status IN ('active','completed','abandoned')),
  filter_json TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  deadline_at INTEGER,
  duration_seconds INTEGER,
  per_question_seconds INTEGER,
  finish_reason TEXT CHECK (finish_reason IN ('submitted','time_expired','exited')),
  rule_correct_marks REAL,
  rule_incorrect_penalty REAL,
  rule_unanswered_marks REAL,
  rule_status TEXT CHECK (rule_status IN ('verified','illustrative','unconfigured')),
  result_json TEXT
);
CREATE INDEX idx_sessions_status ON practice_sessions(status, started_at DESC);

CREATE TABLE session_questions (
  session_id TEXT NOT NULL REFERENCES practice_sessions(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  question_id TEXT NOT NULL REFERENCES questions(id),
  cycle INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (session_id, position)
);

CREATE TABLE session_answers (
  session_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  question_id TEXT NOT NULL REFERENCES questions(id),
  selected_keys TEXT NOT NULL DEFAULT '[]',
  outcome TEXT NOT NULL CHECK (outcome IN ('correct','incorrect','skipped','timed_out','unanswered')),
  time_spent_ms INTEGER,
  answered_at INTEGER,
  PRIMARY KEY (session_id, position),
  FOREIGN KEY (session_id, position) REFERENCES session_questions(session_id, position) ON DELETE CASCADE
);
CREATE INDEX idx_answers_question ON session_answers(question_id);
`
  },
  {
    version: 2,
    name: "batch_pack_signature",
    sql: `
ALTER TABLE question_batches ADD COLUMN pack_signature TEXT;
`
  },
  {
    version: 3,
    name: "exam_section_selection_config",
    sql: `
ALTER TABLE exam_rules ADD COLUMN selection_config TEXT;
`
  },
  {
    version: 4,
    name: "official_rule_component_total_marks",
    sql: `
ALTER TABLE exam_rules ADD COLUMN total_marks REAL;
`
  },
  {
    version: 5,
    name: "session_rule_component_total_marks",
    sql: `
ALTER TABLE practice_sessions ADD COLUMN rule_total_marks REAL;
`
  },
  {
    version: 6,
    name: "marking_profiles",
    sql: `
-- User-owned data only (never importer-owned content tables). Built-in profiles ship in code, not in the database.
ALTER TABLE practice_sessions ADD COLUMN rule_profile_json TEXT;

CREATE TABLE user_marking_profiles (
  id TEXT PRIMARY KEY NOT NULL,
  profile_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- scope_key: '*' (all practice) or 'u:<universityKey>'. profile_id may name a built-in or a user profile.
CREATE TABLE marking_preferences (
  scope_key TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
`
  },
  {
    version: 7,
    name: "exam_answer_review_flag",
    sql: `
-- Mark-for-review flag per exam question (user-owned session data; does not affect scoring).
ALTER TABLE session_answers ADD COLUMN flagged INTEGER NOT NULL DEFAULT 0;
`
  },
  {
    version: 8,
    name: "publications_library",
    sql: `
-- Publisher/book content is kept apart from university papers (exam_papers/question_appearances) but reuses the shared
-- questions/question_options tables and therefore the whole practice engine. A question belongs to a book through
-- content_unit_questions; it is part of the default (university) practice pool only when it also has a paper appearance.
CREATE TABLE publishers (
  id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  name_bn TEXT,
  kind TEXT NOT NULL DEFAULT 'publisher' CHECK (kind IN ('publisher','coaching','institution','community')),
  description TEXT,
  website TEXT,
  logo_key TEXT,
  logo_license TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE content_books (
  id TEXT PRIMARY KEY NOT NULL,
  publisher_id TEXT NOT NULL REFERENCES publishers(id),
  title TEXT NOT NULL,
  title_bn TEXT,
  edition TEXT,
  publication_year INTEGER,
  subject TEXT,
  language TEXT NOT NULL DEFAULT 'bn' CHECK (language IN ('bn','en','mixed')),
  target_category TEXT NOT NULL DEFAULT 'general' CHECK (target_category IN ('varsity','medical','engineering','general')),
  content_type TEXT NOT NULL DEFAULT 'question_bank' CHECK (content_type IN ('book','question_bank','model_test','mixed')),
  verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('verified','unverified','metadata_only')),
  content_version INTEGER NOT NULL DEFAULT 1,
  version_label TEXT,
  source_note TEXT,
  license_status TEXT NOT NULL DEFAULT 'permission_pending' CHECK (license_status IN ('licensed','public_domain','owner_created','permission_pending','metadata_only')),
  license_note TEXT,
  -- Availability, not existence: 'removed' and 'catalogue_only' books keep their rows (and the questions user data points to).
  install_state TEXT NOT NULL DEFAULT 'bundled' CHECK (install_state IN ('catalogue_only','bundled','installed','removed')),
  cover_key TEXT,
  question_count INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_books_publisher ON content_books(publisher_id, title);

CREATE TABLE content_units (
  id TEXT PRIMARY KEY NOT NULL,
  book_id TEXT NOT NULL REFERENCES content_books(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES content_units(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'chapter' CHECK (kind IN ('chapter','unit','section','test')),
  title TEXT NOT NULL,
  title_bn TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  question_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_units_book ON content_units(book_id, sort_order);
CREATE INDEX idx_units_parent ON content_units(parent_id);

-- No cascade from questions: question rows are never deleted (bookmarks and history reference them).
CREATE TABLE content_unit_questions (
  unit_id TEXT NOT NULL REFERENCES content_units(id) ON DELETE CASCADE,
  book_id TEXT NOT NULL REFERENCES content_books(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES questions(id),
  position INTEGER NOT NULL,
  PRIMARY KEY (unit_id, question_id)
);
CREATE INDEX idx_cuq_question ON content_unit_questions(question_id);
CREATE INDEX idx_cuq_book ON content_unit_questions(book_id, position);

-- Metadata-only publisher identities (no logos, no books). Bangla spellings are provisional until owner-verified.
INSERT OR IGNORE INTO publishers (id, slug, name, name_bn, kind, sort_order) VALUES
  ('pub-udvash', 'udvash', 'Udvash', 'উদ্ভাস', 'coaching', 10),
  ('pub-aspect', 'aspect', 'ASPECT', 'অ্যাসপেক্ট', 'publisher', 20),
  ('pub-acs', 'acs', 'ACS', 'এসিএস', 'publisher', 30),
  ('pub-pankouri', 'pankouri', 'Pankouri', 'পানকৌড়ি', 'publisher', 40),
  ('pub-joykoli', 'joykoli', 'Joykoli', 'জয়কলি', 'publisher', 50);
`
  },
  {
    version: 9,
    name: "merge_hstu_2024_2025_verified_question_papers",
    sql: `
-- Create the canonical paper if an older installation only has the imported alias.
INSERT OR IGNORE INTO exam_papers (id, institution_id, category, year, academic_session, unit, title)
SELECT 'hstu-a-2024-2025-shift-1', institution_id, category, year, academic_session, unit, title
FROM exam_papers WHERE id = 'hstu-import-a-2024-2025-shift-1';

-- Move existing question provenance/appearances to the canonical HSTU catalogue identity.
UPDATE question_appearances SET paper_id = 'hstu-a-2024-2025-shift-1' WHERE paper_id = 'hstu-import-a-2024-2025-shift-1';

-- Keep the active practice-session paper filter linked; immutable result/profile snapshots remain unchanged.
UPDATE practice_sessions
SET filter_json = REPLACE(filter_json, 'hstu-import-a-2024-2025-shift-1', 'hstu-a-2024-2025-shift-1')
WHERE instr(filter_json, 'hstu-import-a-2024-2025-shift-1') > 0;

-- Remove only the duplicate unconfigured rule; the canonical verified 100-mark total is retained.
DELETE FROM exam_rules
WHERE paper_id = 'hstu-import-a-2024-2025-shift-1' AND verification_status = 'unconfigured';

-- Remove the obsolete alias row once no active appearance or rule references it.
DELETE FROM exam_papers
WHERE id = 'hstu-import-a-2024-2025-shift-1'
  AND NOT EXISTS (SELECT 1 FROM question_appearances WHERE paper_id = 'hstu-import-a-2024-2025-shift-1')
  AND NOT EXISTS (SELECT 1 FROM exam_rules WHERE paper_id = 'hstu-import-a-2024-2025-shift-1');

-- Create the canonical paper if an older installation only has the imported alias.
INSERT OR IGNORE INTO exam_papers (id, institution_id, category, year, academic_session, unit, title)
SELECT 'hstu-a-2024-2025-shift-2', institution_id, category, year, academic_session, unit, title
FROM exam_papers WHERE id = 'hstu-import-a-2024-2025-shift-2';

-- Move existing question provenance/appearances to the canonical HSTU catalogue identity.
UPDATE question_appearances SET paper_id = 'hstu-a-2024-2025-shift-2' WHERE paper_id = 'hstu-import-a-2024-2025-shift-2';

-- Keep the active practice-session paper filter linked; immutable result/profile snapshots remain unchanged.
UPDATE practice_sessions
SET filter_json = REPLACE(filter_json, 'hstu-import-a-2024-2025-shift-2', 'hstu-a-2024-2025-shift-2')
WHERE instr(filter_json, 'hstu-import-a-2024-2025-shift-2') > 0;

-- Remove only the duplicate unconfigured rule; the canonical verified 100-mark total is retained.
DELETE FROM exam_rules
WHERE paper_id = 'hstu-import-a-2024-2025-shift-2' AND verification_status = 'unconfigured';

-- Remove the obsolete alias row once no active appearance or rule references it.
DELETE FROM exam_papers
WHERE id = 'hstu-import-a-2024-2025-shift-2'
  AND NOT EXISTS (SELECT 1 FROM question_appearances WHERE paper_id = 'hstu-import-a-2024-2025-shift-2')
  AND NOT EXISTS (SELECT 1 FROM exam_rules WHERE paper_id = 'hstu-import-a-2024-2025-shift-2');

-- Create the canonical paper if an older installation only has the imported alias.
INSERT OR IGNORE INTO exam_papers (id, institution_id, category, year, academic_session, unit, title)
SELECT 'hstu-a-2024-2025-shift-3', institution_id, category, year, academic_session, unit, title
FROM exam_papers WHERE id = 'hstu-import-a-2024-2025-shift-3';

-- Move existing question provenance/appearances to the canonical HSTU catalogue identity.
UPDATE question_appearances SET paper_id = 'hstu-a-2024-2025-shift-3' WHERE paper_id = 'hstu-import-a-2024-2025-shift-3';

-- Keep the active practice-session paper filter linked; immutable result/profile snapshots remain unchanged.
UPDATE practice_sessions
SET filter_json = REPLACE(filter_json, 'hstu-import-a-2024-2025-shift-3', 'hstu-a-2024-2025-shift-3')
WHERE instr(filter_json, 'hstu-import-a-2024-2025-shift-3') > 0;

-- Remove only the duplicate unconfigured rule; the canonical verified 100-mark total is retained.
DELETE FROM exam_rules
WHERE paper_id = 'hstu-import-a-2024-2025-shift-3' AND verification_status = 'unconfigured';

-- Remove the obsolete alias row once no active appearance or rule references it.
DELETE FROM exam_papers
WHERE id = 'hstu-import-a-2024-2025-shift-3'
  AND NOT EXISTS (SELECT 1 FROM question_appearances WHERE paper_id = 'hstu-import-a-2024-2025-shift-3')
  AND NOT EXISTS (SELECT 1 FROM exam_rules WHERE paper_id = 'hstu-import-a-2024-2025-shift-3');

-- Create the canonical paper if an older installation only has the imported alias.
INSERT OR IGNORE INTO exam_papers (id, institution_id, category, year, academic_session, unit, title)
SELECT 'hstu-b-2024-2025-shift-1', institution_id, category, year, academic_session, unit, title
FROM exam_papers WHERE id = 'hstu-import-b-2024-2025-shift-1';

-- Move existing question provenance/appearances to the canonical HSTU catalogue identity.
UPDATE question_appearances SET paper_id = 'hstu-b-2024-2025-shift-1' WHERE paper_id = 'hstu-import-b-2024-2025-shift-1';

-- Keep the active practice-session paper filter linked; immutable result/profile snapshots remain unchanged.
UPDATE practice_sessions
SET filter_json = REPLACE(filter_json, 'hstu-import-b-2024-2025-shift-1', 'hstu-b-2024-2025-shift-1')
WHERE instr(filter_json, 'hstu-import-b-2024-2025-shift-1') > 0;

-- Remove only the duplicate unconfigured rule; the canonical verified 100-mark total is retained.
DELETE FROM exam_rules
WHERE paper_id = 'hstu-import-b-2024-2025-shift-1' AND verification_status = 'unconfigured';

-- Remove the obsolete alias row once no active appearance or rule references it.
DELETE FROM exam_papers
WHERE id = 'hstu-import-b-2024-2025-shift-1'
  AND NOT EXISTS (SELECT 1 FROM question_appearances WHERE paper_id = 'hstu-import-b-2024-2025-shift-1')
  AND NOT EXISTS (SELECT 1 FROM exam_rules WHERE paper_id = 'hstu-import-b-2024-2025-shift-1');

-- Create the canonical paper if an older installation only has the imported alias.
INSERT OR IGNORE INTO exam_papers (id, institution_id, category, year, academic_session, unit, title)
SELECT 'hstu-b-2024-2025-shift-2', institution_id, category, year, academic_session, unit, title
FROM exam_papers WHERE id = 'hstu-import-b-2024-2025-shift-2';

-- Move existing question provenance/appearances to the canonical HSTU catalogue identity.
UPDATE question_appearances SET paper_id = 'hstu-b-2024-2025-shift-2' WHERE paper_id = 'hstu-import-b-2024-2025-shift-2';

-- Keep the active practice-session paper filter linked; immutable result/profile snapshots remain unchanged.
UPDATE practice_sessions
SET filter_json = REPLACE(filter_json, 'hstu-import-b-2024-2025-shift-2', 'hstu-b-2024-2025-shift-2')
WHERE instr(filter_json, 'hstu-import-b-2024-2025-shift-2') > 0;

-- Remove only the duplicate unconfigured rule; the canonical verified 100-mark total is retained.
DELETE FROM exam_rules
WHERE paper_id = 'hstu-import-b-2024-2025-shift-2' AND verification_status = 'unconfigured';

-- Remove the obsolete alias row once no active appearance or rule references it.
DELETE FROM exam_papers
WHERE id = 'hstu-import-b-2024-2025-shift-2'
  AND NOT EXISTS (SELECT 1 FROM question_appearances WHERE paper_id = 'hstu-import-b-2024-2025-shift-2')
  AND NOT EXISTS (SELECT 1 FROM exam_rules WHERE paper_id = 'hstu-import-b-2024-2025-shift-2');
`
  },
  {
    version: 10,
    name: "option_and_explanation_assets",
    sql: `
-- Shared offline visual support: image-based options and explanation figures. NULL = none (all existing rows).
ALTER TABLE questions ADD COLUMN explanation_asset_paths TEXT;
ALTER TABLE question_options ADD COLUMN asset_paths TEXT;
`
  },
  {
    version: 11,
    name: "retire_ru_lokkho_and_ruv_content",
    sql: `
-- Soft retirement (tombstone), not deletion: RU Lokkho ('ru') and RU-V ('ru-verified-bank') question-pack content is
-- being removed from the app's active source JSON and future bundled seeds (see docs/DECISIONS.md), but any rows an
-- existing installation already imported must stay in place so bookmarks, attempts, results and source/provenance
-- views keep resolving. retired_at NULL = active (the default for every other institution/batch, including fresh
-- installs, which never import this content at all). A non-NULL retired_at marks a paper or batch as excluded from
-- the active catalogue and practice pools (see ELIGIBLE_SQL / filterClauses in src/repositories/content.ts) while
-- every question, option, appearance, source_document and user-owned row it is reachable from remains untouched.
ALTER TABLE exam_papers ADD COLUMN retired_at INTEGER;
ALTER TABLE question_batches ADD COLUMN retired_at INTEGER;

UPDATE exam_papers SET retired_at = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE institution_id IN ('ru', 'ru-verified-bank') AND retired_at IS NULL;

UPDATE question_batches SET retired_at = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE (id LIKE 'ru-c-%' OR id LIKE 'ru-vq-%') AND retired_at IS NULL;
`
  },
  {
    version: 12,
    name: "library_catalogue_metadata",
    sql: `
-- Additive catalogue metadata so any publisher's book/question bank can describe itself through data alone.
-- All columns are nullable; existing rows are untouched and nothing is inserted, so no publication, question or
-- retired RU/Lokkho record is created, changed or reactivated. Forward-compatible: older code ignores the columns.
--   authors / description / collection (series name): free text shown on the book detail page
--   identifiers_json: JSON object of external identifiers, e.g. {"isbn":"..."}; NULL when none are known
--   exam_relevance_json: JSON array of exam/university names the content is relevant to
--   coverage_note: what the book covers (sessions, units, page ranges)
ALTER TABLE content_books ADD COLUMN authors TEXT;
ALTER TABLE content_books ADD COLUMN description TEXT;
ALTER TABLE content_books ADD COLUMN collection TEXT;
ALTER TABLE content_books ADD COLUMN identifiers_json TEXT;
ALTER TABLE content_books ADD COLUMN exam_relevance_json TEXT;
ALTER TABLE content_books ADD COLUMN coverage_note TEXT;
-- Lightweight publication rights metadata (informational only; never a gate). Status reuses license_status / license_note.
--   rights_holder: copyright/rights holder name, NULL = not identified
--   rights_reference: optional evidence/reference or reviewer note (free text)
--   rights_reviewed_on: optional ISO date (YYYY-MM-DD) the owner last reviewed the rights information
ALTER TABLE content_books ADD COLUMN rights_holder TEXT;
ALTER TABLE content_books ADD COLUMN rights_reference TEXT;
ALTER TABLE content_books ADD COLUMN rights_reviewed_on TEXT;
`
  },
  {
    version: 13,
    name: "question_issue_reports",
    sql: `
-- User-owned content-defect reports ("this question looks wrong"). Entirely separate from bookmarks and from the exam
-- review flag (session_answers.flagged, a per-attempt revision aid). One report per canonical question (UNIQUE), so a
-- later report of the same question edits the existing row instead of duplicating it. Like bookmarks there is no
-- cascade from questions (question rows are never deleted) and content imports never touch this table.
--   issue_types_json: JSON array of issue category ids (validated in src/services/issueReports.ts)
--   question_snapshot_json: the question exactly as the learner saw it when first reported (text, options, key state,
--     explanation, figure paths, source appearances), so later content corrections do not erase the evidence
--   surface: where it was reported (flash/exam/result/browse/bookmarks), for triage only
--   exported_at: last time the report was handed to the OS share sheet; NOT a delivery receipt (NULL = never)
CREATE TABLE question_issue_reports (
  id TEXT PRIMARY KEY NOT NULL,
  question_id TEXT NOT NULL UNIQUE REFERENCES questions(id),
  issue_types_json TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  surface TEXT NOT NULL,
  question_snapshot_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  exported_at INTEGER
);
CREATE INDEX idx_question_issue_reports_updated ON question_issue_reports(updated_at DESC);
`
  },
  {
    version: 14,
    name: "ju_collection_replacement_prepare",
    sql: `
-- Explanation / extraction provenance that question packs already carry but earlier schemas dropped. NULL = none
-- (every existing row). Written by the importer and the bundled-seed copy; part of contentHash only when present.
ALTER TABLE questions ADD COLUMN extraction_note TEXT;
ALTER TABLE questions ADD COLUMN explanation_source TEXT;
ALTER TABLE questions ADD COLUMN explanation_verification TEXT;

-- Audit trail for legacy question-id replacement (see docs/JU_COLLECTION_MIGRATION.md). legacy_question_remap keeps the
-- old->new mapping that was applied (applied_at NULL = not yet applied); legacy_remap_conflicts keeps the full payload of
-- any user row that could not be moved because the target already had one (nothing is silently dropped);
-- legacy_cutover_runs records each completed replacement with its measured counts. Content tables never reference these.
CREATE TABLE legacy_question_remap (
  remap_set TEXT NOT NULL,
  old_question_id TEXT NOT NULL,
  new_question_id TEXT NOT NULL,
  applied_at INTEGER,
  PRIMARY KEY (remap_set, old_question_id)
);
CREATE INDEX idx_legacy_remap_new ON legacy_question_remap(new_question_id);

CREATE TABLE legacy_remap_conflicts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  remap_set TEXT NOT NULL,
  kind TEXT NOT NULL,
  old_question_id TEXT,
  new_question_id TEXT,
  payload_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE legacy_cutover_runs (
  remap_set TEXT PRIMARY KEY NOT NULL,
  completed_at INTEGER NOT NULL,
  summary_json TEXT NOT NULL
);

-- Deliberately NO retirement here. The superseded JU / JU-U content stays fully active until the new collection is imported:
-- the seed sync retires a legacy JU batch only inside the same transaction that hands its records to the new batch, and the
-- cutover (services/legacyCutover.ts) retires and removes the rest only after every new JU pack is present and every
-- student reference has been moved. A v13 install therefore never loses access to its old collection early.
`
  },
  {
    version: 15,
    name: "library_book_platform",
    sql: `
-- Book platform foundations (docs/library/LIBRARY_PLATFORM.md, ADR-044..ADR-046). Everything here is ADDITIVE: no existing
-- table is rebuilt and no CHECK is changed. RU-V and university rows keep their exact behaviour because every new column is
-- nullable or defaults to the previous behaviour (practice_gate = 'open').

-- Hierarchy semantics. content_units.kind stays the coarse legacy kind used by existing screens; role carries the
-- publication's own vocabulary (part, paper, subject, chapter, topic, subtopic, set, ...) without a CHECK so a new
-- publication type never needs a schema change. code is the publisher's stable numbering; pages are printed pages.
ALTER TABLE content_units ADD COLUMN role TEXT;
ALTER TABLE content_units ADD COLUMN code TEXT;
ALTER TABLE content_units ADD COLUMN page_start INTEGER;
ALTER TABLE content_units ADD COLUMN page_end INTEGER;
ALTER TABLE content_units ADD COLUMN subject_key TEXT;

-- answer_status keeps meaning "editorially verified". The source's own confidence in its printed key is answer_confidence
-- (informational). practice_gate is the explicit, package-derived decision that a record must NOT be offered in any practice
-- pool, even as a provisional candidate (answer-blocking flags, conflicting keys, ...). Default 'open' = unchanged behaviour.
ALTER TABLE questions ADD COLUMN answer_confidence TEXT;
ALTER TABLE questions ADD COLUMN practice_gate TEXT NOT NULL DEFAULT 'open' CHECK (practice_gate IN ('open','blocked'));

-- Raw + derived source provenance per library question. Raw values are stored as given; display fields are normalised by
-- the package conversion layer, never silently here. gate_reasons_json lists why practice_gate = 'blocked'.
CREATE TABLE question_provenance (
  question_id TEXT PRIMARY KEY NOT NULL REFERENCES questions(id),
  book_id TEXT NOT NULL REFERENCES content_books(id) ON DELETE CASCADE,
  source_ref TEXT,
  source_page INTEGER,
  source_file_page INTEGER,
  source_tag TEXT,
  source_institution TEXT,
  source_year INTEGER,
  subject_raw TEXT,
  subsection TEXT,
  answer_source_state TEXT NOT NULL CHECK (answer_source_state IN ('keyed','none_correct','missing')),
  explanation_state TEXT NOT NULL CHECK (explanation_state IN ('present','absent')),
  gate_reasons_json TEXT,
  extra_json TEXT
);
CREATE INDEX idx_provenance_book_source ON question_provenance(book_id, source_institution, source_year);
CREATE INDEX idx_provenance_book_page ON question_provenance(book_id, source_page);

-- Source review flags kept verbatim (one row per flag) so editorial queries and corrections can use them.
CREATE TABLE question_flags (
  question_id TEXT NOT NULL REFERENCES questions(id),
  flag TEXT NOT NULL,
  PRIMARY KEY (question_id, flag)
) WITHOUT ROWID;
CREATE INDEX idx_question_flags_flag ON question_flags(flag, question_id);

-- Every institution/session a question was printed for (one question can carry several source tags).
CREATE TABLE question_source_refs (
  question_id TEXT NOT NULL REFERENCES questions(id),
  ordinal INTEGER NOT NULL,
  institution TEXT NOT NULL,
  exam_year INTEGER,
  session_label TEXT,
  PRIMARY KEY (question_id, ordinal)
) WITHOUT ROWID;
CREATE INDEX idx_source_refs_inst ON question_source_refs(institution, exam_year, question_id);

-- Learner state. Deliberately NO foreign keys: units are replaced on a book update and a book may be removed, but the
-- learner's place must survive (it is validated against the current hierarchy when read).
CREATE TABLE book_reading_progress (
  book_id TEXT PRIMARY KEY NOT NULL,
  unit_id TEXT,
  question_id TEXT,
  source_page INTEGER,
  updated_at INTEGER NOT NULL
);

-- Test definitions a publication ships. official = 1 only when the publisher states it is a real model/mock paper;
-- a historical question set is never assumed to be a complete official exam.
CREATE TABLE book_test_templates (
  id TEXT PRIMARY KEY NOT NULL,
  book_id TEXT NOT NULL REFERENCES content_books(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('chapter','subject','full','model','custom')),
  title TEXT NOT NULL,
  title_bn TEXT,
  unit_id TEXT,
  subject_key TEXT,
  question_count INTEGER,
  duration_seconds INTEGER,
  marking_json TEXT,
  selection_json TEXT,
  official INTEGER NOT NULL DEFAULT 0 CHECK (official IN (0,1)),
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_book_tests_book ON book_test_templates(book_id, sort_order);

-- Package lifecycle record: which package/version/checksum a book was installed from.
CREATE TABLE book_installations (
  book_id TEXT PRIMARY KEY NOT NULL REFERENCES content_books(id) ON DELETE CASCADE,
  package_format INTEGER NOT NULL,
  package_id TEXT NOT NULL,
  package_sha256 TEXT,
  installed_at INTEGER NOT NULL,
  question_count INTEGER NOT NULL DEFAULT 0
);
`
  },
  {
    version: 16,
    name: "book_reader_activity",
    sql: `
-- Reader activity (docs/library/BOOK_READER.md). Learner state only; like book_reading_progress it has NO foreign keys so a
-- book update, removal or reinstall never deletes or blocks the learner's history. Rows are validated against the current
-- hierarchy when read. One row per question the learner actually opened in the reader (drives chapter/subject progress).
CREATE TABLE book_question_seen (
  book_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  view_count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (book_id, question_id)
) WITHOUT ROWID;
CREATE INDEX idx_book_seen_recent ON book_question_seen(book_id, last_seen_at DESC);
`
  },
  {
    version: 17,
    name: "package_management",
    sql: `
-- Package management (docs/library/PACKAGE_MANAGEMENT.md). Additive only. None of these tables references the content or learner
-- tables, so removing, updating or reinstalling a book can never cascade into stored packages, history or learner data.
-- book_packages: archives kept on this device so a removed or damaged book can be reinstalled offline.
CREATE TABLE book_packages (
  package_id TEXT PRIMARY KEY NOT NULL,
  book_id TEXT NOT NULL,
  content_version INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('import','catalogue','link')),
  file_name TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  archive_sha256 TEXT NOT NULL,
  question_count INTEGER NOT NULL DEFAULT 0,
  stored_at INTEGER NOT NULL
);
CREATE INDEX idx_book_packages_book ON book_packages(book_id, content_version DESC);
-- package_events: append-only install history (what happened, never question content).
CREATE TABLE package_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id TEXT,
  package_id TEXT,
  action TEXT NOT NULL CHECK (action IN ('install','update','reinstall','remove','delete_package','refused')),
  from_version INTEGER,
  to_version INTEGER,
  ok INTEGER NOT NULL,
  code TEXT,
  detail TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX idx_package_events_recent ON package_events(at DESC);
-- catalogue_entries: packages a student can acquire (bundled catalogue, a remote catalogue index or a local discovery).
CREATE TABLE catalogue_entries (
  book_id TEXT PRIMARY KEY NOT NULL,
  package_id TEXT NOT NULL,
  content_version INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('bundled','remote')),
  archive_bytes INTEGER,
  archive_sha256 TEXT,
  download_url TEXT,
  entry_json TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
`
  },
  {
    version: 18,
    name: "telegram_report_delivery",
    sql: `
-- Direct Telegram delivery of question issue reports (docs/backend/TELEGRAM_REPORT_DELIVERY.md). Additive only: question_issue_reports
-- is untouched, and so is its exported_at (which only means "the share sheet was opened"). Reports stay local; this table only
-- records what happened when the person chose to send one to the community.
--   revision: the report's updated_at when the latest attempt was made (the relay's idempotency unit with the install id)
--   status: sending | sent | failed | uncertain (sent = the relay confirmed Telegram accepted the document)
--   sent_revision / sent_at / telegram_message_id: the last revision confirmed delivered; kept when a newer revision is attempted
--   error_code: short machine-readable reason for failed / uncertain, never a message with secrets
-- One row per report, removed with the report (ON DELETE CASCADE).
CREATE TABLE telegram_report_deliveries (
  report_id TEXT PRIMARY KEY NOT NULL REFERENCES question_issue_reports(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sending','sent','failed','uncertain')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_attempt_at INTEGER NOT NULL,
  error_code TEXT,
  sent_revision INTEGER,
  sent_at INTEGER,
  telegram_message_id INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_telegram_report_deliveries_status ON telegram_report_deliveries(status);
-- Small key/value store for this feature: the random installation id sent to the relay (abuse limits, idempotency scope) and the
-- time the first-send privacy confirmation was accepted. Not a user account and not linked to the profile.
CREATE TABLE telegram_report_meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
`
  },
  {
    version: 19,
    name: "content_store",
    sql: `
-- Online/offline Store (docs/store/ARCHITECTURE.md, ADR-053..059). Additive only. None of these tables references the content or
-- learner tables, so a Store install, update, removal or reinstall can never cascade into questions, attempts, bookmarks or profile.
-- store_offers: the cached, signature-verified catalogue so the Store can be browsed offline.
CREATE TABLE store_offers (
  offer_id TEXT PRIMARY KEY NOT NULL,
  offer_kind TEXT NOT NULL CHECK (offer_kind IN ('university_collection','publisher_book')),
  status TEXT NOT NULL CHECK (status IN ('available','coming_soon','unavailable')),
  category TEXT NOT NULL,
  version INTEGER NOT NULL,
  manifest_sha256 TEXT,
  total_bytes INTEGER NOT NULL DEFAULT 0,
  question_count INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  entry_json TEXT NOT NULL,
  catalogue_version INTEGER NOT NULL,
  fetched_at INTEGER NOT NULL
);
-- store_installs: one row per offer this device has (or had) installed. state 'installing' that survives a restart is recovered to
-- 'failed' (resumable). origin 'legacy_bundle' marks content that was already in the database from a pre-Store APK.
CREATE TABLE store_installs (
  offer_id TEXT PRIMARY KEY NOT NULL,
  offer_kind TEXT NOT NULL CHECK (offer_kind IN ('university_collection','publisher_book')),
  state TEXT NOT NULL CHECK (state IN ('installing','installed','failed','removed')),
  origin TEXT NOT NULL CHECK (origin IN ('store','legacy_bundle','import')),
  version INTEGER,
  fingerprint TEXT,
  manifest_sha256 TEXT,
  manifest_json TEXT,
  target_version INTEGER,
  assets_state TEXT NOT NULL DEFAULT 'none' CHECK (assets_state IN ('none','complete','incomplete')),
  question_count INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0,
  stage TEXT,
  error_code TEXT,
  error_detail TEXT,
  installed_at INTEGER,
  updated_at INTEGER NOT NULL
);
-- store_install_batches: which question batches / papers an installed university offer owns (drives hide, reveal, update diff, remove).
CREATE TABLE store_install_batches (
  offer_id TEXT NOT NULL,
  batch_id TEXT NOT NULL,
  pack_signature TEXT NOT NULL,
  paper_ids_json TEXT NOT NULL DEFAULT '[]',
  question_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (offer_id, batch_id)
) WITHOUT ROWID;
CREATE INDEX idx_store_install_batches_batch ON store_install_batches(batch_id);
-- store_hidden: papers the Store itself hid (exam_papers.retired_at, v11) while an install is incomplete or after a removal.
-- The Store only ever reveals what it hid, so it can never un-retire content retired by another mechanism (e.g. the JU cutover).
CREATE TABLE store_hidden (
  offer_id TEXT NOT NULL,
  paper_id TEXT NOT NULL,
  hidden_at INTEGER NOT NULL,
  PRIMARY KEY (offer_id, paper_id)
) WITHOUT ROWID;
-- store_assets: content-addressed files kept in app-private storage (figures). store_install_assets maps an asset key to the file for an offer.
CREATE TABLE store_assets (
  sha256 TEXT PRIMARY KEY NOT NULL,
  ext TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  stored_at INTEGER NOT NULL
);
CREATE TABLE store_install_assets (
  offer_id TEXT NOT NULL,
  asset_key TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  PRIMARY KEY (offer_id, asset_key)
) WITHOUT ROWID;
CREATE INDEX idx_store_install_assets_key ON store_install_assets(asset_key);
CREATE INDEX idx_store_install_assets_sha ON store_install_assets(sha256);
-- store_events: append-only install history (what happened, never question content).
CREATE TABLE store_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  offer_id TEXT,
  action TEXT NOT NULL CHECK (action IN ('catalogue','install','update','remove','reinstall','recover','adopt','refused')),
  from_version INTEGER,
  to_version INTEGER,
  ok INTEGER NOT NULL,
  code TEXT,
  detail TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX idx_store_events_recent ON store_events(at DESC);
CREATE TABLE store_meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
`
  },
  {
    version: 20,
    name: "store_asset_overlays",
    sql: `
-- Dynamic figure placements delivered by the Store (services/store/overlay.ts). ADDITIVE: two new tables, nothing else changes.
-- store_overlays: one row per installed offer that carries an overlay (what was installed, for repair and diagnostics).
-- store_asset_overlays: one row per question with its stem/option/explanation placement lists (asset keys resolve through store_install_assets).
-- Both are deleted with the offer, so removing a book removes its placements and nothing else.
CREATE TABLE store_overlays (
  offer_id TEXT PRIMARY KEY NOT NULL,
  overlay_id TEXT NOT NULL,
  book_id TEXT NOT NULL,
  content_version INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  asset_count INTEGER NOT NULL,
  placed_count INTEGER NOT NULL,
  held_count INTEGER NOT NULL,
  question_count INTEGER NOT NULL
) WITHOUT ROWID;
CREATE TABLE store_asset_overlays (
  offer_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  placements_json TEXT NOT NULL,
  PRIMARY KEY (offer_id, question_id)
) WITHOUT ROWID;
CREATE INDEX idx_store_asset_overlays_question ON store_asset_overlays(question_id);
`
  },
  {
    version: 21,
    name: "store_brand_registry",
    sql: `
-- University/publisher identity and logos delivered by the signed Store catalogue (ADR-075, docs/store/BRANDING.md). ADDITIVE: two new tables.
-- store_brand_registry: the single verified registry document the device currently holds (id is always 1; a lower registry_version never replaces it).
-- store_brand_logos: logo key -> content-addressed file in app-private storage. The file itself is recorded in store_assets, so the existing orphan
-- sweep and integrity audit cover it; nothing here references content or learner tables, so a registry change can never touch questions or history.
CREATE TABLE store_brand_registry (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  registry_version INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  document_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE store_brand_logos (
  logo_key TEXT PRIMARY KEY NOT NULL,
  sha256 TEXT NOT NULL,
  ext TEXT NOT NULL,
  bytes INTEGER NOT NULL
) WITHOUT ROWID;
`
  },
  {
    version: 22,
    name: "profile_photo",
    sql: `
-- Optional local profile photo (services/profilePhoto.ts). ADDITIVE: one nullable column on the existing single-row user_profile table.
-- photo_path is a path RELATIVE to the app-private document directory (profile/photo-<time>-<rand>.jpg), never an absolute or cache URI,
-- so it survives container moves. NULL = no photo. Existing rows keep every other value untouched and simply read NULL.
ALTER TABLE user_profile ADD COLUMN photo_path TEXT;
`
  }
];

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

/** Applies pending migrations, each in its own transaction, tracked by PRAGMA user_version. */
export async function migrate(db: SqlDb, migrations: readonly Migration[] = MIGRATIONS): Promise<number> {
  await db.execAsync("PRAGMA foreign_keys = ON;");
  const row = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
  let current = row?.user_version ?? 0;
  const latest = migrations[migrations.length - 1]?.version ?? 0;
  if (current > latest) {
    throw new Error(`Database version ${current} is newer than this app (${latest}).`);
  }
  for (const migration of migrations) {
    if (migration.version <= current) continue;
    await db.withTransactionAsync(async (tx) => {
      await tx.execAsync(migration.sql);
      await tx.execAsync(`PRAGMA user_version = ${migration.version}`);
    });
    current = migration.version;
  }
  return current;
}
