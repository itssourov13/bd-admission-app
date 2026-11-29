# Library package management

**Status:** source implementation and host regression tests present; Android/native verification pending.
**Last reviewed:** 2026-11-29
**Branch:** `feat/ju-final-import-readiness-2026-11-29`
**Baseline HEAD:** `9098d45` (the integration at this checkpoint is uncommitted).

This document describes the implemented package-delivery layer. It does not claim that a native Android build or physical-device workflow has been verified.

## Product model

The Library supports two distinct publication paths:

1. **Bundled books** ship in the SQLite seed and cannot be removed through package management.
2. **Acquirable books** are listed by catalogue metadata. Their question content is not in the seed until the student installs a package.

The historical RU-V ASPECT LibraryPack remains separate. ASPECT Master QB is a full book/question-bank publication, not a folder of historical RU-V exam sets.

## Main code map

| Responsibility | Implementation |
|---|---|
| Schema v17 | `src/db/schema.ts` |
| Package format 2 install | `src/services/bookPackage.ts` |
| ZIP read/limits | `src/services/packageArchive.ts` |
| Preview/install/update/remove/reinstall/storage/history | `src/services/packageManager.ts` |
| Catalogue validation/sync/offer resolution | `src/services/bookCatalogue.ts` |
| Optional remote catalogue refresh | `src/services/catalogueRefresh.ts`, `src/config/catalogue.ts` |
| Expo device adapters | `src/services/packageRuntime.ts` |
| Single-flight job state | `src/services/packageJobs.ts`, `src/services/packageJobsRuntime.ts` |
| React subscription | `src/hooks/usePackageJob.ts` |
| DB package queries | `src/repositories/packages.ts` |
| Install/preview flow | `app/library/install/[id].tsx` |
| Storage and package management | `app/library/packages.tsx` |
| Book-page install/update panel | `src/components/library/BookPackagePanel.tsx` |
| Library acquire shelf | `app/library/index.tsx` |

## Package format and integrity

Format 2 contains `manifest.json`, `book.json`, `units.json` and `questions/part-NNNN.json`.

The manifest declares package/book IDs, content version, minimum DB version, counts, rights metadata and a SHA-256 checksum for each payload file. The ZIP reader accepts supported stored/deflate entries within explicit archive limits. The app verifies the expected whole-archive hash for catalogue downloads, verifies every manifest-listed file hash, validates package structure and counts, and only then calls the existing transactional `installLibraryPack` importer.

The rights fields (`licenseStatus`, `distributable`, `reviewedOn`, `reference`) concern distribution permission only. They do not set answer or content verification status. See `BOOK_PACKAGE_FORMAT.md` and the answer-status reconciliation audit.

## Catalogue lifecycle

On startup, after schema migration and bundled question-content sync, `DbProvider` applies `BUNDLED_CATALOGUE`. This is metadata-only: it creates a `catalogue_only` book row where needed and does not import questions.

A catalogue entry can include an HTTPS `downloadUrl`, archive byte length and expected SHA-256. The current bundled ASPECT Master QB entry intentionally has `downloadUrl: null`; students acquire it by choosing the ZIP from local storage. No server URL is invented or configured by default.

An optional remote JSON catalogue can be enabled at build time with `EXPO_PUBLIC_CATALOGUE_URL`. It must be HTTPS and pass catalogue format/entry checks. A failed refresh does not block startup or partially apply an index.

## Student workflows

- **Acquire:** choose a local ZIP (or download when a valid catalogue URL exists) → inspect book title/publisher/version/counts/rights/hash → explicitly confirm installation.
- **Update:** a newer content version can replace installed content after preview. Downgrades are refused.
- **Offline reinstall:** if the ZIP was retained in app-private `document/packages`, a removed book can be restored without a network connection.
- **Remove content:** purge a removable installed book's content and search index while retaining the stored ZIP by default.
- **Remove both:** purge content and delete the retained ZIP.
- **Delete ZIP only:** preserve an already-installed book and remove its offline archive.
- **History/storage:** show installed book and package counts, archive storage and recent package events.

The module-level package job is single-flight and is not owned by a screen component. Leaving the install screen does not destroy its job state. Cooperative cancellation is offered while acquiring and during pre-transaction archive read/verification; once the DB installation transaction starts, the UI no longer offers cancellation.

Learner-owned state is not part of package deletion. The purge logic keeps question rows referenced by learner tables, removes unreferenced content rows, retains reading progress (which intentionally has no content FK), and never deletes unrelated university question packs. Bundled books are not removable.

## Schema v17

Migration v17 adds three additive tables:

- `book_packages`: local archive metadata and checksum, keyed by package ID.
- `package_events`: append-only package operation history.
- `catalogue_entries`: bundled/remote catalogue metadata.

These tables deliberately have no foreign keys to question content or learner data. The migration test starts with an existing v16 database containing content and learner data, runs v16→v17, checks idempotency and SQLite integrity, and confirms that existing records remain.

## ASPECT Master QB current package

| Property | Value |
|---|---:|
| Book ID | `aspect-varsity-solution-master-qb-science-2026` |
| Package ID | `aspect-varsity-solution-master-qb-science-2026@1` |
| Package format / content version | 2 / 1 |
| Questions / options | 14,564 / 58,917 |
| Units / question parts | 744 / 30 |
| ZIP bytes | 2,321,229 |
| SHA-256 | `56a0165712f9dae0e4aefa247fc7d780238223a70ca9cbe108a8459f27604be1` |
| Rights metadata | `licensed`, `distributable: true`, reviewed 2026-11-29 |
| Download URL | none; local ZIP import |
| Original 499 extracted image crops | excluded; remain paused |

The package is text/structured data and contains no PNG, JPEG, WebP or SVG assets. The 499 source crops are not processed or shipped. Visual-dependent questions retain provenance and are blocked from practice pending original app-native visual work.

**Important answer-status correction:** the current package's all-unverified status is a converter-level hard-code, not Muse's per-question review output. Muse's source README records triple-checking of circled answer badges against the book explanation and option text. The JSONL has answer confidence and flags but no per-question verification-status field; the converter hard-coded `unverified` for every question. Do not treat either `practiceGate: open` or the current all-unverified count as a definitive Muse verification outcome. A corrected status mapping and regenerated package remain outstanding.

## Known limitations and verification boundary

1. Expo SDK 57.0.7 `DownloadTask.savable()` works only when the task is paused. The explicit Cancel path requests `pauseAsync()` before persisting the snapshot. The current catch path also attempts to persist after network errors, but an errored task cannot be saved; reliable retry after connection loss or process death is not established. This needs a corrected lifecycle and device test before claiming robust resumable downloads.
2. Picker access, `fflate` under Hermes, Expo Crypto, Expo FileSystem native byte I/O, actual download pause/resume and file persistence have not been exercised on a physical Android device.
3. No EAS build or APK inspection has been run for this uncommitted integration.
4. The book reader currently displays generic source-flagged/blocked notes. A dedicated explicit “visual/diagram not yet available” notice for visual-dependent questions is still needed.
5. The package's current 14,564 unverified answer/content values were hard-coded by the converter. They are not a confirmed Muse verdict; see the reconciliation audit.

## Host-side checks at this checkpoint

On Node 22.23.1 / pnpm 11.10.0:

- `pnpm typecheck`: pass.
- `pnpm lint`: pass.
- `pnpm content:check`: pass (183 packs, 17,123 questions, 42.12 MiB seed; schema v17).
- Focused package/catalogue/startup regression set: **38/38 pass**, including real Master QB ZIP lifecycle, v16→v17 migration, package-job cancellation and startup catalogue sync.
- `git diff --check`: pass.

These are host-side checks only, not Android QA.
