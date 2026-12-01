# Library platform (schema v17, LibraryPack v2, package format 2)

**Status:** reader, book home, in-book search, test templates, package acquisition/management and local archive lifecycle are implemented in source. Host regression tests pass. The owner reports an overall v0.1.15 Android installation/smoke pass; individual picker, package lifecycle, pause/resume and per-image cases are not separately enumerated. Current package/media and online/offline boundaries: [`../audits/LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md`](../audits/LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md).

## Three distinct publication/data paths
1. **Historical RU-V ASPECT question sets** — the separate archived university-set publication. Do not merge it with Master QB.
2. **ASPECT Master QB 2026** — a full 14,564-question book/question-bank publication with 744 units and 30 question parts. Its v3 package is a catalogue acquisition, not a built-in seed pack.
3. **General Library platform** — publisher → book → hierarchy → question reader, progress, search, templates and package lifecycle; publication hierarchy is data-driven.

## Schema and package delivery
- Schema v17 adds `book_packages`, `package_events` and `catalogue_entries`. These package tables have no FKs into learner-owned or question content tables.
- Package Format 2 validates manifest/payload checksums, counts, version, rights and allowed paths before transactional import. Preview and explicit confirmation precede question-row installation.
- Catalogue startup sync is metadata-only. `catalogue_only` books contain no question rows until a package is installed.
- Offline ZIP copies are retained in app-private `document/packages` after install; offline reinstall is supported. Removal preserves learner-owned history/bookmarks/reading progress and unrelated publishers' questions.
- The package job is module-level and single-flight; leaving a screen does not stop it.

## ASPECT Master QB v3 current state

| Property | Value |
|---|---:|
| Package ID | `aspect-varsity-solution-master-qb-science-2026@3` |
| Questions / options | 14,564 / 58,917 |
| Units / parts | 744 / 30 |
| ZIP bytes | 2,347,198 |
| SHA-256 | `80ba08aa3653058abc75caf8a968f2c58142c82dd07e9901bb55144ffc8728e5` |
| Answer verified / exception | 14,165 / 399 |
| Content verified / exception | 14,104 / 460 |
| Practice gate open / blocked | 13,230 / 1,334 |
| Rights | `licensed`, `distributable: true`, owner attested 2026-11-29 |
| Download URL | none; local ZIP is the current acquisition route |

Muse's review method is authoritative. Valid high/medium-confidence A–E keys are verified by default unless a genuine answer-critical exception applies. Content/explanation doubt, answer confidence, gate, visuals and distribution rights remain separate. The 499 original image crops remain paused/excluded. See `PACKAGE_MANAGEMENT.md` and the answer-status audit.

## Download resume architecture
- Runtime: `src/services/downloadResume.ts`, wired via `packageRuntime.ts` and `packageJobsRuntime.ts`.
- Partial ZIP and two-slot resume record live under app-private `Paths.document/package-downloads`; metadata is written to a temp file and promoted with same-directory move.
- A single AppState listener requests a pause/checkpoint when the app leaves active state. Screen unmount does not own the transfer.
- Expo SDK 57.0.7 `savable()` is paused-only. Android can reconstruct from validated on-disk length with a tail backoff and conditional `If-Range`; HTTP 416 gets one restart and HTTP 200 after Range is handled by the installed native implementation as a fresh rewrite. iOS requires genuine opaque native resume data; otherwise it restarts from zero.
- Expected byte length and catalogue SHA-256 are checked before preview. The temporary download copy is removed after successful checksum verification; confirmed installation stores the offline archive.
- Process death can happen before JavaScript receives AppState, so no guarantee is made that every process kill is checkpointed. Device QA is still required.

## Scoring and correctness
`ELIGIBLE_SQL` continues to require verified answer, verified content, open practice gate and structural option checks. `practiceGate: open` is not itself verification. Figures do not downgrade a verified key; missing figure dependencies remain blocked.

See `BOOK_READER.md`, `PACKAGE_MANAGEMENT.md`, `BOOK_PACKAGE_FORMAT.md` and `../audits/ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md`.
