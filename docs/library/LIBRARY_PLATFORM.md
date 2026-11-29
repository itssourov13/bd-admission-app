# Library platform (schema v15, LibraryPack v2)

Status: **foundation implemented and tested; reader, book home, search and exam integration are NOT yet built** (see docs/TASK_STATE.md).

## Three distinct things
1. **Historical RU-V ASPECT question sets** - archived university sets; unchanged by v15.
2. **ASPECT Master QB book** - a full question-bank publication (14,564 questions, 744 units, 30 parts) with explanations. Package status `licensed` (owner attestation 2026-11-29), `distributable: true`; answers and content remain `unverified`, so practice is provisional. Staged externally; not yet in the bundled seed.
3. **The generalized Library platform** - publisher > book > hierarchy > questions, driven by data, not by the four Master QB subjects.

## Schema v15 (additive)
- `content_units`: `role`, `code`, `page_start`, `page_end`, `subject_key` (role is free text, so new publication structures need no migration).
- `questions`: `answer_confidence`, `practice_gate` (`open` default | `blocked`).
- New tables: `question_provenance`, `question_flags`, `question_source_refs`, `book_reading_progress` (no FKs by design), `book_test_templates`, `book_installations`.
- `ELIGIBLE_SQL` and `REVIEW_CANDIDATE_SQL` require `practice_gate = 'open'`. `answer_status` still means editorially verified; the gate is a separate decision and never changes verification.

## Package install
`installBookPackage(db, reader, sha256)`: read manifest, check format/version/paths, verify every file SHA-256, check counts, then install through `installLibraryPack` in one transaction. The installation record is written by the `onInstalled(tx)` hook inside that same transaction; a failure rolls back the whole book. Downgrades are refused. `purgeBookContent` removes a book but keeps questions referenced by learner data.

## Measured (aarch64 Kali host, node:sqlite, NOT a phone)
Fresh migrate 18 ms; real-package install 3.9 s; repeat install 3.3 s (0 changed); Bengali `LIKE` search ~10 ms. Re-measure on device.

## Package management (schema v17)

The generalized delivery layer is now present: bundled/remote catalogue metadata, local ZIP picker, package preview/confirmation, transactional install/update, app-private archive retention, offline reinstall, remove-content/remove-both/delete-archive operations, storage/history UI and a module-level single-flight job. See `PACKAGE_MANAGEMENT.md` for the code map, lifecycle, schema and verification boundary.

The ASPECT Master QB entry uses local ZIP import (`downloadUrl: null`). Do not confuse its rights attestation with content/answer verification. Its current all-unverified answer/content status is a converter hard-code under reconciliation; this is not a confirmed Muse verdict.
