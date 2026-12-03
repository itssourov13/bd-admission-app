# Store + Online/Offline Content Platform — Architecture Audit

**Audit date:** 2026-12-03
**Repository:** /home/kali/gpt-workspace/bd-admission-app
**Branch / baseline:** feat/ju-final-import-readiness-2026-11-29 / 96c2828b7d18aa45679aea98a142b44822449261
**App baseline:** 0.1.15, Expo SDK 57, React Native 0.86, SQLite latest migration v18
**Scope:** Read-only audit of app source, local content inventory, SQLite/package pipelines, navigation, existing docs and official Neon/Expo/PowerSync documentation.
**Disposition:** **NOT READY as a complete Store-based university-pack platform.** The Library already supplies a substantial book-package foundation, but it does not cover the university-question-pack contract or downloadable package assets.

> This is an evidence report, not an implementation design. It deliberately does not select a final schema, package format, storage layout, CMS, sync engine or UI architecture. The implementation agent should make those decisions from the findings and the product requirements.

## 1. Executive findings

The app is currently **bundled-content-first**, not install-on-demand. The build pipeline reads the university JSON packs and Library packs, generates a SQLite seed, and the startup path copies missing/current pack data into the device database. Therefore, adding a Store screen alone cannot make the first-run app empty: build-time seed inclusion, startup seed sync and existing-user migration are all part of the requirement.

There are two materially different content contracts in the repo:

- University question packs use **QuestionPack**: institution, papers, official/paper-specific exam rules, source documents, question appearances and questions. One university is a collection of many year/unit/shift/set packs.
- Publisher books use **LibraryPack**: publisher/book metadata, a unit hierarchy, source provenance, book questions and optional test templates. Questions are attached to book units, not university paper appearances. The present Library ZIP installer is for this second contract.

The existing Library package manager already has valuable reusable capabilities: catalogue metadata, ZIP preview, identity/version checks, SHA-256 verification, transactional book installation, offline archive retention, update/downgrade protection, remove/reinstall and package history. Its current ASPECT Master QB catalogue entry has no remote download URL, so its available acquisition route remains a local ZIP picker.

**The most significant blocker is media delivery.** Book Package Format 2 does not allow package-contained asset binaries. Current figures are compiled into a static Metro require registry in the APK. The renderer does not resolve arbitrary image files from the app-private downloaded-package directory. Adding image files to a ZIP also collides with the current 200-entry archive limit if files are stored as individual entries: the repository has 737 image files now.

The existing Neon audit is only a proposed provider direction. The repo contains a Telegram-specific Neon Function and delivery-metadata migration, but no general content catalogue/API, publishing workflow, content-store database migration, provisioned object-storage content bucket, sign-in integration or question-pack distribution service.

## 2. Current repository baseline

| Item | Observed state |
|---|---|
| Git branch / HEAD | feat/ju-final-import-readiness-2026-11-29 / 96c2828 |
| Worktree at audit start | Clean |
| App / Android version | 0.1.15 / versionCode 15 (latest release context recorded in project docs) |
| Runtime | Expo SDK 57 / React Native 0.86 |
| Local database | Expo SQLite; migration v18 is latest |
| University JSON source packs | 182 files / 15,295 questions / about 32.92 MiB raw JSON |
| Generated seed | 183 entries / 17,123 question rows / about 42.14 MiB (182 university packs plus one Library pack) |
| Local question image files | 737 files / about 13.18 MiB |
| General auth / learner cloud sync | Not implemented |
| Remote university-pack Store | Not implemented |
| Neon general content backend | Not provisioned/implemented in the repo |

### Active university data inventory

| Institution group | Packs | Questions | Notes |
|---|---:|---:|---|
| RU | 46 | 4,249 | Active Varsity question packs |
| CU | 26 | 2,558 | Active Varsity question packs |
| JU | 86 | 7,253 | Multiple years/sets; not one pack |
| HSTU verified bank | 7 | 293 | Separate verified group |
| HSTU unverified bank | 15 | 762 | Separate candidate/unverified bank |
| DU | 2 | 180 | Active Varsity question packs |
| **Total** | **182** | **15,295** | All 182 active JSON packs currently have category varsity |

There are no active Medical question-pack JSON files in the 182-pack inventory. The Medical UI exists, but it obtains its content from SQLite. Consequently it will be empty until Medical data is supplied and installed through a compatible content path.

The single file in data/library-packs is a separate Library publication and is not one of the 182 university question packs.

## 3. High-severity findings

### STORE-001 — Bundled seed currently auto-installs university content

**Severity: Critical / requirement blocker**

Evidence:
- scripts/build-content.mjs reads data/question-packs/*.json and data/library-packs/*.json, then builds src/content/bundledManifest.ts and assets/content/content_seed.db.
- Build/start/export hooks call scripts/build-content.mjs --ensure, including EAS pre-install.
- src/db/provider.tsx supplies BUNDLED_MANIFEST and openBundledSeed to startup.
- src/services/startup.ts runs content sync on startup; src/services/seedSync.ts attaches the generated seed and copies pack content into the app's main SQLite database.
- The manifest currently lists the university pack IDs/signatures.

Impact:
- A fresh installation currently receives bundled question data without the student using a Store.
- Removing the current Varsity/Medical bottom tabs does not remove this automatic data path.
- Merely changing catalogue metadata or adding an install button cannot produce the requested empty-before-install behavior.

Migration risk:
- Existing app installations already have content rows in their SQLite DB. Excluding packs from a future APK/seed does not automatically remove rows already installed on user devices.
- A future change needs an explicit transition policy for pre-existing installations; otherwise fresh installs and upgraded installs can show different catalogues/content.
- Removing old rows must respect bookmarks, session history/answers, issue reports, source provenance and cross-referenced question IDs. The current repo has a tested content-protection pattern for Library books, but not a complete Store lifecycle for university batches.

### STORE-002 — No installable university-pack catalogue or lifecycle

**Severity: Critical / feature blocker**

Evidence:
- src/services/bookCatalogue.ts defines a catalogue entry around one bookId, one packageId, publisher/book metadata, targetCategory, content type, question count, archive size/hash and optional URL.
- syncCatalogue() creates a catalogue_only row in content_books; this is metadata for the Library book platform.
- Package state tables from migration v17 are book_packages, package_events and catalogue_entries; there is no equivalent install state/version/archive record for a grouped set of question_batches.
- src/services/packageManager.ts delegates to installBookPackage(), which validates/imports a LibraryPack.
- src/services/importer.ts imports one QuestionPack in a transaction; startup's syncBundledPacks() processes packs individually.
- The current Store-like acquire shelf is in the Library routes and is publisher/book-oriented.

Impact:
- The app cannot currently list a university's available complete collection as a downloadable Store offer and install/update/remove/reinstall it as one managed package.
- A university collection may contain dozens of source packs. Installing one university needs clearly defined grouping, dependency, partial-failure and completion semantics; the book package lifecycle does not already provide those semantics.
- A single QuestionPack is not equivalent to a full university collection. RU/JU/CU/HSTU are multi-pack collections with papers and year/unit metadata.

### STORE-003 — Book Package Format 2 is not a lossless university exam package

**Severity: High**

Evidence:
- src/types/question-pack.ts models institutions, papers, examRules, source documents, question appearances, source-page references and question content.
- src/types/library-pack.ts models publisher, book, units, questions, provenance and optional book test templates. A Library question has unitIds; it does not carry normal university paper appearances.
- src/services/libraryImporter.ts creates a lib-{bookId} batch and book/unit membership. It does not import a full university institution/paper/exam-rule collection.
- The current Varsity screen and repository obtain institutions/papers through the question content and appearance tables.

Impact:
- Converting each university QuestionPack to a LibraryPack simply to reuse the book ZIP installer would not preserve all current university semantics by default.
- In particular, institution identity, exact paper identity, year/session/unit, appearances, source page linkage and sourced/verified exam rules must not be silently dropped.
- A future package format or importer must explicitly represent the complete university data contract; the audit does not prescribe whether that is an extension, a separate package family or another design.

### STORE-004 — ZIP packages cannot currently carry installable question assets

**Severity: Critical / image-question blocker**

Evidence:
- docs/library/BOOK_PACKAGE_FORMAT.md restricts Format 2 payload paths to book.json, units.json and questions/part-NNNN.json.
- src/services/bookPackage.ts verifies structured payload entries, hashes and counts; it does not extract/register package media.
- Question records may contain asset-path metadata, but metadata does not deliver the bytes.
- src/content/questionAssets.ts is generated with static Metro require entries by scripts/build-question-assets.mjs.
- src/components/common/QuestionFigures.tsx resolves images through resolveQuestionAssets(). Unknown paths show a missing-figure placeholder; arbitrary files under app-private document storage are not dynamically discovered by this resolver.
- The 668 regenerated ASPECT Master QB WebP assets are currently committed in the app asset tree and included through the static registry. They are not included in the current ASPECT book ZIP.
- The 499 extracted ASPECT source crops remain excluded under ADR-043; the new Store must not reintroduce them.

Impact:
- A student may install the structured question rows but still not have the matching diagrams/graphs/option illustrations/explanation images.
- Downloading a ZIP with asset metadata alone does not make diagram-dependent content usable offline.
- Asset lifecycle must be linked to package version/install/remove/update; otherwise references may point to missing, stale or wrong files.

### STORE-005 — Current ZIP reader limits conflict with one-file-per-asset packaging

**Severity: High**

Evidence:
- src/services/packageArchive.ts defines DEFAULT_ZIP_LIMITS.maxEntries = 200, maxEntryBytes = 64 MiB, maxTotalBytes = 512 MiB.
- The archive reader rejects ZIP64 and encrypted entries, duplicate/path-traversal names and unsupported compression methods.
- A simple ZIP layout with each of the current 737 images as an individual entry would exceed the 200-entry cap before counting manifest, book metadata, unit metadata and question-part files.

Impact:
- Expanding the path allowlist to permit assets/** is not sufficient by itself.
- Entry limits, package size, inflation limits, memory use, download limits and local disk-space checks must be reviewed against real multi-pack + media package sizes.
- Current picker/download paths read and process archive bytes in memory; large university packages with many assets need measured device-memory behavior, not only host tests.

## 4. Existing functionality that can be reused or must be re-evaluated

| Capability | Current finding |
|---|---|
| ZIP parsing | Exists for Book Package Format 2; path/size/entry constraints are book-oriented |
| Integrity | Whole archive and payload SHA-256 checks exist; catalogue binds expected bytes/hash |
| Atomic import | One book package install is transactional; one QuestionPack import is transactional; a multi-pack university collection is not currently one atomic install |
| Versioning | Book content versions are monotonic; no matching grouped university collection version/install state |
| Download/resume | Exists for book ZIP downloads; platform/process limitations remain |
| Offline archive retention | Exists for Library books in app-private document storage |
| Remove/reinstall | Exists for Library books; not a complete university-pack group lifecycle |
| User data protection | Library purge has learner-reference preservation; university-group purge/migration still needs an equivalent proof |
| Catalogue | Optional HTTPS Library JSON catalogue; not a publishing CMS or university package catalogue |
| Signing | Phase 10 documentation reserves a manifest signature but says it is not verified; current catalogue parser does not authenticate a publisher signature |
| Store UI | Library routes expose publisher/book acquisition; no unified Store covering university packs and publisher books |
| Content admin/CMS | No implemented content publishing, review/publish/unpublish, role workflow or distribution entitlement backend |

The current Book Package Format 2 tests cover archive corruption, unsafe names, content integrity, transactional rollback, update/downgrade and learner-data preservation. They are valuable regression foundations, but they do not prove media-package support or grouped university package lifecycle.

## 5. Asset delivery findings

Current state:
- 737 image files / approximately 13.18 MiB in data/question-packs/assets.
- 737 assets are indexed through generated static Metro requires.
- Current ASPECT visual integration records 668 regenerated WebP assets; 662 mappings active, six mappings held/unassigned.
- Current ASPECT asset placement metadata is a question-ID overlay; it is not a generic downloaded per-book asset index.

Missing behavior:
1. A package must declare every media object with stable identity, role/placement, path/key, media type, byte size and cryptographic hash.
2. Install must verify the asset inventory and safely materialize assets into device-private storage.
3. Runtime rendering must distinguish APK-bundled assets from downloaded local-file assets.
4. Update must handle added/replaced/removed assets without leaving orphaned references or breaking older installed versions.
5. Remove/reinstall must account for shared assets, package ownership and references retained by learner history.
6. Missing or corrupt media must remain visible as a content-integrity issue; the app must not silently render an apparently complete question when a required diagram is missing.
7. Rights/provenance/review status of each asset must remain distinct from question answer/content verification.

An asset package can be a large fraction of total data even if its question JSON is small. The archive and file limits therefore need validation using representative RU/JU/CU/HSTU and publication packages, not only the current 2.3 MB ASPECT ZIP without visuals.

## 6. Neon/backend research — current official documentation checked 2026-12-03

This section records capabilities and constraints; it does not create or select a Neon project.

### Object Storage

- Neon Object Storage is S3-compatible and supports ordinary object operations, multipart upload, Range requests, CORS and presigned GET/PUT URLs.
- Current official docs list Object Storage support in AWS Asia Pacific Singapore (aws-ap-southeast-1) as well as selected US/EU regions. Region/product availability should be checked again when the project is provisioned.
- Buckets are private by default. A private package can be served through server-authorized, short-lived presigned URLs; the client should not receive storage credentials.
- public_read means objects are publicly readable. It is not equivalent to per-user entitlement.
- Important S3 compatibility gaps: bucket ACL/policy APIs, event notifications, static website hosting, encryption configuration and replication are not supported by the S3 API (501). Bucket lifecycle/versioning configurations are accepted but not enforced. Expiry/cleanup cannot be assumed to happen automatically.
- A single upload request is limited to 5 GiB; multipart uploads are documented up to 10 GiB. Object-storage egress counts toward project transfer allowance.

Implications to resolve:
- Decide which publications/media are public and which require authorization/entitlement.
- Define retention and cleanup for obsolete package versions and orphaned assets; do not rely on un-enforced lifecycle rules.
- Decide whether app clients obtain public URLs or temporary presigned URLs from an API, and how offline copies are pinned to an installed package version.

Official references:
- https://neon.com/faqs/s3-compatible-storage-without-aws-account
- https://neon.com/faqs/store-private-user-files-expiring-links
- https://neon.com/docs/storage/overview
- https://neon.com/docs/storage/s3-compatibility

### Functions, region and runtime constraints

- Neon Functions run on Node.js 24 and are available in Singapore according to the current region matrix.
- The runtime documents a 15-minute time-to-first-byte limit and a 15-minute maximum for waitUntil; waitUntil is not a durable background job runner. A function isolate can be evicted/restarted, so in-memory task state is not a persistence mechanism.
- Neon Functions run in the same region as their Postgres branch. Singapore can therefore co-locate the DB and Function, but real Bangladesh-device download/API latency still needs measurement.
- A Neon project region is fixed at creation. A later region change requires a new project and migration.
- Neon Function compute has account concurrency and plan capacity limits; usage needs monitoring, not just request-count estimation.

Implications to resolve:
- Large first-time publication migration should be restartable and observable; it should not depend on one long-lived HTTP request or in-memory Function task.
- Separate deployment/runtime constraints for the mobile app and server Function environment need validation. The root app currently targets Node 22 for tooling, while Neon Functions use Node 24.
- Measure catalogue, metadata API and package-download performance from real networks in Bangladesh.

Official references:
- https://neon.com/docs/compute/functions/reference/runtime-limits
- https://neon.com/docs/introduction/regions
- https://neon.com/faqs/serverless-functions-same-region-as-postgres

### Auth, Data API and learner sync

- No sign-in or general cloud sync is currently implemented. user_profile is a local singleton row; bookmarks, practice history, question reports, Library progress and preferences are stored locally.
- Neon Managed Better Auth + Data API provides a REST/JWT/RLS path for authenticated mobile access. Any exposed table still requires correct Row-Level Security and authorization rules.
- Expo/React Native integration must be proven against this app's Expo SDK 57 / React Native 0.86 combination; no auth/secure-session integration is currently present.
- Content acquisition and learner-state synchronization are separate product concerns. Downloading a question pack into local SQLite does not require synchronizing bookmarks/history across devices. If “online/offline system” also means cross-device learner-data sync, that is a larger, separate scope with account identity, device ownership, conflict policy, outbox/retries, deletion/tombstone rules and privacy requirements.

Optional sync engine trade-off:
- PowerSync documents Neon as a supported Postgres backend and syncs Postgres changes into client SQLite.
- PowerSync uses logical replication. Neon documents that enabling logical replication changes project-wide wal_level permanently and restarts computes; a connected logical replication subscriber can prevent Neon scale-to-zero; inactive slots may be removed after around 40 hours.
- This is a substantial operational choice, not something the current app has adopted. Its React Native client/storage adapter compatibility with the existing Expo SQLite setup, migrations, query repositories and FTS indexes has not been proven in this repo.
- Neon Realtime is currently documented as Beta; it should not become a correctness dependency for offline data synchronization.

Official references:
- https://neon.com/faqs/best-backend-mobile-app-ios-android
- https://neon.com/docs/data-api/access-control
- https://better-auth.com/docs/integrations/expo
- https://powersync.com/sync-postgres
- https://neon.com/docs/guides/logical-replication-neon
- https://neon.com/docs/realtime/overview

## 7. Existing database and content migration considerations

The current app database latest migration is **v18**, not v17. Package-management tables were introduced in v17; the Telegram report-delivery state was added in v18. Several older project docs still describe the current schema as v17, which is a documentation drift to correct.

The university source data is currently stored as canonical JSON QuestionPacks. The generated SQLite seed is a derived build artifact and the runtime importer knows how to maintain local SQLite rows. There is no equivalent verified Postgres publishing/import pipeline in this repository.

Migration issues that must be explicitly handled by the implementation plan:

- Stable identifiers: preserve existing university, paper, batch, source-document, question, option and appearance identities, including source and provenance metadata.
- Exact rules: preserve each official rule's values, verification status, source document references and any incomplete/partial state. Never infer a complete marking scheme from total marks or a university-wide default.
- Grouped releases: define how many source packs make up each university collection and how years/units/shifts/sets are selected, installed and updated.
- Install atomicity: define whether the user installs an entire university, one exam-year group, one unit or another independently manageable package; define what happens if one sub-pack or its assets fail.
- Existing installations: define how current devices with bundled university rows transition to Store-managed state without losing history or showing duplicate packs.
- Learner records: preserve bookmarks, session questions/answers/results, reports and references to old content. If an old question is removed/replaced, define how past attempts remain explainable and navigable.
- Version compatibility: decide how package schema version, minimum/maximum app DB version and data-format migrations interact with app updates.
- Integrity/authenticity: a checksum proves that bytes match a trusted expected hash; it does not by itself prove who published that hash. The existing phase-10 contract reserves a signature but does not verify it. Define the trust/signing and key-rotation process before publishing distributed content.
- Rights/entitlement: a database row saying licensed is not a proof of publication rights. Keep distribution permission, account entitlement, answer verification, content verification, explanation review and practice gate separate.
- Backup/rollback: define restore/reinstall from a retained local archive, server-side version retention, interrupted install recovery and the behavior when storage is full.

## 8. Navigation and user-facing product findings

Current bottom navigation is Home / Varsity / Medical / Profile in app/(tabs)/_layout.tsx. Varsity and Medical are independent route files; replacing their tab slots with Store is technically a navigation/product-scope change, not a backend capability.

Current Home screen also has separate Varsity and Medical shortcut cards plus a Library shortcut. Removing the two bottom tabs will not remove those Home shortcuts; their intended behavior needs to be considered separately.

Current /library is a publisher/book catalogue. It is not yet a unified Store for both:
- University collections (RU, CU, JU, HSTU, DU, future institutions)
- Publisher publications/books/question banks/model tests
- Medical collections when their data becomes available

The product wording and taxonomy should distinguish the Store's browse/discovery surface from the user's installed-content shelf and package-management/storage surface. This is an open UX/domain decision rather than a reason to hardcode one label or route now.

## 9. Priority matrix

| Priority | Finding | Reason |
|---|---|---|
| P0 | Bundled seed/startup auto-import conflicts with install-on-demand | Fresh install cannot be empty until install |
| P1 | No grouped university package catalogue/install lifecycle | Store cannot manage RU/CU/JU/HSTU collections |
| P1 | Format 2 does not preserve university paper/rule/appearance model by itself | A book-only transformation can lose exam semantics |
| P1 | Package-contained media and dynamic local image resolution absent | Diagram-dependent questions cannot reliably work offline |
| P1 | 737 assets conflict with 200 ZIP entry cap in a naïve one-file-per-entry archive | ZIP reader rejects the proposed shape |
| P1 | Upgrade migration from already-bundled devices undefined | Existing users may retain data or see duplicate content |
| P1 | Multi-pack atomicity, identity and shared-question ownership rules undefined | Partial/duplicate/corrupt collections possible |
| P1 | Catalogue signature/authenticity and publication authorization absent | SHA-256 alone does not authenticate publisher |
| P2 | No general auth/learner sync | Needed only if cross-device learner state is included |
| P2 | Native download/resume, file storage and downloaded-image QA incomplete | Host tests do not certify real Android/iOS lifecycle |
| P2 | Neon runtime/storage quotas, lifecycle cleanup and region are operational constraints | Must be included in backend setup and release operations |
| P2 | Current docs have schema v17/v18 drift | Misleads the next implementation agent |
| P3 | Store navigation, Home shortcuts, installed shelf wording and empty states need UX resolution | Route/tab changes alone do not define the product model |

## 10. Architecture decisions intentionally left open for the implementation agent

The audit does **not** prescribe answers to these:

1. Whether university packs and publisher books share one package envelope, use separate package families or use another abstraction.
2. Whether a Store download unit is a full university, an academic-year collection, one unit, one book or a combination.
3. Whether package content is downloaded as one archive, multiple independently cached objects or another delivery strategy.
4. How downloaded assets are laid out, indexed, garbage-collected and shared across package versions.
5. Whether question content is public, authenticated, entitlement-gated or mixed.
6. Whether account/auth is in this phase or a later phase independent of content installation.
7. Whether learner sync is manual API/outbox, PowerSync or another engine.
8. Which CMS/admin authoring/review/publish flow is appropriate and who can publish.
9. Whether the bottom tab should say Store, Explore, Library or another localized term, and what happens to Home Varsity/Medical shortcuts.

Avoid implementing any of these as hardcoded assumptions without an explicit decision and evidence.

## 11. Acceptance / verification gates for the eventual implementation

These are audit-derived tests, not an implementation plan:

- Fresh install with network disconnected: no university/book questions appear as installed; Store can show an appropriate offline/empty catalogue state.
- Fresh install online: catalogue metadata loads without silently installing question rows; install requires a clear user action and visible progress.
- RU/CU/JU/HSTU collection install: exact expected pack/question/paper/rule/source counts match the signed publication manifest; no missing/duplicate IDs.
- A failed download, failed asset transfer, checksum mismatch, invalid signature, low disk space or interrupted install leaves the current installed version usable.
- Install/update is transaction-safe across all content parts; no package is shown as fully installed when its required part/media is missing.
- After successful install, the selected university is searchable/browsable/practice-ready according to stored verification and practice-gate state.
- All required stem, option and explanation assets render after download, app restart and airplane-mode launch. Missing required assets remain visibly blocked/flagged.
- App update plus old v0.1.15 database preserves learner data and handles pre-existing bundled question content without duplicate or ghost catalogue entries.
- Remove, remove-both, reinstall and update semantics preserve bookmarked/history/report references and do not delete data belonging to another package.
- Existing exam rules, source pages, answer verification, content verification, confidence and practice-gate data remain unchanged by transport/migration.
- Store book packages and university packs can both be discovered and managed without cross-category ID collisions.
- Android and iOS test real file picker/download storage, process recreation, backgrounding, low-storage and resume behavior; host-only ZIP tests are not accepted as device proof.
- A published package is traceable to its publisher, version, source manifest, rights evidence and review state.
- If cross-device sync is included, test same record edited on two devices, retry after offline writes, duplicate submissions, account logout, account deletion and conflict recovery.
- Navigation works in Bangla and English; removing Varsity/Medical tabs does not leave broken links or duplicate navigation paths.

## 12. Audit boundaries / not performed

- No app source, question pack, asset, SQLite schema/migration, seed, dependency, package format, route, Neon project, bucket, database, credential, API endpoint or deployment was changed.
- No production data was uploaded to Neon.
- No EAS build, APK install or physical-device Store/media test was run.
- No end-to-end account sync test was run because general auth/cloud sync is not implemented.
- Host tests were not re-run in this read-only audit; the latest documented full test baseline belongs to the preceding 2026-12-03 remediation checkpoint.
- The asset count and question-pack inventory were computed from the current repo files at the stated HEAD; future data changes require re-running inventory/validation.

## Sources

### Repository evidence
- AGENTS.md
- src/db/schema.ts, src/db/provider.tsx, src/services/startup.ts, src/services/seedSync.ts
- scripts/build-content.mjs, scripts/build-question-assets.mjs
- src/types/question-pack.ts, src/types/library-pack.ts
- src/services/bookCatalogue.ts, src/services/packageArchive.ts, src/services/packageManager.ts, src/services/packageRuntime.ts, src/services/downloadResume.ts
- docs/library/BOOK_PACKAGE_FORMAT.md, docs/library/PACKAGE_MANAGEMENT.md
- docs/audits/LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md
- docs/audits/NEON_VS_SUPABASE_FUTURE_BACKEND_AUDIT_2026-12-02.md
- docs/DECISIONS.md (ADR-043, ADR-044, ADR-052)

### Official external references
- Neon regions and product availability: https://neon.com/docs/introduction/regions
- Neon Object Storage / S3 support and limitations: https://neon.com/faqs/s3-compatible-storage-without-aws-account
- Neon private objects and expiring URLs: https://neon.com/faqs/store-private-user-files-expiring-links
- Neon Functions runtime limits: https://neon.com/docs/compute/functions/reference/runtime-limits
- Neon Functions regional behavior: https://neon.com/faqs/serverless-functions-same-region-as-postgres
- Neon mobile app / Data API / JWT / RLS guidance: https://neon.com/faqs/best-backend-mobile-app-ios-android
- Neon logical replication caveats: https://neon.com/docs/guides/logical-replication-neon
- Neon Realtime: https://neon.com/docs/realtime/overview
- PowerSync Postgres / Neon support and local SQLite sync model: https://powersync.com/sync-postgres
- Better Auth Expo integration: https://better-auth.com/docs/integrations/expo
- Expo Metro bundling and asset behavior: https://docs.expo.dev/guides/customizing-metro/
- Expo SQLite persisted DB, FTS and changesets: https://docs.expo.dev/versions/v57.0.0/sdk/sqlite/
