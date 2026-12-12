## 2026-12-13 — Profile photo Save label and launch brand lockup (UI-003, BRAND-001)

- Profile photo: the crop editor's final action reads `Save`; the Profile header confirms a saved or removed photo.
- Launch splash: brand name shown beneath the mark in light and dark.
- New config plugin `plugins/withCropSaveLabel.js`; generator now needs the installed Fraunces font package. No new dependency, schema or version change.

---

## 2026-12-13 — Agri GST added to the development Store

- Added external varsity offer gst-agri / gst-agriculture: 7 annual QuestionPacks (2019–20 to 2025–26), 698 questions / 2,792 options.
- Published in signed Neon development catalogue v4. Brand registry v2 includes the official standalone ACAS mark.
- Content remains in bd-admission-content; no app bundle, SQLite seed, runtime code, dependency or app-version change.
- Physical-device Store refresh/install and offline Browse/Practice QA remain pending.

## 2026-12-07 — v0.2.3 Android preview installed and owner-checked

- EAS Android preview build `7a1a0ea2-9932-4321-8081-bd238d1dd148` finished successfully for app version 0.2.3 / Android versionCode 23. The owner installed the APK and performed a device smoke check.
- The owner confirmed the earlier Store navigation pause is resolved when no download is active (RUNTIME-003).
- Two new owner-observed issues remain open for the next update: the Profile photo crop flow has no visible Save action (UI-003), and an active Store download causes app-wide responsiveness drops / 1–2 second navigation stalls (RUNTIME-004). No fixes for these two issues are included in v0.2.3.
- Source verification: full suite 847 total / 846 passed / 0 failed / 1 skipped; typecheck, lint, content check and diff check passed. The one skip is the optional RU-V ASPECT staging dry-run because the external staging pack is absent.
- This is an internal preview APK, not a Google Play production release. See [ANDROID_RELEASE.md](ANDROID_RELEASE.md) and [RUNTIME_ISSUES.md](RUNTIME_ISSUES.md).

---

## 2026-12-07 — Profile UX remediation and v0.2.3 release metadata

- Name editor: Cancel, Android Back and leaving the tab now discard the draft; only Save / the keyboard Done key writes (the old save-on-leave behaviour contradicted the Cancel button). Android Back closes the editor first.
- The bottom tab bar is hidden while the keyboard is open (Profile name editor, Library and Store search) so it no longer rides on top of the keyboard.
- Profile photo: removing a photo asks for confirmation (native destructive alert, same pattern as Store remove); the sheet slides up like the issue-report sheet and its title is a header for screen readers; the avatar dims while a photo action runs; the camera-badge ring uses the Profile gradient's start colour.
- A failed target-category save now shows the standard save-failed alert instead of failing silently.
- A Bengali name uses the Hind Siliguri family even when the app language is English (Manrope/Fraunces have no Bengali glyphs).
- Version 0.2.3 / Android versionCode 23 (0.2.2 / 22 was already built and device-checked). Removed `autoIncrement` from the `production` EAS profile: with `appVersionSource: local` and a dynamic `app.config.js`, EAS CLI's local bump path requires a static app.json (verified in installed eas-cli 25.3.0 source); versionCode is bumped by hand in `app.config.js`.
- Tests: new `tests/profile-ux.test.ts` (7). Full `pnpm test`: **847 total / 846 passed / 0 failed / 1 skipped / 0 cancelled** (the optional RU-V ASPECT staging dry-run is skipped because the external staging pack is absent). `pnpm typecheck`, full `pnpm lint` and `git diff --check` pass on Node 22.23.1 / pnpm 11.10.0.

---

## 2026-12-06 — Profile identity and README showcase refresh

- Moved display-name editing into the Profile identity header and removed the separate Name card.
- Added optional gallery-selected profile photos with square processing, app-private persistent files and additive SQLite migration v22 (`user_profile.photo_path`). The photo reference is local-only and excluded from reports/exports/network flows.
- Replaced the old README showcase with five branded panels, including the current Home screen sourced from `showcase-09.jpg`; refreshed the README banner and reconciled visual/branding documentation.
- Added focused migration, photo lifecycle, failure recovery, privacy-boundary and permission-configuration tests. Verification: focused 45/45; full suite 840 total / 839 passed / 0 failed / 1 skipped; typecheck, lint, frozen install, content check, question-assets check and diff check passed. Pack validation passed with 0 errors (709 warnings). See `docs/CURRENT_STATE.md` and `docs/HANDOFF.md` for details.

---

## 2026-12-06 — RUNTIME-003 Store navigation stutter: host-verified correction (device check pending)

- Likely cause (inferred from source and host call counting, not device-measured): the Store's `StorageCard` disk measurement (twice on first focus) and the delayed startup orphan sweep walked `store/objects` in one uninterrupted loop of synchronous native file calls, holding the JS thread.
- Fix: `scan()` is async and yields every 32 steps; `sweepOrphans` re-reads protected sets after the walk, yields while removing and aborts if a Store job starts; `storeDiskUsage()` is single-flight per data revision. Store job controller, Store screen and navigation are unchanged.
- Host measurement (2,000 objects, fake FS): longest run without yielding 4,258 → 62 calls (usage scan), 8,258 → 95 (sweep). Wall time on host rose; device effect unmeasured.
- Rejected: offer-model rebuild on progress (0.02–0.15 ms per rebuild at up to 500 offers).
- New `tests/store-scan-yield.test.ts` (6 tests).
- Verification (Node 22.23.1 / pnpm 11.10.0, host only): typecheck PASS; lint PASS; full suite 820 total / 819 passed / 0 failed / 1 skipped (the RU-V ASPECT staging dry-run); content:check PASS (183 packs, bundle=none); `git diff --check` PASS. No Android device, release APK, profiler or logcat was available: no physical-device verification.

---

## 2026-12-06 — Android preview v0.2.2 built, installed and owner-checked

- Package / brand / Expo version 0.2.2 and Android versionCode 22; app ID, Expo slug, EAS project and signing identity unchanged.
- EAS Android preview / INTERNAL build a05faa81-1bce-4bcb-acc2-67d6c7b6ad63 was accepted and subsequently confirmed built by the owner. [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/a05faa81-1bce-4bcb-acc2-67d6c7b6ad63).
- Owner confirms APK installed and previously raised issues passed device QA. This is owner-reported manual smoke QA; exact device details and per-case matrix were not supplied. Direct APK artifact URL was not captured.
- Preflight passed (frozen install, Expo config, 183-pack content check, TypeScript, ESLint and diff check). Full suite on implementation commit: 814 total / 813 passed / 0 failed / 1 expected skip; not rerun for the version-only release bump.
- Internal preview only; no production AAB / Play release or push. Version commit: 7bd644b.

---

## 2026-12-06 — UI/UX audit remediation (committed locally; unreleased)

- Home card pairs: added fill-aware card layout so paired cards share the row height while their text retains intrinsic height.
- Store: added a visible localized Refresh action and busy state; fixed transparent-logo fallback bleed with an explicit logo lifecycle.
- Profile: reordered Study, Question feedback and Tools & preferences; App settings is now its own final group.
- Store progress: made the overall-install, current-stage and download-only measures explicit. Download byte progress now aggregates completed and in-flight objects and accounts for bytes already staged by a resumed ranged download.
- Branding: added a white-led open-book + spark identity family, light/dark in-app marks, launcher/adaptive/monochrome assets, dual splash artwork and a deterministic Pillow-based generator.
- Regression coverage: logo lifecycle, progress presentation, concurrent/resumed transfer progress, UI wiring, Profile ordering and pixel-level branding checks.
- Verification (Node 22.23.1 / pnpm 11.10.0): TypeScript PASS; ESLint PASS; full suite **814 / 813 passed / 0 failed / 1 skipped**; `git diff --check` PASS. The one skip is the optional RU-V ASPECT staging dry-run (staging pack absent).
- Local Android export failed because this `aarch64` host attempted to execute the installed x86-64 Hermes compiler (SIGILL/132); this is an environment/toolchain mismatch, not an app-code failure. EAS cloud build and device QA are pending.
- Implementation commit: `86f35ac` (local only, not pushed). The work remains unreleased pending EAS build and device verification.

---

## 2026-12-06 — UI/UX screenshot audit (documentation only)

- Added `docs/audits/UI_UX_VISUAL_ISSUE_AUDIT_2026-12-06.md` after reviewing eight owner-supplied screenshots and cross-checking the affected Home, Store, Profile, progress and branding source.
- Confirmed Home card-height inconsistency, icon-only visible Store refresh, current Profile order and the transparent offer-logo/fallback layering risk.
- Clarified that the Store percent represents weighted overall install progress, while the MB counter represents download-only progress; arithmetic miscount was not demonstrated.
- Recorded the in-app logo's fixed cross-theme asset use and the owner's premium/white-led direction as a design option.
- Audit-only: no source code, test, content, asset, dependency, app version or build metadata changes. No tests/build/device QA run.

---

## 2026-12-06 — Android preview v0.2.1 submitted to EAS

- Updated package/brand/Expo version to `0.2.1` and Android `versionCode` to `21`; kept package ID, Expo slug, EAS project and existing signing identity unchanged.
- EAS accepted Android `preview` / `INTERNAL` APK build `7e3ebbee-1ef9-45ad-88d8-aa8a4eec0a36`; `build:view` verified `IN_PROGRESS` with version `0.2.1` / build `21`. [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/7e3ebbee-1ef9-45ad-88d8-aa8a4eec0a36).
- 31.5 MB archive uploaded in 1m 25s using the canonical pseudo-TTY submission command. Existing EAS-managed Keystore reused. APK artifact is pending; this entry does not claim cloud build completion or device QA.
- Preflight passed on Node 22.23.1 / pnpm 11.10.0: config/version assertion, Expo config, content check (183 packs), typecheck, lint, frozen install and diff check. Full suite not rerun for the release metadata-only change.

---

## 2026-12-06 — Runtime performance, pool index and incremental Store asset refresh

- Added content-epoch invalidation and bounded in-memory memoization for catalogue aggregates. User-owned writes do not evict the catalogue cache; content writes and content transactions do.
- Added a one-pass in-memory pool index that shares the eligibility and provisional-candidate SQL definitions with the fallback path. Book/retry and narrow paper scopes preserve SQL behaviour.
- Reduced Home first-paint work to lightweight catalogue size + active exam + profile; eligibility loads after interactions. Added an idle-aware, debounced catalogue warm-up after startup and Store changes.
- Avoided redundant useQuery state updates when refreshed JSON-like data is unchanged.
- Replaced Store's all-offer after-change file scan with a scoped completeness check and incremental resolver index refresh. Catalogue-only sync skips file work; shared figures are checked once.
- Fixed a reproduced stale-URI case: missing figure files are now reported independently from offer status transitions, so another missing file in an already-incomplete offer forces a fresh resolver rebuild.
- Added sequential journey and Store after-change benchmarks, SQL-equivalence/performance tests, and Store integrity regression tests. The Store benchmark compares twin DBs against the original baseline commit and measures file-operation counts.
- Verification (Node 22.23.1 / pnpm 11.10.0): full suite **787 / 786 passed / 0 failed / 1 skipped**; typecheck, lint, content build/check, asset integrity, Expo config, Android no-bytecode export and diff check passed. One RU-V ASPECT staging dry-run is skipped because its external staging pack is absent.
- Host-only results: sequential cold journey 1,660.6 → 293.3 ms; warmed 52.1 ms; revisit 14.6 ms. No Android timing is claimed. Full details: docs/audits/RUNTIME_PERFORMANCE_AUDIT_2026-12-06.md.
- Deferred findings: Exam Setup has a per-paper rule lookup for multi-paper scopes; production setTimeout(0) yield mode increases some host benchmark wall times; scoped Store operations do not scan unrelated offers on every operation. No broad refactor or question-content change was made.

---

## 2026-12-06 — Premium UI/UX upgrade: four-tab navigation and shared UI kit

- Bottom navigation is now Home → Library → Store → Profile via a custom animated `AppTabBar` (brand pill, haptic tick, safe-area aware). Library moved into the tab group (`app/library/index.tsx` → `app/(tabs)/library.tsx`); `/library` and all Library sub-routes are unchanged. Varsity/Medical stay routable but hidden.
- Redesigned Profile (gradient hero, goal picker, stats, grouped rows), upgraded Home (category cards, destination tiles) and Store (offline-shelf stats, category filters, shared search/header, sectioned `OfferCard`s).
- New shared components: `Tappable`, `IconTile`, `SectionHeader`, `ListRow`/`RowGroup`, `TabHeader`, `HeaderAction`, `FilterPill`, `SearchField`. New en/bn strings for all added copy.
- Lint fix: Reanimated shared values now use `.get()`/`.set()` instead of `.value =` (React Compiler `react-hooks/immutability`); spring and reduced-motion behaviour unchanged. `IconTile` hidden from assistive tech (decorative).
- Verification (Node 22.23.1 / pnpm 11.10.0): `pnpm typecheck` exit 0; `pnpm lint` exit 0 (no errors or warnings; the 4 `react-hooks/immutability` errors in AppTabBar/Tappable are resolved); full `pnpm test` **751 total / 750 passed / 0 failed / 1 skipped / 0 cancelled, exit 0**; `git diff --check` clean. Not performed: Android build, physical-device or emulator visual QA (no ADB on this host).
- `scripts/bench-store-afterchange.ts` remains untracked and is not part of this change.

---

## 2026-12-05 — Content-managed branding and Neon migration

- Moved university/publisher identity artwork out of the app bundle and into the content repository's signed Store brand registry. App offline seed now holds metadata only; monogram/category fallback handles absent logos.
- Added signed-catalogue registry/object integration, app-private logo persistence, SVG safety recheck and registry-driven Store offer marks.
- Applied Neon migration 004 on development only; registered brand registry v1 (5 institutions, 1 publisher, 6 logos) and linked both publisher offers.
- Published signed catalogue v2 to the development Store (9 offers, 869 content objects, 7 manifests and 1 catalogue; 877 bucket files). bdc inspect and deep bdc reconcile passed with zero discrepancies. Production untouched.
- App host checks: typecheck/lint pass; 748 tests / 747 pass / 1 skip / 0 fail; Android no-bytecode Metro export pass. Content: 23/23 tests, 9 offers / 869 objects validation.
- Added ADR-075/076 and `docs/store/BRANDING.md`. Issue 4 performance work remains deferred.

---

## 2026-12-04 — v0.2.0 EAS Preview accepted; Telegram relay live

- Bumped package / brand / Expo version to `0.2.0` and Android `versionCode` to `20`; preserved `com.admissionbd.app`, Expo slug, EAS project and existing Android signing identity.
- Configured EAS Preview `EXPO_PUBLIC_TELEGRAM_REPORT_URL` to the deployed production Neon Function. The Preview environment now contains the development Store URL/public key and Telegram relay URL; production Expo settings remain untouched.
- Deployed Neon `tgreports` Function deployment #2 (Node.js 24) with the BotFather token stored as a Neon secret. Health check returned HTTP 200 and `configured: true`. Read-only Telegram preflight passed for `@BDAdmissionReportBot` in `@BDAdmissionCommunity`.
- EAS accepted Android Preview / INTERNAL APK build `3a3d3c48-bf6a-49f7-ab75-8d53092e6ca4`; `build:view` verified `IN_QUEUE`, app `0.2.0`, build version `20`, package `com.admissionbd.app`. This is a queued build, not a completed APK or Play submission.
- No test suite rerun per owner request; prior baseline remains 739 / 738 passed / 0 failed / 1 skipped, and 99/99 focused remediation tests. `git diff --check` passed before submission. No public Telegram test document, real user report or physical-device QA performed.
- The initial EAS invocation did not use the documented pseudo-TTY `script` wrapper or `--no-wait`; upload nevertheless completed in 1m 24s and the returned build ID was verified. No duplicate retry. Use `docs/ANDROID_BUILD_GUIDE.md`'s canonical command next time.

---

## 2026-12-04 — Earlier Neon production relay DB + EAS Preview Store connection checkpoint (superseded by the release entry above)

- Connected the existing Neon bd-admission project. Applied and verified 001_telegram_report_relay.sql on production branch br-delicate-wind-bi4stdkv; schema_migrations, telegram_report_items, telegram_report_requests and required indexes are present.
- Verified the signed development Store catalogue over HTTPS (HTTP 200) and verified the local signed tree (9 offers / 862 objects / signature OK).
- Configured and remotely verified EAS Preview EXPO_PUBLIC_STORE_BASE_URL and EXPO_PUBLIC_STORE_PUBLIC_KEYS (plaintext public client configuration). Production EAS environment remains unset because its Store bucket is empty.
- Created the local git-ignored backend/telegram-reports/.env.production template (mode 0600) with destination @BDAdmissionCommunity; BotFather token remains blank and must be added locally by the owner. No token is in Git, Expo or the app.
- Prepared the Neon Node.js 24 Function ZIP (index.mjs, 32,808 bytes, SHA-256 aa921d231b6f6e8ce1b90f4856359510c708f6d23c3b1e318b0a8589a30d5356). Function deployment, real-send test, Telegram EAS URL, Preview APK build and physical-device QA remain pending the bot token and channel permission check.
- No source-code, content, app-version or Android versionCode changes; no EAS build, Telegram send, relay deployment, push or device QA in this checkpoint.

---

## 2026-12-04 — Deep-audit remediation (local, unpushed)

- CI checks out and pins `bd-admission-content`; EAS preview profile sets `environment: preview`.
- Store books/library packs/archives import a new book hidden and promote it in the offer-finalising commit; manifest identity and **exact** question count are enforced; staging preserves an existing `bundled`/`installed` state. Book removal purge is atomic with the offer's removed state.
- Exam countdown isolated in `ExamClock`/`ExamTimeWarning` (ref refreshed in an effect, lint clean); bounded deadline-finalisation retry; Reader bookmark failure notice; tab-bar inset and Flag/Clear layout; relay admission serialised with an advisory lock.
- Verification: full suite 739 / 738 pass / 0 fail / 1 skip; focused Store/Library/archive/UI/CI remediation regression group 99/99; typecheck, lint, packs (182 / 15,295 / 0 errors), content, assets, relay (63/63, typecheck, bundle), Expo config and `git diff --check` pass. Bytecode-enabled `pnpm export:android` failed at the local Hermes compiler; no-bytecode Android JS export passed (2,108 modules, 82 assets, 4.5 MiB JS bundle, 14 MiB output; not an APK/AAB). No device QA, EAS build, relay deployment or push.

---

## 2026-12-04 — Full project deep audit completed (read-only)

- Added `docs/audits/FULL_PROJECT_DEEP_AUDIT_2026-12-04.md`, covering code defects, CI/build configuration, Store/package transaction boundaries, timers/performance, Telegram relay deployment readiness, UI gaps and product/platform boundaries.
- Cross-checked earlier app-wide and UI/UX audits against current source. Browse same-subject selection and Contents TOC interactions are implemented; Standard Exam Flag/Clear layout and several device-level UX checks remain open.
- Updated CURRENT_STATE, TASK_STATE, HANDOFF, RUNTIME_ISSUES, ANDROID_RELEASE, ARCHITECTURE and BOOK_PACKAGE_FORMAT with the audit outcome, current Store figure-delivery boundary and remediation priorities; appended a migration addendum to the 2026-12-01 package-asset audit. RUNTIME-002 remains owner-deferred.
- Read-only audit: no app code, dependencies, content data or tests changed; no test suite rerun, EAS build, relay deployment, device QA or push.

---

## 2026-12-04 — Content-repository migration complete

- `bd-admission-content` is the canonical source of question packs, books, figures, overlays and Store collections; the app no longer carries production content (933 tracked `data/` files removed). Authoring tools moved to the content repo (`tools/authoring/`); `data/dev-fixtures/README.md` became `tests/fixtures/README.md`.
- Content root resolution (`--content-root` → `CONTENT_ROOT` → sibling checkout) added to build, validation, audit and authoring scripts; tests use temporary fixtures.
- Format-2 book delivery with streaming install and ZIP32/ZIP64 safeguards; ASPECT Master QB delivered as book parts + Store overlay rows + 668 dynamic figures; static question-figure registry removed.
- Neon development Store v1 published and reconciled (9 offers, 862 objects, 870 files, signature OK). Reproducible signed build verified (two builds byte-identical). Removed the unneeded Neon secrets symlink from the app workspace.
- Verification: typecheck/lint 0; focused tests 325/325; pack/content/asset checks pass. Not run: full long suite, APK/AAB, EAS, device QA, push (owner tasks).

---

## 2026-12-04 — Format-2 Store publishing checkpoint (historical; superseded by the migration-complete entry above)

- Removed static ASPECT question figure `require()` registry/generated overlay modules from the app runtime; Store-installed overlay placements and assets resolve dynamically.
- Added app-side publisher support for Format-2 book parts, overlay documents and separate figure objects; configured a separate `aspect-master-qb-2026` offer while preserving the independent RU-V offer.
- Unified Store payload question counts for validator, catalogue offer and installed row; added regression tests.
- Deterministic local unsigned build and independent verifier pass: 9 offers / 862 objects; ASPECT Master QB 14,564 questions / 668 figures (662 placed / 6 held).
- Full host suite: 705 tests / 704 passed / 0 failed / 1 skipped. Typecheck, lint, pack validation, seed check and asset validation pass.
- No dev upload/registration, no physical-device QA, no data cleanup, no APK/AAB and no push. See `docs/TASK_STATE.md` for blockers.

---

## 2026-12-03 — Online/Offline Store S7 final integration verified

S0–S7 are implemented and locally committed. The app remains offline-first; a signed static catalogue is optional and no production endpoint or hosting service is configured.

- Full suite: 683 / 682 passed / 0 failed / 1 skipped (optional RU-V staging pack absent). Typecheck and lint pass (0 errors / 0 warnings).
- Pack validation: 182 packs / 15,295 questions / 0 errors / 709 warnings. Content check: 183 validated / 0 bundled / 0 bundled questions / 0.50 MiB seed. Asset check: 737 files / 730 references / 729 unique / 6 held; 668 overlay records verified.
- Publisher rehearsal: 8 offers / 6 manifests / 160 objects; signed verification, deterministic rebuild and wrong-key rejection pass. Independent Node crypto verification covers all 160 references/files including JU legacyRemap, with no orphans or hash failures.
- Android Expo no-bytecode export succeeds: 750 assets, 4.9 MiB JS bundle, ≈27 MiB output under /tmp/expo-export. This is not a native APK/AAB build.
- ADR-069 adds a bounded, rotating SHA-256 audit for installed figures and same-size corruption repair. Physical-device QA, production signing key/host and live catalogue remain outstanding.

See docs/TASK_STATE.md, docs/HANDOFF.md, docs/store/RUNTIME.md and docs/store/BACKEND.md.

---

## 2026-12-03 — Online/Offline Store S6 UI and navigation completed (host verification)

- Tabs changed to Home · Store · Profile; Varsity/Medical are hidden routes (`href: null`) with Home shortcuts and deep links preserved.
- Added Store browse (`app/(tabs)/store.tsx`) and offer detail (`app/store/[offerId].tsx`) with offer cards, progress, per-state actions, search/category filters, measured storage and safe cleanup, and unconfigured/offline/rejected/unsigned catalogue notices.
- Store open triggers a throttled catalogue refresh; startup still never fetches. Jobs are module-level, so navigation does not stop them.
- Added Store entry points in Home (shortcut + empty-state action) and Library; added 5 navigation/route-audit tests (`tests/store-navigation.test.ts`); fixed the StorageCard lint warning.

**Verification (Node 22.23.1):** offer model 14/14, i18n 5/5, navigation 5/5, Home hero structure 5/5 (29/29 combined); typecheck, lint (0 warnings), diff check pass. **Not performed:** full suite, Android export, device QA.

## 2026-12-03 — Online/Offline Store S5 device runtime completed (host verification)

S5 connects the S0–S4 Store contracts and installer to Expo SDK 57 device APIs without changing the app's offline-first startup path.

- Added public build-time Store configuration with HTTPS/trusted-key enforcement in production, development-only HTTP/unsigned mode, and an explicit unconfigured state.
- Added app-private document-directory object storage, temp-write/size-check/final-move handling, SHA-256 device hashing, and bounded retrying HTTP GET.
- Added a shared FIFO job controller with cross-screen subscriptions, progress/outcomes, cancellation/resume, single-flight/throttled catalogue refresh and four-way object download concurrency in the device runtime.
- Wired the runtime after database readiness. Startup builds the dynamic figure index and performs delayed local integrity/orphan housekeeping; it does not fetch the catalogue.
- Integrated static-first / Store-file-second figure resolution into QuestionFigures, including dynamic size measurement, revision updates and a visible placeholder for unreadable/missing files.
- Added 12 runtime tests and shared publisher test helpers. Focused compatibility regression tests remain green.

**Verification (Node 22.23.1):** runtime tests 12/12; compatibility tests 74/74; pnpm typecheck pass; pnpm lint pass; final tracked and staged diff checks pass before commit.

**Not performed:** full repository suite, Expo Android export/native build, physical Android/iOS QA, real hosting/catalogue upload, production signing-key setup or deployment. The fetch implementation buffers each object and progress updates at object completion rather than streaming byte-level progress. Store-open catalogue refresh and all Store UI remain S6.

See docs/store/RUNTIME.md, docs/store/BACKEND.md, ADR-065–067, docs/TASK_STATE.md and docs/HANDOFF.md.

---

## 2026-12-03 — Store S3: installer lifecycle

- Reworked the draft `src/services/store/installer.ts` into the full lifecycle: catalogue sync (offline cache, rollback/bad-signature refusal), manifest verification, hash-verified staging with resume, install / update / reinstall / remove, `recoverInterrupted`, `checkAssets`, `storageUsage`, per-offer busy lock, status view (`offerStatusView`, `hasUpdate`).
- Review fixes over the draft: archive/library/pack objects are hash-verified on every read (corrupt cache is discarded and re-downloaded once); finished packs are detected from the importer's own `question_batches.pack_signature`, so resume/update/adoption never re-download or re-import them; dropped batches and removals never hide papers another offer still owns; interrupted *updates* are recovered too; refused requests leave no install row; downgrade is refused; Library pack question count is verified before finalisation; consumed pack objects are released after finalisation (only figures stay on disk); orphan staged files are tracked in `store_meta` (`stage:<offer>`).
- Added `store.deleteMeta`. Tests: tests/store-installer.test.ts (27, includes failure/resume/cancel/corruption/low-space/shared-paper/library-book/archive cases).
- Verification: installer + store-contracts + importer + book-package tests 52/52; `tsc --noEmit` exit 0.

---

## 2026-12-03 — Store S2: publisher pipeline

- Added `pnpm store:keygen|build|verify|serve` (scripts/store/*), `data/store/collections.json` and `docs/store/PUBLISHING.md`: signed, deterministic, content-addressed Store tree with independent verification and a local reference server.
- Manifests support a `libraryPack` payload for publisher books (RU-V ASPECT); validators and fingerprint updated. Scope excludes retired `ru-` packs (136 packs / 11,046 q + 1,828 book q).
- Tests: tests/store-publisher.test.ts (4). No app runtime behaviour changed yet.

---

## 2026-12-03 — University learner-visible formatting remediation baseline

- Added display-only notation normalization for nested/grouped scripts, vector/accent notation, supported math commands, roots/fractions in script groups, and clear scientific/chemical notation.
- Added the FigureDescriptions fallback for source figure descriptions without a real bundled file; it is used in question stem, option and explanation rendering and does not invent missing artwork.
- Added the learner-view formatting scanner and regression tests for plain notation, figure splitting, classification and advanced math.
- Scanner covers 183 packs / 17,123 questions: zero confirmed visible formatting defects; evidence-review candidates are logged separately (chemical-formula spacing, Bangla caret/OCR and six truncated math fragments).
- Verification: 570 total tests / 569 passed / 0 failed / 1 skipped; focused remediation tests 42/42; typecheck/lint pass; pack/assets validation and content build/check pass.
- No source question-pack or RU-V Library content, answer key, status, provenance or practice gate was modified. Android device QA remains pending.
- Implementation commit: 1cad5d2. Documentation closeout committed separately. No push.
- Evidence: docs/audits/QUESTION_FORMATTING_REMEDIATION_BASELINE_2026-12-03.md.

---

## 2026-12-03 — Read-only question formatting scan (corrections not yet applied)

- Audited all app university packs, the RU-V Library pack, the 58-report intake and the current display-rendering code. Recorded results in `docs/audits/QUESTION_FORMATTING_SCAN_2026-12-03.md`.
- Confirmed outstanding issues include 15 lowercase image markers in four CU questions with no option assets, broken isotope script display, unsupported vector/overline/bullet/binomial notation, spaced scientific exponents and split chemical formulas, plus Bangla caret OCR signals.
- Static heuristic counts: 68 questions with selected unsupported math macros, 55 scientific-exponent candidates and 109 chemical-formula candidates; these are review signals, not all confirmed content defects.
- Read-only only. No question data, answer keys, renderer code or seed changed. The earlier pipeline stage did not complete the requested question-by-question formatting repair pass.

---

## 2026-12-03 — University renderer, figure pipeline and source-evidence verification

- Confirmed the shared image/math renderer fixes from baseline a717e93.
- Added an independently verified figure manifest/edit-ledger pipeline, deterministic figure tooling and Python unit tests; q024/q052 remain held.
- Added source-evidence ledger and read-only triage/cross-check tooling; no question-pack content or answer metadata was altered.
- Full suite: 555 total / 554 passed / 0 failed / 1 expected skip. Typecheck, lint, pack validation, asset index/check and diff hygiene passed.
- Content build/check: 183 packs / 17,123 questions / 42.14 MiB seed; up-to-date check passed.
- Android build/device QA not performed. Detailed evidence: docs/audits/UNIVERSITY_SOURCE_EVIDENCE_LEDGER_2026-12-03.md.

- The 2026-12-03 issue intake contains 58 unique reports: RU Varsity 54, JU 1, DU 1, ASPECT Master QB Library 1, RU-V Library 1. The university source scan covers 182 packs / 15,295 questions / 154 candidate findings (130 at review severity or higher); these are review candidates, not confirmed defects.
- Shared renderer hardening is implemented and committed in the existing baseline a717e93: measured image fit/shrink constraints for stem, option and explanation figures; display-only capture-marker removal; display-only LaTeX/math symbol fixes. These improve rendering but do not correct all source question formatting/content.
- The committed university figure pipeline (commit `3b2a3fa`) includes manifest validation, deterministic SVG/master-to-WebP build, guarded edit ledgers, collision checks, and read-only quality triage. RU Physics q024 and RU Chemistry q052 redraws remain held with technical + subject review pending; their pending ledger is dry-run only and neither WebP is referenced by a question pack.
- Source evidence: no original RU/JU/CU/HSTU paper PDFs/page images were found locally. ASPECT Master QB is a secondary transcription only. Cross-check of 125 candidates: 11 duplicate-option candidates corroborated as identical in ASPECT; 8 differed under same-university/subject matching (low-confidence candidates); 99 had no qualifying match. No source pack question, option, answer key, explanation, ID, provenance, verification status or practice gate was changed. See docs/audits/UNIVERSITY_SOURCE_EVIDENCE_LEDGER_2026-12-03.md.
- Pipeline tests: 52 JS tests passed; Python figure-manifest tests: 8 passed. Figure build output is byte-deterministic; manifest sync is byte-idempotent; pending q024/q052 ledger dry-run passes its two identity-guarded edits without writing.
- Full verification on Node 22.23.1 / pnpm 11.10.0: pnpm test = 555 total / 554 passed / 0 failed / 1 skipped (expected: optional RU-V staging pack not present); typecheck, lint, packs:validate, question-assets:index, question-assets:check, and git diff --check pass. Pack validator: 182 packs / 15,295 questions / 0 errors / 709 warnings. Asset check: 737 assets / 730 refs (729 unique) / 6 held; 668 ASPECT records checksum-verified; 2 university figure manifest records, 0 placed, both held.
- pnpm content:build and pnpm content:check pass: 183 packs / 17,123 questions / 42.14 MiB local SQLite seed; check reports up to date. Non-fatal Node warnings: experimental SQLite API and module-type reparse for src/services/libraryPackValidator.ts.
- Not performed: Android export/build or physical-device visual QA. No remote push/deploy. The current remediation work is committed locally in `3b2a3fa`; review later formatting fixes separately before any additional commit.

---

## 2026-12-03 — University question-quality and shared-figure audit (documentation only)

- Inspected the new issue intake ZIP and two renderer screenshots. Recorded 58 unique report IDs (54 RU Varsity, 1 JU, 1 DU, 1 ASPECT Library and 1 RU-V Library) and the RU subject split.
- Refreshed `docs/QUESTION_QUALITY_AUDIT.md` from current source: 182 packs / 15,295 questions / 154 candidate findings. Added the separate RU-V Library read-only scan (1,828 questions / 27 candidates) to the audit evidence.
- Documented the shared `QuestionFigures` sizing gap, independent source-canvas defect, original-asset authoring rules, university-by-university remediation sequence and future offline/online asset delivery contract.
- Preserved the existing 668 ASPECT generated assets and mappings; all 668 hashes were checked. Asset check PASS (735 files / 730 refs / 729 unique), pack validation PASS (182 packs / 15,295 / 0 errors / 709 warnings). `content:check` exposed the pre-existing ignored local seed mismatch (schema v17 vs source v18); rebuild is deferred until the next content/build task.
- No question content, asset file, runtime code, schema, package, dependency, seed, app version or release artifact was changed. No full test suite, APK/device QA or backend provisioning was performed.
- Full record: `docs/audits/UNIVERSITY_QUESTION_QUALITY_AND_ASSET_RENDERING_AUDIT_2026-12-03.md`.

---

## 2026-12-03 — Automatic answer-key presentation (local implementation; device QA pending)

- Added a shared, localised answer summary before the explanation on revealed answers (Browse, Bookmarks, Flash feedback, Exam result review, Library Browse/Reader, issue-report snapshots), derived at display time from canonical correct-option data (ADR-053). Verified single/multiple keys and explicit no-correct-option dispositions are distinct; unknown/missing keys without a mapping remain silent. Unverified mapped source keys can receive an amber cue where allowed. **Deferred limitation RUNTIME-002:** some mapped Master QB keys with answer-critical exceptions (including 23 conflicting-key records) can also appear amber because their persisted exception metadata is not yet passed to the renderer. Shown even when no explanation exists; see `docs/RUNTIME_ISSUES.md`.
- New pure module `src/services/answerSummary.ts`; `QuestionCard` renders it. Removed the duplicate multi-select correct-key row, the old above-options source-key line and Flash's separate answer line; strings `question.answerSingle/Plural/NoneCorrect` added, `flash.correctAnswer`/`question.correctSet` removed, source-answer Bangla reworded.
- Tests: `tests/answer-summary.test.ts` (12). Focused group 96/96; `pnpm typecheck` and `pnpm lint` clean (Node 22.23.1). Full suite, content/pack checks and Android export were not run; device QA outstanding.
- No data, schema, package, dependency, version or scoring change.

---

## 2026-12-03 — Fix Browse re-select loading bug and redesign Contents UX (BRW-01, TOC-01)

- **BRW-01 fixed:** re-selecting the active subject chip (including All) is now a no-op before Browse enters `loading`. The shared book/unit and paper Browse route therefore cannot become stuck because a same-value `setSubject` fails to retrigger the first-page effect. Request gating, search debounce, pagination and bookmarks remain unchanged.
- **TOC-01 fixed:** rows with nested content now expand/collapse when their row body is tapped; a distinct, labelled **Open** control navigates to the reader. Leaf rows open on tap. The shared, data-driven Contents UI adds a disclosure affordance, direct-child count, expanded-state tint, current-row accent, legend, accessible labels/hints/states, and Bangla/English strings. Hierarchy handling is generic and contains no ASPECT/book/publisher-specific logic.
- Added pure helpers in `src/services/filterSelection.ts` and `src/features/library/toc.ts`; added regression coverage in `tests/browse-filter-reselect.test.ts` (4 tests) and `tests/library-contents-ux.test.ts` (9 tests).
- Verification on Node 22.23.1 / pnpm 11.10.0: full test suite **487 total / 486 passed / 0 failed / 1 skipped**, exit 0; the one expected skip is `RU-V ASPECT pack: validates and dry-runs into an isolated database` because the external staging pack is not present. Focused related suite **31/31 passed**; `pnpm typecheck` passed; project lint `pnpm lint` passed.
- Android build and physical-device/visual verification were not performed. Device review of Browse re-selection and Contents interactions in Bangla/English and light/dark themes remains outstanding.
- No database schema, question data, package format, dependency, app version, backend configuration or release artifact changed.

---

## 2026-12-03 — Publication Browse and Contents UX audit (audit only)

- Audited the reported same-subject loading behavior and Publication Contents expansion/navigation affordance against source code and four supplied Android screenshots. Both findings are confirmed and shared across compatible Library imports; Browse is also shared with paper question scopes.
- Added `docs/audits/ASPECT_PUBLICATION_BROWSE_AND_CONTENTS_UX_AUDIT_2026-12-03.md` with source trace, screenshot mapping, future-online context, test coverage and audit limitations. Focused relevant tests: 18/18 pass under Node 22.23.1.
- No application source, content, schema, assets, dependencies, version, APK, or backend configuration changed. No implementation recommendation/prompt, build, deployment or push.

---

## 2026-12-03 — Direct Telegram question reporting (local implementation; not deployed)

- Added "Send to community" for saved question reports: report detail and list screens (single and bulk), per-report delivery status, one-time privacy consent, offline/failed/uncertain/edited handling in Bangla and English. The manual JSON Share is unchanged and its `exportedAt` stays independent of Telegram state.
- SQLite migration v18 adds `telegram_report_deliveries` and `telegram_report_meta`; `question_issue_reports` is untouched.
- Relay source lives in `backend/telegram-reports/` (Neon Function + Postgres + Bot API `sendDocument`), excluded from root TypeScript/ESLint. Added `tests/telegram-labels.test.ts` and `tests/telegram-delivery.test.ts`.
- **Final root test run (2026-12-03, Node 22.23.1): 474 total / 473 passed / 0 failed / 1 skipped / 0 cancelled; `pnpm test` exit 0.** The one skip is the RU-V ASPECT staging dry-run because the external staging pack is absent. Full log: `/tmp/test-rerun-20261203.log`.
- Previous `EXIT 143` was due to an explicit `pkill -f "node --test"` during the earlier run; no assertion failure caused it. The subsequent fresh full suite completed successfully.
- Neon is not provisioned, no bot credentials exist and nothing was delivered to the real community. See `docs/backend/TELEGRAM_REPORT_DELIVERY.md`.

---

## 2026-12-01 — v0.1.15 owner device QA and Library asset-boundary documentation

- Owner confirmed the v0.1.15 Android preview APK was built and installed; all app checks performed are reported working. Recorded an overall owner-reported manual smoke PASS in QA, release, current-state and handoff documents.
- Kept the initial EAS `IN_PROGRESS` observation separate from the later owner-reported completion/install result; no later `build:view` response or APK artifact URL was captured. No exhaustive per-screen, per-image, accessibility or dedicated airplane-mode coverage is claimed.
- Added `docs/audits/LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md` recording the generic Format 2 import route, archive path allowlist, ASPECT static asset bundle/overlay boundary, existing remote catalogue/download behavior and unverified future online-asset compatibility.
- Updated Library package format/management/platform notes and ASPECT visual integration QA state. This is documentation-only; no app code, question data, package, asset, dependency or architecture decision changed.

---

## 2026-12-01 — v0.1.15 Android preview accepted by EAS
- Submitted Android `preview` / `INTERNAL` APK with Node 22.23.1 and pinned EAS CLI 27.11.0 after the Free-plan quota reset.
- EAS compressed and uploaded the full 49.1 MB archive (`Uploaded to EAS 1m 56s`) and accepted build `367d7ea0-2553-4edf-b4c5-1c8275484294`.
- Fresh `build:view` verified `IN_PROGRESS`: Android / `preview` / `INTERNAL` / `com.admissionbd.app` / app `0.1.15` / build `15`. Monitoring stopped at acceptance as instructed. No APK artifact URL or completion is claimed; device QA remains pending.
- Existing EAS-managed Android keystore was reused. No paid plan/billing or credential change.

---

## 2026-12-01 — Earlier v0.1.15 EAS retry blocked by Free-plan Android quota
- Re-ran the canonical EAS Android `preview` submission with Node 22.23.1 and pinned EAS CLI 27.11.0. EAS compressed and uploaded the full 49.1 MB archive, then rejected build-job creation because the monthly Free-plan Android build allowance was still exhausted.
- At 00:22:36 Asia/Dhaka, EAS reported the quota reset was in 5 hours on Tue 2026-12-01. Post-attempt `build:list` showed no v0.1.15 build; no build ID, queued job or APK exists. Do not treat upload completion as acceptance.
- No paid plan/billing or keystore change was made and no further retry was attempted. Retry only after the server-reported reset has passed.

---

## 2026-11-30 — v0.1.15 Android preview source version and EAS quota outcome

- Bumped package/brand/Expo app version from `0.1.14` to `0.1.15` and Android `versionCode` from `14` to `15`.
- Committed source as `4d02468` (ASPECT visual integration) and `8079a3f` (version metadata).
- EAS preview archive upload completed (49.1 MB), but the Free-plan monthly Android build allowance was exhausted before a build job was accepted. `build:list` confirmed no v0.1.15 build record. EAS reported allowance reset on 2026-12-01; no paid plan change was made.
- Retry the pinned EAS CLI 27.11.0 preview submission after the quota reset; do not treat the upload as a submitted build.

---

## 2026-11-30 — ASPECT Master QB visual asset integration

- Added 668 lossless WebP assets to the bundled offline asset tree; 662 placements are active and 6 suspect option mappings are held.
- Added question-ID keyed stem/option/explanation overlays and overlay-aware asset index validation; option mappings use option IDs.
- Preserved all source question content, answer keys, verification metadata and practice gates.
- Validation: 94 compatibility tests, 43 targeted tests, lint, TypeScript, asset-index and content checks pass; pack validator has 0 errors (709 warnings); Android Metro export includes all 668 WebP assets with `--no-bytecode`.
- Physical-device UI/offline QA remains pending. See `docs/audits/ASPECT_MASTER_QB_VISUAL_INTEGRATION_2026-11-30.md`.

---

## 2026-11-29 — ASPECT Master QB v3 status reconciliation and resumable downloads

- Replaced the converter's blanket `unverified` assignment with deterministic Muse-evidence mapping. Answer verification, content verification, explanation state, confidence, practice gate, visual dependency and rights remain independent. Final report: 14,165 answer verified / 399 exceptions; 14,104 content verified / 460 exceptions; 13,230 practice-gate open / 1,334 blocked. A reason may apply to multiple records.
- Added evidence-scoped review for 16 `possible_book_error` records whose printed answer key is correct for the question as printed; the issue remains on the content or explanation axis and continues to block practice.
- Generated deterministic ASPECT package v3 and updated the bundled catalogue plus real-package test fixtures. v1/v2 archives remain preserved. V3: 2,347,198 bytes; SHA-256 `80ba08aa3653058abc75caf8a968f2c58142c82dd07e9901bb55144ffc8728e5`.
- Integrated the new SDK 57.0.7-aware resumable downloader into the actual package runtime/job path. Partial files and atomic two-slot state records use app-private document storage; AppState background transitions checkpoint the singleton job; native pause snapshots are only saved after pause; Android and iOS recovery follow their actual native semantics.
- Added 16 download-resume regression tests and additional package-job cleanup assertion. Real v3 package importer round-trip passed. Final full suite: 446 total / 445 passed / 0 failed / 1 skipped; TypeScript/lint, pack/content build checks, asset integrity, documentation links and diff hygiene passed. `npx expo install --check` reports eight existing Expo patch mismatches; no broad SDK update was included. Physical Android/iOS QA remains outstanding.
- 499 original ASPECT image crops remain paused/excluded. No APK/EAS build or push.


## Historical checkpoint (superseded by the v3/resume update above) — Library package-management integration

- Added app-side package lifecycle in source: local ZIP acquire/preview/install, update/downgrade guard, app-private archive retention, offline reinstall, remove-content/remove-both/delete-ZIP operations, storage/history, and a module-level single-flight job.
- Added schema v17 package/catalogue/history tables, bundled catalogue startup sync and optional HTTPS remote catalogue support. Current ASPECT Master QB offer uses local ZIP import (`downloadUrl: null`).
- Verification: typecheck/lint/content:check pass; focused package/catalogue/startup/migration suite 38/38; `git diff --check` pass. Physical Android QA and EAS build are pending.
- **Answer-status correction:** Muse's extraction README describes triple-checking answer badges against explanation and option text. The converter had hard-coded all 14,564 answer and content statuses to `unverified`, because the JSONL lacks explicit status fields. This is a conversion-induced blanket value, not Muse's actual per-question verdict. Added `docs/audits/ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md`; per-question mapping and ZIP regeneration remain pending.
- Added `docs/library/PACKAGE_MANAGEMENT.md`. No answer key, question, extracted image crop, ZIP or seed was changed in this checkpoint.

---

## 2026-11-29 (later still) — ZIP package archive reader and writer
- `src/services/packageArchive.ts`: read-only ZIP `PackageReader` (stored/deflate, injected inflate so the app can choose a pure-JS inflater; path-safety, duplicate, entry-count, per-entry and total-size limits; no ZIP64/encryption). It plugs into the existing verify-then-install path, so manifest checksums, counts, rights checks and the single-transaction install are unchanged.
- `scripts/zip-package.mjs`: deterministic ZIP writer (sorted entries, fixed timestamps; ships only manifest/book/units/questions, not reports/).
- Measured: the 24.3 MB Master QB package JSON becomes a **2.32 MB ZIP** (sha256 56a01657…604be1); installing that ZIP into a fresh database inserts 14,564 questions / 744 units, verifies 32 files, 0 errors, ~3.0 s on desktop Node (NOT an Android measurement). The bundled seed `assets/content/content_seed.db` is currently 44.1 MB, which supports delivering this book as a download rather than bundling it.
- Not yet done: app-side inflater dependency choice (fflate suggested), local package storage/download-resume, catalogue provider, management screens, Android measurements.

## Historical checkpoint — Master QB owner-confirmed rights and template pool fix (superseded by v3 update above)
- **Owner-confirmed permission recorded.** `scripts/build-book-package.mjs` now emits `licenseStatus: licensed`, manifest `rights.distributable: true`, `rightsReviewedOn: 2026-11-29`, `licenseNote` and `rightsReference` (attestation only; no written permission document in the repo; no rights holder invented because the source names none). Package regenerated from the same source/rules: `questions/*` and `units.json` are byte-identical, only `book.json` and `manifest.json` changed; the pre-change package is backed up in the external workspace (`backups/package-v2-pre-rights-2026-11-29`).
- Rights are NOT verification: book and all 14,564 questions remain `unverified`; `practice_gate=open` is still provisional.
- `BookPackageManifest.rights` added; `installBookPackage` refuses a manifest whose rights disagree with `book.json` or claim `distributable` for an unlicensed book.
- New `tests/master-qb-package.test.ts` (skips when the external package is absent): real-package round trip — 14,564 questions, 58,917 options, 744 units, 14,564 provenance rows, 13,416 open / 1,148 blocked, 10,641 explanations, 0 verified answers, 0 FK violations, rights columns as above.
- Fixed `listBookTemplates()`: chapter/unit templates now count their own unit subtree (same recursive scope as the practice engine) instead of the whole-book pool; new test.
- Fixed the formula-search test: it now genuinely disables FTS (index dropped, `CREATE VIRTUAL TABLE` refused) and asserts `mode === "like"` for ASCII and Unicode spellings.
- Docs: supersession notes added to the Master QB audit documents; TASK_STATE, PROJECT_CONTEXT, CURRENT_STATE, HANDOFF and LIBRARY_PLATFORM corrected. **The 499 supplied image crops are PAUSED by owner decision; do not restart that work until the owner resumes it.**

## 2026-11-29 — Book test templates UI, formula search, reader lint fix, count reconciliation
- New `BookTests` section on the publication home (`app/library/book/[id].tsx`): template cards open the shared exam setup scoped to the book (and subject). Only a publisher-declared official model paper is labelled as such; all else "Unscored practice"; provisional pools say answers are not verified; pools below the custom-practice minimum are disabled. Repository: `src/repositories/bookTests.ts` (tests/book-templates.test.ts).
- In-book search: formulae are printed with Unicode sub/superscript digits (2,312 Master QB records contain subscripts, none contain plain `H2SO4`). The FTS index now folds those digits to ASCII at build time and queries fold the same way; the LIKE fallback searches ASCII/subscript/superscript spellings. Index revision 2 (stored as `content_version*10+rev`) makes older indexes rebuild lazily. Trade-off: FTS snippets show folded ASCII digits.
- Lint: fixed 4 pre-existing React-compiler lint errors from the reader/search commits (`set-state-in-effect`, refs read during render) in `app/library/read/[id].tsx` and `app/library/search/[id].tsx`; one duplicate import removed. Behaviour intended unchanged, not yet exercised on a device.
- Verification on Node 22.23.1: typecheck pass; lint pass; full suite 359 total / 358 pass / 0 fail / 1 skipped; content:check pass.
- Bundled seed rebuilt with `pnpm content:build`: schema v16, integrity ok, 0 FK violations, `content:check` passes.
- Data reconciliation (no data changed): 744 vs 736 units = 8 paper-level nodes (736 = 4 subjects + 75 chapters + 657 sections; 744 adds 8 papers). 1,059 vs 1,065 = converter rule `/no_explanation/` vs audit rule `answer_only_no_explanation`; 6 records carry other `*no_explanation*` flags.

## 2026-11-29 — Real v14 database migration rehearsal
- v14 seed backup migrated to v16 on an isolated copy: 0 differences across 28 existing tables, quick_check ok, foreign_key_check empty, idempotent, source untouched. Details: docs/library/MIGRATION_V14_REHEARSAL.md. Script: scripts/dev/migrate-rehearsal.ts.

## 2026-11-29 — Book reader, progress and in-book search
- Schema v16 `book_reader_activity` (book_question_seen, learner state, no FKs). v15 untouched.
- New: `src/features/library/toc.ts`, `src/repositories/bookReader.ts`, `src/repositories/bookSearch.ts`, `TocPanel`, routes `library/read/[id]` and `library/search/[id]`; publication home gains Read/Continue, Search, Contents and subject progress for hierarchical books. UnitRow now exposes role/code/page range.
- Tests: tests/book-reader.test.ts, tests/book-search.test.ts; full suite 350 total / 349 pass / 0 fail / 1 skipped before search (search adds 6).

## 2026-11-29 — Android preview v0.1.14 built and owner-verified
- Upgraded app / brand / package version to `0.1.14` and Android `versionCode` to `14`; retained application ID `com.admissionbd.app`, Expo slug, EAS project and existing Android signing credentials.
- Local gates on Node 22.23.1 passed: frozen-lockfile install, resolved Expo config, TypeScript, ESLint, full suite 333 passed / 0 failed / 1 skipped (external RU-V ASPECT staging test unavailable), focused Issue Report tests 10/10, and `git diff --check`.
- EAS Android `preview` / `INTERNAL` APK build `dccfc882-d3f2-4c94-92b6-7685cdfd4508` reached **FINISHED**. Fresh `build:view` confirmed `ANDROID`, app `0.1.14`, build `14`, package `com.admissionbd.app`; completion 2026-11-29 05:17:14 Asia/Dhaka. [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/dccfc882-d3f2-4c94-92b6-7685cdfd4508).
- APK artifact: [download v0.1.14](https://expo.dev/artifacts/eas/h88cTwcEB06zeI78bAEoaKCHha8bKBb0_xzFXQn1PnM.apk); expiry 2026-12-13 04:56 Asia/Dhaka. Archive upload: 38.2 MB; EAS reported 1m20s.
- Owner installed the APK and reports all performed checks pass, including the Issue Report bottom-gap issue no longer being visible. UI-002 is owner-verified/closed. Handset model/OS and detailed test matrix were not provided; this is recorded as manual smoke QA, not exhaustive device/accessibility testing.
- Internal preview APK only; no production AAB or Play submission. No push performed.

## 2026-11-29 — Issue Report sheet bottom gap fix (UI-only)
- Fixed the strip of dimmed screen visible under the Issue Report bottom sheet on Android (form/edit state and saved/updated confirmation), reported from owner screenshots dated 2026-11-24.
- Root cause: the sheet surface was wrapped in a `KeyboardAvoidingView` (`behavior="padding"`) inside an edge-to-edge transparent `Modal`. RN 0.86 emits keyboard events from the activity window's root view, not the Modal dialog window, so the KAV's bottom padding could be left non-zero (stale/partial keyboard metrics) after the keyboard hid. Because KAV padding sits *outside* the surface, any leftover value lifted the whole sheet and exposed the backdrop between the sheet and the physical bottom edge.
- Fix (`src/components/common/ReportIssueSheet.tsx` only): removed the KAV; the surface is now a direct child of the full-screen flex-end container, so it always reaches the bottom edge including the gesture-navigation area. Keyboard and safe-area spacing are applied as internal `paddingBottom` (keyboard overlap + 12 when the keyboard is open; `max(insets.bottom, 12)` otherwise, unchanged from before). A small local `useKeyboardOverlap` hook listens to `keyboardDidShow/Hide` (Android) / `keyboardWillShow/Hide` (iOS), adds the navigation-bar inset back on Android (RN reports Android keyboard height without it) and animates with the event duration. The confirmation state ignores keyboard space and the keyboard is dismissed after a successful submit. `maxHeight: "92%"` now resolves against the definite full-screen container instead of an auto-height KAV.
- Unchanged: rounded top corners, colours, typography, spacing, slide animation, backdrop tap-to-close, close/cancel/delete, submit/report business logic, answer data, app version metadata. No new dependency.
- Checks at implementation commit: `tsc --noEmit` pass; `eslint` on the touched/consuming files pass (0 problems); `tests/issue-reports.test.ts` 10/10 (Node 22.23.1); `git diff --check` clean. No device/EAS run had been performed at that point; subsequent v0.1.14 build and owner verification are recorded in the entry above. UI-002 is now owner-verified/closed.

## 2026-11-23 — Android preview v0.1.13 submitted to EAS
- Bumped app/brand/package version to `0.1.13` and Android `versionCode` to `13`; retained the existing application ID, Expo slug, EAS project and Android signing credentials.
- Submitted the internal Android `preview` APK to EAS. Build `5e0caa26-0b5b-47a5-b511-6a3f6e23d70b` was confirmed `IN_PROGRESS` by one post-submit `build:view`; [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/5e0caa26-0b5b-47a5-b511-6a3f6e23d70b). Per owner instruction, no further cloud status monitoring was performed; this entry does not claim a finished build or available APK.
- Release preflight passed: 318/318 tests, TypeScript, lint, 230-pack validation (0 errors), 231-pack content build/check (16,407 questions), 67 question assets / 68 refs, Expo dependency/config checks and `git diff --check`.
- This release packages the latest RU/CU/HSTU explanation content and integrated question figures. Physical Android visual QA remains pending.

## 2026-11-23 — Question artwork reconstruction and integration
- Generated 43 figure-only vector artworks (17 RU-V, 21 RU Lokkho, 5 CU) and integrated 43 mobile-sized PNGs into the offline question asset tree.
- Removed 3 RU-V false-positive crop references and separated mixed prompt text from two Lokkho figures; replaced the five CU placeholder descriptions with linked art.
- Preserved 24 already-clean Lokkho assets and the full original source snapshots in the external visual-asset workspace.
- No QuestionCard/UI/runtime/scoring logic changes. Asset index, pack validation, content build/check, TypeScript and all 318 automated tests pass. Physical Android visual QA remains outstanding.
- Details and reproducible mapping: docs/QUESTION_VISUAL_ASSETS.md.

## 2026-11-23 — CU + HSTU verified explanation quality upgrade

- Completed verified explanation review for CU and HSTU. Added explanation-only content to 2,950 of 3,124 verified rows (CU 2,100/2,185; HSTU 850/939). All remaining verified rows are accounted for by 173 unique deferred groups, with original questions and keys preserved. Detailed subject coverage and integrity notes are in docs/implementation/CU_HSTU_EXPLANATION_QUALITY_UPGRADE.md. CU is committed as f1cd865 and HSTU is committed locally. Final validation passed on Node 22.23.1: packs:validate (230 packs / 14,579 questions / 0 errors), content:build/check (231 packs / 16,407 questions / 29.64 MiB seed), TypeScript noEmit, and 318/318 tests. No push or app build was performed.

## 2026-11-22 — RU explanations, checkpoint 29

- Completed the remaining RU Biology explanation queue and all 23 RU Physics rewrite candidates. Added/replaced explanations for 199 unique verified question records after checkpoint 28. Deferred source/key ambiguities without changing source question text, options or answer keys. Reconciled every unique verified question group: all five subject queues are empty and there are zero unresolved groups. Final validation: content build/check passed (231 packs, 16,407 questions, 28.84 MiB seed); bundled question-pack validation passed (230 packs, 14,579 questions, zero errors); TypeScript passed and all 318 tests passed.

## 2026-11-22 — RU explanations, checkpoint 28

- Reviewed and added/replaced RU Biology explanations in batches bio_11–bio_15. 272 authored groups produced 274 unique verified question-record updates after exact-duplicate propagation. Added 27 documented Biology deferrals. No question stems, options, answer keys, verification statuses, source IDs or pack metadata were changed.

## 2026-11-22 — RU explanations, checkpoint 27

- Reviewed and added/replaced RU Biology explanations in batches bio_06–bio_10. 278 authored question groups produced 290 unique verified question-record updates after exact-duplicate propagation. Added 23 documented Biology deferrals. No question stems, options, answer keys, verification statuses, source IDs or pack metadata were changed.

## 2026-11-22 — RU explanations, checkpoint 26

- Reviewed and added/replaced RU Biology explanations in batches bio_01–bio_05. 256 directly authored group explanations produced 274 unique verified question-record updates after exact-duplicate propagation. Added 43 documented Biology deferrals across these batches. No question stems, options, keys, verification states, or pack metadata were changed.

## 2026-11-22 — RU explanations, checkpoint 25

- Completed the remaining eligible RU Chemistry explanation work. Replaced 4 garbled explanations in the 2018-19 D1 VQ book and added 5 updates for the remaining valid unique Chemistry questions (3 authored + 2 exact duplicate propagations). Reconciled all 947 verified Chemistry questions: 905 explained and 42 source/key-issue questions explicitly deferred; no eligible unexplained Chemistry questions remain.

## 2026-11-22 — RU explanations, checkpoint 24

- Added 48 new RU Chemistry explanations and replaced 11 garbled explanations in ch_11 (59 explanation-only pack updates across 6 packs). One physically impossible aqueous electrolysis question was deferred; source/OCR and unit caveats were documented without changing original question data or keys.

## 2026-11-22 — RU explanations, checkpoint 23

- Added 42 new RU Chemistry explanations and replaced 15 garbled explanations in ch_10 (57 explanation-only pack updates across 6 packs). Three underspecified/source-defective questions were deferred; three source images were inspected and original question data and answer keys were preserved.

## 2026-11-22 — RU explanations, checkpoint 22

- Added 53 new RU Chemistry explanations and replaced 3 garbled explanations in ch_09 (56 explanation-only pack updates across 6 packs). Three non-unique/underspecified questions were deferred; source data and answer keys were preserved.

## 2026-11-22 — RU explanations, checkpoint 21

- Added 60 RU Chemistry explanation updates in ch_08 (59 authored explanations plus one exact duplicate propagation across 5 packs); explanation fields only. One condition-dependent aldol-temperature question was deferred; source/convention notes were recorded without changing original question data or keys.

## 2026-11-22 — RU explanations, checkpoint 20

- Added 58 RU Chemistry explanations and replaced 4 garbled explanations in ch_07; five exact-duplicate propagations bring the batch to 62 question-pack updates across 9 packs. Three questions were deferred due to missing/ambiguous standards or a likely wrong stored key; historical/context notes were added without changing source question data.

## 2026-11-22 — RU explanations, checkpoint 19

- Added 62 RU Chemistry explanation updates in ch_06 (55 authored explanations plus 7 identical-text duplicate propagations across 13 packs); explanation fields only. Five ambiguous, garbled or answer-key-conflicting questions were deferred with documented reasons; other wording/convention caveats were noted without changing source questions or answer keys.

## 2026-11-22 — RU explanations, checkpoint 18

- Added 61 RU Chemistry explanation updates in ch_05 (58 authored explanations plus 3 identical-text duplicate propagations across 6 packs); explanation fields only. Two source/key issues were deferred, and OCR/conceptual caveats were recorded without changing question stems or answer keys.

## 2026-11-22 — RU explanations, checkpoint 17

- Added 67 new reviewed Bengali Chemistry explanations and replaced one garbled explanation in ch_04 (68 question-pack updates including 5 duplicate propagations, across 10 packs); explanation fields only. Three source/key problems were documented and deferred with all stored answer keys preserved.

## 2026-11-22 — RU explanations, checkpoint 16

- Added reviewed Bengali explanations for 62 new RU Chemistry questions and replaced 3 garbled ones (ch_03, 11 packs); explanation field only. Five defective, ambiguous or key-conflicting questions deferred with documented reasons; answer keys unchanged.

## 2026-11-22 — RU explanations, checkpoint 15

- Added reviewed Bengali explanations for 77 RU Chemistry questions (ch_02) in 15 packs; explanation field only. Six questions with defective, ambiguous or key-conflicting content were deferred with documented reasons; answer keys unchanged.

## 2026-11-22 — RU explanations, checkpoint 14

- Added reviewed Bengali explanations for 61 RU Chemistry questions (ch_01) in 8 packs; explanation field only. Five questions with stored keys that conflict with the chemistry were deferred with documented reasons; answer keys unchanged.

## 2026-11-22 — RU explanations, checkpoint 13

- Added reviewed Bengali explanations for 61 RU Physics questions (ph_16) in 7 packs; explanation field only. Four defective/ambiguous items deferred with documented reasons. RU Physics explanation work is complete apart from 26 documented deferrals.

## 2026-11-22 — RU explanations, checkpoint 12

- Added reviewed Bengali explanations for 37 RU Physics questions (ph_15: 29 additions + 8 replacements) in 4 packs; explanation field only. Three defective/ambiguous items deferred with documented reasons.

## 2026-11-22 — RU explanations, checkpoint 11

- Added reviewed Bengali explanations for 74 RU Physics questions (ph_13-ph_14) in 4 packs; explanation field only. Six defective/ambiguous items deferred with documented reasons.

## 2026-11-22 — RU explanations, checkpoint 10

- Added reviewed Bengali explanations for 196 RU Physics questions (ph_08-ph_12) across 12 question packs; explanation field only, no answer-key/option/status changes. Five defective or ambiguous items deferred with documented reasons.

## 2026-11-22 — RU explanations, checkpoint 9

- RU Physics: added 42 reviewed Bengali explanations (batch ph_07, 2014-2015 ruc/ruf/rug/ruh packs). Explanation fields only; answer keys, options and verification states unchanged.

## 2026-11-22 — RU explanations, checkpoint 8

- Checkpoint 8: Physics ph_02-ph_06 explanations (explanation field only) plus ICT q006 explanation made precise; 6 questions deferred. No build run.

## 2026-11-22 — RU explanations, checkpoint 7

- Checkpoint 7: ph_01 Physics explanations added to 4 RU packs (23 rows incl. one propagated duplicate); explanation field only; reviewed; 3 questions deferred. No build run.

## 2026-11-22 — RU explanations, checkpoint 6

- RU Science explanations checkpoint 6: Higher Mathematics and ICT queues completed (106 explanation additions/replacements, 627 ledger rows total). Only the `explanation` field of verified questions changed; keys, options, IDs and statuses untouched. Build/validation deferred to the final cycle.

## 2026-11-22 — RU explanations, checkpoint 5

- Added verified Bangla explanations for 62 more RU Higher Mathematics questions and rewrote 20 garbled ones (batch hm_15, spanning 2021-22 through 2024-25). Explanation field only; keys, option order, statuses and provenance unchanged. All 82 independently re-derived with sympy (inverse-trig domains, integrals, limits, complex numbers, matrices, conics); 0 key disagreements. Three unresolved questions stay deferred with documented reasons; one candidate key correction noted but not applied. Regenerated bundled manifest/seed.

## 2026-11-22 — RU explanations, checkpoint 4

- Added verified Bangla explanations for 70 more RU Higher Mathematics questions and rewrote three garbled ones (batches hm_12-hm_14), plus two small precision refinements (fix_02: domain exclusion in a tan-equation, an unstated division step). Explanation field only; keys, option order, statuses and provenance unchanged. Regenerated bundled manifest/seed.

## 2026-11-22 — RU explanations, checkpoint 3

- Added verified Bangla explanations for 79 more RU Higher Mathematics questions and rewrote two garbled ones (explanation field only; keys/statuses unchanged). Regenerated bundled manifest/seed. Doubtful items listed in the external REVIEW_FLAGS.md, not changed.

## 2026-11-22 — RU explanations, checkpoint 2

- Added verified Bangla explanations for 148 more RU Higher Mathematics questions (explanation field only; keys and statuses unchanged). Regenerated bundled manifest/seed. Source-doubtful items listed in the external REVIEW_FLAGS.md, not changed.

## 2026-11-22 — Complete v0.1.12 Android preview and owner device QA

- EAS Android `preview` / `INTERNAL` build `32339eb3-cef2-45fa-b268-2917fecd82be` completed successfully (**FINISHED**) at 05:52:33 UTC / 11:52:33 Asia/Dhaka. Release metadata: app / brand / package 0.1.12, Android versionCode 12, application ID `com.admissionbd.app`.
- [Download the v0.1.12 APK](https://expo.dev/artifacts/eas/TMGMPfAQMCOrlZ4hKHmZSx-iDDCLjN57_FwM5zGA66Y.apk) · [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/32339eb3-cef2-45fa-b268-2917fecd82be). This is an internal APK, not a production AAB or Google Play submission; artifact expires 2026-12-06 at approximately 11:37 Asia/Dhaka.
- Owner installed the APK and completed on-device checks; the question-report feature is confirmed working as expected. Device model/Android version and exhaustive per-case matrix were not recorded.
- Open observation RUNTIME-001: a short delay is perceived while WhatsApp prepares a shared report after Android Sharesheet hand-off. The flow works; elapsed time and responsible stage are unknown. See `docs/RUNTIME_ISSUES.md`.
- No application source, data, asset, dependency or configuration change was made in this documentation update. No push or merge.

---

## 2026-11-22 — Submit v0.1.12 Android preview with CU localization and question issue reporting

- App / brand / package version is 0.1.12; Android versionCode is 12. Preserved com.admissionbd.app, Expo slug, EAS project ID, preview / INTERNAL APK profile and the existing EAS-managed signing identity.
- The release source includes CU Bangla catalogue localization, Profile shortcut ordering, local-first question issue reporting, SQLite v13, Profile report management, privacy-bounded JSON export and native Android Sharesheet support.
- Automated implementation gates passed on Node 22.23.1: full suite 318/318, focused tests 54/54, TypeScript, lint, Expo dependency check, diff check and Expo Doctor 21/21.
- Submitted with Node 22.23.1, pnpm 11.10.0 and EAS CLI 27.11.0. EAS accepted the 36.6 MB archive upload (1m 4s) and created build 32339eb3-cef2-45fa-b268-2917fecd82be. Build page: https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/32339eb3-cef2-45fa-b268-2917fecd82be.
- The build initially reported IN_PROGRESS at 2026-11-22 05:38 UTC / 11:38 Asia/Dhaka; it subsequently completed at 05:52:33 UTC. Final completion and owner QA are recorded above.
- The previous 0 / 36.6 MB appearance was a non-TTY spinner-visibility issue, not proof that the upload was stuck. The successful invocation used script -q -f -e -c to provide a pseudo-terminal. The repeatable procedure and troubleshooting are in docs/ANDROID_BUILD_GUIDE.md. No source/config/dependency change, no push.

---

## 2026-11-22 — Implement CU localization, Profile ordering and question issue reporting

- Added CU's English/Bangla catalogue display name and reordered Profile shortcuts to Bookmarks → Practice history → Marking rules → Settings. Added the Reported questions entry.
- Added a local-first question issue reporting flow from Browse, Bookmarks, Flash, Exam and Result. The alert-circle icon sits directly below Bookmark in the shared QuestionCard action stack; question/options layout stays intact. The exam's separate Flag for review remains unchanged.
- Added additive SQLite migration v13 (question_issue_reports plus an update-time index), per-question de-duplication, issue-category validation, updatable details, origin surface and a first-report question snapshot.
- Added Profile report listing/detail/edit/delete and versioned JSON export via the Android native Sharesheet. JSON format: bd-admission-question-issues, schemaVersion 1; includes app/platform/language/DB schema metadata and report snapshots, while excluding profile identity and exam-answer history.
- Added SDK 57-compatible expo-sharing ~57.0.26 and direct @expo/metro-runtime ~57.0.18; aligned Expo patch packages and workspace @expo/cli pin to 57.0.34.
- Final automated checks on Node 22.23.1: typecheck, lint, expo install --check, targeted tests 54/54, full test suite 318/318, git diff --check and Expo Doctor 21/21 all passed.
- Physical Android preview QA and a new preview APK remain pending. No push or deployment.

---

## 2026-11-22 — Follow-up audit: keep Exam Flag for review separate from issue reporting

- Confirmed the existing Standard Exam review flag is session-scoped in `session_answers.flagged` (SQLite migration v7), is consumed by the exam palette/progress/submission and completed-result filter, and is independent of answer selection/scoring.
- Re-ran `tests/exam-review.test.ts`: 7/7 pass. The flag survives reload and finalization; post-finalization writes are rejected.
- Updated the issue-report design to use a separate global table/repository, explicit “Report question issue / প্রশ্নে সমস্যা জানান” wording, a non-flag icon and a visually separate action area. Do not reuse or alter the existing Exam flag.
- This follow-up changes documentation only. No app source, database schema, runtime behavior, APK or push.

---

## 2026-11-22 — Audit CU localization, Profile actions and question issue reporting

- Completed a read-only audit of the CU Bengali display fallback, Profile action order and the proposed question issue-report workflow.
- Confirmed the CU display-name map is missing `cu`; the Profile action order can be corrected by swapping two existing buttons; issue reporting requires new local persistence and UI.
- Saved detailed findings, recommended SQLite v13 schema, JSON export shape, SDK 57-compatible file-sharing approach and acceptance checklist in `docs/audits/PROFILE_CU_LOCALIZATION_AND_QUESTION_ISSUE_REPORTING_AUDIT_2026-11-22.md`.
- Focused baseline tests: 27/27 pass under Node 22.23.1. No app source, question data, dependencies, schema, release metadata or runtime behavior changed; no build or push.

---

## 2026-11-19 — Build and owner-test v0.1.11 Android preview with CU A Unit Science

- Bumped the Expo app / brand / package version from `0.1.10` to `0.1.11` and Android `versionCode` from `10` to `11`, preserving `com.admissionbd.app`, Expo slug, EAS project ID, preview profile and signing identity.
- The preview source includes the CU A Unit Varsity catalogue and original CU PNG logo (alongside existing RU, JU, HSTU, DU and separate ASPECT Library content).
- EAS Android `preview` / `INTERNAL` build `8aa4643c-e312-4a0b-af08-9b3f7779b68c` completed according to the owner. [Open EAS build page / APK](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/8aa4643c-e312-4a0b-af08-9b3f7779b68c). The owner installed the APK on Android and reports that the checks performed work normally; device model/OS and exhaustive screen/accessibility coverage were not recorded.
- This is an internal preview APK, not a production AAB or Google Play submission. No push.

---

## 2026-11-19 — Import CU A Unit Science into Varsity

- Imported 26 CU A Unit packs / 26 papers / 2,558 questions / 11,397 options / 68 source documents into `data/question-packs/` for institution `cu`; no filename or batch/paper/question/source ID collisions and no existing pack overwrites.
- Preserved all source answer/content verification states: 2,185 answer-verified / 373 answer-unverified, 2,558 content-verified. Existing eligibility rules expose 2,185 normal practice questions and 307 review candidates; all 26 papers contain eligible items, so CU does not enter the provisional-only fallback. The partial 2025–26 rule remains unavailable for official scored Standard Exam; 25 older rules remain unconfigured.
- Added the original University of Chittagong website PNG at `assets/universities/cu.png` and its existing static university-logo registry entry. Rebuilt the manifest and generated local SQLite seed.
- Reconciled existing integration/seed test count expectations and added CU eligibility, per-paper fallback and exam-rule regression checks. No app logic, scoring implementation or database schema changed.
- Current bundle: 230 Varsity packs / 14,579 university questions / 59,481 options; 231 manifest entries / 16,407 total question rows including the separate ASPECT Library book. Full test/typecheck/lint and final database/Metro checks are recorded in the CU import handoff. No APK/EAS build or push.

---

## 2026-11-19 — Restore owner-confirmed Muse AI content verification for CU

- The owner clarified that Muse AI had already source-verified the content of all 2,558 CU A Unit questions. The staged snapshot carried 928 stale `contentVerificationStatus: unverified` flags; retaining them in the final import package was incorrect.
- Corrected the external Varsity import-ready copy to **2,558 content-verified / 0 content-unverified**. This was a metadata correction only; question/option text, option order, correct-option mappings, source references and appearances were not changed. The original input ZIP and extracted source snapshot remain untouched.
- Answer verification remains separate at **2,185 verified / 373 unverified**. No app source pack, active seed, SQLite database, APK or production content was imported or changed. Rebuilt and rechecked the ZIP and SHA-256 manifests.

---

## 2026-11-19 — Prepare CU A Unit Science Varsity import package

- Unpacked and audited 26 CU A Unit packs / 2,558 questions / 11,397 options. Created a separate import-ready package for Varsity institution `cu` (not Library); active app data and seed were not changed.
- Corrected 22 subject labels, namespaced 29 cross-batch source-document ID references, and downgraded 10 source-disputed verified keys to unverified. Third-pass reviewed the 721 clean Tier-A candidates: 708 answer keys promoted to verified under the owner-approved standard, 13 held unverified; duplicate-option text remains source-faithful and tracked.
- Researched official CU 2025–26 prospectus/circular; stored only partial 100-mark / 60-minute facts because current app rule model cannot express conditional subject selection and mixed marking. Other 25 paper rules stay unconfigured.
- Validated 26/26 packs (0 errors / 337 warnings), imported all into fresh in-memory SQLite through the actual app importer, verified idempotent re-import and zero foreign-key violations. Wrote package README, review ledgers and final audit report. Owner import remains pending; no push.


## 2026-11-19 — CU A Unit third-pass answer-key review

- Reviewed all 721 clean Tier-A AI-solved candidates. 708 passed and are now answer-verified under the owner-approved two-AI + owner-manual + third-pass standard; 13 remain unverified because of ambiguous mathematics/notation, multiple defensible answers or corrupted text.
- No question stem, options, option order, `correctOptionIds`, source reference or content-verification field was changed. No answer mapping was changed.
- Final staged package: 26 Varsity packs / 2,558 questions; 2,185 answer-verified / 373 unverified; 1,630 content-verified / 928 unverified at the third-pass checkpoint, before the subsequent owner-confirmed correction to 2,558 / 0. App validator 26/26, zero errors / 337 warnings; importer dry-run and idempotence pass.
- Updated CU third-pass report/ledger, package README, final import audit, transformation counts and checksums. Active app pack data/seed/database and APK are unchanged; owner import approval remains pending.

---

## 2026-11-18 — Add Apache-2.0 project license

- Added the canonical Apache License, Version 2.0, with the GitHub repository owner's copyright attribution (Md Sourov Mondol).
- Added a root `NOTICE` and `docs/LICENSING.md` to make clear that third-party/source-derived admission questions and papers, institutional marks, third-party assets, and dependencies are not automatically relicensed by the project's Apache-2.0 grant.
- Added a short license pointer to the README. No application code, question data, dependencies, package metadata or runtime behavior changed.

---

## 2026-11-18 — Premium README and Android screenshot showcase

- Replaced the long, historical README with a compact product landing page: branded banner, four Android screen graphics, feature summary, current preview and key documentation links.
- Moved the product/technical overview and detailed content boundaries to `docs/APP_OVERVIEW.md`; documented screenshot source captures, visual treatment and output assets in `docs/README_VISUALS.md`.
- Created a 1600×560 README banner and four 1080×1920 Play Store-style portrait showcase graphics from the owner's four Android captures. App screens inside the device frames retain the original captured UI; no app source, question data or runtime behavior changed.

---

## 2026-11-18 — Prepare v0.1.10 Android preview with RU Science content

- Bumped the app / brand / package version to `0.1.10` and Android `versionCode` to `10` so the APK updates the existing `com.admissionbd.app` installation.
- Retained the existing Expo slug, EAS project ID, Android application ID, EAS-managed signing identity and `preview` / `INTERNAL` APK profile.
- The source includes the approved RU Science import: 46 packs / 4,249 questions / 45 PNG assets. RU paper-specific `examRules` remain empty; no official exam pattern was inferred.
- EAS `preview` / `INTERNAL` APK build `64584a92-b1c7-4353-86ef-894152c94550` completed; the owner installed and ran the APK on Android and reports normal operation in the checks performed. Some answer explanations have formatting issues; the owner will collect more examples so confirmed defects can be fixed together in a later pass.

---

## 2026-11-18 — v0.1.9 Android preview built and owner-tested

- EAS Android `preview` / `INTERNAL` APK build `5cdcf931-9b67-46f2-9038-47bb7e144c40` completed successfully (**FINISHED**). [EAS build page / APK download](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/5cdcf931-9b67-46f2-9038-47bb7e144c40).
- Owner manually installed and ran the v0.1.9 APK on Android and reports normal operation with no currently observed issue. Further issues, if found, will be recorded by the owner. Device model/OS and exhaustive screen/accessibility coverage were not provided.
- Release identity: app version `0.1.9`, Android `versionCode 9`, package `com.admissionbd.app`.
- Automated release gates passed before submission: 301/301 tests, TypeScript, lint, content (159 packs / 9,600 questions), question assets (20/20), ASPECT attestation, pack validation (0 errors / 5,085 warnings), Expo config and diff check.
- GitHub release `v0.1.9` is not yet published. Owner will push/merge first, then create a pre-release from the merged default-branch commit and attach the APK with its generated SHA-256 checksum. No push/merge was performed here.

---

## 2026-11-18 — EAS v0.1.9 submission checkpoint (initially queued; superseded)

- Set the Expo app version to `0.1.9` in `brand.config.json` and Android `versionCode` to `9` in `app.config.js`; resolved Expo config confirms `com.admissionbd.app` and the existing EAS project ID.
- Updated only test expectations for the existing correct-option-duplicate eligibility guard: university eligible total 2,510; JU 1,396; HSTU 939. The ASPECT v1→v2 upgrade expects 2 remaining held/unverified questions. No runtime eligibility or UI code changed.
- Full suite: 301/301 pass on Node 22.23.1. TypeScript, lint, content check, asset check, ASPECT attestation, pack validation, Expo config assertion and `git diff --check` pass.
- Reviewed original PDF page 56 Q12: option C prints `+2/7 k̂` but the working derives `−2/7 k̂`; it remains held/unverified/unscored.
- At the initial submission checkpoint, EAS returned `IN_QUEUE`; this status was later superseded when the same build completed FINISHED. The owner subsequently installed and ran the APK on Android. See the completion entry above.

---

## 2026-11-18 — ASPECT Library UX, owner verification and runtime performance

- **Landing/logo:** ADR-040 presentation-layer attribution (`src/features/library/presentation.ts`): the ASPECT-collection book is shown under the ASPECT publisher card, the empty duplicate Unknown card is dropped, stored `pub-unidentified` provenance is unchanged. ASPECT logo bundled as `assets/publishers/aspect.png` (256×256 PNG, byte-identical to the owner's file; kept raster because tracing would lose the fine lettering) and registered in `publisherLogos.ts`. RU logo reuses `assets/universities/ru.svg` via `UniversityLogo`.
- **Session drawers:** `src/components/library/SessionDrawer.tsx` + `src/features/library/sessions.ts` render 9 expandable session cards holding the 17 source-set cards (Set n — name, unit chip, question count). Every session and set has Flash, Timed practice (existing `/exam/setup` Custom Practice, unscored, not an official RU exam) and Browse, scoped by `bookId`/`unitId` (descendants included once).
- **Verification:** owner attestation of 2026-11-18 applied by `scripts/ruv-aspect-attest.mjs`; content version 2, book `verified`/`licensed`; 1,826 questions verified (1,804 scorable incl. 6 multiple-answer, 22 no-correct-option browse-only), 2 conflicting-key questions held unverified/unscored. `ELIGIBLE_SQL` now also excludes any question whose correct option duplicates another option. See `docs/ASPECT_OWNER_VERIFICATION.md`.
- **Performance:** book/unit-scoped queries are driven from the book's membership rows; Flash uses one single-fallback pool query (`countFlashPool`); landing/book counts come from one conditional aggregate; Browse loads its first page without waiting for subject counts and counts subjects in one grouped pass. Host-side medians (3 runs, node:sqlite on a temp seed copy, not a phone): Flash setup whole book 4,580 → 19.6 ms, Browse entry 4,609 → 7.0 ms, Custom pool 2,223 → 23.3 ms, landing 32.8 → 23.1 ms. No new index: measured times did not justify a schema migration. Raw results in `.local/bench-*.json` (git-excluded); `scripts/bench-library.mjs` reproduces them.
- Verification: `pnpm typecheck`, `pnpm lint`, `pnpm content:check` (159 packs / 9,600 questions), `question-assets:check` (20/20), `node scripts/ruv-aspect-attest.mjs --check`, `git diff --check`, focused library/seed/startup/exam/UI-logic tests (60/60 in the library+seed group incl. fresh install, v1→v2 upgrade, repeat sync, newer-edition protection; 149/150 earlier in the wider group, the one failure was a wrong assertion that was fixed and re-run) and the Android Metro no-bytecode export (passed, one ~4 MB Android bundle). No physical-device, TalkBack, light/dark visual or Bangla/English on-screen QA was performed; no APK was built.

---

## 2026-11-17 — Audit ASPECT Library UX and runtime follow-up (documentation only)

- Cross-checked owner screenshots/logo against the current Library publisher metadata, unit hierarchy, book/set actions, RU/ASPECT asset registries, answer verification state and practice query paths.
- Confirmed the ASPECT-vs-Unknown publisher row mismatch, flat session/set rendering, missing per-session Exam action and the data-driven Provisional labels.
- Identified a duplicated provisional-pool query in Flash setup and expensive full-catalogue query plans for book-scoped Library counts; recorded read-only host-side SQLite timings (not Android device timings).
- Saved the complete findings, risk handling and Claude implementation/acceptance brief in `docs/audits/ASPECT_LIBRARY_UX_RUNTIME_AUDIT_2026-11-17.md`.
- Audit only: no application source, question data, seed, assets, dependencies, app config, APK or runtime behavior changed. No push.

---

## 2026-11-17 — Prepare Android preview v0.1.7

- Bumped app version to `0.1.7` and Android `versionCode` to `8`; package ID, EAS project and Android signing identity remain unchanged.
- EAS `preview` / internal APK build `f1584fb8-0be9-4398-a314-d0fc21507603` reached **FINISHED**; [build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/f1584fb8-0be9-4398-a314-d0fc21507603) · [download APK](https://expo.dev/artifacts/eas/2wSz5i5tBMwbqy5BPwu3CAUXn6cJrXmx6fvZZwp6DYU.apk) (121,037,466 bytes (~115.4 MiB); expires 2026-12-01 17:21 Asia/Dhaka). The APK includes the current bundled seed (159 entries / 9,600 questions), RU-V ASPECT Library publication and seed-sync newer-edition protection. Device QA remains pending.
- Physical-device installation and Library visual QA remain pending; this is not a Play Store production release.

## 2026-11-17 — Bundle RU-V as an ASPECT Library publication; protect newer installed editions

- Added the RU-V LibraryPack to `data/library-packs/` and its 20 figures to the shared offline asset tree; generated manifest and SQLite seed now contain one Library book (ASPECT), 26 units and 1,828 questions alongside the unchanged 158 university packs / 7,772 university questions.
- Kept all 1,828 RU-V answer/content states unverified. The source's 1,797 printed single-choice keys are provisional; 31 records remain browse-only (22 no-correct-option, 6 multiple-answer, 3 unresolved contradictions). Eleven duplicate-option records are additionally excluded from provisional scoring; all questions remain browseable.
- Added build-time LibraryPack validation/seed creation and startup sync for publisher, book, units and memberships. Added a pre-write content-version check so an older bundled edition cannot overwrite a newer installed Library edition; the older seed signature is checkpointed as unchanged.
- Added regression coverage for newer-edition preservation, real-seed fresh install, existing schema-v10 upgrade, ASPECT book/question membership, RU retirement and repeat sync.
- Verification: consolidated focused Library seed/startup, RU-V dry-run, retirement/migration and catalogue tests 35/35; typecheck, lint, `content:check` (159 entries / 9,600 question rows), `question-assets:check` (20/20), Android Metro no-bytecode export, staging SHA-256 (76/76), both archives (RU-V 36/36; Lokkho 90/90) and `git diff --check` pass. No full-suite or physical-device QA claimed.
- No APK was built/installed and nothing was pushed. See `docs/RUV_ASPECT_IMPORT.md`.

## 2026-11-17 — RU-V count reconciliation, ASPECT Library pack builder, isolated dry-run

- Added `scripts/ruv-count-reconciliation.py`, `scripts/ruv-aspect-build-pack.mjs` and `tests/ruv-aspect-dry-run.test.ts` (in-memory import; skips without the external staging workspace). Nothing imported into the active database. See docs/library/RU_V_SOURCE_AUDIT.md.

## 2026-11-17 — RU-V preparation + Library catalogue metadata + lightweight rights metadata (in progress, uncommitted)

- Schema v12 (additive, nullable): authors, description, collection, identifiers, exam relevance, coverage note, rights holder/reference/reviewed-on; wired through pack type, validator, importer, repository, book detail screen and translations.
- `permission_pending` no longer blocks pack validation/installation (warning only); `updateBookRights` repository function; Library landing now has search plus category/collection filters wired to `filterBooks` (shared `BookCard`, `listAllBooks`, `listCollections`); no device QA.
- Staging: exclusion review for all 154 records, ASPECT collection + unidentified-publisher mapping, `permission_pending` metadata, README wording fixed; rebuilt deterministically.
- Not done: visual verification of 1,828 questions, answer/explanation review, landing/ASPECT UI. Phase 3 import NOT started and awaiting owner approval.

## 2026-11-17 — Phase D: RU content externalized and retired from active app

- Verified separate external archives: Lokkho 44 packs / 4,009 questions / 45 images / 46 references (90/90 SHA-256 entries); RU-V 15 packs / 1,828 questions / 17 printed sets / 20 source-figure crops (36/36 SHA-256 entries).
- Removed the 59 RU pack JSON files and 45 Lokkho-only images from active app source; retained assets/universities/ru.svg and all non-RU content.
- Regenerated the bundled manifest, SQLite content seed and shared static asset registry. Current content: 158 packs / 7,772 questions / 31,088 options; 2,512 verified eligible questions; 5 active institutions / 168 papers; no RU pack or Lokkho asset references.
- Added schema v11 retirement tombstones and active-content filtering. Existing question/source rows and user history remain available; repeated sync cannot clear retirement.
- Added synthetic importer regressions and realistic v10-to-v11, fresh-install, real-seed upgrade, repeated-sync and history-preservation tests.
- Final Node 22.23.1 checks: 282/282 tests, typecheck, lint, content build/check, asset check, pack validation (0 errors; 5,085 warnings), archive verification, both SHA-256 manifests, Android no-bytecode Metro export (~4 MB JS) and git diff --check passed.
- Physical-device/emulator visual QA, TalkBack, dark-theme/narrow-width MathBlock checks and a new APK install were not performed. The v0.1.6 preview predates this change.

## 2026-11-17 — Phase C: shared asset pipeline finalized, structured math layout, RU-V figure inventory

- Finalized the shared offline asset pipeline (option/explanation assets, migration v10, deterministic index) and added `pnpm question-assets:check` to CI.
- New `mathLayout` parser + `MathBlock` renderer: fractions, roots, matrices/determinants (LaTeX and the linearised `|a, b; c, d|` form printed in JU/DU packs), piecewise cases, aligned lines. `MathText` falls back to the unchanged Unicode path when no structure exists.
- RU-V source figure inventory: 20 figure-dependent questions, 20 PDF crops with provenance in the external archive staging area; packs untouched.
- 276/276 tests, typecheck, lint, content/asset/pack validation and Android no-bytecode Metro export passed. No device QA.

## 2026-11-17 — Current RU archive/removal decision and Phase C handoff (documentation only; ADR-035)

- Audited the actual repo and seed: 44 Lokkho packs / 4,009 unverified questions, 15 RU-V packs / 1,828 verified questions (17 source sets), 45 Lokkho assets. All 59 packs / 5,837 questions remain in the app at this checkpoint.
- Re-verified the existing Lokkho external archive (44 packs, 4,009 questions, 45 assets; all 90 SHA-256 entries pass). The separate RU-V verified archive is not yet created.
- Owner decision (ADR-035): move both RU pack families outside the app in separate archives and retire them from active app content; the owner will handle a future RU-V-only ASPECT import. Do not import Lokkho or migrate other university content into ASPECT.
- Recorded the actual Phase C uncommitted implementation and verification state, plus the required schema-v10 history-preserving retirement strategy, in the current audit/handoff documents.
- Documentation only: no pack, asset, source code, seed or database rows were moved or deleted.

## 2026-11-17 — Clarify app-wide multi-select and visual-content scope (documentation only)

- Owner clarified that multiple-select interaction/scoring/persistence and diagram/image rendering are shared app capabilities, not RU/RU-V-only requirements.
- Added ADR-033 and aligned Current State, Task State, Handoff, Phase 8 and the Library audit: shared runtime/asset infrastructure must support all university packs, active bundled content, LibraryPacks and future imports.
- RU-V remains one content-specific acceptance dataset; its source diagram inventory and Library conversion are separate from the reusable app capability.
- Documentation only; no application code, packs, DB, seed or assets changed. No commit or push.

## 2026-11-17 — Audit Publications & Books Library completion (documentation only)

- Confirmed Phase 8 UI/schema/LibraryPack foundation is implemented, but no real ASPECT book or LibraryPack is currently installed.
- Identified the missing runtime pack-install path/source UI, partial Phase 9 lifecycle and deferred Phase 10 backend/CMS.
- Documented multi-select, LibraryPack asset-indexing and math/diagram gaps.
- Focused tests 25/25, typecheck and lint passed; real pack/device verification remains pending.
- No code/data changes, no commit or push.

## 2026-11-17 — RU audit checkpoint and ASPECT Library direction (documentation only)

- Recorded interim 15-batch / 17-source-set RU-V reconciliation, per-set counts, exclusions and quality findings.
- Superseded the RU 2024–25 C catalogue interpretation: the source PDF prints Unit A on মহানন্দা and পদ্মা; restoring source-facing A remains a future data change.
- Documented multi-select runtime work, diagram/image asset pipeline, math rendering and full visual audit requirements.
- Corrected the destination decision: only the 17 RU-V source sets go into one ASPECT book. RU Lokkho must be moved to an external archive for optional reuse and is never an ASPECT book; the archive transfer is still pending. Muse has separately been tasked with a new pack.
- No app, question pack, database, seed or asset changed. Full audit and implementation pending. No commit or push.

## 2026-11-16 — Correct RU catalogue labels and consolidate HSTU papers

- Corrected the two RU-V 2024–25 Science-set catalogue labels/titles from A to C Unit. Original PDF title/printed label is retained in source provenance; question-bank practice status and unconfigured exam rules are unchanged.
- Consolidated the 34 additional verified HSTU questions across five 2024–25 A/B shifts into the existing canonical paper IDs. Normal HSTU is now 17 papers / 950 questions / 939 practice-ready, with 105 HSTU-U pending questions retained.
- Added scoped paper replacement support (replaceExistingPaperIds) so shared canonical papers are not cleared by a source pack that only owns one of its appearances; updated validator, importer, seed builder and content build checks.
- Added database migration v9 to consolidate aliases on existing installs while preserving question rows, bookmarks, answers and immutable session snapshots.
- Detailed evidence and checks: docs/audits/RU_UNIT_NAMING_AND_HSTU_PAPER_GROUPING_AUDIT_2026-11-16.md.

## 2026-11-16 — Audit RU year-wise unit naming and HSTU paper fragmentation

- Cross-checked RU unit names across historical admission structures. Confirmed the two 2024–25 RU-V Science question-bank sets are incorrectly catalogued as A Unit; official RU 2024–25 classification is C=Science, A=Humanities, B=Commerce. Preserve the supplied PDF's printed Unit A in provenance.
- Identified five HSTU 2024–25 logical-paper duplicates (A shifts 1–3 and B shifts 1–2) caused by separate paper IDs across source packs. The 34 additional question records are unique and verified; recommended canonical appearance reassignment preserves question data.
- Recorded historical RU subunit cautions, HSTU pending/unassigned safeguards and a focused implementation/test plan in `docs/audits/RU_UNIT_NAMING_AND_HSTU_PAPER_GROUPING_AUDIT_2026-11-16.md`.
- Verification: Node 22.23.1 `pnpm content:check` passed (217 packs / 13,609 questions). Audit only: no app source, configuration, assets or question-pack data changed.

## 2026-11-13 — v0.1.6 Android preview verified on device

- EAS Android `preview` / INTERNAL APK build `dcf1b743-ea08-4d27-b01f-82fe26374ffa` completed **FINISHED** at 2026-11-13 11:50:33 UTC / 17:50:33 Asia/Dhaka. Build page: https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/dcf1b743-ea08-4d27-b01f-82fe26374ffa.
- APK: https://expo.dev/artifacts/eas/YQKciJKyuDUM1AJVS8fRe3xqjnNz-k0xvT0MjSe7bD8.apk.
- Owner reports the v0.1.6 APK was installed and run successfully; the previously reported Home Hero CTA, theme visibility and runtime issues are fixed. No outstanding app issue is currently reported.
- This is an owner-reported device verification; handset/OS and an exhaustive per-screen matrix were not recorded. No Git push or production Play Store release was performed.

## 2026-11-13 — ASPECT Science Master QB intake — approved for extraction/import

- Owner confirms full permission to digitise, transcribe, store, bundle and distribute the purchased book's content for offline use in BD Admission App. Treat as authorized project content.
- Confirmed existing ASPECT publisher identity (`pub-aspect`) and Phase 8 LibraryPack/importer integration.
- Recorded the 1,027-page source inventory, rendering/OCR approach, topic/question/solution/formula/reference extraction requirements, and app integration tasks.
- Next: execute the full source extraction in resumable batches, extend math/assets/references as needed, generate and validate ASPECT library packs, import, and run QA. No content extraction/import has been completed yet.
- Detailed plan: `docs/audits/ASPECT_MASTER_QB_IMPORT_AUDIT_2026-11-13.md`.


## 2026-11-13 — Home Hero runtime follow-up and Android preview v0.1.6

- Rebuilt the Home Hero as a compact cover + native-control composition. The landscape image is decorative; Start Practising, Mock Exam and Resume remain real native actions. Responsive stacking is used for narrow layouts and large font scale.
- Fixed the missing CTA surfaces (unsupported callback-valued NativeWind Pressable styles) and the Profile Stat dark-theme foreground regression.
- Removed one duplicate provisional-only exam setup subject-pool count; large-catalogue selection and scoring behavior are unchanged.
- Added/updated Hero contrast and structure regression tests; full suite passes 240/240. TypeScript, lint, content check, Expo public config and Android no-bytecode Metro export pass on Node 22.23.1.
- Updated the app/package/brand version to 0.1.6 and Android versionCode to 7 for an installable preview update. EAS submission details are recorded in the release/handoff docs.
- Cover source note: 782×382 crop from the owner-supplied UI/UX reference, temporary placeholder; public-use rights not independently verified.
- Submitted EAS internal Android APK preview build `dcf1b743-ea08-4d27-b01f-82fe26374ffa` from local commit `0c9e90f`; it subsequently completed FINISHED. APK: https://expo.dev/artifacts/eas/YQKciJKyuDUM1AJVS8fRe3xqjnNz-k0xvT0MjSe7bD8.apk. Owner later installed and verified the app; see the completion entry at the top of this changelog.

## 2026-11-13 — Android preview candidate v0.1.5

- Set package/brand/app version to 0.1.5 and Android versionCode to 6.
- Preserved application ID, Expo slug, EAS project ID, Node build profile and EAS-managed signing setup.
- Full automated suite and CI-equivalent Android bundle gates passed immediately before the version bump; see docs/QA_CHECKLIST.md.
- Submitted EAS internal Android APK build 41bd1c7e-9376-41a7-abb0-860ab8031273; initial status IN_PROGRESS. See https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/41bd1c7e-9376-41a7-abb0-860ab8031273.

## 2026-11-13 — Full pre-build verification

- Full suite passed: 211/211; TypeScript, full lint, Expo public config and Android no-bytecode Metro export passed.
- Rebuilt the ignored local SQLite seed from the canonical question packs after detecting it was still schema v5; it now matches app schema v8. content:check, SQLite quick check and foreign-key check pass. No source question-pack JSON was modified.
- No app version, Android versionCode, runtime source or EAS build was changed/created.

# Changelog

## 2026-11-18 — Import curated RU Science varsity question bank

- Added 46 curated RU varsity packs / 46 papers / 4,249 questions / 16,996 options / 90 source documents and 45 local PNGs under institution `ru`, with collision-safe `ru-sci-*` identifiers.
- Preserved 4,144 answer+content verified questions and 105 unresolved questions without changing any answer key or verification status. The non-science D1 Group-1 pack (197 questions) remains excluded.
- Kept `examRules` empty for all 46 papers; no paper-specific Standard Exam or marking pattern was invented. Existing RU 2024–25 Marking Profile remains separate.
- Regenerated the static offline asset index and combined SQLite seed: 205 entries / 13,849 question rows / 55,396 options / 65 assets. Active varsity source now contains 204 packs / 12,021 questions; the separate ASPECT Library remains intact.
- Updated the bundled-pack integration test and migration tests to prove fresh install, v10→v12 seed sync, repeated import, legacy RU retirement and new RU-SCI activation.
- Verification: 301/301 full tests; targeted import/migration tests 9/9; typecheck, lint, pack validation (0 errors / 5,199 warnings), asset check, content check, Android no-bytecode Metro export (2,043 modules / 146 assets / ~4 MB JS), SQLite quick_check and FK check pass on Node 22.23.1.
- No schema/runtime/UI/app-identity change, APK build, physical-device QA or Git push.


## 2026-11-13 — Optional Phases 9–10 (partial / deferred)

- Phase 9: added local catalogue manifest validation, install planning, pack integrity verification and verified install/soft-remove/restore on top of the Phase 8 importer. No remote source exists.
- Phase 10: backend/CMS contract documented only.

## 2026-11-13 — Roadmap Phase 8: Publications & books library (implemented — pending owner verification)

- Library: Home entry, publisher list/detail with category sections, book details and chapter/unit practice reusing Flash/Exam/Browse; book/unit labels in history and results.
- Migration v8, versioned library-pack importer/validator (earlier session) retained.
- Shared SVG logo system (react-native-svg 15.15.4 + react-native-svg-transformer, BrandLogo); authentic DU/RU/JU SVG and HSTU PNG logos with recorded sources. Publisher logo slots reserved; none bundled.

## 2026-11-13 — Roadmap Phase 7: Home hero redesign (implemented — pending owner verification)

- New HomeHero: gradient card with admission motifs, offline-ready context line, primary Start CTA, secondary mock-exam link; resume mode replaces the separate resume card.

## 2026-11-13 — Roadmap Phase 6: Settings & dark mode (implemented — pending owner verification)

- Added light/dark/system theme with semantic CSS-variable tokens (src/settings), persistent preference, dark splash variant and themed status bar.
- Added Settings screen: theme, question text size, animations/Reduce Motion, haptics, language, default Flash timer, marking-rule defaults link, content info and version. Language/Flash controls moved from Profile to Settings.
- Added dependency expo-haptics; `src/theme.ts` no longer exports colours (use `useTheme()`).

## 2026-11-13 — Roadmap Phase 5: Standard Exam improvements (implemented — pending owner verification)

- Added question palette with direct navigation and persistent mark-for-review to the Standard Exam.
- Added time-left warnings and timer urgency levels, and a submit dialog with answered/unanswered/flagged counts.
- Result screen: per-subject breakdown, review filters and Practice missed questions; history rows show score and accuracy.
- Added DB migration v7 (session_answers.flagged).

## 2026-11-13 — Roadmap Phase 4: Configurable marking rules (implemented — pending owner verification)

- Added configurable marking profiles with per-value provenance (official / secondary / derived / illustrative / user) and built-in generic, RU, JU, HSTU (partial) and DU profiles.
- Added DB migration v6: practice_sessions.rule_profile_json, user_marking_profiles, marking_preferences.
- Added profile picker to Flash and Standard/Custom setup, a marking-profiles management screen (Profile tab), and profile/pass-mark information on the result screen.
- Automatic defaults no longer score Custom Practice or papers with only partial official rules.

## 2026-11-13 — Roadmap Phase 3: Shared subject selection (implemented — pending owner verification)

- Added a shared subject chooser (All / one / several) for Flash, Custom Practice and the generic Standard Exam.
- Route params now carry validated `subjects`; the single `subject` param is validated too.
- Subject counts come from one grouped query instead of one query per subject.
- Custom Practice question counts follow the selected pool; duration is suggested from the generic exam pace.
- History and result screens list the subjects a session covered. Added labels for General Knowledge, IQ, Mathematics, General Mathematics and Geology.
- No database, migration or dependency changes.

## 2026-11-13 — Roadmap Phase 2: University identity, logos, filters (implemented — pending owner verification)

- Varsity tab now lists parent universities with a filter chip bar; internal bank variants (RU-V, JU-U, HSTU-U) are grouped under their parent.
- Added `UniversityLogo` (monogram fallback; logo registry intentionally empty pending licensed assets), `PoolFilter.institutionIds`, and batched `listPapersByInstitutions`.
- No DB/migration/dependency change. Not device-tested.


## 2026-11-13 — Roadmap Phase 1: loading UI polish (implemented, pending owner verification)

- Slow returning launches (still syncing after 1.5 s, e.g. a content-update release) now escalate to the existing branded progress UI instead of a silent native splash.
- Added a 4 s fallback to the Home-ready gate so the splash/overlay cannot hang when Home is not the initial route or its query stalls.
- SetupScreen first frame now matches the native splash (flat body colour; gradient fades in; brand mark visible immediately). First-run completion hold reduced 700 → 520 ms; 150 ms under Reduce Motion.
- `LoadingView` shows its spinner only after 150 ms to remove spinner flashes on fast local loads.
- Policy constants/functions in `startupUiPolicy.ts` (+2 tests). No DB, dependency, config or version change. Not device-tested.


## 2026-11-12 — Import Claude-verified HSTU questions

- Imported the 664 HSTU question IDs in the accepted Claude verification ledger into the normal HSTU catalogue. Promoted 657 appearances from HSTU-U to 15 HSTU paper records and updated the 7 already attached to HSTU.
- Applied the accepted correct-option mappings and set both existing question status fields to verified. Preserved stable question IDs, stems, option text/order and source references.
- Left all 116 baseline pending questions unchanged; HSTU-U retains 105 pending questions. Three off-baseline pending-ledger records were also left untouched.
- Rebuilt the 217-pack / 13,609-question SQLite seed. Full tests passed 142/142; typecheck, lint, content check, SQLite quick check and foreign-key checks passed. No application logic, other universities or exam rules changed.

## 2026-11-11 — Refine first-run startup UI and Home handoff

- Restrict the full branded five-stage setup screen to first-run library setup and startup failure/retry. Returning cold launches resolve the setup-layout gate directly and keep the native splash visible through SQLite/content reconciliation.
- Add a one-shot Home-ready signal. Home resolves it only after its initial query settles and the data-backed or actionable error view has laid out; returning splash dismissal and first-run overlay fade now wait for that signal.
- Add a lightweight 65 ms stagger / 180 ms native-driver opacity-scale transition to completed stage checkmarks. Preserve the five actual progress states, Reduce Motion, existing progress fill, shimmer, logo and visual styling.
- Add focused policy tests and preserve retry behavior for database/migration errors. No data/schema, app identity/version, native config or dependency changes.
- Verification: 142/142 tests, TypeScript, full ESLint, pnpm content:check (217 packs / 13,609 questions) and Android no-bytecode Metro export (1,853 modules / 3.5 MB JS / 123 assets) passed. Physical release-device visual QA remains pending.

## 2026-11-05 — Fix Android v0.1.3 first-launch seed materialization

- Recorded the owner's physical-device failure in v0.1.3: setup reached **Importing question library** and then showed the retry state. The earlier v0.1.3 APK check established embedded DB payload integrity only; it did not establish that Expo File could materialize the sidecar on Android.
- Fixed the SQLite sidecar destination URI. expo-sqlite.defaultDatabaseDirectory is a raw absolute filesystem path, but Expo File requires a file:/// URI. The app now converts that path explicitly and converts the file URI back to an absolute SQLite path for ATTACH.
- Changed the asset-to-sidecar copy to expo-file-system/legacy copyAsync; its Android native implementation handles packaged raw-resource names as well as file/content/asset URIs.
- Added unit tests for absolute SQLite path ↔ Expo file URI conversion, including rejection of invalid inputs.
- Added the native error detail to the setup retry screen so a remaining release-only failure is visible instead of hidden behind a generic message.
- Bumped app/brand/package version to 0.1.4 and Android versionCode to 5; application ID, EAS project and signing identity remain unchanged.
- Verification: 139/139 tests, TypeScript, ESLint, content:check, 217-pack validation, resolved Expo config, Android prebuild and Metro export pass. Build 040c75b2-0bbd-47b5-b859-cdb7f179f968 (v0.1.4 / Android versionCode 5) finished on 2026-11-05 at 14:59:43 UTC / 20:59:43 Asia/Dhaka. EAS metrics: queue 23m07.529s, worker build 18m48.733s (Gradle 17m19.883s), end-to-end 42m00.902s. APK (https://expo.dev/artifacts/eas/ePmli5F3NH4vc9q1RupboKmJbt2FxkI8YdjbMW54-Jo.apk) is 117,408,124 bytes (~112 MiB); APK SHA-256 980cdfdd216ac588148b8d78a079df6660143a35f793d543b24fc25d8bfab670. Embedded assets/content_seed.db is 23,724,032 bytes and SHA-256 1f26f2eb1ad59b2d3dee7272908bc1e91476452dc1c1035dfb06a60785fbf32e, an exact match for source. ZIP entry CRC, SQLite quick_check, schema user_version 5 and foreign_key_check (0 violations) pass. Payload contains 217 packs, 13,609 questions and 54,436 options. Expo Doctor: 20/21 checks passed. The sole failed check was SDK patch alignment: expo ~57.0.32 (found 57.0.31), expo-asset ~57.0.21 (57.0.20), expo-constants ~57.0.23 (57.0.22), expo-router ~57.0.30 (57.0.29), expo-splash-screen ~57.0.11 (57.0.10). This advisory did not block prebuild, Gradle or APK upload; EAS finished successfully. Align these five package patches in a separate maintenance pass, not by discarding this APK. The owner subsequently installed and verified v0.1.4 on a physical phone and reports that everything works as expected; the v0.1.3 first-import failure is closed for this candidate. Two non-blocking notes are retained for a later grouped pass: a subtle square flash during loading-UI-to-Home transition (possible immediate-render timing; consider a slightly slower fade), and Expo Doctor's 20/21 SDK patch-alignment advisory. See docs/QA_CHECKLIST.md.

## 2026-11-05 — Build v0.1.3 seed-based Android preview

- Bumped app/brand/package version to `0.1.3` and Android `versionCode` to `4` so the seed-based preview can update v0.1.2.
- Renamed the generated seed to `content_seed.db` because Expo Android resource names do not allow hyphens. The `expo-asset` config plugin registers it in native app assets during prebuild.
- Replaced the hidden/testing-oriented SQLite asset-import helper with public Expo Asset + File APIs: download the bundled asset, copy it into a disposable SQLite sidecar, attach for set-based content sync, then detach/delete it.
- Moved seed regeneration to the EAS `eas-build-pre-install` hook. The exact hook was executed locally with Node 22.23.1 before dependency installation and confirmed the 217-pack / 13,609-question seed is current.
- Re-ran frozen install, full test suite (**137/137**), TypeScript, ESLint, whole-catalog validation (217 packs / 13,609 questions / 0 errors), SQLite integrity, host benchmark, resolved Expo config, native prebuild asset-copy check and Android Metro export. The native/exported DB passes SQLite integrity and row-count checks.
- Latest Node host benchmark: **1,419 ms** first seed import / **2 ms** returning sync. These are not Android-device timings.
- EAS internal Android APK build `37cb93c4-74d3-4cca-a708-8b6ee3e01bfd` completed successfully (`FINISHED`) at 2026-11-05 13:32:51 UTC. [Build/install page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/37cb93c4-74d3-4cca-a708-8b6ee3e01bfd) · [APK download](https://expo.dev/artifacts/eas/GbpVc5weeTUfrjGYtI-rQmizgW6eGG52y1xPM2kDdr8.apk) (~112 MiB). The APK-embedded seed was extracted and validated against source SHA-256, SQLite quick_check, foreign keys, schema v5 and 217/13,609 row counts. The owner subsequently installed v0.1.3 on the phone and reported failure at question-library import; v0.1.4 follow-up is recorded above.

## 2026-11-05 — Prepare v0.1.2 correctness preview release

- Incremented the app/brand/package version from `0.1.1` to `0.1.2` and Android `versionCode` from `2` to `3`; retained the application ID, Expo slug, EAS project ID and signing identity.
- Prepared the EAS `preview` profile for an installable internal Android APK containing the 2026-11-05 correctness branch: profile persistence, math rendering/accessibility, exact-paper rules/scoring safeguards and question-quality audit.
- Updated README, current state, task state, handoff, QA checklist and Android release documentation to identify v0.1.1 as historical and v0.1.2 as the current source candidate.
- Resolved Expo config verification passed for version 0.1.2 / versionCode 3. Release-preparation commit: c93c7f3. The v0.1.2 preview was later built successfully as EAS build `af78b85f-7a2b-4fba-b693-532c7d218f8b`; its APK predates the SQLite seed work and is retained as a historical artifact.

## 2026-11-05 — Persist profile data, format math and enforce paper-specific exam rules

- Added read-back verification for profile display-name saves, blur/submit handling and a screen-leave draft fallback; removed internal pack-import logs from the student profile.
- Added a pure math/scientific-notation formatter and accessible rendering in question/option UI. Formatting is display-only; unsupported/ambiguous source text is unchanged.
- Added `totalMarks` to the question-pack/database/session rule model and schema migrations 4/5. Partial verified facts are not treated as complete scoring rules; missing scoring values are never silently zeroed.
- Exact paper practice now requires its own question count and duration. The generic 100-question/60-minute rule is limited to global practice. Unconfigured exact papers offer explicit unscored Custom Practice.
- Researched official 2024–2025 JU/RU/HSTU exam rules. Added partial, source-backed facts only to the 3 matching JU and 5 HSTU packs; kept RU unconfigured because current third-party aggregate captures do not match a complete official 80-question paper.
- Added a read-only quality audit across 217 packs / 13,609 questions. Findings are review candidates, not automatic corrections.
- Added focused tests for profile persistence across a database close/reopen, notation parsing, custom/exact exam plans, partial scoring and audit output. Device verification and new APK build remain pending.

## 2026-11-05 — Replace JSON startup import with a generated SQLite seed (working branch; APK not yet rebuilt)

- Replaced the 217-pack runtime JSON module loading path with a compact generated manifest and a SQLite seed asset built from the canonical JSON packs through the real migrations/importer. The generated database is ignored by Git and regenerated in CI/EAS.
- Added integrity verification for the seed file, schema, foreign keys, pack checkpoints, table counts and empty user-owned tables. The runtime validates seed pack metadata before copying, copies content using set-based SQL, and commits bounded groups atomically with their signatures.
- Added single-flight AppState-aware startup recovery, truthful library-completion state and per-attempt startup metrics. Interruption recovery resumes uncommitted groups on the next launch; continuous Android background execution is not claimed.
- Changed the progress fill from JS-driven layout width to a native-driver translateX transform; retained accessibility and Reduce Motion behavior. Reanimated is not used for this implementation.
- Latest Node 22.23.1 host benchmark: legacy sampled first import 713 ms / projected 7,767 ms; seed full import 1,547 ms; seed returning sync 2 ms. These are host measurements, not Android device timings.
- Verified Expo no-bytecode export: 3.5 MB JS bundle plus a 24 MB hashed SQLite seed asset. The exported asset passes SQLite quick_check, foreign-key check, schema v5, 217-pack and 13,609-question checks. A new EAS APK and physical-device startup tests remain required before release.

## 2026-11-01 — Prepare v0.1.1 internal Android preview

- Bumped the app/brand/package version to `0.1.1` and Android `versionCode` from `1` to `2`; retained application ID `com.admissionbd.app`, EAS project and existing EAS-managed signing credentials.
- Completed an internal-distribution Android APK build from the active JU/HSTU + startup UI branch: EAS build `b4745dc4-0069-4a86-bb5b-234e5f377dfd`, profile `preview`, app version `0.1.1` / Android build version `2`. [Expo build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/b4745dc4-0069-4a86-bb5b-234e5f377dfd) · [APK artifact](https://expo.dev/artifacts/eas/D9pljPNWvlCv1Z9QPKhyeDs0OKW8T5Bo-CmM53iFC30.apk). EAS status `FINISHED` at 2026-11-01 12:19:53 +06:00.
- Checks before build: frozen install; 76/76 tests; TypeScript; ESLint; Expo public config (name, package, version, versionCode and EAS project ID); `git diff --check`.
- The generated APK includes the branded startup screen and the current 217-pack / 13,609-question catalogue. No GitHub release was created. Owner installation and physical-device update/fresh-install QA remain pending.

## 2026-11-01 — Add branded startup setup experience

- Added a responsive, branded Bangla/English startup screen with staged status, question-pack processing progress, a completion transition, accessible progress semantics, reduced-motion support and retry UI.
- Added testable startup orchestration and progress helpers; the generated pack bundle is dynamically loaded only after the setup screen's first layout.
- Preserved the existing SQLite schema, transactional importer, pack data and user-owned local records. This remains a startup gate, not background sync or a claim that Android's single JS bundle is smaller.
- Audit follow-up fixed React Hooks lint violations, added a test for the UI-before-bundle gate, and clarified that progress counts processed attempts rather than successful imports.
- Verification: 76/76 tests, TypeScript, ESLint and Android no-bytecode Expo export passed. Physical-device fresh-install/returning-install verification and a new APK build remain pending.

## 2026-11-01 — Add separate JU/HSTU unverified candidate banks

- Imported 84 JU-U packs / 5,011 questions and 15 HSTU-U packs / 762 questions from the unverified archive; all 5,773 content statuses and 5,563 unverified / 210 unknown answer states remain as supplied.
- Kept candidate banks separate from the existing verified JU/HSTU institutions, using dedicated institution, batch, paper, rule and question IDs. All 99 paper rules remain unconfigured.
- Added 5,502 safe provisional candidates (JU-U 4,780; HSTU-U 722); held 42 repeated-option records and 19 multiple-choice questions out of provisional single-choice scoring.
- Namespaced reused/colliding source IDs and updated all references. Round-trip comparison passed for all 99 packs; 12 exact and 95 same-stem/different-option overlaps were retained without auto-merging.
- Excluded the separate GST_CLUSTER set entirely (3 packs / 287 questions) for a dedicated future import. Bundle now has 217 packs / 13,609 questions; added full SQLite/idempotency coverage and updated project documentation.


## 2026-11-01 — Import Jahangirnagar University and HSTU question banks

- Added 57 Muse AI schema-v1 packs: 50 JU / 1,526 questions and 7 HSTU / 293 questions. The 3 unrelated GST packs in the archive were excluded.
- Preserved question/option/answer content and individual verification states; question-by-question factual verification was not repeated. The addition supplies 1,668 verified single-choice practice-eligible questions.
- Namespaced the shared JU source-document ID for its 24 batch occurrences and updated all linked references; no question or answer data was changed.
- Regenerated the bundle to 118 packs / 7,836 questions and added integration tests for fresh-SQLite import, status preservation, ID integrity and idempotent re-import.
- Validation: all 57 new packs valid with 0 errors / 125 warnings; all 118 packs imported in a fresh database with zero failures. At this initial import checkpoint all JU/HSTU exam rules were unconfigured; the 2026-11-05 research follow-up later added partial verified facts to 3 JU and 5 HSTU records. HSTU historical coverage remains partial.

## 2026-10-31 — Publish Android preview and reconcile release documentation

- Merged PR #2 (`3aa125d4e12cdca1702f976f20c1f60a765923d1`) to `main`; both the PR CI run and merge push CI run completed successfully.
- Published GitHub pre-release [`v0.1.0-preview.1`](https://github.com/itssourov13/bd-admission-app/releases/tag/v0.1.0-preview.1) with `BD.Admission.v0.1.0.apk` (112,443,213 bytes; SHA-256 `da7f928827ae6945eddebedc817dabe2c9b0467240dc0d59ec4a0170d0a14f9d`). EAS preview build ID: `d5e516cd-eefe-44f4-866d-b440ef188da9`.
- Recorded owner-confirmed physical Android installation/verification and observed startup timing. Corrected release status in README, CURRENT_STATE, TASK_STATE, HANDOFF, ANDROID_RELEASE, QA_CHECKLIST and BRANDING.
- The GitHub pre-release is not a Google Play production release. Production AAB, listing/assets, privacy declarations and production rollout remain open.

## 2026-10-31 — Add Play Store-inspired README preview showcase

- Added three branded 1080×1920 (9:16) JPEG graphics for the Home, Varsity catalogue and Profile runtime screens under `docs/assets/showcase/`. Generated abstract artwork is used only as the background; the captured app UI remains authentic.
- Replaced the personal profile display name with `Learner`, and added accessible alt text plus README showcase placement. The visible profile counters are sample local profile state, not product-wide usage metrics.
- Documented that these are README presentation assets, not final Play Console listing assets. Google Play highly recommends four high-resolution screenshots for app recommendation surfaces; capture another genuine screen before final store preparation.
- Verification: 62/62 tests passed, TypeScript typecheck and Expo lint passed, all README asset references resolve, all images are 1080×1920 RGB JPEGs, and `git diff --check` is clean.

## 2026-10-31 — Configure GitHub CI and EAS Android release pipeline

- Added `.github/workflows/ci.yml` for main pushes, pull requests and manual CI runs. It installs the frozen pnpm lockfile, runs tests/typecheck/lint, validates Expo config and exports the Android JS bundle without Hermes bytecode. Follow-up hardening installs pnpm before enabling setup-node's pnpm store cache.
- Initialized and linked EAS project `@sk_king13/bd-admission-app` (`16ba69b8-96d7-4856-a197-77acddebe1ec`) in `app.config.js`; verified the resolved Expo config and `eas project:info`.
- Added `eas.json` preview APK and production AAB profiles and documented cloud build, signing, device QA, Google Play and GitHub Releases in `docs/ANDROID_RELEASE.md`.
- At this initial local-setup checkpoint (before PR #2 was merged), no GitHub workflow run, native APK or physical-device test had yet been completed; the later same-day release entry above records the merged PR, successful CI runs and published preview APK.

## 2026-10-30 — Corrected RU verified-source pack structure and answer dispositions

- Completed the 156-page OCR and rebuilt the 15 RU-V packs from the user-confirmed source. The source was not re-verified question-by-question; all imported source question content and explicit answer states are marked verified as instructed.
- Increased the RU-V import from the intermediate 1,799 single-choice-only build to **1,828 verified source records** by preserving 22 explicit `X` markers as `answerDisposition: no_correct_option` and 6 complete multi-letter keys as `multiple_choice`. These are not coerced into the single-choice practice engine. The engine's RU-V single-choice eligible pool remains **1,800**.
- Final RU-V subject distribution: Physics 383, Higher Mathematics 512, Chemistry 365, Biology 502, ICT 54 and English 12. Existing source paper/set IDs and provenance remain. Old question IDs are reused only when source locators are unique.
- Final exclusion ledger: **154** records (36 written-part, 90 incomplete option sets, 26 missing extracted option text and 2 missing answer markers). Thirty included records with repeated extracted option text are in the separate warning audit; no source text or answer was silently rewritten.
- Final bundle: **61 packs / 6,017 questions** (180 DU + 4,009 separate RU C candidates + 1,828 RU-V verified-source questions). The older RU C candidate bank and both DU packs remain unchanged.
- Verified `replaceExistingPaperContent` semantics and active-catalogue filtering: replacement only removes appearances for the 15 target RU-V paper IDs; question rows and FK-backed bookmarks/session history remain. Historical orphan rows no longer leak into active catalogue/practice queries.
- Latest automated tests: **62/62 pass** under Node 22.23.1. The full final verification record is in `docs/QA_CHECKLIST.md`. Physical Android QA and native APK/AAB build remain release gates. No push performed.

## 2026-10-29 — Import separate RU verified-source bank
- Added 15 schema-v1 packs (1,815 MCQs) from the user-supplied 156-page `RU Question Bank.pdf`, preserving source PDF SHA-256, session/unit/set, PDF page and printed question number. The pack source and extraction report remain external to the mobile bundle.
- Per instruction, imported question content as verified without a separate question fact-check. 1,720 question keys were mapped from explicit answer markers; 95 keys remain `unknown` where markers were absent or unreliable. No key or official RU scoring rule was invented. Another 118 incomplete/non-choice blocks are logged externally instead of being forced into the MCQ schema.
- Created a distinct `RU-V — Rajshahi University — Verified Question Bank` institution (`ru-verified-bank`). Prefixed the old RU institution display name with `UNVERIFIED —` while preserving all 4,009 existing questions and their statuses/content.
- Regenerated the bundle index: 61 packs / 6,004 total questions (180 DU, 4,009 legacy RU, 1,815 new RU-V). Added integration coverage for provenance, source statuses, distinct IDs, idempotent import and a 100-question Standard Exam.
- Original question/key review was intentionally not repeated in this task. Android device QA and native release build remain pending; no push was performed.


## 2026-10-29 — Make RU C candidates usable with provisional practice
- Fixed the gap where all unverified RU candidates were imported but could not start Flash or Standard Exam because both modes only queried the verified pool. Verified-only eligibility remains strict; setup selects a distinct provisional pool when the scope has no verified-eligible questions and displays a warning.
- Added structural candidate filter (single choice, 2+ options, exactly one source-key option, no duplicate normalized option text): 3,991 of the 4,009 RU candidates available provisionally; 18 records with duplicate normalized option text withheld from provisional scoring. All statuses stay `unverified`; no RU marking rules were invented.
- Added provisional warnings in BN/EN, source-key feedback and review rendering, catalogue counts, and result banners; added tests for Flash/Standard provisional sessions and status preservation.
- Verification under Node 22.23.1: 57 tests passed; typecheck, lint and diff-check passed. Native device QA, current-code export, original-paper/answer-key verification, and APK/AAB build remain pending. No push performed.


## 2026-10-29 — RU C Unit Science source collection checkpoint
- Added a dedicated external research workspace for RU C Unit Science Group, including a SHA-256-tracked 265-page third-party scan and page ranges for 14 distinct paper/set variants (2017-2018 through 2024-2025).
- Collected 20 partial public-page snapshots (300 questions) and validated their JSON structure; none is a complete paper and no answer key was independently verified.
- Completed full-page machine OCR over 84 indexed question/key pages and added source/coverage manifests, answer audit trackers, restricted-download leads, and an explicit import readiness report. OCR remains unverified and is not bundled.
- Documented the initial scan/source-discovery checkpoint, missing/restricted years, optional Biology/Mathematics paths and the no-app-import gate. The separate scanned-PDF OCR and partial SattAcademy samples remain review-only; later in this changelog, the external `import-ready/lokkho/` folder is populated with the full paginated third-party source capture. No RU C Unit Science content was copied into the app packs or bundled.


## 2026-10-29 — RU Unit A source census and review samples
- Narrowed RU research scope to Unit A only and removed B/C sample packs from external staging.
- Created a year-by-year ledger for 2010-2011 through 2026-2027 and located twelve third-party session-specific PDF links for 2012-2013 through 2023-2024 plus recent group/shift sources.
- Expanded A-only external staging to eight sample packs with 21 questions and a per-question answer audit; kept unverified/unknown states explicit and did not claim a complete transcription.
- Downloaded and visually reviewed both 7-page 2025-2026 Group 1/2 image-only scans, and validated external sample packs; none was copied into app `data/question-packs/`, no index was regenerated and no RU data was imported or bundled.
- Recorded old 2010-2012 A1-A6 mapping and page-level source review as remaining work.

## 2026-10-28 — Science-first subject filters and scrollable Standard Exam
- Added the shared canonical subject order (Physics, Chemistry, Biology, Higher Mathematics, Bangla, English, ICT), bilingual subject labels, accurate per-subject counts and explicit unavailable/empty states.
- Question Browser now filters by subject while preserving bookmarks, sources, pagination and canonical subject/printed-question ordering. Flash setup supports subject-specific eligible-question pools without inventing content.
- Replaced one-question-at-a-time Standard Exam navigation and numbered question grid with one virtualized, continuously scrollable question list grouped by subject and source order. Options are selectable in place; timer and answer progress remain visible, and Submit is kept at the bottom.
- Added a serialized answer-write queue for rapid select/change/clear actions. Submission drains queued saves before finalization; timeout still finalizes using answers actually persisted by the deadline. Existing SQLite scoring, exactly-once finalization, session deadline and resume behavior are retained.
- Added focused tests for canonical ordering, zero-count subject options, repository question ordering/counts and answer queue ordering/failure recovery.
- Automated verification: 54 tests pass; typecheck and lint pass under Node 22.23.1. Physical Android/device QA remains outstanding.

## 2026-10-28 — Institution-specific exam-pattern requirement
- Documented that question count, duration, section constraints and marking rules vary by institution and paper/session.
- Clarified that the current fixed 100-question/60-minute Standard Exam is an MVP limitation, not a universal rule.
- Added the required pre-release task to wire source-verified paper-specific configuration through the whole exam flow.

## 2026-10-28 — Initial workspace foundation
- Created the independent BD Admission workspace and Git repository.
- Reused/adapted selected UI primitives, theme tokens and mobile configuration from ScholarHub.
- Included the source SDK's Expo Router runtime companion packages and language-aware tab label font selection.
- Created an Admission-specific logo, Bangla/English translation foundation and tab shell.
- Added the versioned question-pack contract, first-pass validator and validator tests.
- Added the project architecture, reuse inventory, data schema, import workflow and QA guidance.
- Replaced the inherited visual direction with navy, emerald and gold; added a custom book/progress mark, launcher icon, adaptive foreground, splash image and editable SVG.
- Centralized brand name, app identifiers, taglines and palette in brand.config.json; app.config.js reads that single source.
- Removed unrelated Clerk configuration from the standalone pnpm setup.
- No real historical question data was imported; no dependency install or Expo build is claimed.

## 2026-10-28 — Domain, database and import checkpoint
- Installed dependencies under Node 22.23.1 (pnpm 11.10.0); pnpm-lock.yaml generated.
- Added versioned SQLite schema (migration 1) in src/db/schema.ts and a SqlDb contract in src/db/types.ts.
- Added pure services: scoring, deadline timer, Flash engine, Standard Exam state, deterministic advice.
- Moved the validator to src/services/questionPackValidator.mjs (CLI wrapper kept at scripts/validate-question-pack.mjs).
- Added transactional, idempotent importer src/services/importer.ts.
- Added node:test suites in tests/ run against a real SQLite engine (node:sqlite).
- Fixed three type errors in the starter screens.

## 2026-10-28 — Application pass (resumed session)
- Committed the previous session's uncommitted catalogue/i18n/pack-index work.
- Added useNow (wall-clock ticker that refreshes on foreground), TextField, Stat.
- Added routes: Institution, Paper, Browse, Flash setup/play, Exam setup/play, Result, History, Bookmarks, Engineering; rebuilt Profile with persisted preferences and real progress.
- Fixed React-compiler lint violations (setState in effects, refs during render) in hooks and screens.
- Added tests/ui-logic.test.ts (translation parity, navigation param handling).
- Recorded verification results in docs/QA_CHECKLIST.md.

## 2026-10-28 — Documentation and verification alignment
- Rewrote README status/setup/verification guidance to reflect the implemented app and its actual release limitations.
- Updated QA checklist with the 46 passing automated tests, typecheck, lint, Expo config, Expo Doctor and no-bytecode Android bundle result; kept device/release checks explicitly outstanding.
- Updated branding, question-pack schema and source-reuse inventory to match the current implementation and independence boundary.
- Corrected architecture state wording and normalized trailing whitespace in DECISIONS.md.

## 2026-10-28 — Initial DU A Unit question import
- Added the 2024–2025 and 2025–2026 scanned-source packs (90 questions each, six 15-question subject sections).
- Preserved source filenames and SHA-256 hashes, paper/session/page/question provenance, and the answer-key state. Three items without a printed answer remain unknown.
- Recorded the printed 60-question/45-minute/+1/−0.25/four-of-six-subject pattern; end-to-end runtime enforcement remains pending.
- Added an integration test for record counts, eligibility, shared institution upsert behavior and idempotent re-import.

## 2026-10-28 — Paper-specific exam pattern support
- Added an optional section-selection configuration to the pack and SQLite rule schema with a versioned migration.
- Standard Exam now uses selected-paper question counts/durations and can require a chosen set of complete subject sections; general scopes retain the 100-question/60-minute fallback.
- DU A Unit now supports selecting four of six 15-question subject sections for a 60-question/45-minute source-pattern practice attempt. Sections missing a verified answer are not selectable.
- Updated setup UI/translation copy to show dynamic count/time and label the publisher-scan pattern as illustrative because it differs from the official DU 2025–2026 notice.
- Added integration coverage for all printed answer keys, migration/import/idempotence, 60-item section distribution, duration and rejection of incomplete sections.

## 2026-10-28 — Document device QA blocker
- Recorded the observed Expo Go SDK mismatch and the exact recovery path: install the SDK 57 Android Expo Go build from https://expo.dev/go or use a dedicated development build.
- Device QA remains open; a successful no-bytecode JavaScript export is not an APK/AAB or proof of on-device behavior.

## 2026-10-29 — RU C Unit Science full source-bank capture and staging
- Captured all currently listed paginated Lokkho C Unit Science source variants: 44 variants, 4,185 source records with source-count reconciliation across all variants.
- Preserved 4,167 usable-option records in external source capture; curated 44 schema-v1 Science-core candidate packs with 4,009 records, held 158 other-subject labels for session review, and logged 18 no-option rows. Downloaded 45 local images/SVGs and verified all 46 curated asset references.
- Validated every pack: 44/44 pass, zero schema errors. All retained content and third-party candidate answer keys remain explicitly unverified; 14 records have exact duplicate option text and remain flagged.
- Updated RU C coverage/import readiness docs and review ledgers. No RU C Unit records were copied into app packs or `src/content/bundledPacks.ts`; answer verification, original-paper comparison and local asset rendering remain release blockers.


## 2026-10-29 — Status audit and fresh automated checks
- Rechecked current Git state: clean `main` working tree, three commits ahead of `origin/main`; no push performed.
- Re-ran 54 automated tests, typecheck, lint, diff check, and validators for both bundled DU A packs; all passed, with zero pack-validator errors/warnings.
- Confirmed the bundle still includes only the two DU A Unit packs; RU Unit A and RU C Unit data remain external and unbundled.
- Updated the current-state, task-state, handoff and QA documents with remaining content-verification, image-rendering, Android-device and release-build gates.


## 2026-10-29 — RU C Unit year-by-year audit-only pass
- Added an isolated year-by-year evidence audit of 4,009 staged RU C Unit Science candidates across 44 packs, with per-question source similarity triage and per-session coverage results.
- Compared against 20 partial SattAcademy snapshots (300 questions) and existing OCR for 14 third-party scan variants; produced 117 high-confidence text matches, 35 answer-text mismatch review flags and 278 high-OCR-similarity leads. These are not official verification.
- Identified 14 duplicate-option question records, 26 exact normalized stem repeats across variants, and 12 discrepancies in legacy year-coverage counters.
- Confirmed 166/166 protected source/candidate/asset/PDF files unchanged. No question files were edited or imported; 0 questions/answer keys were promoted to verified.


## 2026-10-29 — Import RU C Unit Science candidates for browse/review
- Imported 44 schema-v1 RU C Unit Science candidate packs (4,009 questions across 2010–2011 through 2025–2026) while preserving every answer/content status as `unverified`.
- Added 45 local PNG figures, converted source WebP/SVG assets only in the app copy, generated a static Metro asset index, and added QuestionCard local figure rendering without new runtime dependencies.
- Regenerated the pack index to 46 packs total (44 RU C + 2 DU A); added an integration test proving idempotent import, asset paths, preserved verification states and zero RU scoring eligibility.
- Verification: 55 tests passed, typecheck and lint passed, all 46 JSON pack files validate with 0 errors (4,023 expected warnings), Android no-bytecode export passed; 166/166 protected external source/candidate/asset/PDF inputs remained hash-identical.
- Content/answer verification, Android visual QA, and native APK/AAB build remain outstanding. No push performed.


## 2026-10-30 — Rebuild and replace RU verified-source question bank

- Completed OCR for all 156 source PDF pages and rebuilt the RU-V extraction into 15 packs covering the same source paper/set identities.
- Replaced the prior 15-pack / 1,815-question RU-V app import with **1,799 MCQs**. Every included question is marked `contentVerificationStatus: verified` and `answerVerificationStatus: verified`, with four extracted non-empty options and one explicit source A/B/C/D answer marker. Subjects are assigned across Physics, Higher Mathematics, Chemistry, Biology, ICT and English.
- Kept the independent RU C Unit candidate bank (4,009 questions) and both DU packs unchanged. Bundle index remains 61 pack files and now contains **5,988 question records**.
- Added explicit exclusion reporting for 183 source records that cannot be represented as complete single-choice questions from the extraction: written-part, incomplete/missing option text, X, multiple-letter and missing-answer cases. Thirty imported questions with repeated extracted option text are called out in a separate review audit; their source data/status is not silently rewritten.
- Added transactional `replaceExistingPaperContent` support. It clears only current appearances for the target RU-V papers, preserving old question rows and FK-backed bookmarks/session history. Active browsing and practice queries now require a current paper appearance, so preserved historical orphan records cannot leak back into global practice pools.
- Added integration coverage for replacement, stale-question pool exclusion, bookmark/session/answer preservation and verified import status. Verification: 60 tests, typecheck, lint and 61-pack schema validation passed under Node 22.23.1 (0 errors; 4,052 warnings, primarily existing candidate-pack warnings plus repeated source option-text warnings).
- Updated schema, import workflow, README, current-state, task-state and QA documentation. Physical Android QA and a native APK/AAB release build remain outstanding. No push performed.


## 2026-11-13 — Home hero runtime audit (audit only)

- Reviewed supplied Android Home/Profile/Practice Results screenshots and traced the hero CTA and Stat text regressions to NativeWind Pressable callback styling and a missing semantic text foreground.
- Recorded the hero-height growth and the absence of a prior landscape university-cover system; specified a proposed 1024×500 Home cover asset contract.
- Added `docs/audits/HOME_HERO_RUNTIME_AUDIT.md`; full suite passes 234/234 on Node 22.23.1. No app source, assets, dependencies, app identity or EAS/release metadata changed in this audit pass.

## 2026-11-17 — Phase 12 (in progress)
- Added `scripts/archive-lokkho.mjs` and created the verified external RU Lokkho archive (44 packs / 4,009 questions / 45 assets). No app content removed yet. See docs/implementation/PHASE_12_MULTISELECT_VISUALS_RUV_ASPECT_LOKKHO_ARCHIVE.md.

- Phase B (multi-select): shared `answerSelection` module, type-aware `QuestionCard`, Flash explicit submit for multi-answer questions, Exam/Custom toggle, eligibility now admits verified multiple_choice with >=2 correct options (+11 eligible app-wide). New tests: answer-selection, multi-select-flow. See Phase 12 doc and ADR-034.

## JU final polish & import readiness (2026-11-29, branch feat/ju-final-import-readiness-2026-11-29)
- Data-side audit and dry-run only; **no app code, DB, version or build change; nothing imported**. Full evidence: `bd-admission-app-data/ju/final-polish/FINAL_JU_IMPORT_READINESS_REPORT_2026-11-29.md` (backup: `/home/kali/gpt-workspace/backups/ju-final-import-readiness-20261128T183552Z/`, checksums verified).
- Current incoming JU collection: 86 packs / 7,253 Q / 7,253 unique IDs; verified 7,150, unverified 96, unknown 7 (**103 unresolved**, unchanged; earlier "125" not reproducible; external "1,386" is historical). Validator: 0 errors, 138 warnings.
- `ju-a-2010-2011-set2-chemistry-16` type change multiple_choice -> single_choice is justified (verified key is C only; validator requires 2+ keys for multiple_choice).
- Corrected dry-run (`ju_import_dry_run_v2.mjs`, Node 22.23.1): CRLF mapping parser fixed; 5,011/5,011 JU-U targets resolve; bookmarks, session questions/answers and issue report remap; FK clean; legacy JU-U retired not deleted; second import is a no-op. Practice-eligible 1,396 -> 6,841; none of the 1,396 current JU practice questions is lost (the "16" is not reproducible).
- **Blockers (NOT READY):** (1) the three verified JU 2024-25 exam rules arrive `unconfigured` in incoming packs and would be downgraded; (2) current importer rejects 64/86 packs (source-document ownership); (3) extractionNote/explanationSource/explanationVerification not persisted (needs migration v14 + importer change); (4) retirement + remap step not implemented; (5) re-verify steady-state import with pack_signature excluded.
- Next import procedure: restore the 3 rules in staging (or add no-downgrade guard) -> migration v14 (3 columns, `legacy_question_remap`, retire JU-U) + adoption logic + tests -> swap packs in data/question-packs, run scripts/build-content.mjs and validator -> on first run apply the 5,011-row map in one transaction. Rollback: restore pre-migration SQLite copy; fallback invert `legacy_question_remap` and clear `retired_at`.

## 2026-11-29 — Replace JU/JU-U collection with the new JU bank

- Replaced the old 50-pack JU / 1,526-question plus 84-pack JU-U / 5,011-question source with 86 JU packs / 7,253 questions. Preserved the answer-state distribution: 7,150 verified / 96 unverified / 7 unknown.
- Added schema v14 provenance and legacy-cutover ledgers, seed format v2 with the 5,011-row bijective mapping, startup gating and transactional cleanup.
- Restricted question/source owner adoption to the approved JU legacy allowlist; unrelated retired university owners remain conflicts.
- Added historical-schema importer compatibility, genuine V13-to-V14 tests, rollback/retry/ownership/remap/seed-format coverage, and a real-data rehearsal script.
- Updated collection regression tests for the current JU/HSTU/RU and seed counts. Full suite: 333 passed / 0 failed / 1 skipped; typecheck, pack validation, content check, lint and diff checks passed.
- Real-data rehearsal: old JU-U active tables emptied, new 86-pack JU active, synthetic bookmarks/session questions/session answers/issue reports preserved, zero dangling references/FK violations, and second launch was a no-op.
- Added docs/JU_COLLECTION_MIGRATION.md and updated project context/state/architecture/decision/handoff documentation. No production/device DB, app version, Android build, EAS submission, push or deployment was changed by this task.


## 2026-11-29 — ASPECT Master QB independent re-audit checkpoint (in progress)

- Rechecked the external 2026 Master QB archive and its 14,564-question / 58,917-option dataset; audited current app Library and inspected the v0.1.14 APK.
- Identified a duplicate packaged seed DB candidate (two APK entries totalling 15,689,573 compressed bytes) and measured direct-SQL Library DB layout scenarios. These are findings/rehearsals only; no packaging fix or book import was performed.
- Documented preliminary dataset risks, current SQLite/Library implementation gaps and PostgreSQL migration implications in a dated audit checkpoint.
- Figure analysis, final APK-size scenarios, real TypeScript importer rehearsal and final verification remain pending. The audit is not complete or import-approved.
- No app runtime/source, content pack, seed, schema, version, APK or EAS build changed.


## 2026-11-29 — ASPECT Master QB final re-audit and figure-recreation decision

- Recorded the final independent audit: 14,564-question dataset mechanically imports into a fresh Library DB, but rights, source provenance/flag retention, answer gating and figure correctness keep it **NOT IMPORT-READY**.
- Confirmed v0.1.14 packages the same seed DB twice (15,689,573 compressed bytes combined); no fix or APK rebuild was performed. Hermes export failed with SIGILL, so APK savings are not measured.
- Owner decision ADR-043: exclude all 499 supplied ASPECT Master QB extracted PNG crops from app assets and recreate necessary educational visuals independently, prioritising explanation diagrams. Added a dedicated creation/QA policy and updated project handoff/architecture docs.
- No question data, source image, app code, version, seed or release artifact was changed.

## 2026-11-29 - Library platform foundation (checkpoint 1, unreleased)
- Schema v15, LibraryPack v2, book package installer with SHA-256 verification, transactional installation record, purge.
- Tests: book-package (7), schema-v15 (3); JU cutover helper scoped to v14.
- Seed rebuilt at v15. No version bump.


## 2026-12-03 — Store / online-offline architecture audit (documentation only)
- Added a source-backed audit of the requested Store and hybrid online/offline content platform.
- Recorded the existing bundled-seed conflict, university-vs-book package model gap, package asset/Metro limitation, ZIP 200-entry cap, installed-device migration risks, Neon backend constraints, navigation effects and acceptance checks.
- No application code, data, schema, package format, dependency, backend, credential, build, deployment or device state changed. Implementation architecture remains open for the Claude agent.

## 2026-12-03 — Online/Offline Store S4: existing-user adoption and empty bundle policy

- Added generated legacy offer mapping and metadata-only adoption for content already installed by previous app builds. Adoption preserves questions and learner records, respects existing Store removal rows, records exact content fingerprints only on a full match, and leaves unavailable legacy figures as `assets_incomplete`.
- Wired startup maintenance after seed sync and before catalogue sync. Interrupted-install recovery and adoption are isolated; per-offer/step failures are observable and retry on a later launch without blocking usable existing content.
- Production content builds now default to `--bundle none`: 183 source packs are validated but no university collection or publisher-book questions are placed in the fresh-install seed. The test/development `--bundle all` path remains explicit and historical compatibility tests build it in a temporary directory.
- The static Metro registry retains the 668 ASPECT overlay-owned visuals while excluding Store-delivered figures. The 499 excluded original source crops remain excluded.
- JU's Store manifest references a content-addressed legacy remap object covered by the signed catalogue/manifest hash chain. The installer validates the app-supported ID, row count and signature, fetches it only when the old collection exists, and applies it in the same finalisation transaction that reveals replacement papers and marks the offer installed.
- S4 tests: adoption 26/26; installer 35/35; Library/RU compatibility 8/8; JU/ASPECT/build-content compatibility 25/25 (94 focused tests total). Typecheck passed; scoped ESLint passed with 0 errors/0 warnings; content check, question-assets check and diff check passed.
- S4 did not run the full repository test suite, Expo export/build, physical-device QA, object-storage deployment, or production signing-key provisioning. These remain explicitly unverified; full suite and app build checks are scheduled for S7 after S5/S6.
- Architecture decisions: ADR-062 atomic JU Store cutover, ADR-063 adoption semantics, ADR-064 overlay-aware empty bundle. ADR-062 supersedes the initial S2 rejection of manifest-carried JU remap metadata in ADR-060.
