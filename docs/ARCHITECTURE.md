## Runtime catalogue caching and pool index — 2026-12-06 (ADR-078)

- The SQL adapter exposes a per-connection content epoch and bounded memo map. Writes to catalogue-defining tables advance the epoch before and after settlement; content transactions invalidate at the transaction boundary. Bookmark/profile/session/answer writes deliberately do not invalidate catalogue aggregates.
- queryMemo shares in-flight aggregate loads, removes failed promises and bounds the cache. It is not used for user-data-dependent values or inside transaction handles.
- poolIndex builds a single active-question snapshot using the same ELIGIBLE_SQL and REVIEW_CANDIDATE_SQL definitions as the SQL fallback. The index stores the question classification plus active paper/institution appearances for per-scope aggregates.
- Book/unit/retry scopes remain on SQL because they depend on membership/history outside the index. Narrow paper scopes do not trigger an index build independently. The SQL path remains the oracle in tests.
- Home uses catalogueSize for first paint and loads eligibleTotal separately after interactions. catalogueWarmup builds the pool index first and warms the aggregates after startup/Store changes, waiting for UI idle and stopping while a Store transfer is active.
- The index is in-memory only; no eligibility classification is persisted in SQLite. The next app launch rebuilds it.

## Store asset-index refresh — 2026-12-06 (ADR-079)

- assetIndexRefresher scopes an install/remove inspection to the operated offer and offers sharing its figures. inspectAssets returns status transitions and missing file hashes separately.
- Existing verified files are reused while rebuilding the installed-offer key map. New files are statted; removed offer keys disappear; shared files remain while an installed owner references them.
- Missing files, completeness changes and failed inspection trigger a full fresh file check/rebuild. This explicitly handles the case where an offer was already marked incomplete before a different figure disappeared.
- Catalogue-only sync does not inspect object files or rebuild the resolver. Startup still performs a full rebuild; delayed startup housekeeping performs whole-catalogue completeness inspection and a bounded SHA-256 audit.
- Integrity limitation: every operation checks its changed offer and asset-sharing closure, not all unrelated offers. Whole-catalogue checks remain on startup housekeeping. See ADR-079 and the runtime performance audit.

## Store progress reporting — 2026-12-06 (ADR-080)

- `overallFraction` remains a weighted 0..1 value for the whole install lifecycle: manifest 0–3%, download 3–70%, verification 70–78%, import 78–98%, finishing 98–100%.
- `progressView.ts` converts the job snapshot into distinct whole-install percentage, current stage, download-only bytes/percentage and current-stage percentage. The screen labels these scopes separately; download byte progress is retained through verification/import so the transferred amount does not disappear at the phase transition.
- `installer.ts` reports `bytesDone` as completed object bytes plus each in-flight object's cumulative transfer offset. For resumable large objects the existing part-file length is included before the first new transfer callback. This keeps the download-only counter monotonic with concurrent workers and resume.
- Regression coverage: `tests/store-progress-view.test.ts` and the resumed-transfer case in `tests/store-package-delivery.test.ts`. Current host suite passes; Android export is pending because the local Hermes compiler exited with SIGILL (see the UI/UX audit handoff and ADR-080).

## Navigation and shared UI kit — 2026-12-06 (ADR-077)

- **Bottom bar:** `app/(tabs)/_layout.tsx` renders `src/components/navigation/AppTabBar.tsx` through the Tabs `tabBar` prop. `ROOT_TABS` (`index, library, store, profile`) fixes the visible order and is independent of the Tabs.Screen declaration order; routes outside it (varsity, medical) never get a slot. Bar height and safe-area padding come from `src/features/navigation/tabBarMetrics.ts`, so the system inset is added below the designed content band.
- **Active state and motion:** each item animates a brand pill behind its icon (opacity + scaleX), a bolder label and a press spring; focusing a different tab fires one selection haptic. With reduced motion the state changes immediately and no spring runs. Items expose `accessibilityRole="tab"` with `selected` state and a 48 px minimum target.
- **Reanimated convention:** shared values are read with `.get()` and written with `.set()` (Reanimated 4.x). The React Compiler lint rule `react-hooks/immutability` rejects `.value =` on hook results, so new animated code must use the accessors, not `.value`.
- **Shared components:** `src/components/ui/` holds `Tappable` (spring press-in on an inner Animated.View; layout classes stay on the Pressable because NativeWind 4 does not support Pressable style callbacks), `IconTile` (one rounded icon container; decorative, hidden from assistive tech), `ListRow` / `RowGroup` / `SectionHeader`. `src/components/common/TabHeader.tsx` holds `TabHeader`, `HeaderAction`, `FilterPill` and `SearchField`, used by Library and Store so tab screens share one header, search field and filter-chip shape.
- **Screens:** Library is a root tab (`TabHeader`, search, package-management action to `/library/packages`, link to the Store). Store shows an offline-shelf summary (installed / updates / available counts derived from the offer model), category `FilterPill`s, grouped sections and `OfferCard`s. Profile has the gradient hero, goal picker, grouped `ListRow`s; settings persistence still goes through `repositories/userData` (`saveDisplayName`, `updateProfile`).

## Content ownership and delivery — current architecture (2026-12-04)

**Canonical content source:** the sibling repository `bd-admission-content` (branch `main`, local commits only; GitHub currently reports it *public* — the owner must make it private before any push). The app repository contains **no production question packs, books, figures, overlays or Store collections**; only code, the publisher/validators, and small synthetic fixtures (`tests/fixtures/`, temporary per-test fixtures).

**Delivery path:** `bdc validate → build --sign → verify → register → upload → publish → reconcile` (content repo) reuses the app's S7 publisher via `APP_ROOT` and publishes a signed Ed25519 catalogue, versioned manifests and SHA-256 content-addressed objects to an S3-compatible bucket with Postgres release metadata. The app downloads through the signed Store, verifies catalogue signature, manifest hashes and object SHA-256 before install, and writes questions, books and overlay placements to local SQLite and figures to app-private storage. After installation the app works **offline, including after restart**; the Store is optional and never required at startup.

**Neon development Store v1 (published, development branch only):** catalogue v1, key id `bd-admission-dev-2026`, 9 offers, 862 content objects / 870 files under `v1/`, region `aws-ap-southeast-1`. Signature verified; deep reconciliation clean (870/870, all discrepancy counts 0). No production project, bucket or catalogue exists or is approved.

**ASPECT Master QB 2026:** delivered as Format-2 book parts + overlay document + 668 independent figure objects (662 placed / 6 held); RU-V is a separate offer. The static `require()` image registry and generated overlay modules were removed; placements load from SQLite overlay rows. Answer/content verification, practice gates and rights status are unchanged and independent of figure presence.

**Content-root resolution for tooling:** `--content-root`, then `CONTENT_ROOT`, then the sibling `../bd-admission-content` (see `docs/store/CONTENT_ROOT.md`). Normal app build, lint, typecheck and runtime do not read the deleted `data/` directory.

Flow: `bd-admission-content/data` → `bdc validate/build/sign/verify` (app publisher via `APP_ROOT`) → bucket + Postgres release metadata → signed `v1/catalogue.json` → app Store (signature, manifest and SHA-256 verification) → SQLite rows + app-private figure files → offline reading/practice.

> The sections below are the earlier architecture record. Historical record — written before the 2026-12-04 content-repository migration; paths such as `data/question-packs/` refer to the old app layout (now `<CONTENT_ROOT>/data/...` in `bd-admission-content`). Figure resolution is now Store-installed app-private files only (no static Metro assets).

## Online/Offline Store — S0–S7 architecture (2026-12-03)

The complete Store path consists of a signed static publisher, a pure catalogue/manifest installer, metadata-only adoption for existing installs, Expo SDK 57 device adapters, a module-level job controller and a bilingual Store UI. SQLite remains the on-device source of truth for question content and learner state. Network access is optional and is initiated when the student opens the Store or requests a download; app startup and existing offline journeys do not depend on a remote service.

**Publishing and trust:** store:build emits a signed Ed25519 catalogue, versioned manifests and immutable SHA-256 content-addressed objects. The catalogue pins each manifest hash; manifests pin QuestionPack, LibraryPack/archive, figure and JU legacy-remap objects. store:verify independently validates the tree. The app receives only the public endpoint and public keys through build-time configuration; production requires HTTPS and a trusted key. The private signing key remains in the publisher/CI secret store.

**Device storage and install lifecycle:** the runtime stores verified objects below the app-private document directory at store/objects/<aa>/<sha256>.<ext>. Writes use a temporary file, expected-size check and final move. The installer verifies SHA-256 before parsing/consuming downloaded or staged objects. One FIFO controller keeps install/remove operations alive across route changes; up to four independent object downloads run concurrently inside the active install. Cancellation leaves a resumable operation. Existing local content is adopted through the generated legacy map without rewriting question or learner-owned rows.

**Figures (historical; current behaviour: Store-installed app-private files only, see ADR-072):** resolution order was static Metro assets (668 independent ASPECT overlay visuals) then Store-installed file URIs resolved through SQLite ownership links. Failed/missing figures display the existing placeholder. React Native Image currently renders WebP, PNG and JPG; SVG objects are not rendered by this path. Shared objects stay present while any installed offer owns them.

**Post-install integrity (ADR-069):** delayed housekeeping performs a rotating SHA-256 audit of at most 8 MiB / 40 objects per run, rechecking verified objects after 30 days and stopping between objects when a Store job is active. Corrupt files are deleted without deleting ownership rows; the normal asset-completeness and installer repair path marks every owner incomplete and re-downloads the shared object. Unreadable files are skipped. This is eventual detection, not a per-render or immediate integrity guarantee.

**Navigation/UI:** the bottom bar has four destinations — Home · Library · Store · Profile (2026-12-06, ADR-077). Varsity/Medical remain routable tab-group screens (`href: null`: deep links, Home shortcuts, Store Open) but get no bar slot; Home and Library link to the Store. Offer status/actions are derived by the pure offer model, with install state changes owned by the shared job controller. Store-open refresh is throttled; cached offers and installed content remain visible offline.

**Host verification:** S7 full suite 683 / 682 pass / 0 fail / 1 expected skip; typecheck/lint, pack/content/asset checks pass; the signed development publisher tree was independently checked across all 160 objects with no orphan or hash mismatch; Android no-bytecode Expo export succeeds. These are host checks only. No physical-device lifecycle QA or production host/deployment is claimed. See docs/store/RUNTIME.md, docs/store/BACKEND.md, docs/store/PUBLISHING.md, ADR-053–069 and docs/TASK_STATE.md.

---

## Learner-visible question formatting pipeline — remediation baseline (2026-12-03)

- QuestionCard splits source-capture figure markers from text using splitFigureText for the stem, each option and the explanation. File markers are omitted from learner text; written descriptions without an app asset are rendered by FigureDescriptions as an accessible labelled fallback. This is a description, not a reconstructed figure.
- MathText continues to use parseMathLayout for structured expressions and formatMathText for inline display. plainNotation.ts provides conservative presentation-only normalization for clear chemical formulas and scientific exponents. Stored question-pack/SQLite strings are not rewritten by these services.
- questionDisplay.ts exposes the learner-view transformation and classifies scanner output into confirmed display defects, review candidates and fallback information. scripts/scan-question-formatting.mjs scans all 182 university packs plus the separate RU-V Library pack and reports field and unique-question counts.
- Latest scan (2026-12-03): 17,123 questions / 183 packs; zero confirmed display defects. Candidates remain: spaced chemical formula 57 university fields / 48 questions and 20 RU-V fields / 20 questions; Bangla caret 5 university fields / 5 questions and 15 RU-V fields / 14 questions; six truncated math-fragment fields. The UI figure fallback handles 16 described-figure fields across five questions.
- Regression coverage: tests/plain-notation.test.ts, tests/question-display.test.ts, expanded tests/figure-placeholders.test.ts, and expanded tests/math-text.test.ts. Detailed verification and evidence boundary: docs/audits/QUESTION_FORMATTING_REMEDIATION_BASELINE_2026-12-03.md.
- Implementation commit: 1cad5d2. Android-specific font and layout behaviour is not certified until device QA. No runtime network fetch is involved.

---

## University figure and question-edit pipeline — 2026-12-03

- Authoring: data/asset-masters/university/ stores editable masters/specs; tools/figure-masters/build_figure.py produces deterministic SVG/WebP outputs; sync_manifest.py derives manifest metrics/hashes and resets review when the source master changes.
- Manifest: data/asset-manifests/university-figures.json holds stable asset identity, SHA-256, dimensions, placement metadata and independent technical/subject review status. shared-assets.json contains one exact shared-use exception.
- Validation: scripts/lib/figure-manifest.mjs checks source/export/master integrity, stale hashes and dimensions, collisions, orphan records, invalid held/placed states and shared-use allow-list consistency. question-assets:check invokes the integrity checks.
- Pack mutation: scripts/lib/question-edits.mjs + scripts/apply-question-edits.mjs apply explicit before/after edit ledgers with dry-run, idempotency and identity guards. Pending ledgers are not part of the default active set.
- RU Physics q024 and RU Chemistry q052 are held, technically and academically unapproved; the pending ledger dry-run changes nothing.
- All runtime rendering remains offline. Math/scientific notation formatting is display-only; never rewrite pack/SQLite strings merely to normalize presentation.
- Full evidence and current candidate queues: docs/audits/UNIVERSITY_SOURCE_EVIDENCE_LEDGER_2026-12-03.md.

- The 2026-12-03 issue intake contains 58 unique reports: RU Varsity 54, JU 1, DU 1, ASPECT Master QB Library 1, RU-V Library 1. The university source scan covers 182 packs / 15,295 questions / 154 candidate findings (130 at review severity or higher); these are review candidates, not confirmed defects.
- Shared renderer hardening is implemented and committed in the existing baseline a717e93: measured image fit/shrink constraints for stem, option and explanation figures; display-only capture-marker removal; display-only LaTeX/math symbol fixes. These improve rendering but do not correct all source question formatting/content.
- The committed university figure pipeline (`3b2a3fa`) includes manifest validation, deterministic SVG/master-to-WebP build, guarded edit ledgers, collision checks, and read-only quality triage. RU Physics q024 and RU Chemistry q052 redraws remain held with technical + subject review pending; their pending ledger is dry-run only and neither WebP is referenced by a question pack.
- Source evidence: no original RU/JU/CU/HSTU paper PDFs/page images were found locally. ASPECT Master QB is a secondary transcription only. Cross-check of 125 candidates: 11 duplicate-option candidates corroborated as identical in ASPECT; 8 differed under same-university/subject matching (low-confidence candidates); 99 had no qualifying match. No source pack question, option, answer key, explanation, ID, provenance, verification status or practice gate was changed. See docs/audits/UNIVERSITY_SOURCE_EVIDENCE_LEDGER_2026-12-03.md.
- Pipeline tests: 52 JS tests passed; Python figure-manifest tests: 8 passed. Figure build output is byte-deterministic; manifest sync is byte-idempotent; pending q024/q052 ledger dry-run passes its two identity-guarded edits without writing.
- Full verification on Node 22.23.1 / pnpm 11.10.0: pnpm test = 555 total / 554 passed / 0 failed / 1 skipped (expected: optional RU-V staging pack not present); typecheck, lint, packs:validate, question-assets:index, question-assets:check, and git diff --check pass. Pack validator: 182 packs / 15,295 questions / 0 errors / 709 warnings. Asset check: 737 assets / 730 refs (729 unique) / 6 held; 668 ASPECT records checksum-verified; 2 university figure manifest records, 0 placed, both held.
- pnpm content:build and pnpm content:check pass: 183 packs / 17,123 questions / 42.14 MiB local SQLite seed; check reports up to date. Non-fatal Node warnings: experimental SQLite API and module-type reparse for src/services/libraryPackValidator.ts.
- Not performed: Android export/build or physical-device visual QA. No remote push/deploy. Current uncommitted work must be reviewed before commit.

---

## Shared question-image sizing and future asset delivery — audit direction (2026-12-03; not implemented)

- Question stem, option and explanation figures already use the same `QuestionFigures` component. The image uses `resizeMode="contain"`, but the image wrapper and flexible option-row parent do not yet declare a sufficiently strong measured-width/shrink contract. The reported right-edge overflow needs an explicit available-width fit and Android device verification.
- Keep aspect ratio and compute both dimensions from the measured inner width and role-specific maximum height. The wrapper and option text column must be shrinkable (`minWidth: 0`, bounded max width, shrink enabled); the frame must not let intrinsic image width expand its parent. Do not use `cover` to hide overflow.
- Keep rendering and source-canvas QA separate. A correctly constrained renderer cannot remove excessive blank margins inside a source image. Newly authored university diagrams need tight viewBoxes, original editable masters, content-bound metadata and subject review.
- For RU/CU/JU/HSTU use native question-pack placement fields (`assetPaths`, `options[].assetPaths`, `explanationAssetPaths`). Keep the ASPECT Library ID-keyed overlay mechanism; its current merge appends paths, so it must not be used as an unqualified replacement for existing native assets.
- Before adding multiple overlay JSON manifests, add cross-file global duplicate question/asset identity checks; the current generator merges by question ID and current duplicate validation is scoped to each file.
- Future online extension: stable `assetId`/question/placement identities, versioned pack manifest, immutable SHA-256-addressed Object Storage binary, verified download before activation, durable app-private local copy and offline resolver. Rendering must never fetch an asset on demand. This is compatible with the proposed Neon direction; it is not provisioned.
- Existing ASPECT Master QB visuals are immutable in this task: 668 files, 662 placed, 6 held, 543 question IDs. The intended change is renderer/layout only, not asset regeneration.

Detailed evidence and sequence: `docs/audits/UNIVERSITY_QUESTION_QUALITY_AND_ASSET_RENDERING_AUDIT_2026-12-03.md`. External technical references: https://reactnative.dev/docs/image and https://reactnative.dev/docs/layout-props.

---

## Answer summary at reveal time — ADR-053 (2026-12-03)

`QuestionCard` renders one answer summary between the options/attempt detail and the Explanation block. `src/services/answerSummary.ts` (pure, React-free) maps `answerStatus` + `options[].isCorrect` + the surface flags (`reveal`, `provisionalScoring`, `showSourceKey`) to `verified | none_correct | source | null` and to a translation key. University and Library questions share this path because both load the same `QuestionView`. Only answer verification is consulted; explanation text/figures and content status do not change the cue. Flash and the multi-select panel no longer render their own correct-key lines. **Known deferred limitation RUNTIME-002:** persisted Library answer-exception metadata (for example Master QB `conflicting_key`) is not loaded into `QuestionView`; a mapped key on an unverified record may therefore still appear as an amber source cue on `showSourceKey` surfaces. Exception-aware filtering is deferred by the owner; see `docs/RUNTIME_ISSUES.md`.

## Shared Library Browse and Contents behavior — resolved (2026-12-03)

- **Browse (BRW-01)**: `app/browse.tsx` `changeSubject` now returns early unless `isFilterChange(subject, value)` (`src/services/filterSelection.ts`). Re-pressing the active subject chip or All is a no-op, so the screen can never enter `loading` without a dependency change that re-runs the first-page effect. The request gate, debounce, pagination and bookmark logic are untouched; book/unit and paper scopes share the fix.
- **Contents (TOC-01)**: `TocPanel` follows one pure rule (`tocBodyAction`): rows with nested content expand/collapse on body tap and expose an explicit labelled **Open** button; leaf rows open on tap. `visibleTocRows` now also returns `childCount`; `toggleExpanded` and `tocIndentLevel` are pure helpers. Nothing depends on a book ID, publisher, or level names, so bundled, imported and future online-delivered publications (all of which land in the same local SQLite unit hierarchy) behave identically. Details: `docs/library/BOOK_READER.md`.

---

## Shared Library Browse and Contents behavior — audit findings (2026-12-03, historical)

`app/browse.tsx` serves both book/unit browsing (`listBookQuestionIds`) and paper browsing (`listPaperQuestionIds`). Subject chips and the first-page request effect are shared. The audit confirmed that re-pressing the active subject enters loading without changing the subject dependency that would retrigger the loader. The finding is in shared screen state handling, not publication package data.

`src/components/library/TocPanel.tsx` is used by both `app/library/book/[id].tsx` and `app/library/read/[id].tsx`. For a row with children, its chevron press target toggles expansion; its separate title/metadata press target calls the unit-selection callback and closes/navigates away from Contents. The generic TOC derives hierarchy from unit IDs/parent relationships and supports publication-specific labels/depths. The audit confirmed an affordance/action ambiguity in this shared component, not an ASPECT-specific hierarchy defect.

Both paths currently use local SQLite content/repository data. Existing optional package/catalogue acquisition does not make either interaction dependent on a remote service. No online account-sync behavior was changed or validated. Full audit evidence: `docs/audits/ASPECT_PUBLICATION_BROWSE_AND_CONTENTS_UX_AUDIT_2026-12-03.md`.

---

## Bundled question visual overlays — 2026-11-30

ASPECT Master QB v3 keeps its JSON question package unchanged and stores generated runtime WebP files under `data/question-packs/assets/aspect-master-qb-2026/`. Placement metadata lives in `data/asset-overlays/aspect-master-qb-2026.json`. `scripts/build-question-assets.mjs` validates both normal pack refs and overlay refs, including asset checksums, placement role, option ID, duplicates and held entries, then generates the static Metro asset registry and the question overlay module. `src/services/assetOverlay.ts` applies the overlay to `QuestionView` objects in `src/repositories/content.ts` `loadQuestions`. Option placement is keyed by option ID. This layer modifies only asset path arrays; eligibility/status rules remain in the existing repository/practice services. Held files are still bundled/indexed but are not attached to question locations. The owner later installed v0.1.15 and reported an overall app smoke pass; per-placement visual and dedicated airplane-mode coverage are not exhaustively recorded. Evidence: `docs/audits/ASPECT_MASTER_QB_VISUAL_INTEGRATION_2026-11-30.md`.

## Current book-package and visual-asset boundary — updated 2026-12-04

The generic Library local import route accepts a valid Format 2 book package without requiring a prior catalogue entry. Format 2's payload allowlist contains `book.json`, `units.json` and `questions/part-NNNN.json`; it does not include package-contained media binaries. Question asset-path metadata is validated separately from the package file payload. After the content-repository migration, ASPECT Master QB's 668 WebP visuals are delivered as independent signed Store content objects and connected through SQLite overlay rows; they are not included in the ASPECT v3 book ZIP and are no longer part of an APK-bundled static Metro `require()` registry. This dedicated Store/overlay delivery is not a generic per-book asset directory for arbitrary local Format-2 ZIPs. The Library has optional remote catalogue refresh and HTTPS package download support, but no corresponding generic per-book remote image-asset synchronization path. Compatibility with future learner-state sync and a generic dynamic book-asset model has not been verified. Full source-level history and limits: `docs/audits/LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md`.

---


## Library package delivery and resumable acquisition — 2026-11-29

The app keeps SQLite as its offline content store and acquires optional full publications as versioned Package Format 2 ZIP archives. Catalogue startup sync is metadata-only. A book becomes `catalogue_only`; question rows are added only after archive integrity checks, a visible preview and explicit user confirmation. Package archives are retained under app-private document storage for offline reinstall. Package tables are additive schema v17 and have no FKs into learner-owned/content tables.

Download acquisition is module-level and single-flight. `packageJobsRuntime.ts` installs one React Native AppState listener. When the app leaves active state, it checkpoints current tasks; navigating away from a screen does not own the transfer. `downloadResume.ts` stores partial data and versioned resume metadata under `Paths.document/package-downloads`. A temporary metadata slot is promoted over the main slot via same-directory move; read-back validation is required before a record is treated as durable.

Expo SDK 57.0.7 semantics govern the implementation: `DownloadTask.savable()` is paused-only. The active path waits for `pauseAsync()` and a paused state before saving. An error-state task is never passed to `savable()`. Android recovery derives its range offset from actual on-disk length, backs off an unconfirmed tail, and uses `If-Range` with a strong ETag or Last-Modified where available. HTTP 416 allows one restart; the installed Android native implementation rewrites from zero if Range is ignored with HTTP 200. iOS uses only genuine opaque native pause data; no synthetic file-offset resume data is created for iOS. Process death may happen before JS receives AppState and is not guaranteed to checkpoint.

The final downloaded bytes must match catalogue size and SHA-256 before preview/installation. Verified temporary download files are removed; the package manager stores the durable ZIP after install. Host tests cover lifecycle/state transitions; Android/iOS physical-device behavior remains a release QA item.

## Question issue reporting, CU localization & Profile shortcuts — 2026-11-22

- **University display metadata:** src/features/catalog/universities.ts includes CU in the existing normalized bilingual-name map. This affects the language-aware catalogue display name; pack institutions, question text, paper titles and source metadata stay canonical and unchanged.
- **QuestionCard action layout:** src/components/common/QuestionCard.tsx accepts independent onToggleBookmark and onReport callbacks. When rendered, both icon actions share a fixed 44px vertical column at the right of the question stem; Report is the second action immediately below Bookmark. The options list remains in a separate full-width section below the stem. The Report action uses a non-flag alert-circle icon and localized accessibility label.
- **Report surfaces:** useQuestionReporting wires Browse, Bookmarks, Flash, active Exam and Result. ReportIssueSheet is a native modal/bottom-sheet composer; an active Exam/Flash timer is not paused and the user is told it continues. The existing exam Flag for review state, action row, palette and results remain separate.
- **Persistence:** additive SQLite migration v13 creates question_issue_reports with one unique row per canonical question_id, issue category JSON, optional details (maximum 1,000 characters), origin surface, first-report question snapshot, created/updated timestamps and exported_at. An index orders by updated_at DESC. Repository methods live in src/repositories/issueReports.ts; validation, snapshot and export contracts live in src/services/issueReports.ts. Content re-import does not own or clear user reports.
- **Profile management:** app/reports/index.tsx lists/counts reports and supports deleting or sharing one/all; app/reports/[id].tsx shows the saved snapshot, source surface and share state, and supports editing/deleting/re-sharing. Profile opens the report list.
- **Export/share:** src/services/issueReportShare.ts serializes bd-admission-question-issues schema v1, writes UTF-8 JSON to the app cache using expo-file-system/legacy, then calls expo-sharing.shareAsync. Metadata includes app version, platform, language and DB schema version. Report entries include IDs/timestamps, origin surface, issue types, details and the question snapshot. No profile name, phone, device ID, chosen answers, exam/session history or bookmarks are exported. exported_at means share-sheet hand-off only, not recipient delivery. The JSON stays in cache for receiving apps to read; later exports clean up older matching report files.
- **Native dependency line:** Expo SDK 57; expo-sharing ~57.0.26, expo-file-system legacy API, direct @expo/metro-runtime ~57.0.18; @expo/cli 57.0.34 resolved by workspace configuration. Expo Doctor 21/21 and expo install --check pass.

**Device boundary:** automated tests do not prove Android visual layout or WhatsApp/Telegram/Files attachment receipt. A new preview APK and physical-device QA are still required; the existing v0.1.11 APK is unchanged.

---

## CU A Unit Varsity content integration — 2026-11-19

- The existing schema-v1 university pack contract and `data/question-packs/*.json` content-build pipeline ingest CU. The 26 CU A Unit packs are flat files under institution `cu` / `CU`, category `varsity`; they are not LibraryPacks and do not touch the ASPECT/Library tree.
- `scripts/build-content.mjs` regenerated the tracked `src/content/bundledManifest.ts` and local ignored SQLite seed. The app's existing seed sync/importer, schema v12, question eligibility predicates and scoring/practice services are unchanged.
- CU's normal verified pool is 2,185; 373 answer-unverified questions remain browsable with hidden key. Every paper has at least one verified-eligible item, so the existing provisional-only fallback is not activated for this institution. The partial CU 2025–26 marking data does not form a complete Standard Exam rule.
- Historical source note: the original CU 429×581 PNG was previously bundled and served through a static registry. That app-bundled path was retired on 2026-12-05 by ADR-075; artwork/provenance now live in the content repository brand registry and are delivered by the signed Store.

---

## Library presentation, session drawers and query paths — 2026-11-18

- **Pure presentation logic** lives in `src/features/library/presentation.ts` (brand attribution, university key from exam relevance) and `sessions.ts` (root→children grouping, set-title parsing); both are React-free and covered by `tests/aspect-library-ux.test.ts`. Stored `publisher_id` is never rewritten; the landing and publisher screens read publishers and books once and resolve attribution in memory.
- **UI:** `SessionDrawer` (session card + set cards + `ScopeActions`) is generic: any book whose units have a root→child hierarchy gets drawers; flat books keep the plain unit list. Actions reuse the shared `bookId`/`unitId` scope on `/flash/setup`, `/exam/setup` and `/browse`. Timed practice from a book/session/set is Custom Practice (unscored, not official).
- **Logos:** `PUBLISHER_LOGOS` supports raster assets (`{ kind: "raster", source: require(...) }`); `BrandLogo` scales with `contain`.
- **Query paths (`src/repositories/content.ts`, `library.ts`):** book scope drives from a derived table of the scope's distinct member ids joined to `questions` by primary key (join params are collected before WHERE params); `scopeRule` short-circuits book scopes; `countFlashPool` runs the provisional fallback at most once; `queryBooks` computes total/eligible/candidate counts in one conditional aggregate over the book's memberships; `countQuestionsBySubject` is a single grouped pass. `ELIGIBLE_SQL` excludes questions whose correct option duplicates another option's text.
- **Verification metadata:** answer and content status are stored per question; the book status mirrors them. User-facing Provisional chips/banners are data-driven, so verified questions show none.

---

## Profile, mathematical presentation and exam-rule hardening — 2026-11-05

- `saveDisplayName` writes the profile name and reads it back before the UI reports success. Profile drafts are persisted on blur/submit and best-effort on screen leave; user-owned profile values remain outside the content importer. The profile screen no longer lists raw import batches.
- `src/services/mathText.ts` is a pure, display-only notation parser. `MathText` wraps the rendered question/options and supplies speech-friendly accessibility labels. The canonical database/pack strings are unchanged, and unsupported/ambiguous patterns are preserved as raw text.
- Schema migrations 4 and 5 add `exam_rules.total_marks` and `practice_sessions.rule_total_marks` for official component-total facts and immutable session snapshots. `totalMarks` is distinct from per-question scoring values.
- Scoring is guarded by `hasCompleteScoringRule`: correct, incorrect and unanswered components must all be present before a numerical score or maximum is produced. `null` is never coerced to zero. An exact paper needs its own count and duration to start a format-specific session. Only global all-catalogue practice uses the generic 100/60 defaults; an unavailable exact paper may be used only via explicitly selected, unscored Custom Practice.
- The verified-source JU/HSTU rules now have 52 logical rules: 8 partial verified facts (3 JU, 5 HSTU) and 44 unconfigured rules after five duplicate HSTU alias rules were removed on 2026-11-16. The 99 separate JU-U/HSTU-U candidate rules remain unconfigured. See `docs/EXAM_RULE_RESEARCH.md`.

# Architecture

## Bundled Library publication flow — RU-V / ASPECT — 2026-11-17

Library publications that ship with the app use the existing `LibraryPack` contract and the offline SQLite seed. The RU-V pack source is `data/library-packs/ruv-aspect-library-pack.json`; its 20 figures are stored in the shared `data/question-packs/assets/ruv-aspect/` tree and referenced by the generated static asset registry. `scripts/build-content.mjs` validates Library packs separately from university packs, includes them in the bundled manifest and calls `buildSeedDatabase`; the seed builder installs the book with `installLibraryPack` and records its `lib-<bookId>` batch signature. At startup, `syncFromSeed` copies question/source/options and the associated publisher, book, units and memberships into the app's local SQLite database.

For a Library manifest entry, `seedSync` checks the local and bundled `content_version` before writing any content rows. If the user already has a newer installed edition, it preserves that book and its question/option/unit content, checkpoints the older bundled signature and reports the entry unchanged. The unit tree and membership are replaced only when the bundled edition is current or newer. This keeps the bundled first-install path and later publisher-installed editions compatible without a parallel runtime content system.

RU-V is one ASPECT collection publication with 26 units representing its 17 printed source sets. Its answer keys remain unverified source markers; the 31 explicitly ambiguous records and 11 duplicate-option holdbacks are not forced into provisional scoring. Details and content caveats: `docs/RUV_ASPECT_IMPORT.md`.


## RU content-retirement boundary — implemented under ADR-035 / ADR-037 — 2026-11-17

The two RU datasets are externalized separately and absent from the active app seed:

- ru-c-*.json: Lokkho, 44 packs / 4,009 unverified questions / 45 PNG assets / 46 references; external archive /home/kali/gpt-workspace/bd-admission-app-data/ru/lokkho-archive/.
- ru-vq-*.json: RU-V, 15 packs / 1,828 verified questions / 17 printed sets / 20 source-figure crops; external archive /home/kali/gpt-workspace/bd-admission-app-data/ru/verified-pack-archive/.

Migration v11 adds nullable retired_at tombstones to exam_papers and question_batches. Existing RU/RU-V rows are marked retired; active catalogue, paper browsing, eligible/provisional pools, review counts, exam patterns and batch lists exclude retired content. Historical by-ID question loading, source/provenance resolution, bookmarks, saved answer arrays, active/completed sessions and immutable result/rule snapshots remain available. Seed-sync upserts do not write retired_at, so repeated sync does not reactivate existing retired rows.

Both external archives pass their dedicated verifier and SHA-256 checks (Lokkho 90/90; RU-V 36/36). The active university catalogue contains 158 non-RU packs / 7,772 questions. Separately, one RU-V LibraryPack is bundled under ASPECT (26 units / 1,828 questions / 20 figures); it does not recreate RU/RU-V university papers or batches. The RU logo was retained in the app at this historical checkpoint; university/publisher logos were later moved to the content-only Store registry by ADR-075. Lokkho remains unverified and outside ASPECT.

## Current implementation
Standalone Expo SDK 57 / React Native app using TypeScript, Expo Router and NativeWind. It borrows selected UI primitives and design tokens from the separate ScholarHub mobile client, but has its own branding, app identifiers, localization keys and Git history.

## RU source-bank separation (2026-10-29)

Historically, the catalogue has distinguished RU source collections using separate institution IDs: `ru` (`RU`) for the 4,009-question unverified Lokkho candidate bank and `ru-verified-bank` (`RU-V`) for the separate 1,828-question verified-source bank. RU-V has 1,800 ordinary single-answer questions, 22 `no_correct_option` records and 6 multiple-answer questions, with source PDF/page provenance. Under ADR-035 both pack families are now scheduled for separate external archives and removal from active app content; the institutional identities and historical rows must remain readable as needed for user history. No other university content is included in this removal.

## App-wide question types and visual content — ADR-033 (2026-11-17)

Question behavior and visual rendering are shared application capabilities, independent of content origin. University/paper packs, all active bundled sources, Publications & Books LibraryPacks and future imports use the same type-aware question UI and practice/exam engine.

Phase B now implements the shared multi-select contract: radio semantics for single-choice, checkbox/toggle semantics for multiple-choice, explicit Flash submission, multi-key Standard Exam/Custom Practice selection, array persistence/resume, exact-set evaluation and matched/missing/extra review. Eligibility checks correct-option cardinality (single = exactly one; multiple = at least two), keeping no-correct-option records out of scored pools. The implementation is committed as `c5ca075`; see the Phase 12 record.

Phase C is implemented and committed as `fe86f53`: shared bitmap figures render in stems/options/explanations, asset paths are validated, the static Metro registry is generated from the shared asset tree, and SQLite migration v10 adds option and explanation asset paths. RU-V now exercises the real LibraryPack/seed asset path with 20 figures; the 20/20 asset check and Android Metro no-bytecode export pass. Structured MathBlock support is recorded in the Phase C implementation note. Physical-device visual QA remains outstanding.

## JU and HSTU content import (2026-11-01)

The existing schema-v1 pack contract and transactional importer were reused without runtime changes. Fifty JU packs / 1,526 questions and seven HSTU packs / 293 questions are added as separate institutions (`ju` / `JU` and `hstu` / `HSTU`). All imported question content is marked verified as supplied; per-question answer states are retained, and current eligible-pool rules require verified content/answers plus the correct-option cardinality appropriate to each question type (see ADR-034). A source ID shared by 24 JU batch files was made batch-unique and all local references were rewritten. The initial 57-paper import had all rules unconfigured. The 2026-11-05 official-source follow-up verified partial facts for 3 JU and 5 HSTU 2024–2025 papers; 49 other rules were then unconfigured, and five duplicate HSTU aliases were later removed on 2026-11-16 (44 remain unconfigured). Missing scoring/time/count values are not filled with defaults. The HSTU question collection remains historically partial. The 2026-11-16 catalogue follow-up consolidates five duplicate 2024–25 HSTU paper IDs under the existing canonical records (17 logical papers / 950 questions / 939 ready). Database migration v9 updates existing installs; scoped replaceExistingPaperIds support is shared by the validator, importer, seed builder and content build checker to preserve canonical appearances during re-import.

## JU-U and HSTU-U candidate-bank separation (2026-11-01)

The later unverified archive is imported into two additional institution identities: `ju-unverified-bank` / `JU-U` and `hstu-unverified-bank` / `HSTU-U`. These are deliberately separate from the earlier verified-source institutions `ju` / `JU` and `hstu` / `HSTU`. The 99 added packs hold 5,011 JU and 762 HSTU candidate questions; every record remains content-unverified, with individual answer states preserved as `unverified` or `unknown`. The existing repository queries surface 4,780 JU-U and 722 HSTU-U candidates through the same provisional filter already used by RU. Forty-two repeated-option records and 19 multiple-choice items remain browseable but are not part of provisional single-choice scoring. All 99 paper rules remain unconfigured. No runtime practice implementation change was necessary. The separate 3-pack/287-question GST_CLUSTER collection was intentionally excluded for a later import.

## Runtime flow
## HSTU accepted-ledger promotion (2026-11-12)

The original JU/HSTU candidate-bank separation remains the import history, but HSTU status was later updated under explicit user authorization. Claude's accepted ledger was treated as authoritative for 664 HSTU question IDs. 657 question appearances moved from HSTU-U papers into 15 new papers under the existing HSTU institution; 7 IDs already attached to HSTU received the accepted answer mapping/status update. Stable batch/question IDs were retained, so the existing seed/import path updates question rows and active paper appearances without altering user-owned question references. Both existing question status fields are verified for these 664 IDs. The 116 baseline pending questions remain unchanged, with 105 pending questions retained under HSTU-U. No runtime query/eligibility logic or exam rules changed.


    Expo Router screens (app/)
        -> hooks (useQuery, useNow) and common components
        -> services (practiceService, flashController, importer, contentSync; pure: scoring, timer, flash, exam, advice, subjects, examSelectionQueue)
        -> repositories (content, sessions, userData)
        -> SqlDb adapter (src/db/adapter.ts) -> expo-sqlite

The network is not part of this path. The root layout waits for fonts and the persisted language preference while DbProvider opens/migrates SQLite, performs profile/session housekeeping and classifies the local library. A first-run install mounts the branded setup screen; its first layout hides the native splash and releases the content-sync UI gate. A returning cold launch does not mount the full setup screen: it releases that gate when returning mode is known, keeps the native splash visible through content reconciliation, and hides it only after Home's initial data-backed/error view has laid out. The route tree remains gated until startup completes; existing content is not exposed while a content update is copied. Seed sync is foreground JavaScript/SQLite work with restart recovery, not a promise of continuous Android background execution.

### Startup and first-launch setup

**Startup UI timing policy (2026-11-13):** startupUiPolicy.ts also owns the escalation (1.5 s), Home-ready fallback (4 s), ready-hold (520/150 ms) and spinner-delay (150 ms) constants; `_layout.tsx` applies them. SetupScreen renders a flat splash-matching base with the gradient fading in.

**Startup UI policy (2026-11-11):** src/services/startupUiPolicy.ts contains pure visibility/readiness rules. app/_layout.tsx shows the existing branded setup screen only for first-run or a failure/retry path. Returning users retain the native splash until Home's first content view is ready. src/db/provider.tsx provides the Home-ready promise without coupling progress updates to database consumers. app/(tabs)/index.tsx reports readiness from the non-loading content/error view's layout. The five completed icons use a 65 ms stagger and 180 ms native-driver opacity/scale animation; Reduce Motion makes them immediate. No new dependency or data/schema change is needed.

`src/db/provider.tsx` owns database state and a separate progress context so progress updates do not re-render ordinary database consumers. `src/services/startup.ts` runs the ordered startup sequence: open SQLite and enable WAL, migrate, ensure the profile, close stale Flash sessions, finalize an overdue exam, detect previous content, then synchronize the library. The coordinator serializes attempts, observes AppState and permits bounded recovery after a failure that occurred while backgrounded.

The production path uses src/content/bundledManifest.ts and the generated SQLite seed at assets/content/content_seed.db; scripts/build-content.mjs validates the JSON sources and produces both. src/content/bundledSeed.ts lazily materializes a disposable seed sidecar only when a pack signature is pending. src/services/seedSync.ts validates the sidecar manifest/checkpoints, then copies content with set-based SQL in bounded transactions. The user database's batch signature commits atomically with its pack content; a killed process rolls back the active group and the next launch resumes missing signatures. No user-owned profile/bookmark/session tables are copied or cleared. Returning launches with unchanged packs never materialize the seed asset. The startup UI uses separate one-shot gates for setup-screen readiness and Home's first content view: returning mode releases the first gate without a setup screen, while Home signals the second gate only after its initial query has settled and the data/error surface has laid out. First-run setup dismissal also waits for both database readiness and Home readiness.

Progress is weighted by question counts and reports processed pack attempts, including failures. A failed pack remains visible in `importIssues`; `libraryComplete` is false until every bundled pack is synchronized. A first launch with no usable pack enters a retryable error state; an existing populated database can continue with its old content and a warning when sync fails. Database/app-data/finalizing stages remain stage-level indicators, not exact percentages for every SQL statement. The 22.63 MiB seed is a generated application asset, not a JavaScript module; this shifts payload from JS evaluation into a SQLite asset and does not establish the final APK size. See `docs/STARTUP_PERFORMANCE.md` for benchmark interpretation, Android background-work decisions and the release/device gate.

## Routing (implemented)
- app/(tabs): index (Home), library, store, profile are the four bar destinations; varsity and medical are routable but hidden (`href: null`). `/library` resolves to `app/(tabs)/library.tsx`; Library sub-routes (`app/library/book|read|publisher|search|install/[id]`, `app/library/packages`) are unchanged stack screens above the tabs.
- app/institution/[id], app/paper/[id], app/browse
- app/flash/setup, app/flash/play
- app/exam/setup, app/exam/[id] (play)
- app/result/[id] (Flash and Exam results, also opened from History)
- app/history, app/bookmarks, app/engineering (Coming Soon)
Scope (category / institution / paper) travels in query params and is parsed defensively by `scopeFromParams`.

## Local database
Schema and migrations live in src/db/schema.ts (versioned via PRAGMA user_version; a failed migration rolls back and a newer-than-app database is refused). The SqlDb adapter serializes transactions because expo-sqlite shares one connection: statements outside a transaction wait for it, nested transactions are rejected. Questions are separate from paper appearances so one question keeps several verified references. User data (profile, bookmarks, sessions, answers) is keyed by question id and never touched by content re-imports.

Eligible practice pool = verified content and answer status, at least 2 options, and correct-option cardinality matching the question type (single_choice: exactly 1; multiple_choice: at least 2).

## Subject ordering and active exam selections

The `subjects` service defines the shared canonical Science-first order (Physics, Chemistry, Biology, Higher Mathematics, Bangla, English, ICT), puts any additional data-backed subject names after those entries, and groups active exam questions by subject for presentation only. A question's ID and stored position remain unchanged, so scoring and persisted answers are independent of display grouping. The read-only browser counts all source questions per subject and queries in canonical-subject then printed-question order. Flash/Standard normally use the verified pool; a distinct provisional pool can be chosen by setup only when the current scope has no verified-eligible questions. That pool excludes duplicate-option and structurally unsupported candidates and persists a `reviewUnverified` marker in the session for warnings/review.

The active Standard Exam uses a virtualized `SectionList` as one continuous scrollable page and renders each question's options in place. `examSelectionQueue` serializes answer writes in tap order, tracks failed latest selections, rolls back refused/failed UI changes to the last known persisted value, and requires a successful drain before finalization. The absolute session deadline and SQLite's exactly-once finalization remain authoritative.

## Timer and scoring boundaries
Implement timer deadlines and transitions in pure domain services. Persist an absolute deadline or sufficient timing metadata so background/resume does not silently reset time. Make timeout and submit transitions idempotent.

Scoring accepts an explicit exam rule. A rule with unknown or illustrative status must not be presented as an official score. Likewise, unverified candidate answer keys must not be promoted to verified: the provisional mode may compare a response to the source key for feedback/accuracy, but the UI must state that the key may be wrong and must not imply an official score. Only general all-catalogue Standard Exam uses a 100-question/60-minute fallback. Institution-scoped practice and exact-paper sessions must not inherit that fallback. When an exact paper is selected, setup/session creation consumes that paper's own rule for question count, duration and optional subject-section selection; those values drive eligibility, question selection, section counts, deadline and UI copy. If the exact paper lacks a usable count/duration, only an explicit unscored Custom Practice session may start. A rule may drive the practice mechanics while remaining `illustrative`; this is how the DU question-bank example is handled because its scan differs from the official DU 2025–2026 MCQ + written format.

Exam pattern data should preserve, where officially available: total question count, duration, subject/section allocation, marks for correct answers, penalty for incorrect answers and marks for unanswered questions. Do not combine papers with incompatible patterns into one Standard Exam merely to reach a fixed question threshold. Optional section selection is represented by a versioned selection-config field in the exam rule; preserve any pattern that the schema cannot represent and do not silently flatten it.

## Question content import
A versioned question pack is validated before import. The contract records category, batch identity, source documents, institutions, papers, question text/options, correct-answer verification, appearances, source-page metadata and optional scoring/exam rules. Each exam pattern must be tied to the appropriate paper identity and verified against its source; do not copy RU's question count, duration or marking scheme to another institution. Database import should occur in a transaction and return counts for inserted, updated, skipped and rejected records.

See QUESTION_DATA_SCHEMA.md and QUESTION_IMPORT_WORKFLOW.md.

The initial DU baseline remains two University of Dhaka A Unit packs (2024–2025 and 2025–2026), 90 questions each across six 15-question sections. The packs retain source PDF hashes and page/question provenance. Three questions with no printed answer letter are stored with unknown answer status. The source scan's 60-question/45-minute/+1/−0.25/four-of-six-section rule metadata remains illustrative because the official DU 2025–2026 notice describes 60 MCQ marks plus 40 written marks, 45 minutes each. The runtime supports the scan's four-of-six MCQ practice pattern but does not claim it reproduces the complete official exam. General scopes keep the 100-question/60-minute fallback.

## Dependencies and environment
The source mobile project uses Expo SDK 57, React Native 0.86, NativeWind and a pnpm configuration tuned for Android/Termux file behavior. The new app keeps compatible versions and the pnpm configuration; use Node 22 from .nvmrc before installs and checks.

## Branding and source independence

The app name, slug, app scheme, application ID, taglines and palette are centralized in brand.config.json. app.config.js uses that file to define Expo identity, launcher icon, Android adaptive icon and splash image. src/brand.ts, src/theme.ts and tailwind.config.js read the same brand configuration.

The splash image is a mark + brand-name lockup sized for Android 12+'s 192 dp circle (ADR-080). `plugins/withCropSaveLabel.js` is the one local config plugin: it renames the native photo cropper's confirm action to Save.

The current identity is provisional and can be renamed by editing brand.config.json. Local brand assets live in assets/brand: app-icon.png, adaptive-icon.png, splash-icon.png, logo-mark.png and brand-mark.svg.

All reusable code needed for the prepared foundation is stored inside this repository. Runtime source files, package configuration and build configuration do not require the original source checkout. docs/REUSE_INVENTORY.md is provenance documentation only.

## External RU Unit A intake (not bundled)

RU Unit A research and sample packs are staged outside this repository at `/home/kali/gpt-workspace/bd-admission-app-data/ru/`. The external directory contains a year ledger for 2010-2011 through the latest completed 2025-2026 session, eight review-only A-only packs (21 questions), source URLs and an answer audit. Twelve third-party year-specific PDFs are located for 2012-2013 to 2023-2024 but remain download-restricted/unreviewed; 2010-2012 combined archives need historical A1-A6 mapping. Two seven-page 2025-2026 Group 1/2 scans are archived at `ru/sources/2025-2026/`; they are image-only and not fully transcribed.

This is intentionally separate from `data/question-packs/`: external validation does not import anything. App startup only syncs the packs compiled into the generated `assets/content/content_seed.db` and `src/content/bundledManifest.ts` by `pnpm content:build`. Preserve exact session, group/shift/set, source page and question number. Keep uncertain answers unverified/unknown and do not configure exam rules from a secondary question-bank page. Only a complete, reviewed and approved pack should be copied into `data/question-packs/`, then validated and rebuilt with `pnpm content:build` plus `pnpm content:check`.

### Roadmap Phase 2 architecture (2026-11-13)

`src/features/catalog/universities.ts` (pure grouping/naming), `VarsityScreen` (filter bar, merged papers via `listPapersByInstitutions`), `UniversityLogo` + the content-backed `useBrand` / `brandState` resolver (ADR-075), `PoolFilter.institutionIds` handled in `filterClauses`/`resolveRuleForQuestions` and route parsing in `links.ts`.

### Roadmap Phase 3 architecture (2026-11-13)

Subject selection is a pure module (`src/services/subjectSelection.ts`) shared by Flash, Custom Practice and the generic Standard Exam. A single subject is stored on `PoolFilter.subject`, several on `PoolFilter.subjects`; the module never sets both. `countPoolBySubject` (repositories/content.ts) returns total and per-subject practice-pool counts in one grouped query, and the combined count of a selection is the sum of its subject counts. Route params `subject` and `subjects` are validated in `scopeParams`/`scopeFromParams`. The `SubjectSelector` UI component and `useSubjectLabel` hook live in `src/components/common`.

### Roadmap Phase 4 architecture (2026-11-13)

Marking is resolved by one pure function chain: `selectProfile` (explicit > per-university preference `u:<key>` > global preference `*` > best-matching built-in > generic, generic only as an automatic fallback) then `effectiveRule` (stored complete rule wins over automatic defaults; `isAutoScoringBlocked` stops automatic profiles scoring Custom Practice or partial-official papers). `startStandardExam` and `FlashController.start` take a `markingChoice` and persist `ProfileSnapshot` JSON in `practice_sessions.rule_profile_json`; results read the snapshot, never the live profile. Built-ins ship in code, user profiles/preferences in `user_marking_profiles`/`marking_preferences` (migration v6). Exam question count and duration always remain the paper's own.

### Roadmap Phase 5 architecture (2026-11-13)

Exam review helpers are pure (`examReview.ts`): palette state, progress, time level, derived time warnings (no timer state), per-subject breakdown, review filters, history headline. Mark-for-review is a separate guarded UPDATE on `session_answers.flagged` (migration v7), independent of the serialized selection queue. `PoolFilter.retrySessionId` restricts any practice pool to the missed questions of a finished session (read-only subquery on `session_answers`).


### Roadmap Phase 6 architecture (2026-11-13)

`src/settings/` owns appearance: `palettes.ts` (light/dark tokens, CSS variable maps), `model.ts` (pure settings logic), `SettingsProvider.tsx` (AppearanceProvider: loads settings, resolves scheme, sets NativeWind `vars()` on the root view, native colour scheme and root background), `haptics.ts`. `tailwind.config.js` colours are `rgb(var(--c-*) / <alpha-value>)`. Root layout holds the native splash until settings are loaded. Reusable settings UI lives in `src/components/settings/`.

## Brand assets and library (Phase 8)

University/publisher logos are no longer compiled as static Metro assets. The signed Store registry delivers hash-verified image/SVG objects; `BrandLogo` renders app-private files and shows a monogram when an object is absent or fails validation (ADR-075). `StoredSvg` rechecks SVG safety before `SvgXml`. Library data lives in migration v8 tables; SQL stays in src/repositories/library.ts; book/unit scope travels in PoolFilter and the persisted session filter.

## Optional content management (Phase 9)

contentManager.ts layers manifest validation, planning and integrity-verified install over installLibraryPack. ContentSource and Sha256Hex are injected; with no source configured nothing changes for any core journey.

## Question text rendering (Phase C)
`MathText` -> `parseMathLayout` (pure, `src/services/mathLayout.ts`) -> `MathBlock` (View/Text) when structure exists, else the Unicode sup/sub path (`mathText.ts`). Figures: `QuestionFigures` + generated `questionAssets.ts` index over `data/question-packs/assets/**` (stem, option and explanation assets). Stored text is never modified.


## JU legacy collection cutover (schema v14 / seed format 2)

The JU replacement is a startup seed-sync migration, not a source-file-only swap. Schema v14 adds provenance columns and durable remap/conflict/run ledgers without retiring existing collections. Seed format 2 carries the JU-U-to-JU mapping. Seed sync imports the replacement packs first, then executes the transactional legacy cutover only when the entire required collection has succeeded. Failed imports block cleanup and leave startup pending for retry.

Ownership transfer is restricted to the JU-specific allowlist (37 exact legacy JU batch IDs plus the batch-ju-unverified-% prefix). The final transaction remaps supported student references, archives collisions, verifies there are no dangling references, and removes the old JU-U active content. A completed run is idempotent. See docs/JU_COLLECTION_MIGRATION.md for the schema, startup sequence, table coverage, rollback and acceptance tests.


## Library book delivery and online-backend boundary — audited, not yet implemented (2026-11-29)

The current app is still SQLite-first: bundled seed sync populates local question and Library tables, and local SQLite remains necessary for offline practice and downloaded-book access. The existing Library importer/catalogue types do not yet amount to a complete student-facing remote catalogue, download/remove/resume flow or structured book reader. Recursive unit data is present, but current TOC presentation is depth-indented rather than a collapsible book navigation system. Dynamic downloaded file-URI figure rendering and some source/extraction provenance fields also need implementation work.

The 2026-11-29 ASPECT Master QB re-audit found the current seed database packaged twice in v0.1.14 APK; this remains an unimplemented packaging finding pending fresh-build measurement. Direct-SQL size rehearsals and the preliminary PostgreSQL feasibility assessment are recorded in `docs/audits/ASPECT_MASTER_QB_2026_REAUDIT_CHECKPOINT_2026-11-29.md`.

An online roadmap should distinguish the server-side canonical publishing/catalogue system from the mobile offline store. PostgreSQL may serve the future server/API/CMS layer, but it does not replace on-device SQLite where offline books, practice and local progress are required. Do not treat the SQL abstraction as database-dialect portability: a PostgreSQL backend would need an explicit repository/query dialect and API/security design.

## Future cloud backend direction — Neon preferred (audit 2026-12-02)

The Neon-vs-Supabase audit recommends Neon PostgreSQL as the primary future cloud backend for this app, paired with Neon Functions, Managed Better Auth and Neon Object Storage. This is a proposed direction, not a provisioned service or an implemented migration. Supabase remains a credible alternative if mature integrated Realtime and a more turnkey mobile BaaS become more important than PostgreSQL-first portability and Neon branching.

Preserve the existing mobile SQLite database as the local operational source for offline practice, learner state and installed books. Use cloud PostgreSQL for account-linked cross-device state, sync metadata, catalogue/publication records and backend operations. Store package ZIPs/assets in object storage. Do not move the bundled question seed or core practice queries behind a mandatory network API.

The future sync protocol must be explicit: local outbox, stable IDs, incremental cursor, tombstones, idempotent retries and entity-specific conflict rules. Neon Realtime is Beta as of the audit and must not be required for sync correctness. Consider a pull/push API first and evaluate PowerSync later; PowerSync lists Neon as a supported Postgres provider, but adoption would need a compatibility proof against the existing Expo SQLite v17 data layer.

Neon Functions + Managed Better Auth + Object Storage are now available, but their Expo SDK 57 integration, staging behavior, usage quotas, restore process and real Dhaka-network latency must be validated before production use. Details and current provider comparisons are in `docs/audits/NEON_VS_SUPABASE_FUTURE_BACKEND_AUDIT_2026-12-02.md`.


## ASPECT Master QB — original app-native figure pipeline (owner decision ADR-043, 2026-11-29)

For the ASPECT Master QB 2026 collection, do not package the 499 supplied extracted PNG crops. They are page-region screenshots with watermark/adjacent text and many are not mobile-readable. Required visuals should be independently authored from the educational concepts and verified facts; do not trace or transform source crop pixels. Prioritise explanation visuals, explicitly classify stem/option/explanation placement, and prefer vector/app-native structured diagrams or math for exact labels/geometry. Ambiguous source-dependent diagrams remain unresolved rather than being guessed.

A future Library package should carry only original app-owned visual assets with stable IDs, explicit placement metadata, source/derivation notes and review status. The shared renderer/asset pipeline should support question stem, individual option and explanation placements and local/downloaded assets. This is a scoped content policy and does not alter the existing RU-V bitmap archive. It also does not grant rights to redistribute the source book's question text or explanations. See `docs/audits/ASPECT_MASTER_QB_2026_FIGURE_RECREATION_POLICY_2026-11-29.md`.

## Library package delivery — implemented in source, Android QA pending (2026-11-29)

The package lifecycle is implemented around `src/services/packageManager.ts` and the existing transactional `installBookPackage` importer. `src/services/bookCatalogue.ts` stores metadata-only bundled/remote catalogue entries; startup applies the bundled catalogue after migrations and question-seed sync. `packageRuntime.ts` provides Expo SDK 57 byte-oriented archive I/O, document picker, private archive storage, hashing and download adapters. `packageJobs.ts` owns one module-level single-flight job so acquisition/preview/install state survives route navigation. The Library screen, book detail panel, install route and package-management route expose the lifecycle. Schema v17 adds `book_packages`, `package_events` and `catalogue_entries` without FKs into question or learner-owned tables.

The student path is local ZIP import for the current ASPECT Master QB catalogue entry; no download URL is configured. Updates are monotonic and downgrades are refused. Removing content keeps learner-referenced question rows and reading progress; archive retention is optional.

Host checks at this checkpoint: TypeScript, lint, content:check and diff check pass; focused package/catalogue/startup/migration tests 38/38 pass. No EAS build or Android device QA is claimed. See `docs/library/PACKAGE_MANAGEMENT.md`.

**Current native verification boundary (2026-11-29):** the SDK 57.0.7 pause/error semantics are handled by `src/services/downloadResume.ts` and covered by host regression tests. Android and iOS physical-device resume/background/process-recreation QA remains pending; see `docs/library/PACKAGE_MANAGEMENT.md` for platform-specific behavior and limitations.

**Data-verification caveat:** The ASPECT Master QB converter hard-coded all answer/content statuses to `unverified`, despite Muse's extraction README documenting triple-checking the answer badges. This is a conversion defect, not a verified Muse verdict. The source JSONL has per-question confidence/flags but no explicit verification field. See the new answer-status reconciliation audit; do not treat `practiceGate=open` as answer verification.

## Telegram report relay (additive, optional)

App → (HTTPS, only on user tap) → Neon Function `backend/telegram-reports` → Telegram Bot API `sendDocument`. Neon Postgres holds delivery metadata and idempotency only (key: installation id + report id + revision); report content is not stored. SQLite keeps report content and local delivery state (`telegram_report_deliveries`, `telegram_report_meta`, migration v18). Pure logic (`state.ts`, `client.ts`, `deliveryService.ts`, `telegramLabels.ts`) has no React Native imports and is tested with node:sqlite and a mocked relay. The core offline journeys never depend on it. Details: `docs/backend/TELEGRAM_REPORT_DELIVERY.md`.


## Online/Offline Store device runtime — S5 (2026-12-03)

S5 adds the device boundary around the pure Store contracts and installer. The single runtime in `src/services/store/runtime.ts` is attached after the local database is ready. It adapts Expo SDK 57 document-directory files, native SHA-256 (with JS fallback), global fetch, disk-space reporting and the existing archive installer. Public build-time configuration is parsed from `EXPO_PUBLIC_STORE_BASE_URL` and `EXPO_PUBLIC_STORE_PUBLIC_KEYS`; production requires HTTPS plus a trusted key, while an unset base URL leaves the Store unconfigured. Startup does not contact the catalogue host.

Offer jobs are managed by one module-level FIFO controller. It runs one operation at a time, while the device installer downloads up to four independent objects concurrently. Active network operations can be cancelled and resumed; staged objects are retained. The catalogue refresh operation is single-flight and age-throttled, but the UI must invoke it when the Store opens (S6).

Question figure lookup is static Metro registry first, then the SQLite-indexed content-addressed file URI under app-private document storage. Dynamic file dimensions are measured on demand. Failed/missing Store files are marked broken and show the existing visible placeholder. Current React Native Image support in this path is WebP/PNG/JPG; SVG files are not renderable. Startup rebuilds the figure index, then performs delayed local integrity/orphan cleanup while protecting resumable staged objects. No cloud service or production host is provisioned. See `docs/store/RUNTIME.md`, `docs/store/BACKEND.md`, ADR-065–067 and the S5 section in `docs/TASK_STATE.md`.
