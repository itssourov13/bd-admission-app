# Library package management

**Status:** implemented in source; host regression-tested. The owner reports the v0.1.15 app was installed and the app checks performed are working. That overall smoke pass does not independently establish every package picker, download-resume, update/remove or native storage lifecycle case.
**Last reviewed:** 2026-12-01
**Branch:** `feat/ju-final-import-readiness-2026-11-29`
**Previous docs commit:** `a52dd16`

This document describes the source implementation and its actual verification boundary. It does not claim that all native Library package lifecycle paths have been individually exercised on a physical device. Current package/media and online/offline boundaries are recorded in [`../audits/LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md`](../audits/LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md).

## Product model

The Library supports two publication paths:

1. **Bundled books** are shipped in the SQLite seed and cannot be removed through package management.
2. **Acquirable books** are listed by catalogue metadata. Question content is absent from the seed until the student chooses a local ZIP or a configured HTTPS download, sees the package preview and explicitly confirms installation.

Historical RU-V ASPECT LibraryPacks remain separate from ASPECT Master QB. Master QB is a full book/question-bank publication, not a folder of historic RU-V exam sets.

## Main code map

| Responsibility | Implementation |
|---|---|
| Schema v17 | `src/db/schema.ts` |
| Package format 2 installer | `src/services/bookPackage.ts` |
| ZIP read/limits | `src/services/packageArchive.ts` |
| Preview/install/update/remove/reinstall/storage/history | `src/services/packageManager.ts` |
| Catalogue validation/sync/offer resolution | `src/services/bookCatalogue.ts` |
| Optional remote catalogue refresh | `src/services/catalogueRefresh.ts`, `src/config/catalogue.ts` |
| Device archive store, picker, hash/inflate and downloader adapters | `src/services/packageRuntime.ts` |
| Resume state machine | `src/services/downloadResume.ts` |
| Single-flight job state | `src/services/packageJobs.ts`, `src/services/packageJobsRuntime.ts` |
| React subscription | `src/hooks/usePackageJob.ts` |
| DB package queries | `src/repositories/packages.ts` |
| Install/preview flow | `app/library/install/[id].tsx` |
| Storage/package management | `app/library/packages.tsx` |
| Book-page install/update panel | `src/components/library/BookPackagePanel.tsx` |
| Library acquire shelf | `app/library/index.tsx` |

## Package format and integrity

Format 2 contains `manifest.json`, `book.json`, `units.json` and `questions/part-NNNN.json`. Manifest entries include byte lengths and SHA-256 hashes. The app validates package identity, format/DB compatibility, paths, rights metadata, payload hashes and counts before transactional import.

For a catalogue download, the whole archive must also match the catalogue's expected byte length and SHA-256 before preview. Package job code verifies the returned bytes; it never opens a partial or checksum-mismatched file. A successful temporary download is removed after checksum verification; after the student confirms installation, the package manager stores the archive in its durable offline package store.

Rights metadata (`licenseStatus`, `distributable`, `reviewedOn`, `reference`) describes distribution permission only. It does not set answer or content verification.

## Catalogue lifecycle

After schema migration and bundled content sync, `DbProvider` applies `BUNDLED_CATALOGUE`. Sync is metadata-only: it creates/updates a `catalogue_only` entry without importing question rows.

A catalogue entry includes package ID/version, byte length and expected SHA-256, and may include an HTTPS `downloadUrl`. The ASPECT Master QB v3 entry intentionally has `downloadUrl: null`; current acquisition uses a local ZIP selected through the system file picker. No remote URL is invented.

An optional remote JSON catalogue can be enabled with `EXPO_PUBLIC_CATALOGUE_URL`. It must be HTTPS and pass format/entry validation. Failed refreshes do not block startup or partially apply an index.

## Student workflows

- **Acquire:** select a local ZIP (or download when a trusted HTTPS catalogue URL exists) → inspect title/publisher/version/counts/rights/hash → confirm installation.
- **Update:** a newer content version can replace installed content after preview. Downgrades are refused.
- **Offline reinstall:** if the package archive was retained, a removed book can be restored without network access.
- **Remove content:** purge a removable book's content/search index while retaining its archive by default.
- **Remove both:** purge content and delete the retained archive.
- **Delete ZIP only:** preserve an installed book while deleting the offline archive.
- **History/storage:** show package storage and recent package events.

The module-level package job is single-flight and not owned by a React screen. Screen navigation/unmount does not terminate a download or install job. Cooperative cancellation is supported while acquiring and during pre-transaction archive read/verification; once the database transaction starts, the UI no longer offers cancellation.

Learner-owned state is not part of package deletion. Purge logic retains question rows referenced by learner tables, reading progress and other learner state; it never deletes unrelated publishers' question packs. Bundled books are not removable.

## Schema v17

Migration v17 adds:

- `book_packages`: local archive metadata/checksum, keyed by package ID.
- `package_events`: package operation history.
- `catalogue_entries`: bundled/remote catalogue metadata.

These tables intentionally have no foreign keys to question content or learner data. Migration tests start with a v16 DB containing content and learner data, run v16→v17, check idempotency/SQLite integrity and verify existing records remain.

## Download resume lifecycle (Expo SDK 57.0.7)

### Durable storage

Partial archives and resume records are stored under app-private `Paths.document/package-downloads`, not `Paths.cache`. The stable filename is derived from the expected archive checksum key. The resume record binds the package key, URL, expected size, expected SHA-256, actual file offset, validator, platform, phase and optional native pause state.

Resume metadata uses two slots: a temporary file is written and read back, then promoted to the main slot by same-directory move with overwrite. Startup reads both valid slots and prefers the newer record. A failed write is never reported as a durable resumable state. If metadata/partial bytes are missing, invalid or mismatched, recovery safely restarts.

### Task semantics

- Expo SDK 57.0.7 `DownloadTask.savable()` is valid only in state `paused`. The implementation waits for `pauseAsync()` and calls `savable()` only after the task is confirmed paused. An errored task is never saved.
- A singleton React Native AppState listener is installed from `packageJobsRuntime.ts`. When the app leaves `active`, it requests a checkpoint and awaits the transfer job's pause/record completion. Repeated lifecycle events share the in-flight pause. Navigation away from a screen has no effect on the module-level job.
- Explicit cancellation pauses and preserves a recoverable partial where the platform provides a safe resume point.
- A network failure is not a paused task. No invalid call to `savable()` occurs from the error path.

### Platform-specific recovery

**Android**
- The installed SDK native implementation obtains resume offset from the actual destination file length, not a JS progress counter.
- Recovery after process/network interruption uses the real on-disk size and backs off a bounded tail to avoid resuming beyond flushed bytes.
- It sends `Range: bytes=<offset>-` through the native resume API and adds `If-Range` with a strong ETag or Last-Modified validator when available.
- HTTP 206 continues from the requested offset. If the server ignores Range with HTTP 200, the installed native implementation rewrites from byte zero rather than appending the full response. HTTP 416 or invalid resume data allows one restart from zero, never an unbounded loop.
- Without validators, resource identity is not guaranteed during transfer; final expected length and SHA-256 prevent wrong data from reaching preview/install.

**iOS**
- The partial data belongs to the native URL-session task; the destination file does not exist until completion.
- Resume is supported only from genuine `DownloadPauseState` opaque native `resumeData` captured after a successful pause and persisted.
- The implementation never synthesises iOS resume data from a file offset. After a network error or process restart without a valid saved native pause state, it starts a fresh download.

**Process lifecycle boundary**
- JavaScript may be terminated before it receives an AppState background event. Startup recovery can only use the partial bytes and metadata that actually survived. It does not promise that every OS process kill is checkpointed and does not claim OS-managed background transfer execution.
- These platform semantics are derived from the installed `expo-file-system@57.0.7` source. Host fake-task tests do not replace physical device QA.

## ASPECT Master QB v3 package

| Property | Value |
|---|---:|
| Book ID | `aspect-varsity-solution-master-qb-science-2026` |
| Package ID | `aspect-varsity-solution-master-qb-science-2026@3` |
| Package format / content version | 2 / 3 |
| Questions / options | 14,564 / 58,917 |
| Units / question parts | 744 / 30 |
| ZIP bytes | 2,347,198 |
| SHA-256 | `80ba08aa3653058abc75caf8a968f2c58142c82dd07e9901bb55144ffc8728e5` |
| Answer verified / exceptions | 14,165 / 399 |
| Content verified / exceptions | 14,104 / 460 |
| Practice gate open / blocked | 13,230 / 1,334 |
| Rights metadata | `licensed`, `distributable: true`, owner-attested 2026-11-29 |
| Download URL | none; current route is local ZIP import |

The source JSONL contains 14,366 A–E keys, 124 `none` dispositions and 74 missing keys. Muse answer confidence is high 14,464 / medium 54 / low 46. Exception reason counts overlap; refer to the conversion report and answer-status audit. Explanation metadata (10,418 verified / 223 unverified / 3,923 absent) is independent of answer verification.

The package includes no PNG, JPEG, WebP or SVG assets. The 499 extracted source crops remain paused and excluded. The 534 visual-dependent records are practice-gated where a required visual is pending; this does not downgrade their answer status. Original app-native/vector visual work is a separate next phase.

## Host-side verification boundary

The current focused host results include 41/41 Muse mapping tests, 16/16 download-resume state-machine tests, package-job tests and the real v3 package-to-SQLite round trip. The final complete gate summary is maintained in `docs/CURRENT_STATE.md`.

`npx expo install --check` currently exits non-zero because eight pre-existing Expo patch versions are behind the locally installed SDK metadata (including Expo core, Router and SQLite). They were not upgraded in this scoped task to avoid unrelated SDK/native dependency changes.

Still requires native build/device QA:
1. Android and iOS actual pause/resume behavior and document-storage persistence across process recreation.
2. Android/iOS Files picker and filesystem permissions.
3. Hermes runtime compatibility for the Expo File API and digest adapter.
4. Physical device disk pressure, network interruptions, backgrounding and relaunch tests.
5. Reader display for visual-pending questions.

No APK/EAS build is included in the current work. Next phase is original app-native asset creation; build the APK after that phase.
