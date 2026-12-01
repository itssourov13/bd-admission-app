# Real v14 -> v16 migration rehearsal (2026-11-29)

Script: `node scripts/dev/migrate-rehearsal.ts <v14-seed.db> [workdir]` (Node 22.23.1). Works on an isolated copy; the source is hashed before and after.

Input: `bd-admission-app-data/aspect-master-qb-2026/backups/content_seed.v14.db`, SHA-256 `db7d5044a80a03a8a813699eaffea36b2f7af4946cdfd38867bff3b158786798`, user_version 14, 17,123 questions (16,421 verified / 679 unverified / 23 unknown), 1 book (RU-V ASPECT, bundled; 26 units, 1,828 memberships).

Results (aarch64 host, not a phone):
- Migrated 14 -> 16 (v15 library_book_platform + v16 book_reader_activity) in 80 ms.
- 28 pre-existing tables compared on their ORIGINAL columns (row count + SHA-256 of all rows): **0 differences**. A synthetic bookmark inserted before migration is among them.
- `PRAGMA quick_check` ok; `PRAGMA foreign_key_check` empty.
- 7 new tables, all empty: book_installations, book_question_seen, book_reading_progress, book_test_templates, question_flags, question_provenance, question_source_refs.
- Defaults: all 17,123 questions `practice_gate='open'`; 0 units with a `role` (RU-V behaviour unchanged).
- Re-running migrate: version stays 16, state identical (idempotent).
- Source file hash unchanged (read-only guarantee).

Limits: a seed holds no learner data, so learner preservation is proven with one synthetic bookmark plus the unchanged-table hashes, not a real student database. A real installed-app database (sessions/results) has not been tested; do this on a device copy during acceptance QA.
