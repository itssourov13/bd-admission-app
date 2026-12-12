## 2026-12-13 — Profile photo confirmation and Android splash branding audit

- Read-only audit of the two supplied screenshots is recorded in `docs/audits/PROFILE_PHOTO_AND_ANDROID_SPLASH_AUDIT_2026-12-13.md`.
- UI-003: the native crop editor shows `CROP`, but this is the crop confirmation, not a missing app-side persistence step. The app automatically normalizes the returned image and commits it to app-private storage + SQLite; successful persistence/replacement and failure rollback are covered by existing tests. The remaining concern is action-label clarity.
- BRAND-001: normal returning cold launches use the Android native icon/background splash; the `BD Admission` app label is already configured, and the in-app SetupScreen already includes the brand name/tagline but is normally skipped for returning users. Android/Expo splash constraints and non-prescriptive options are documented in the audit.
- Focused checks: `tests/profile-photo.test.ts` + `tests/startupUiPolicy.test.ts` = **25/25 passed** on Node 22.23.1 / pnpm 11.10.0. No implementation, build or physical-device test was performed; ADB was unavailable.
- RUNTIME-004 (active Store-download responsiveness) is outside this audit and unchanged.

---

## 2026-12-13 — Agri GST external Store collection

- The content repository added and published the separate gst-agri varsity offer: 7 annual packs (2019–20 to 2025–26), 698 questions / 2,792 options. It is identified as gst-agriculture / GST-AGRI, with the official standalone ACAS logo in brand registry v2.
- Available in the Neon development Store catalogue v4 (11 offers / 968 current content objects). Content remains external in bd-admission-content; the app bundle and SQLite seed were not changed.
- Imported answer/content records retain their verified status. Source explanations were AI-written and were not all independently re-verified; see bd-admission-content/provenance/gst-agri/README.md.
- Content-side verification: 7/7 pack validators clean, CLI tests 23/23, signed catalogue verified and published; deep reconciliation reported zero discrepancies. No app implementation or schema change was required.
- Owner/device follow-up: refresh Store, install Agri GST, restart, then verify Browse and Practice in airplane mode. No app APK/build QA is implied by this content publication.

---

## 2026-12-07 — Profile UX remediation and v0.2.3 metadata

- Audit follow-up (source-level; no device available). Confirmed from source: save-on-leave contradicted Cancel; no keyboard handling in the tab bar; photo removal was instant; the sheet faded while the report sheet slides; target-category save errors were swallowed; the Bengali font followed the app language only; the badge ring colour did not match the Profile gradient; `0.2.2 / 22` was already built.
- Fixed: name editor discards on Cancel/Back/blur; tab bar hides while the keyboard is open; removal confirmation; slide-up sheet with header role; avatar dim while busy; ring colour from `gradients.profile[0]`; target save failure alert; script-aware name font; version 0.2.3 / 23; production `autoIncrement` removed.
- Deferred or rejected: picker-interruption recovery (in-memory only, unreliable); Home avatar; 11 px captions; replacing `Alert.alert` (app-wide pattern); regenerating the local `android/` folder.
- Verification (Node 22.23.1 / pnpm 11.10.0): full `pnpm test` **847 total / 846 passed / 0 failed / 1 skipped / 0 cancelled**; the only skip is the optional RU-V ASPECT staging dry-run because its external staging pack is absent. `pnpm typecheck`, full `pnpm lint` and `git diff --check` passed. Profile UX runtime/device verification is still pending.

---

## 2026-12-06 — Profile upgrade and README showcase refresh

- Profile identity now supports inline display-name editing in the header; the standalone Name card is removed. Existing trimming, 60-character limit, empty-name fallback and SQLite name persistence remain in place.
- Optional profile photos use the gallery-only picker, square crop/resize and app-private `<documentDirectory>/profile/` storage. SQLite migration v22 adds nullable `user_profile.photo_path`, storing only a validated relative path. Replacement commits the new file/reference before deleting the previous image; remove/reconciliation and orphan cleanup are covered by focused tests. Photos remain local and are not part of report/export/network flows.
- README showcase now uses five branded composites, including mandatory latest Home capture `showcase-09.jpg`; old four showcase composites were removed. The banner and README visual/branding documentation were refreshed. Store counts are labelled as device-specific where relevant; no fabricated Home/Profile screen is used.
- Final host verification (Node 22.23.1 / pnpm 11.10.0): frozen install PASS; typecheck PASS; lint PASS; full suite **840 total / 839 passed / 0 failed / 1 skipped** (optional RU-V ASPECT staging dry-run; external staging pack absent); `packs:validate` PASS (182 packs / 15,295 questions / 0 errors / 709 warnings); `content:check` PASS (183 source packs validated / bundle=none / 0 bundled questions; schema v22; SQLite quick_check=ok); question-assets check PASS (737 assets / 730 references / 729 unique / 6 held); `git diff --check` PASS. Focused Profile/photo/migration tests: **45/45**.
- README local reference audit: 55 local image/document links checked, 0 missing. Showcase generator rerun produced byte-identical outputs: five 900×1800 JPEG panels and one 1600×560 banner. Old four-panel showcase files were removed.
- Permission review: Expo config disables picker camera/microphone usage and blocks `CAMERA` / `RECORD_AUDIO`; checked Android manifest source has no CAMERA or RECORD_AUDIO permission. Existing READ/WRITE_EXTERNAL_STORAGE entries are capped at SDK 32. No new native build/merged release APK was produced.
- No Android device/ADB was available; photo-picker/crop, replace/remove, restart persistence and keyboard behavior still require owner-side APK verification.

---

## 2026-12-06 — RUNTIME-003 correction committed locally (host verified; device check pending)

- Store object-tree walks (`scan`, disk-usage measurement, orphan sweep) now yield to the UI and the sweep aborts when a Store job starts; disk usage is single-flight per revision. See `docs/audits/STORE_NAVIGATION_STUTTER_AUDIT_2026-12-06.md`.
- RUNTIME-003 remains **open**: the cause is inferred from host evidence; the owner's release-APK device check has not been done.
- Verification (Node 22.23.1 / pnpm 11.10.0, host only): typecheck PASS; lint PASS; full suite 820 total / 819 passed / 0 failed / 1 skipped (the RU-V ASPECT staging dry-run); content:check PASS (183 packs, bundle=none); `git diff --check` PASS. No Android device, release APK, profiler or logcat was available: no physical-device verification.

---

## 2026-12-06 — Android preview v0.2.2 built, installed and owner-checked

- Version tuple: package / brand / Expo 0.2.2; Android versionCode 22; package com.admissionbd.app; EAS project and Expo slug retained. Version commit: 7bd644b.
- EAS Android preview / INTERNAL build a05faa81-1bce-4bcb-acc2-67d6c7b6ad63 was accepted; submission-time build:view verified the exact Android/profile/distribution/package/version tuple. The owner subsequently confirmed cloud build completion and APK availability. [Build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/a05faa81-1bce-4bcb-acc2-67d6c7b6ad63).
- Owner confirms APK installation and manual device QA PASS for the previously raised issues. Exact handset/Android version and per-case results were not supplied; do not infer exhaustive device coverage. Direct APK artifact URL was not captured here.
- Preflight passed: Node 22.23.1 / pnpm 11.10.0 / EAS CLI 27.11.0; frozen install, Expo config, content check (183 packs), typecheck, lint and diff check. Full implementation suite: 814 total / 813 passed / 0 failed / 1 skipped; not rerun for version-only change.
- Implementation commit 86f35ac, version commit 7bd644b and acceptance documentation commit bc553df are local. No push.
- Internal preview APK only; no production AAB / Play submission.

---

## 2026-12-06 — UI/UX audit remediation committed (host verified; EAS/device QA pending)

- Implementation for all six screenshot-audit findings is committed locally as `86f35ac` on `feat/runtime-benchmark-issue-fixes` (on top of docs checkpoint `58783a8`); no push.
- Home: paired University/Medical and Flash/Standard cards use the fill-aware tappable wrapper and flexible card/text layout.
- Store: refresh now has a visible localized label and busy state; the header action keeps its width. Offer-logo rendering uses an explicit loading/ready/failed lifecycle so fallback monograms are not left behind transparent artwork.
- Profile: Study → Question feedback → Tools & preferences → separate App settings group.
- Store progress: whole-install weighted progress, current stage and download-only byte progress are separately represented. Installer download reporting aggregates completed + in-flight bytes across workers and includes existing ranged-part bytes at the first resumed report.
- Branding: new open-book + spark identity family; theme-specific in-app marks, white-led launcher, Android adaptive foreground and monochrome layer, and light/dark splash assets. The generator reproduces all nine image/SVG outputs deterministically.
- Verification on Node 22.23.1 / pnpm 11.10.0: TypeScript PASS, ESLint PASS, full suite **814 total / 813 passed / 0 failed / 1 skipped**, and `git diff --check` PASS. The sole skip is the optional RU-V ASPECT staging dry-run because the staging pack is absent.
- Local Android export was attempted outside the repository. Metro bundled 2,120 modules, then `hermes-compiler`'s `linux64-bin/hermesc` (ELF x86-64) exited with **SIGILL** on this `aarch64` host (direct `--version` probe also exits 132). This confirms a local host/toolchain architecture mismatch, not an application-code defect. Use the EAS cloud Android build for this tree; it has not yet been run.
- No EAS build of this working tree and no physical-device/emulator visual QA. EAS preview v0.2.1 predates these changes and is not evidence for them.
- Full implementation and verification record: `docs/audits/UI_UX_VISUAL_ISSUE_AUDIT_2026-12-06.md`. Host checks pass; EAS cloud build and physical-device visual QA remain pending.

---

## 2026-12-06 — UI/UX issue audit handoff (read-only)

- Audited eight owner-supplied screenshots against the Home, Store, Profile, progress, branding and shared UI source on `feat/runtime-benchmark-issue-fixes` at `f3db1f3`.
- Confirmed unequal Home card pairs, icon-only visible Store refresh, current Profile group order and the BrandLogo fallback-under-artwork layering risk. The Profile request is interpreted as Study → Question feedback → Tools & preferences → separate Settings group at the bottom.
- Store percentage finding is a metric-scope clarity issue, not a proven arithmetic defect: the percent is weighted overall install progress while MB/total is download-only. The existing phase progression test covers monotonic overall progress.
- App-owned in-app logo uses one fixed mark across themes. Contrast limitation is source-backed; a premium white-led redesign remains an owner design preference, not a settled brand decision.
- Audit report: `docs/audits/UI_UX_VISUAL_ISSUE_AUDIT_2026-12-06.md`. No app code, content, assets, tests or dependencies changed. Device QA/build/full suite were not run for this read-only audit.

---

## Current release checkpoint — 2026-12-06 — Android preview v0.2.1

- Release metadata is aligned: package/brand/Expo `0.2.1`, Android `versionCode 21`; application ID `com.admissionbd.app`, slug `bd-admission-app`, EAS project ID and existing signing identity retained.
- EAS accepted Android `preview` / `INTERNAL` APK build `7e3ebbee-1ef9-45ad-88d8-aa8a4eec0a36`; live `build:view` verified `IN_PROGRESS` and exact version/package tuple. [Build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/7e3ebbee-1ef9-45ad-88d8-aa8a4eec0a36).
- 31.5 MB source archive uploaded in 1m 25s with the documented pseudo-TTY wrapper. Existing remote Android Keystore reused. Preview environment loaded Store and Telegram public runtime configuration.
- Node 22.23.1 / pnpm 11.10.0 preflight: frozen install, version assertion, Expo public config, content check (183 packs), TypeScript, lint and `git diff --check` passed. Full suite not rerun for this version-only release prep.
- EAS acceptance is complete; APK artifact/build completion and physical-device install QA remain pending. No production AAB/Play submission, push or merge.
- Release record: `docs/ANDROID_RELEASE.md`; build procedure: `docs/ANDROID_BUILD_GUIDE.md`; release verification matrix: `docs/QA_CHECKLIST.md`.

---

## Current checkpoint — 2026-12-06 — Runtime performance and Store asset-index optimization

- **Runtime cache:** added a per-connection content epoch and bounded in-memory query memoization. Catalogue writes invalidate derived aggregates; user-owned writes do not.
- **Pool index:** active questions are classified once per content epoch using the same eligibility/provisional SQL predicates as the fallback. Book/retry scopes and narrow paper scopes keep their SQL behaviour.
- **Home/warm-up:** Home first paint uses lightweight catalogue size; eligibility is deferred after interactions. Startup and Store changes warm the shared index while the UI is idle and no Store transfer is active.
- **Store figure resolver:** install/remove checks are scoped to the changed offer and offers sharing its figures. Catalogue-only sync skips file checks. Missing files are reported independently from status transitions so an already-incomplete offer cannot leave a stale URI in the resolver.
- **Sequential host benchmark:** original cold journey 1,660.6 ms; current cold 293.3 ms, warmed 52.1 ms and revisit 14.6 ms. Home first paint 120.2 → 19.8 ms. Android device timings were not measured.
- **Store host benchmark:** at 15,000 base assets, dense install 50,160 → 8,475 file operations; sparse install 45,660 → 1,350; metadata-only catalogue sync and removal perform zero file stats in the measured topology. Integrity-triggered full rebuilds intentionally retain more work. Host time depends strongly on yield mode; see the audit report.
- **Verification (Node 22.23.1 / pnpm 11.10.0):** full suite **787 total / 786 passed / 0 failed / 1 skipped / 0 cancelled**; typecheck, lint, content build/check, generated manifest check, question-asset check, Expo public config, Android no-bytecode export and diff check all exit 0. The one skip is the RU-V ASPECT staging dry-run (external staging pack absent).
- **Screen review finding:** Exam Setup still calls getPaperRule once per paper for a multi-paper selection. This N+1-shaped lookup is deferred; no broad screen refactor was added.
- **Limitations:** host-only performance results; no Android device/emulator QA. The local CI-equivalent workflow passed, but hosted GitHub Actions was not dispatched because the current changes are uncommitted/unpushed. No push or merge performed.
- Full methodology and results: audits/RUNTIME_PERFORMANCE_AUDIT_2026-12-06.md.

---

## Current checkpoint — 2026-12-06 — Premium UI/UX upgrade

- **Navigation:** four root tabs Home · Library · Store · Profile (`ROOT_TABS`); varsity/medical hidden (`href: null`). See ADR-077 and ARCHITECTURE "Navigation and shared UI kit".
- **UI kit:** shared `Tappable`, `IconTile`, `ListRow`/`RowGroup`/`SectionHeader`, `TabHeader`/`HeaderAction`/`FilterPill`/`SearchField`; Reanimated values use `.get()`/`.set()`.
- **Host verification (Node 22.23.1 / pnpm 11.10.0: `pnpm typecheck` exit 0; `pnpm lint` exit 0 (no errors or warnings; the 4 `react-hooks/immutability` errors in AppTabBar/Tappable are resolved); full `pnpm test` **751 total / 750 passed / 0 failed / 1 skipped / 0 cancelled, exit 0**; `git diff --check` clean. Not performed: Android build, physical-device or emulator visual QA (no ADB on this host).**
- **Gate note:** the host's default `/usr/bin/node` (v24.19.0) has no TypeScript support, so `node --test *.ts` fails to load every file. Run gates with the pinned Node 22.23.1 (`.nvmrc`, via nvm).
- **Not claimed:** on-device/emulator visual QA of the new screens, Android performance.

---

## Current checkpoint — 2026-12-05 — Branding and Neon migration

- **Neon:** migration 004 applied to bd-admission / development (br-wandering-queen-bidiwu5f) / bd_admission; checksum d546a62439cdd46a07eacc2a2a6f04723437cddaf03609f01ca62c10bda6c7a2. Registry v1 is registered: 5 institutions, 1 publisher, 6 logos and 2 publisher-linked offers. Development Store catalogue v2 is published; 869 content objects and all 8 release files are verified. Production was not written.
- **App branding:** university/publisher logo files and legacy static maps removed from `assets/`; app identity assets under `assets/brand/` are preserved. The offline seed carries identity metadata only. Registry-delivered, hash-verified logos render from app-private storage; monogram/category fallback covers missing/bad files. See `docs/store/BRANDING.md` and ADR-075.
- **Store navigation:** university Open targets the Varsity tab and selects the parent institution group (ADR-076).
- **Development Store publication:** signed catalogue v2 / 9 offers / 869 content objects published on 2026-12-05. Bucket contains 877 expected files (869 objects, 7 manifests, 1 catalogue). bdc inspect confirms the release and file verification; deep reconciliation passes with zero missing, mismatched, unregistered, DB-mismatched, unverified or orphaned entries. Registry-delivered university/publisher logos are available after Store refresh.
- **Host verification (Node 22.23.1 / pnpm 11.10.0):** app typecheck PASS, lint PASS, full suite **748 total / 747 passed / 0 failed / 1 skipped**; Android no-bytecode Metro export PASS (4.4 MiB JS bundle; not an APK/AAB); content suite **23/23 passed**, `bdc validate` **9 offers / 869 objects**, signed catalogue v2 independent verify PASS, register dry-run PASS; both repositories `git diff --check` PASS.
- Issue 4 Home/Profile performance profiling remains deferred. Physical Android visual/logo rendering QA is not claimed; this host has no ADB/device attached.

---

# Current checkpoint — 2026-12-04 (v0.2.0 EAS preview submitted)

## Android release and Telegram relay — 2026-12-04

- Release metadata in the submitted source: package / brand / Expo `0.2.0`; Android `versionCode 20`; application ID, Expo slug and EAS project identity unchanged.
- EAS Preview build `3a3d3c48-bf6a-49f7-ab75-8d53092e6ca4` was accepted and `build:view` verified status `IN_QUEUE` with Android / `preview` / `INTERNAL` / `com.admissionbd.app` / `0.2.0` / `20`. This confirms submission only; no finished APK/artifact or device QA is claimed.
- Neon production Function `tgreports` deployment #2 is completed. `/health` returned HTTP 200 with `configured: true`. Read-only Telegram preflight verifies `@BDAdmissionReportBot` is an administrator of `@BDAdmissionCommunity` and can post; no public test document or real report delivery has been performed.
- EAS Preview environment has `EXPO_PUBLIC_STORE_BASE_URL`, `EXPO_PUBLIC_STORE_PUBLIC_KEYS` and `EXPO_PUBLIC_TELEGRAM_REPORT_URL`. The Store URL/key target the development Store only; the production Store bucket remains empty and production Expo variables are untouched.
- Existing EAS Android Keystore was reused. No full test suite was rerun, per owner request; prior full-suite baseline remains 739 / 738 passed / 0 failed / 1 skipped and focused regression baseline 99/99. `git diff --check` passed before EAS submission.
- Next: wait for EAS cloud completion only if requested, install the APK when available, complete device/offline and Telegram delivery QA; the current build host has no ADB/attached device. GitHub content-repository token/private-repo follow-up and AUD-09/AUD-11/AUD-12/AUD-14/RUNTIME-002 remain separate.

## Audit remediation — 2026-12-04 (implemented locally, not pushed)

Fixes for AUD-01…AUD-08, AUD-10 and AUD-13 are in the working tree/commit on `feat/external-content-root-2026-12-04`; see [docs/audits/AUDIT_REMEDIATION_2026-12-04.md](audits/AUDIT_REMEDIATION_2026-12-04.md). AUD-03 now stages new books on the `book`, `libraryPack` and `archive` Store paths, enforces exact question-count equality, and preserves an existing `bundled`/`installed` state; updating an already-installed book remains visible before offer finalisation (deferred, architectural). ExamClock refreshes its `onExpire` ref in an effect (React Hooks lint clean).

Verified on this implementation (Node 22.23.1 / pnpm 11.10.0, final candidate tree based on 76af914; committed locally after verification): full app `pnpm test` **739 total / 738 passed / 0 failed / 1 skipped / 0 cancelled, exit 0** (the one skip is the RU-V ASPECT staging dry-run: external staging pack absent); `pnpm typecheck` exit 0; `pnpm lint` exit 0 with no errors or warnings; `packs:validate` 182 packs / 15,295 questions / 0 errors / 709 warnings; `content:check` 183 source packs validated / 0 bundled; `question-assets:check` exit 0; Telegram relay `pnpm test` 63/63, relay typecheck exit 0, relay `bundle:check` exit 0; `npx expo config --type public` exit 0; standard bytecode-enabled `pnpm export:android` failed when the local Hermes bytecode compiler exited non-zero, but the documented no-bytecode Android JS export succeeded to `/tmp/bdv/export-out` (2,108 modules, 82 assets, 4.5 MiB JS bundle, 14 MiB output; not an APK/AAB); `git diff --check` exit 0; `.github/workflows/ci.yml` parses as YAML and `tests/ci-workflow.test.ts` passes (actionlint is not installed). Audit report SHA-256 unchanged (`114d424f6059c171a8e6b7d1ca0d47409ce33637b5a7f39a26bc1e29c9ebdc4d`). Focused Store/Library/archive/UI/CI remediation regression group: **99/99 passed**.

External setup checkpoint (2026-12-04): Neon project `bd-admission` is connected. The production branch migration `001_telegram_report_relay.sql` is applied and verified (tables `schema_migrations`, `telegram_report_items`, `telegram_report_requests` and required indexes). Neon development Store v1 is publicly reachable (HTTP 200) and its local signed tree verifies: 9 offers / 862 objects / signature OK. EAS Preview variables `EXPO_PUBLIC_STORE_BASE_URL` and `EXPO_PUBLIC_STORE_PUBLIC_KEYS` are now configured and verified by name; they point only to the development Store. Production object bucket is empty; no production Store endpoint/key is configured.

Still open: add GitHub `CONTENT_REPO_TOKEN`; wait for EAS build `3a3d3c48-bf6a-49f7-ab75-8d53092e6ca4` to finish and install its APK; complete physical Android UI/offline QA and one explicitly approved Telegram test-document delivery. The build host has no ADB/attached device. AUD-09, AUD-11, AUD-12, AUD-14 and RUNTIME-002 unchanged.

## Full-project deep audit — 2026-12-04

**Status: AUDIT COMPLETE — read-only.** Report: [docs/audits/FULL_PROJECT_DEEP_AUDIT_2026-12-04.md](audits/FULL_PROJECT_DEEP_AUDIT_2026-12-04.md).

- Priority gates at audit time: add a pinned external content root to GitHub Actions and verify the Expo-hosted EAS Preview Store URL/public-key variables before another cloud APK build. The Preview variables have since been verified and the v0.2.0 build was accepted; the content-root gate is now closed with an exact content commit pin in `.github/workflows/ci.yml` (see `docs/store/CONTENT_ROOT.md`). The pin was advanced to the curated RU content commit after CI exposed a stale snapshot.
- Medium findings at audit time: make Store-delivered book validation/visibility atomic, reduce screen-level timer invalidation, and harden relay rate admission against UUID rotation/concurrent requests. Subsequent remediation serialized relay admission with a Postgres advisory lock before the production Function deployment; other findings remain tracked below.
- Lower-priority UI/runtime follow-ups: book removal atomicity, fixed tab-bar inset, exam Flag/Clear layout, timeout retry, History/Bookmarks caps, and Reader save feedback. Device QA remains owner-pending.
- No application code/config/data/tests were changed by the audit itself; the already-recorded test verification was not rerun. The later 2026-12-04 release checkpoint above supersedes its EAS/deployment status: the relay is deployed and v0.2.0 is queued, while physical-device QA remains pending. RUNTIME-002 remains owner-deferred as recorded in docs/RUNTIME_ISSUES.md.


**Canonical content source:** the sibling repository `bd-admission-content` (branch `main`, local commits only; GitHub currently reports it *public* — the owner must make it private before any push). The app repository contains **no production question packs, books, figures, overlays or Store collections**; only code, the publisher/validators, and small synthetic fixtures (`tests/fixtures/`, temporary per-test fixtures).

**Delivery path:** `bdc validate → build --sign → verify → register → upload → publish → reconcile` (content repo) reuses the app's S7 publisher via `APP_ROOT` and publishes a signed Ed25519 catalogue, versioned manifests and SHA-256 content-addressed objects to an S3-compatible bucket with Postgres release metadata. The app downloads through the signed Store, verifies catalogue signature, manifest hashes and object SHA-256 before install, and writes questions, books and overlay placements to local SQLite and figures to app-private storage. After installation the app works **offline, including after restart**; the Store is optional and never required at startup.

**Neon development Store v1 (published, development branch only):** catalogue v1, key id `bd-admission-dev-2026`, 9 offers, 862 content objects / 870 files under `v1/`, region `aws-ap-southeast-1`. Signature verified; deep reconciliation clean (870/870, all discrepancy counts 0). No production project, bucket or catalogue exists or is approved.

**ASPECT Master QB 2026:** delivered as Format-2 book parts + overlay document + 668 independent figure objects (662 placed / 6 held); RU-V is a separate offer. The static `require()` image registry and generated overlay modules were removed; placements load from SQLite overlay rows. Answer/content verification, practice gates and rights status are unchanged and independent of figure presence.

**Content-root resolution for tooling:** `--content-root`, then `CONTENT_ROOT`, then the sibling `../bd-admission-content` (see `docs/store/CONTENT_ROOT.md`). Normal app build, lint, typecheck and runtime do not read the deleted `data/` directory.

**Cleanup:** 933 tracked `data/` files were removed from the app (staged, then committed on `feat/external-content-root-2026-12-04`); the Python authoring tools (`figure-masters`, `quality-triage`) moved to `bd-admission-content/tools/authoring/`; `data/dev-fixtures/README.md` moved to `tests/fixtures/README.md`. The app's ignored `.env.local` (a symlink to the content repo's secrets file) was removed; the app needs no Neon, AWS or database variables — only the public `EXPO_PUBLIC_STORE_BASE_URL` / `EXPO_PUBLIC_STORE_PUBLIC_KEYS` at build time. Secret files stay outside Git.

**Full host verification (2026-12-04, Node 22.23.1 / pnpm 11.10.0):** current app baseline badd83e full pnpm test: **721 total / 720 passed / 0 failed / 1 skipped / 0 cancelled**, exit 0. The sole skip is the optional RU-V isolated staging/dry-run test because its external staging fixture is absent. App typecheck, lint, packs:validate (182 packs / 15,295 questions / 0 errors / 709 warnings), content:check (183 source packs validated / 0 bundled), question-assets:check (737 assets, 6 held, 668 overlay asset records checksum-verified), and git diff --check all pass. Companion content repo baseline 6e4b668: pnpm test 23/23 and Python figure-master tests 8/8; bdc validate passed (9 offers / 862 objects). Telegram relay backend: 61/61 tests and TypeScript check passed. Detailed evidence and log paths: docs/audits/FULL_TEST_VERIFICATION_2026-12-04.md. Reproducible signed Store build evidence remains in the preceding migration checkpoint.

**Not done / owner-only:** EAS APK/AAB build, physical-device installation and offline QA, making the GitHub content repo private before any future push, and any production Neon/bucket/catalogue. The full host test suites are now complete; no push was performed.

**Commits (local, not pushed):** App branch feat/external-content-root-2026-12-04: implementation commits 2245dd9, ee00137, 4fbcd9f, followed by the hash-recording docs checkpoint and this full-test documentation update. Content branch main: implementation commits 8fde2c8, ed243b5, 241ca73, 3b13849, followed by the hash-recording docs checkpoint and this verification update. Check each repository's git log for its current HEAD.

> Everything below this line is **historical**. Historical record — written before the 2026-12-04 content-repository migration; paths such as `data/question-packs/` refer to the old app layout (now `<CONTENT_ROOT>/data/...` in `bd-admission-content`).

---

## 2026-12-03 — Online/Offline Store S0–S7 implementation completed (host verified)

The Store implementation is complete through S7 and committed locally. The app remains offline-first: the Store does not require a network connection for startup, already-installed content or offline practice. A signed static catalogue can be configured at build time, but no production endpoint, bucket, signing key or catalogue is provisioned in this repository.

- S0–S7 commits: dce9e45, b768064, d656b8a, f2fdd7c, ac243b0, 0a97e31, e33bfc4 and e457699.
- Full suite: 683 total / 682 passed / 0 failed / 1 skipped. The only skip is the optional external RU-V ASPECT staging-pack test.
- Typecheck, lint (0 errors / 0 warnings), pack validation (182 packs / 15,295 questions / 0 errors / 709 warnings), content check (183 source packs validated / 0 bundled), and asset checks (737 assets / 730 refs / 729 unique / 6 held / 668 overlay records verified) pass.
- Temporary development publisher validation: signed tree with 8 offers, 6 manifests and 160 objects; deterministic rebuild, normal verifier pass, wrong-key rejection, independent Ed25519/tamper verification and 160/160 object hash matches with zero orphans.
- Android Expo export: successful no-bytecode export to /tmp/expo-export (750 assets, 4.9 MiB Android JS bundle, ≈27 MiB output). This is not an APK/AAB build.
- S7 adds bounded same-size corruption detection (ADR-069). Physical-device QA, live hosting, production key provisioning and deployment remain outstanding.
- Guides: docs/store/RUNTIME.md, docs/store/BACKEND.md and docs/store/PUBLISHING.md.

---

## Latest baseline — University question formatting remediation (2026-12-03)

**Status: Host baseline verified; evidence-gated findings remain recorded; Android visual QA not performed.**

- Implemented shared display-only math/notation handling for nested scripts, vectors/accents, selected LaTeX, roots/fractions inside script groups, scientific notation and clear chemical-formula spacing.
- Implemented a shared figure-description fallback for written [image: ...] markers without bundled files. The UI labels the description as a figure fallback and does not invent artwork.
- Added regression tests for plain notation, learner-view classification/scanning, figure marker splitting and advanced math formatting.
- Full suite: 570 total / 569 passed / 0 failed / 1 skipped (optional RU-V staging pack absent). Focused remediation tests: 42/42. TypeScript and full ESLint pass; ESLint is 0 errors / 0 warnings.
- Pack validation: 182 packs / 15,295 questions / 0 errors / 709 warnings. Asset check: 737 assets / 730 references / 729 unique / 6 held; 668 overlay records checksum-verified. Content build/check: 183 packs / 17,123 questions / 42.14 MiB seed; up to date.
- Latest learner-view scan: 183 packs / 17,123 questions; 0 confirmed display defects. Remaining candidates: 57 university + 20 RU-V chemical-formula fields; 5 university + 15 RU-V Bangla caret fields; 6 truncated-math fields. Figure fallback: 16 fields / 5 questions.
- No question-pack or RU-V Library source text, options, keys, provenance, statuses or gates were changed. RU q024/q052 figure records remain held.
- Report: docs/audits/QUESTION_FORMATTING_REMEDIATION_BASELINE_2026-12-03.md. Candidate findings must remain unchanged until their exact fields are supported by original-paper/page evidence or another source explicitly accepted for that field.
- Implementation commit: 1cad5d2 (fix: complete question formatting display remediation). Documentation closeout is committed separately. Android build and physical-device visual QA were not run; no push.

---

## Initial formatting audit — 2026-12-03 (historical; superseded by the latest baseline above)

- Added `docs/audits/QUESTION_FORMATTING_SCAN_2026-12-03.md`. Scan covers 182 university packs / 15,295 questions, the separate RU-V Library pack / 1,828 questions, the 58-report intake and current rendering code. External ASPECT Master QB was checked separately as secondary evidence.
- Confirmed visible problems remain: 15 lowercase `[image: ...]` option placeholders across 4 CU questions with no option assets; broken isotope subscript output; raw unsupported vector, overline, bullet and structured-math commands; plain-text scientific exponents and split chemical formulas; Bangla caret OCR artefacts.
- Static counts: 68 university questions with at least one selected unsupported math macro; 55 questions with a scientific-exponent spacing candidate; 109 questions with a spaced-chemical-formula candidate (heuristic, not all confirmed). Bangla caret signals: 4 university records and 14 RU-V Library records. Six malformed inline math-openers remain low-priority review candidates.
- 44 uppercase `[IMAGE:...]` stem markers are correctly paired to existing asset files and stripped by `QuestionCard`; these are not the same issue as the lowercase CU option markers.
- Examples confirmed against actual renderer output: RU 2025–26 C Unit Physics Q027 isotope options (`_{29}` stays literal), RU 2024–25 Physics Q009 vector macros, and RU 2025–26 ICT Q002 `\bullet` / `\overline`. Q017 `\Delta` now displays as `Δ`.
- This was read-only: no pack, Library data, renderer code or seed was edited. The audit records that the earlier implementation did not include a full question-by-question formatting correction pass. See the audit for exact question IDs, sample strings and repair order.

---

## 2026-12-03 — University remediation checkpoint (pipeline implemented; content held)

Status: Renderer improvements and the safe figure/edit pipeline are implemented; question-content remediation is not complete. All pack-level edits remain held pending source evidence/review.

- The 2026-12-03 issue intake contains 58 unique reports: RU Varsity 54, JU 1, DU 1, ASPECT Master QB Library 1, RU-V Library 1. The university source scan covers 182 packs / 15,295 questions / 154 candidate findings (130 at review severity or higher); these are review candidates, not confirmed defects.
- Shared renderer hardening is implemented and committed in the existing baseline a717e93: measured image fit/shrink constraints for stem, option and explanation figures; display-only capture-marker removal; display-only LaTeX/math symbol fixes. These improve rendering but do not correct all source question formatting/content.
- The committed university figure pipeline (commit `3b2a3fa`) includes manifest validation, deterministic SVG/master-to-WebP build, guarded edit ledgers, collision checks, and read-only quality triage. RU Physics q024 and RU Chemistry q052 redraws remain held with technical + subject review pending; their pending ledger is dry-run only and neither WebP is referenced by a question pack.
- Source evidence: no original RU/JU/CU/HSTU paper PDFs/page images were found locally. ASPECT Master QB is a secondary transcription only. Cross-check of 125 candidates: 11 duplicate-option candidates corroborated as identical in ASPECT; 8 differed under same-university/subject matching (low-confidence candidates); 99 had no qualifying match. No source pack question, option, answer key, explanation, ID, provenance, verification status or practice gate was changed. See docs/audits/UNIVERSITY_SOURCE_EVIDENCE_LEDGER_2026-12-03.md.
- Pipeline tests: 52 JS tests passed; Python figure-manifest tests: 8 passed. Figure build output is byte-deterministic; manifest sync is byte-idempotent; pending q024/q052 ledger dry-run passes its two identity-guarded edits without writing.
- Full verification on Node 22.23.1 / pnpm 11.10.0: pnpm test = 555 total / 554 passed / 0 failed / 1 skipped (expected: optional RU-V staging pack not present); typecheck, lint, packs:validate, question-assets:index, question-assets:check, and git diff --check pass. Pack validator: 182 packs / 15,295 questions / 0 errors / 709 warnings. Asset check: 737 assets / 730 refs (729 unique) / 6 held; 668 ASPECT records checksum-verified; 2 university figure manifest records, 0 placed, both held.
- pnpm content:build and pnpm content:check pass: 183 packs / 17,123 questions / 42.14 MiB local SQLite seed; check reports up to date. Non-fatal Node warnings: experimental SQLite API and module-type reparse for src/services/libraryPackValidator.ts.
- Not performed: Android export/build or physical-device visual QA. No remote push/deploy. The current remediation work is committed locally in `3b2a3fa`; review later formatting fixes separately before any additional commit.

---

## 2026-12-03 — Automatic Answer-Key presentation (implemented locally; device QA pending)

- Every revealed answer uses a prominent, localised summary before the explanation: verified single/multiple/no-correct-option labels, or an amber unverified source cue where the existing surface allows it. Unknown/missing keys with no mapping remain silent.
- **Known deferred limitation — RUNTIME-002:** Library `showSourceKey` currently can show an amber cue for an unverified Master QB record even when its persisted answer exceptions include `conflicting_key` (23 mapped conflict records confirmed). The shared renderer does not yet receive the persisted answer-exception metadata. Owner deferred this correction to a later task; do not interpret the amber cue as a verified/correct answer in those cases. See `docs/RUNTIME_ISSUES.md`.
- Works through shared `QuestionCard` for university packs and Library books (RU Question Bank, ASPECT Master QB 2026 and future compatible packs); an available key is shown even when no explanation exists. Publisher-neutral.
- Duplicate answer lines removed (Flash, multi-select panel, old source-key line). No data, schema, dependency, version or scoring change.
- Host checks: focused answer-summary tests 12/12; wider focused group 96/96 (Claude-reported); typecheck and lint independently rerun and clean on Node 22.23.1. Not run: full suite, Android export/build or device QA.


## 2026-12-03 — Browse re-select fix and Contents UX redesign (implemented; device check pending)

- BRW-01 and TOC-01 are fixed in the shared Browse and Library Contents components; implementation evidence and acceptance details are in `docs/CHANGELOG.md`, `docs/ARCHITECTURE.md`, and `docs/library/BOOK_READER.md`.
- Browse ignores a same-value subject selection before entering loading. Contents branch rows expand/collapse on body tap and use an explicit Open action for navigation; leaf rows open directly. The model is hierarchy-agnostic and supports future compatible imports.
- Automated verification: full suite 487 total / 486 passed / 0 failed / 1 expected skip; focused related tests 31/31; TypeScript and `pnpm lint` passed.
- Physical Android build/device/visual QA remains pending. No schema, content, dependencies, version, or release artifact changed.

---

## 2026-12-01 — v0.1.15 Android preview built, installed and owner-checked

App/package/brand metadata is `0.1.15`, Android `versionCode 15`; source commits `4d02468` (ASPECT visual integration) and `8079a3f` (version bump). EAS accepted preview build `367d7ea0-2553-4edf-b4c5-1c8275484294`; the initial `build:view` snapshot was `IN_PROGRESS` at 2026-12-01 11:30:10 Asia/Dhaka. The owner subsequently confirmed the APK was built, installed and the app checks performed are working. This supersedes the earlier device-QA-pending note. No later EAS `build:view` response or APK URL was captured, so build completion/installation is recorded as owner-reported. Overall manual smoke QA is PASS; detailed device/case matrix, all-668 image certification and explicit airplane-mode coverage are not claimed. No production AAB/Play release. See `QA_CHECKLIST.md`, `ANDROID_RELEASE.md` and `audits/LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md`.

## 2026-12-02 — Future cloud backend provider audit (Neon vs Supabase)

- Audited the actual app architecture and current Neon/Supabase official product documentation/pricing. Current app remains Expo SDK 57 + SQLite schema v17, offline-first, with local question/practice data, learner state and installed book packages; no account or general cloud sync backend is implemented.
- **Recommendation:** Neon PostgreSQL + Neon Functions + Managed Better Auth + Neon Object Storage as the preferred future backend. Keep SQLite as the local operational store; use Postgres for account-linked cloud state/sync metadata/catalogue, Functions for APIs/Telegram, and Object Storage for book ZIPs/assets.
- Supabase remains stronger for mature integrated Realtime and a turnkey Expo BaaS. Neon Realtime is currently Beta, so future sync correctness should use an explicit outbox/cursor API (or evaluate PowerSync later), not depend on Neon Realtime.
- Exact provider quotas, technical trade-offs, future sync model and staged adoption guidance: `docs/audits/NEON_VS_SUPABASE_FUTURE_BACKEND_AUDIT_2026-12-02.md`; proposed ADR-052 added to `docs/DECISIONS.md`.
- This is an architecture recommendation only. No Neon/Supabase project, database, auth, function, storage bucket, migration or code was provisioned/changed.

---

## Historical audit snapshot — Direct Telegram question-report send (2026-12-02; superseded by implementation below)

- Owner observation confirmed: question reports are saved locally and shared only through the OS Sharesheet today; there is no direct Telegram delivery path.
- Audit recommendation: add a separate online-only **Send to Telegram** action through a private HTTPS relay + server-side Bot API `sendDocument` (versioned JSON attachment + short caption). Keep report capture/storage offline-first and retain manual Share JSON as fallback. Do not bundle a Bot token in the APK; do not ZIP a single JSON report.
- Keep delivery status separate from `exportedAt` (which only means the Sharesheet was opened). Require clear destination/privacy consent; keep retries safe and deduplicated. Future online sync should remain an additive adapter/outbox over local SQLite.
- Detailed evidence, source trace, Telegram API constraints, performance findings and Claude-agent acceptance checklist: `docs/audits/QUESTION_REPORT_DIRECT_TELEGRAM_SEND_AUDIT_2026-12-02.md`.
- **Audit only:** no app code, schema, dependency, version, APK or server changed; no bot/delivery test was performed. The actual `BDAdmissionCommunity` chat type and bot permissions still need owner confirmation.

---

## Historical checkpoint — ASPECT Master QB visual integration (2026-11-30; superseded by v0.1.15 owner QA)

The 668 regenerated WebP assets are integrated through a bundled offline asset overlay. Runtime placements: 297 stem, 128 option and 237 explanation across 543 question IDs; 6 suspicious option assets remain held but bundled. Existing answer/content/explanation statuses and the 1,334 blocked practice gates were preserved. Relevant validation: ESLint, TypeScript, 94 compatibility tests, 43 targeted tests, asset-index, content check, package validator (0 errors; 709 warnings), and Android Metro export with `--no-bytecode` all pass. At this checkpoint, native device UI/offline QA remained pending because ADB/emulator access was unavailable in this environment; the owner subsequently installed v0.1.15 and reported an overall app smoke pass (see the current release status above). The integration was later committed as `4d02468`, followed by source version bump commit `8079a3f`; neither was pushed. Full evidence: `docs/audits/ASPECT_MASTER_QB_VISUAL_INTEGRATION_2026-11-30.md`.

---

## 2026-11-29 — Verified checkpoint: ASPECT Master QB v3 + resumable package downloads

**Current state:** branch `feat/ju-final-import-readiness-2026-11-29`; previous documentation baseline `a52dd16`. The implementation/package work is committed locally as `023a8c7`; this separate documentation closeout records the completed host verification and handoff. No push.

### ASPECT Master QB
- Muse's review workflow remains the source of truth. The converter now maps each record independently; valid high/medium-confidence A–E keys are normally verified, with only documented answer-critical exceptions kept unverified. Answer, content, explanation, confidence, practice gate, visuals and distribution rights remain separate.
- Final v3 report: **14,165 answer verified / 399 answer exceptions**; **14,104 content verified / 460 content exceptions**; explanation metadata 10,418 verified / 223 unverified / 3,923 absent; 13,230 practice-gate open / 1,334 blocked.
- Exception reasons overlap. See the v3 conversion report and the answer-status reconciliation audit for exact counts and the 16-record `possible_book_error` review disposition.
- v3 package ID: `aspect-varsity-solution-master-qb-science-2026@3`; 14,564 questions / 58,917 options / 744 units / 30 parts; ZIP 2,347,198 bytes; SHA-256 `80ba08aa3653058abc75caf8a968f2c58142c82dd07e9901bb55144ffc8728e5`.
- Permanent artifacts: `/home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026/dist/aspect-master-qb-2026.v3.zip` and `package-v3/aspect-master-qb-2026/`. v1 and v2 archives remain intact. The bundled catalogue points at v3.
- The real v3 package-to-SQLite round-trip passed. `ELIGIBLE_SQL` yields exactly 13,230 eligible rows and excludes all answer/content exceptions. Visual-dependent records retain their answer status and remain gated pending assets.
- The original 499 extracted image crops remain paused and excluded; no image processing or APK build was performed.

### Download resume
- The old error handler in the former downloader has been removed from the active path. `packageRuntime.ts` now uses `downloadResume.ts`, wired through the module-level package-job runtime.
- Partial archives and two-slot resume metadata are stored under app-private `Paths.document/package-downloads`, not cache. Resume records are written to a temporary slot, promoted by same-directory move and read back before treated as durable.
- The app-level `AppState` listener is registered once by the singleton job runtime. Leaving the foreground checkpoints active transfers; screen unmount does not own/stop them.
- SDK 57.0.7 semantics: `savable()` is called only after the task is paused. Android can recover interrupted downloads using the real on-disk length with a bounded tail backoff and `If-Range` when a strong ETag/Last-Modified is available; HTTP 416 gets one restart, and the installed native implementation rewrites from byte zero if a server ignores Range with HTTP 200. iOS resumes only from genuine saved opaque native pause data; after network/process loss without it, it restarts from zero.
- Final archive bytes/size are checked, and the package job verifies the catalogue SHA-256 before preview. Successfully verified temporary downloads are removed; the package manager retains the durable offline ZIP after install.
- Host regression tests: download-resume 16/16 pass; Muse mapping 41/41 pass. These do not replace physical Android/iOS QA. OS process termination can occur before JavaScript receives an AppState event; no guarantee is claimed that every kill is checkpointed.
- Compatibility note: `npx expo install --check` exits non-zero because eight already-declared Expo patch versions are behind the versions expected by the locally installed SDK metadata (Metro runtime, Expo core/asset/constants/router/sharing/splash-screen/SQLite). These unrelated dependencies were not upgraded in this scoped task to avoid broad SDK/native changes.

### Final host verification and release boundary
- Full `pnpm test`: **446 total / 445 passed / 0 failed / 1 skipped**. The skipped case requires the optional external RU-V ASPECT staging workspace.
- Passed: `pnpm typecheck`; `pnpm lint` (0 errors, 0 warnings after the two new adapter warnings were removed); `pnpm packs:validate` (182 packs / 15,295 questions / 0 errors / 709 existing warnings); `pnpm content:build` and `pnpm content:check` (183 packs / 17,123 questions / 42.12 MiB seed); `pnpm question-assets:check` (67 assets / 68 refs, all resolved); real v3 package lifecycle (12/12); Muse status mapping (41/41); download-resume (16/16); Markdown links (72 files / 0 broken local links); `git diff --check`.
- `npx expo install --check` remains non-zero because eight existing Expo patch dependencies are behind the locally installed SDK metadata. They were intentionally not upgraded in this scoped work; see the compatibility note above.
- Implementation commit: `023a8c7` (`feat(library): finalize ASPECT v3 and resumable packages`). Documentation is committed separately. No push.
- No EAS/APK build or physical-device resume test in this phase. The next project phase is original app-native ASPECT visual/asset work; APK build follows that phase.


## Historical checkpoint (superseded by the latest verified state above) — Library package integration + ASPECT answer-status correction

**Current source checkpoint:** branch `feat/ju-final-import-readiness-2026-11-29`, baseline HEAD `9098d45`. Package-management integration is in the worktree but is not committed. No push, EAS build or Android QA has been performed for it.

- Implemented in source: schema v17 (`book_packages`, `package_events`, `catalogue_entries`), package manager and Expo device adapters, module-level single-flight job, startup bundled catalogue sync, optional remote catalogue configuration, local ZIP picker, preview/install/progress UI, Library acquire shelf, book-page panel, package storage/history and bilingual strings.
- ASPECT Master QB metadata is discoverable in the Library catalogue. Current bundle advertises 14,564 questions / 744 units / 2.32 MB archive. Content is acquired by local ZIP import; no remote download URL is configured.
- Package ZIP: `/home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026/dist/aspect-master-qb-2026.v1.zip`; 2,321,229 bytes; SHA-256 `56a0165712f9dae0e4aefa247fc7d780238223a70ca9cbe108a8459f27604be1`. It contains 14,564 questions / 58,917 options / 744 units / 30 parts, no media files. The 499 supplied extracted PNG crops remain paused/excluded.
- Schema v17 seed rebuilt: `pnpm content:check` reports 183 packs / 17,123 questions / 42.12 MiB and is current.
- Host verification: `pnpm typecheck`, `pnpm lint`, `pnpm content:check`, `git diff --check`; focused regression set **38/38 pass**, including real-package lifecycle and v16→v17 migration.
- **Important answer-state correction:** current package `unverified` answer and content values were hard-coded in `scripts/build-book-package.mjs`; they are not Muse's actual per-question review output. Muse's source README says the answer badges were triple-checked against explanation and option text. Raw JSONL has `confidence.answer` (14,464 high / 54 medium / 46 low), flags, 14,366 A–E keys, 124 `none` and 74 missing keys, but no explicit per-question verification-status field. The previous blanket “all Muse answers unverified” claim was wrong. See `docs/audits/ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md`. Do not mass-promote; reconcile statuses per question and rebuild package.
- Not verified: Android picker/Files behavior, `fflate`/Expo Crypto under Hermes, File API native behavior, reliable resume after network failure/process death, APK install/visual UX, device storage and performance.
- Remaining: correct status mapping and package ZIP; add explicit reader notice for visual-dependent questions; harden/test native download-resume error lifecycle; complete EAS/device QA.

---

## Android preview v0.1.14 — built, installed and owner-checked (2026-11-29)

- Release metadata: app / brand / package `0.1.14`, Android `versionCode 14`; `com.admissionbd.app`; existing Expo slug, EAS project and signing credentials retained.
- EAS build `dccfc882-d3f2-4c94-92b6-7685cdfd4508` is **FINISHED**: Android / `preview` / `INTERNAL` / app `0.1.14` / build `14`. Fresh `build:view` check confirmed completion at 2026-11-29 05:17:14 Asia/Dhaka. [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/dccfc882-d3f2-4c94-92b6-7685cdfd4508).
- APK artifact: [download v0.1.14 internal preview](https://expo.dev/artifacts/eas/h88cTwcEB06zeI78bAEoaKCHha8bKBb0_xzFXQn1PnM.apk); EAS expiry 2026-12-13 04:56 Asia/Dhaka.
- Local release gates passed on Node 22.23.1: frozen-lockfile install, resolved Expo config, TypeScript, lint, full tests 333 passed / 0 failed / 1 skipped, and `git diff --check`. The skip is the unavailable external RU-V ASPECT staging test.
- Scope is the Issue Report bottom-sheet layout fix plus version metadata. Existing EAS Android Keystore was reused. No production AAB or Play submission.
- Owner installed the v0.1.14 APK and reports all checks performed pass; the Issue Report bottom-gap issue is no longer observed. UI-002 is owner-verified and closed. Handset model / OS and detailed case matrix were not supplied, so this is manual smoke QA rather than exhaustive testing.

## Question visual assets — generated and integrated (2026-11-23)

- Generated 43 source-mapped artworks (17 RU-V, 21 selected RU Lokkho replacements, 5 CU placeholders); 43 editable SVG masters and 43 app-compatible PNGs are preserved in the external visual-asset workspace.
- RU-V now has 17 true diagram-only assets; 3 PDF crops that contained no separate figure (p55/Q3, p89/Q13, p79/Q20) have their misleading asset references removed.
- 21 selected Lokkho weak/mixed/rough assets were replaced; the 24 remaining clean digital artworks were retained. All five CU image placeholders now have figure-only assets. No HSTU placeholder or asset reference was found; no speculative HSTU drawings were added.
- 41 replaced source PNGs were removed from the app asset tree only after reference checks. Their original bytes remain in the immutable external snapshot workspace.
- Mobile exports: 900–1,150 px wide, all under 100 KB; combined PNGs about 1.47 MB. Existing QuestionCard/QuestionFigures UI and app logic were not changed.
- Semantic question-pack diff: 26 records changed only in assetPaths and seven text fields used to separate image-embedded prompts/remove placeholders. No option, answer, explanation, source, topic or verification field changed. RU-V Library changes were assetPaths-only.
- Validation: asset check 67 files / 68 refs / 0 missing; packs 230 / 14,579 / 0 errors / 5,536 warnings; content build/check 231 packs / 16,407 questions / 29.64 MiB; TypeScript PASS; tests 318/318 PASS. Original snapshots 65/65 hashes verified.
- Final external mapping, SVG masters, PNG exports, mobile-preview sheets and source notes are indexed in the external visual-asset workspace. See docs/QUESTION_VISUAL_ASSETS.md.
- Physical Android QuestionCard screenshot QA remains pending; current 320 dp / 3× previews are simulated, not device screenshots.

## CU + HSTU explanation upgrade — content complete (2026-11-23)

- Completed verified explanation review for CU and HSTU packs. CU: 2,100/2,185 verified rows explained; HSTU: 850/939. Combined: 2,950/3,124 verified rows explained. Subject-level coverage and deferred-review handling are documented in docs/implementation/CU_HSTU_EXPLANATION_QUALITY_UPGRADE.md.
- Only explanation fields were added to already-verified records. Question stems, options, keys, verification statuses, metadata and app logic were not changed. All remaining verified rows are accounted for by deferred groups with evidence; CU has 84 deferred groups (85 rows, one duplicate member), HSTU 89 groups.
- CU content commit: f1cd865. HSTU content is committed locally in the current feature branch. Final Node 22.23.1 validation passed: packs:validate (230 packs / 14,579 questions / 0 errors / 5,536 warnings), content:build and content:check (231 packs / 16,407 questions / 29.64 MiB SQLite seed), TypeScript noEmit, and pnpm test (318 passed / 0 failed). No push or app build was performed.

## RU explanation content — checkpoint 29 (completed)

- RU explanation upgrade — checkpoint 29 (2026-11-22): RU content explanation quality work is complete. All five RU subject queues are empty. Since checkpoint 28, 199 unique verified question records were updated (Biology batches bio_16–bio_19 plus the final Physics rewrite batch); every update is explanation-only, remains verified, and matches the latest ledger row. Final verified coverage is 3,929/4,144 (94.8%); overall question explanation coverage is 3,979/4,249 (93.6%). 219 unique question IDs are documented as deferred; five Higher Mathematics heuristic false positives are documented in reviewed_ok.txt. Group-level reconciliation reports zero unresolved items. Ledger 2,962 rows / 2,957 unique IDs. CU/HSTU untouched. Final generated-content validation also passed on Node 22.23.1: packs:validate (230 packs / 14,579 questions, 0 errors; 5,536 warnings), content:build/content:check (231 packs / 16,407 questions; 28.84 MiB seed), TypeScript noEmit, and all 318 tests (0 failures).

## RU explanation content — checkpoint 28 (in progress)

- RU explanation upgrade — checkpoint 28 (2026-11-22): RU Biology batches bio_11–bio_15 applied after checkpoint 27. 272 authored groups produced 274 unique verified record updates (incl. exact-duplicate propagation). Biology explanation coverage 1,199/1,416; overall RU verified coverage 3,819/4,144 (92.2%). All changes limited to explanation fields, every updated record remains verified, and source/key ambiguities are documented as deferred. Ledger 2,763 rows / 2,758 unique IDs; deferred list 202. Remaining eligible queue: 193 Biology groups and 23 Physics rewrites. CU/HSTU not started.

## RU explanation content — checkpoint 27 (in progress)

- RU explanation upgrade — checkpoint 27 (2026-11-22): RU Biology batches bio_06–bio_10 applied after checkpoint 26. 278 authored groups produced 290 unique verified record updates (incl. exact-duplicate propagation). Biology explanation coverage 946/1,416; overall RU verified coverage 3,566/4,144 (86.0%). Only explanation fields changed, all updates remain verified, and answer/source ambiguities were deferred. Ledger 2,489 rows / 2,484 unique IDs; deferred list 175. Remaining queue: 492 Biology groups and 23 Physics rewrites. CU/HSTU not started.

## RU explanation content — checkpoint 26 (in progress)

- RU explanation upgrade — checkpoint 26 (2026-11-22): Five RU Biology batches reviewed and applied (274 unique verified records updated incl. exact-duplicate propagation); Biology explanation coverage 657/1,416, overall RU verified coverage 3,277/4,144 (79.1%). All changes limited to explanation fields, all remain verified, and source/key ambiguities are recorded as deferred. Ledger 2,199 rows / 2,194 unique IDs; deferred list 152. Remaining eligible queue: 792 Biology groups plus 23 Physics garbled-explanation rewrites. CU/HSTU not started.

## RU explanation content — checkpoint 25 (in progress)

- RU explanation upgrade — checkpoint 25 (2026-11-22): Final RU Chemistry reconciliation: ch_12 replaced 4 garbled explanations in the 2018-19 D1 VQ book; ch_13 added 3 authored explanations plus 2 exact duplicate propagations = 5 ledger additions across 5 Varsity packs. Combined checkpoint delta: 9 question updates (4 replacements + 5 additions) across 6 packs. Total explanations 3,055/4,249 (71.9%); verified explained 3,005/4,144 (72.5%). RU Chemistry 905/947; its remaining 42 verified questions are all explicitly documented in deferred.txt (no unreviewed eligible gaps; live q2.py Chemistry queue empty). Other coverage: Physics 819/845, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. Five repeated 3.2% Na2CO3 pH copies were added to the existing deferral record. Ledger 1,925 rows / 1,920 unique IDs; deferred.txt = 109 rows. verify_final.py 1916 passed: 9/9 tree changes match the ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build/tests run; generated manifest and seed remain untouched.

## RU explanation content — checkpoint 24 (in progress)

- RU explanation upgrade — checkpoint 24 (2026-11-22): ch_11 applied (59 ledger rows across 6 packs: 48 additions + 11 garbled-text replacements; no duplicate propagation). Coverage 3,050/4,249 (71.8%); verified explained 3,000/4,144 (72.4%); Physics 819/845, Chemistry 900/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. One question deferred (RU 2025-26 ruc Group 2 q054-112166; aqueous CaCl2 cannot plate Ca metal; deferred.txt = 103). Three organic reaction/structure images inspected. Additional OCR, unit, equilibrium and convention notes recorded. Ledger 1,916 rows / 1,911 unique IDs. verify_final.py 1857 passed: 59/59 tree changes match ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation content — checkpoint 23 (in progress)

- RU explanation upgrade — checkpoint 23 (2026-11-22): ch_10 applied (57 ledger rows across 6 packs: 42 additions + 15 garbled-text replacements; no duplicate propagation). Coverage 3,002/4,249 (70.7%); verified explained 2,952/4,144 (71.2%); Physics 819/845, Chemistry 852/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. Three questions deferred (RU 2021-22 ruc Group 1 q056-111202; RU 2021-22 ruc Group 2 q051-110726; RU 2022-23 ruc Group 1 q049-110662; deferred.txt = 102). Three images were inspected: one scheme deferred due to absent reagents/conditions; nitration image confirmed meta-nitroaniline; substituted benzene image confirmed 1-butyl-2,4-dimethylbenzene. Source/OCR/convention notes recorded. Ledger 1,857 rows / 1,852 unique IDs. verify_final.py 1800 passed: 57/57 tree changes match ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation content — checkpoint 22 (in progress)

- RU explanation upgrade — checkpoint 22 (2026-11-22): ch_09 applied (56 ledger rows across 6 packs: 53 additions + 3 garbled-text replacements; no duplicate propagation). Coverage 2,960/4,249 (69.7%); verified explained 2,910/4,144 (70.2%); Physics 819/845, Chemistry 810/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. Three questions deferred (RU 2017-18 ruh q044-109841; RU 2020-21 ruc Group 1 q036-110309; RU 2021-22 ruc Group 1 q043-111225; deferred.txt = 99). Additional source/convention notes recorded. Ledger 1,800 rows / 1,795 unique IDs. verify_final.py 1744 passed: 56/56 tree changes match ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation content — checkpoint 21 (in progress)

- RU explanation upgrade — checkpoint 21 (2026-11-22): ch_08 applied (60 ledger rows: 59 authored explanations + 1 intentional identical-text duplicate propagation; all 60 additions across 5 packs). Coverage 2,907/4,249 (68.4%); verified explained 2,857/4,144 (69.0%); Physics 819/845, Chemistry 757/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. One question deferred (RU 2017-18 rug q043-110423; deferred.txt = 96). Several source/convention notes recorded without source edits. Ledger 1,744 rows / 1,739 unique IDs. verify_final.py 1684 passed: 60/60 tree changes match ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation content — checkpoint 20 (in progress)

- RU explanation upgrade — checkpoint 20 (2026-11-22): ch_07 applied (62 ledger rows: 57 authored explanations + 5 intentional identical-text duplicate propagations; 58 additions and 4 replacements across 9 packs). Coverage 2,847/4,249 (67.0%); verified explained 2,797/4,144 (67.5%); Physics 819/845, Chemistry 697/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. Three questions deferred (RU 2015-16 rug q044-109904, rug q049-109337, ruh q049-109986; deferred.txt = 95). Historical/context and source-convention notes were added without editing source questions or keys. Ledger 1,684 rows / 1,679 unique IDs. verify_final.py 1622 passed: 62/62 tree changes match ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation content — checkpoint 19 (in progress)

- RU explanation upgrade — checkpoint 19 (2026-11-22): ch_06 applied (62 ledger rows: 55 authored explanations + 7 intentional identical-text duplicate propagations; all 62 additions across 13 packs). Coverage 2,789/4,249 (65.6%); verified explained 2,739/4,144 (66.1%); Physics 819/845, Chemistry 639/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. Five questions deferred (RU 2012-13 ruh q027, q028, q036; RU 2013-14 ruh q046; RU 2014-15 ruf q042; deferred.txt = 92). Additional typo/convention notes recorded without source/key edits. Ledger 1,622 rows / 1,617 unique IDs. verify_final.py 1560 passed: 62/62 tree changes match ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation content — checkpoint 18 (in progress)

- RU explanation upgrade — checkpoint 18 (2026-11-22): ch_05 applied (61 ledger rows: 58 authored explanations + 3 intentional identical-text duplicate propagations; 61 additions across 6 packs). Coverage 2,727/4,249 (64.2%); verified explained 2,677/4,144 (64.6%); Physics 819/845, Chemistry 577/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. Two questions deferred (RU 2014-15 ruh q032-109591, RU 2015-16 ruc q043-109716; deferred.txt = 87). Additional notes record source variability, OCR and conceptual nuances without editing stems or keys. Ledger 1,560 rows / 1,555 unique IDs. verify_final.py 1499 passed: 61/61 changes match ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation content — checkpoint 17 (in progress)

- RU explanation upgrade — checkpoint 17 (2026-11-22): ch_04 applied (68 ledger rows: 63 authored explanations plus 5 intentional identical-text duplicate propagations; 67 additions and 1 replacement; RU Chemistry 2012-13 rug/ruh through 2013-14 ruc/ruf/rug, 10 packs). Coverage 2,666/4,249 (62.7%); verified explained 2,616/4,144 (63.1%); Physics 819/845, Chemistry 516/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. Three new questions deferred (ruc 2013-14 q027-108431 and q039-108561; rug q024-108993; deferred.txt = 85); a source spelling issue in rug q031-109123 was noted without changing the question. Ledger 1,499 rows / 1,494 unique IDs. verify_final.py 1431 passed: 68/68 tree changes match the ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation content — checkpoint 16 (in progress)

- RU explanation upgrade — checkpoint 16 (2026-11-22): ch_03 applied (65 ledger rows: 57 authored + 8 duplicate propagations; 62 additions + 3 replacement of a garbled explanation; RU Chemistry 2011-12 ruh and 2012-13 ruc/ruf/rug, 11 packs). Coverage 2,599/4,249 (61.2%); verified explained 2,549/4,144 (61.5%); Physics 819/845, Chemistry 450/947, Biology 384/1,416, HM 799/838, ICT 97/98. 5 new deferrals documented (ruc 2012-13 q020-108872, q021-108457, q027-108539, q035-108874; ruf 2012-13 q032-108053; deferred.txt = 82), reasons in REVIEW_FLAGS.md. Ledger 1,431 rows / 1,426 unique IDs. verify_final.py 1366 passed (65/65 match, 0 non-explanation changes, all still verified). No build or test run by design.

## RU explanation content — checkpoint 15 (in progress)

- RU explanation upgrade — checkpoint 15 (2026-11-22): ch_02 applied (77 explanation additions: 64 authored + 13 duplicate propagations; RU Chemistry 2010-11 ruh and 2011-12 ruc/ruf/rug/ruh, 15 packs). Coverage 2,537/4,249 (59.7%); verified explained 2,487/4,144 (60.0%); Physics 819/845, Chemistry 388/947, Biology 384/1,416, HM 799/838, ICT 97/98. 6 new deferrals documented (ruh 2010-11 q038; ruf 2011-12 q027, q029, q031; rug 2011-12 q025; ruh 2011-12 q032; deferred.txt = 77), reasons in REVIEW_FLAGS.md. Ledger 1,366 rows / 1,361 unique IDs. verify_final.py 1289 passed (77/77 match, 0 non-explanation changes, all still verified). No build or test run by design.

## RU explanation content — checkpoint 14 (in progress)

- RU explanation upgrade — checkpoint 14 (2026-11-22): ch_01 applied (61 explanation additions: 55 authored + 6 duplicate propagations; RU Chemistry 2010-11 plus later-year duplicates, 8 packs). Coverage 2,460/4,249 (57.9%); verified explained 2,410/4,144 (58.2%); Physics 819/845, Chemistry 311/947, Biology 384/1,416, HM 799/838, ICT 97/98. 5 new deferrals documented (stored key conflicts with the chemistry; deferred.txt = 71). Ledger 1,289 rows / 1,284 unique IDs. verify_final.py 1228 passed (61/61 match, 0 non-explanation changes, all still verified). No build or test run by design.

## RU explanation content — checkpoint 13 (in progress)

- RU explanation upgrade — checkpoint 13 (2026-11-22): ph_16 applied (61 ledger rows, all additions; 1,228 rows total / 1,223 unique). RU explanations 2,399/4,249; verified explained 2,349/4,144; Physics 819/845 (26 remaining, all documented deferrals); Chemistry 250/947; Biology 384/1,416; HM 799/838; ICT 97/98. Four new Physics deferrals (ruc g1 2025-26 q009-111184, q019-111788; ruc g2 2025-26 q010-111594, q011-111600), reasons in REVIEW_FLAGS.md; deferred.txt = 66 entries. verify_final.py 1167: 61/61 changes match the ledger, 0 non-explanation changes, all still verified. Source images inspected for two circuit questions. No build run; manifest and seed untouched. RU Physics done. Next: RU Chemistry (ch_01).

## RU explanation content — checkpoint 12 (in progress)

- RU explanation upgrade — checkpoint 12 (2026-11-22): ph_15 applied (37 ledger rows: 29 additions + 8 replacements; 1,167 rows total / 1,162 unique). RU explanations 2,338/4,249; verified explained 2,288/4,144; Physics 758/845 (87 remaining, of which 22 are documented deferrals, so 65 eligible); Chemistry 250/947; Biology 384/1,416; HM 799/838; ICT 97/98. Three new Physics deferrals (ruc 2021-22 g2 q028-111318, ruc 2022-23 g2 q016-111370, q032-111389), each with a reason in REVIEW_FLAGS.md; deferred.txt = 62 entries. verify_final.py 1130: 37/37 changes match the ledger, 0 non-explanation changes, all still verified. Targeted re-check of uncertain items (force triangle, node-voltage circuit, pump HP, escape velocity, unit ordering) passed. No build run; manifest and seed untouched. Next: ph_16.

## RU explanation content — checkpoint 11 (in progress)

- RU explanation upgrade — checkpoint 11 (2026-11-22): ph_13-ph_14 applied (74 ledger rows: 39 + 35; 1,130 rows total / 1,125 unique). RU explanations 2,309/4,249; verified explained 2,259/4,144; Physics 729/845 (116 remaining incl. ~20 documented deferrals); Chemistry 250/947; Biology 384/1,416; HM 799/838; ICT 97/98. Six new Physics deferrals (ph_13: ruc 2020-21 g1 q021-110413; ph_14: ruc 2020-21 g1 q030-110428, g2 q024-110996, 2021-22 g1 q008-110536, q009-110537, q022-110531), each with a reason in REVIEW_FLAGS.md; deferred.txt = 59 entries. verify_final.py 860: 74/74 changes vs HEAD match the ledger, 0 non-explanation changes, all still verified. Six source images inspected. No build run; manifest and seed untouched. Next: ph_15.

## RU explanation content — checkpoint 10 (in progress)

- RU explanation upgrade — checkpoint 10 (2026-11-22): ph_08-ph_12 applied (196 ledger rows: 40/39/40/39/38; 1,056 rows total / 1,051 unique; one intentional duplicate propagation, ru-sci-c-2015-2016-ruh-mcq-q017-109954-ch, in ph_09). RU explanations 2,246/4,249; verified explained 2,196/4,144; Physics 666/845 (179 remaining incl. deferrals); Chemistry 250/947 (697 remaining); Biology 384/1,416 (1,032 remaining); HM 799/838 (39 documented deferrals); ICT 97/98. Five new Physics deferrals (ph_09: rug q012-109344, rug q020-109900; ph_11: ruh q031-110341; ph_12: ruc q016-109755, rug q025-110801), each with a reason in REVIEW_FLAGS.md; deferred.txt now 53 entries. verify_final.py 860: 196/196 changed ids match the ledger, 0 non-explanation changes, all still verified. No build run; manifest and seed untouched (last full cycle: checkpoint 5). Next: ph_13.

## RU explanation content — checkpoint 9 (in progress)

- RU explanation upgrade — checkpoint 9 (2026-11-22): ph_07 applied (42 ledger rows, 860 total / 855 unique): Physics 476/845 (369 remaining); Chemistry 250/947; Biology 384/1,416; HM 799/838; ICT 97/98. RU verified explained 2,006/4,144; 2,056/4,249 total. No deferrals in ph_07. Full build/validation intentionally deferred to the end of all RU/CU/HSTU content work (last full cycle: checkpoint 5).

## RU explanation content — checkpoint 8 (in progress)

- RU explanation upgrade — checkpoint 8 (2026-11-22): ph_02-ph_06 + fix_03 (ICT gate image verified) applied: 168 ledger rows (818 total / 813 unique). 2,014/4,249 explanations; verified explained 1,964/4,144; Physics 434/845 (411 remaining incl. deferrals), Chemistry 250/947, Biology 384/1,416, HM 799/838, ICT 97/98. Six more Physics deferrals recorded. No build run; manifest and seed untouched. Next: ph_07.

## RU explanation content — checkpoint 7 (in progress)

- RU explanation upgrade — checkpoint 7 (2026-11-22): ph_01 applied (22 authored + 1 duplicate-propagated = 23 ledger rows; 650 rows / 646 unique IDs total) and mathematically reviewed (0 errors, 0 key disagreements). 1,847/4,249 explanations; verified explained 1,797/4,144; Physics 267/845 (578 remaining), Chemistry 250/947 (697), Biology 384/1,416 (1,032), HM 799/838 (39 deferred), ICT 97/98. Three Physics deferrals recorded (q004-108134, q006-108142, q015-108171). Full build/validation deferred to the final cycle; manifest and seed untouched. Next: ph_02.

## RU explanation content — checkpoint 6 (in progress)

- RU explanation upgrade — checkpoint 6 (2026-11-22): Higher Mathematics batches hm_16–hm_19 and ICT batch ict_03 close out the Higher Mathematics and ICT queues: 106 ledger entries (hm_16: 23, hm_17: 29, hm_18: 28, hm_19: 16 rewrites of OCR-garbled vq explanations, ict_03: 9 logic-circuit items written after viewing the circuit images + 1 C-programming rewrite), 627 ledger rows total. Every answer was recomputed independently (sympy/numeric); 6 more questions with keys or stems that do not check out were deferred, not explained (see REVIEW_FLAGS.md). Totals: 1,824 / 4,249 explanations; verified questions explained 1,774 / 4,144 (Higher Mathematics 799 / 838, the 39 left are deferred; ICT 97 / 98). Remaining RU work: Physics, Chemistry, Biology. Content build/check/typecheck/tests intentionally NOT rerun (deferred to the final cycle); bundledManifest.ts is unchanged since checkpoint 5 and is stale relative to the packs until that final build.

## RU explanation content — checkpoint 5 (in progress)

- RU explanation upgrade — checkpoint 5 (2026-11-22): 521 ledger rows / 517 unique question IDs (82 explanations in hm_15: 62 add, 20 replace); coverage 1,740/4,249 (41.0%), verified 1,690/4,144 (40.8%), 2,454 verified still unexplained; Higher Mathematics 724/838 verified explained (114 remaining). All 82 explanations independently re-derived with sympy, 0 key disagreements. Pack validation PASS (0 errors), content:check OK, typecheck clean, 318/318 tests pass. Unfinished; see docs/implementation/RU_EXPLANATION_QUALITY_UPGRADE.md. No push, no APK.

## RU explanation content — checkpoint 4 (in progress)

- RU explanation upgrade — checkpoint 4 (2026-11-22): 439 ledger rows / 435 unique question IDs (73 explanations authored in hm_12-hm_14 plus 2 precision refinements); coverage 1,678/4,249 (39.5%), verified 1,628/4,144 (39.3%), 2,516 verified still unexplained; Higher Mathematics 662/838 verified explained. Pack validation PASS (0 errors), content:check OK, typecheck clean, 318/318 tests pass. Unfinished; see docs/implementation/RU_EXPLANATION_QUALITY_UPGRADE.md. No push, no APK.

## RU explanation content — checkpoint 3 (in progress)

- RU explanation upgrade — checkpoint 3 (2026-11-22): 364 explanations authored in total; coverage 1,608/4,249 (37.8%), verified 1,558/4,144 (37.6%), 2,586 verified still unexplained. Unfinished; see docs/implementation/RU_EXPLANATION_QUALITY_UPGRADE.md. No push, no APK.

## RU explanation content (in progress)

- RU explanation upgrade — checkpoint 2 (2026-11-22): 280 explanations authored in total; RU coverage 1,529/4,249 (36.0%), verified 1,479/4,144 (35.7%), 2,665 verified still unexplained. Work is unfinished; details and resume steps in docs/implementation/RU_EXPLANATION_QUALITY_UPGRADE.md. Tooling/ledger: bd-admission-app-data/ru-quality-upgrade/. No push, no APK.

## Android preview v0.1.12 — built, installed and owner-checked — 2026-11-22

**Release metadata:** app / brand / package 0.1.12, Android versionCode 12, application ID `com.admissionbd.app`. EAS target: `preview` / `INTERNAL` Android APK. Existing Expo slug, EAS project ID and EAS-managed Android signing identity are unchanged.

- Release scope: CU Bangla catalogue-name localization, Profile shortcut ordering, local question-issue reporting (SQLite v13), Profile report management, privacy-bounded JSON export and native Android Sharesheet integration.
- Source automated gates on Node 22.23.1: TypeScript, lint, Expo dependency check, targeted tests 54/54, full suite 318/318, `git diff --check` and Expo Doctor 21/21 passed. The content/pack/asset inputs were unchanged from the verified implementation.
- EAS build `32339eb3-cef2-45fa-b268-2917fecd82be` reached **FINISHED** on 2026-11-22 at 05:52:33 UTC / 11:52:33 Asia/Dhaka. Platform ANDROID, profile `preview`, distribution `INTERNAL`, app version 0.1.12, Android build version 12, package `com.admissionbd.app`. [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/32339eb3-cef2-45fa-b268-2917fecd82be).
- [Download the v0.1.12 Android APK](https://expo.dev/artifacts/eas/TMGMPfAQMCOrlZ4hKHmZSx-iDDCLjN57_FwM5zGA66Y.apk). This is an internal preview APK, not a production AAB or Google Play submission. EAS artifact expiry: 2026-12-06 at approximately 11:37 Asia/Dhaka.
- **Owner-reported device QA:** APK installed successfully; the owner checked the app on-device and confirms the question-report feature works as expected. Exact handset/Android version and a detailed per-case matrix were not recorded, so this is owner-reported manual QA rather than an independently reproduced exhaustive test.
- **Open runtime observation:** after handing the JSON report to Android Sharesheet and choosing WhatsApp, the target app appears to take a little time to prepare the share. The report/share flow works as checked, but the perceived delay has no measured duration and has not been attributed to app-side export, Android intent hand-off or WhatsApp. Track as RUNTIME-001 in [RUNTIME_ISSUES.md](RUNTIME_ISSUES.md); no app fix is implied yet.
- No application source/config/dependency change was made during this documentation follow-up. No push or merge.

---

## Historical implementation checkpoint — CU localization, Profile ordering & question issue reporting — 2026-11-22

*Historical snapshot:* this entry records the source-only checkpoint before the v0.1.12 EAS build and owner device QA. Its pending-release statements are superseded by the current v0.1.12 entry above.

**Local source status:** Implemented and committed locally on feat/import-hstu-verified-answers-2026-11-12 as 1a76488; automated verification passed on Node 22.23.1. No push or EAS build has been performed. App release metadata remains **0.1.11 / Android versionCode 11** until a separately approved release update.

- CU's bilingual catalogue metadata now resolves to **চট্টগ্রাম বিশ্ববিদ্যালয়** in Bangla and **University of Chittagong** in English. The existing CU logo and question-pack data are unchanged.
- Profile shortcuts are ordered Bookmarks → Practice history → Marking rules → Settings. Reported questions is an additional, separate Profile entry.
- Question issue reporting is available from Browse, Bookmarks, Flash, active Exam and Result question cards. The alert-circle action is directly below Bookmark in a fixed-width vertical action stack next to the question stem; the A/B/C/D options remain in their existing full-width section. The existing Exam **Flag for review** remains a separate per-session feature below the options.
- SQLite migration **v13** adds question_issue_reports and an updated_at DESC index. Reports are offline/local, unique per canonical question, retain the first-reported question snapshot and record the originating surface. They do not reuse bookmarks or session_answers.flagged.
- Profile → Reported questions supports list/count, detail, edit, delete and JSON share. The versioned JSON envelope is bd-admission-question-issues schema v1; sharing uses SDK-57-compatible expo-sharing ~57.0.26 and expo-file-system/legacy through Android's native Sharesheet. A share-sheet hand-off is not proof of recipient delivery.
- SDK 57 package alignment now includes Expo 57.0.33 and direct @expo/metro-runtime ~57.0.18; @expo/cli resolves to 57.0.34. All package compatibility checks and Expo Doctor pass.

**Final automated verification (Node 22.23.1):** TypeScript typecheck PASS; Expo lint PASS; expo install --check PASS; targeted suites **54/54**; full pnpm test **318/318**; git diff --check PASS; Expo Doctor **21/21**. Console reports normal Node experimental SQLite and module-type performance warnings; no test failures.

**Still required:** physical Android preview QA for responsive QuestionCard layout, modal/timer behavior and file attachment sharing through available targets (especially WhatsApp, Telegram and Files). The currently published/installed v0.1.11 APK does not include these local changes; build a new preview only after this local commit is reviewed and the owner requests it.

---

## Standard Exam review flag and question-issue reporting — follow-up audit — 2026-11-22

A follow-up code audit confirmed the existing Standard Exam **Flag for review** feature is already implemented and must remain separate from any global content-issue report. Migration v7 adds `session_answers.flagged`, stored per `(session_id, question_id)`. It feeds the active Exam marker/palette, progress and submission counts, then the completed Result's Flagged filter. It does not change answer selection or score and cannot be changed after finalization. `tests/exam-review.test.ts` passed 7/7. The issue report must have its own table/repository, a distinct “Report question issue / প্রশ্নে সমস্যা জানান” action and a non-flag icon; never reuse the exam flag or put both actions side by side.

Detailed separation requirements and revised UX recommendation are recorded in [the audit report](audits/PROFILE_CU_LOCALIZATION_AND_QUESTION_ISSUE_REPORTING_AUDIT_2026-11-22.md). No app source/runtime change; no push.

---

## Historical pre-implementation audit baseline — Profile, CU localization & issue reporting — 2026-11-22

**Historical status at the time of this entry:** Read-only baseline audit only; its pending implementation statement is superseded by the completed implementation entry at the top of this file. The detailed findings, UX/data model, JSON export contract, SDK 57 sharing approach, acceptance checks and source links are in [the audit report](audits/PROFILE_CU_LOCALIZATION_AND_QUESTION_ISSUE_REPORTING_AUDIT_2026-11-22.md).

Focused baseline verification at that earlier checkpoint under Node 22.23.1: tests/universities.test.ts + tests/repositories.test.ts, 27/27 passed. Implementation was pending at that time; it is now complete in the current local source. The Android preview remains v0.1.11 until a new build is requested. No push.

---

## Android preview v0.1.11 — CU A Unit build and owner device check — 2026-11-19

Release metadata is **0.1.11 / Android `versionCode 11`**. Application ID remains `com.admissionbd.app`, Expo slug and existing EAS project identity are preserved. The EAS `preview` / `INTERNAL` APK contains all 26 CU A Unit packs and the original CU logo. The source contains 230 Varsity packs / 14,579 university questions; the combined seed has 231 entries / 16,407 question rows including the separate ASPECT Library.

EAS build `8aa4643c-e312-4a0b-af08-9b3f7779b68c` was completed according to the owner, who installed the APK on Android and reports that the checks performed work normally. [Open the EAS build page / APK](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/8aa4643c-e312-4a0b-af08-9b3f7779b68c). This is owner-reported manual smoke QA; handset model/OS and exhaustive screen/accessibility coverage were not recorded. This internal preview is not a production AAB or Play Store submission. No push.

---

## CU A Unit Science — imported into Varsity catalogue — 2026-11-19

The owner-approved CU package is now integrated into the active app source under `data/question-packs/` (flat Varsity pack layout): **26 packs / 26 papers / 2,558 questions / 11,397 options / 68 source documents**, institution `cu` / `CU`. The original external archive and extracted source snapshot remain unchanged. The 26 incoming filenames and batch, paper, question and source IDs were checked for collisions before copying; no existing pack was overwritten.

Answer/content states remain intact: **2,185 answer-verified / 373 answer-unverified**, with all 2,558 content records verified under the owner-confirmed prior Muse AI content review. Existing eligibility predicates return **2,185 CU practice-eligible** questions and **307 structurally safe answer-review candidates**. All 26 papers have at least one verified-eligible question, so none triggers the provisional-only fallback; unverified CU answers remain Browse-only in this dataset. The partial 2025–26 official rule does not enable scored Standard Exam planning; other 25 rules remain unconfigured.

Added the original University of Chittagong website PNG at `assets/universities/cu.png` (429×581 RGBA; SHA-256 `9cc7ef6e5577c21aa8d6a1f6dea1298a35c032b63abf7388c4dc38c5361d8829`) and registered it in `src/features/catalog/universityLogos.ts`. The original logo file is unchanged; the website source is recorded in `assets/universities/SOURCES.md`.

**Current catalogue / bundle:** 230 Varsity JSON packs / 14,579 university questions / 59,481 options / 7 institutions / 240 papers / 385 source documents. Combined generated manifest/seed: 231 entries (230 Varsity packs plus the separate ASPECT Library pack), **16,407 question rows / 66,793 options**, schema v12; Library remains separate with 1,828 questions / 26 units. Current seed is 28.05 MiB.

**Validation (Node 22.23.1):** full suite 301/301; typecheck and lint pass; 230 packs / 14,579 questions / 0 errors / 5,536 warnings; question assets 65 files / 66 refs / 65 unique; content build/check 231 entries / 16,407 rows; SQLite `quick_check=ok` / zero FK violations; Android no-bytecode Metro export 2,044 modules / 147 assets / ~4 MB JS (includes `cu.png` and the 29 MB seed). The generated SQLite seed is local/ignored; the app source, manifest and static logo registry are tracked. No app logic/schema change, APK/EAS build, physical-device test, push or deployment was performed. Existing installed APKs do not contain CU; a new preview build is required to distribute it.

---

## RU Science varsity import — integrated and automated checks complete — 2026-11-18

- **Destination:** Varsity question packs, institution `ru` / `RU`, with source unit labels retained. Added 46 packs / 46 papers / 4,249 questions / 16,996 options / 90 source documents / 45 PNG assets. All pack, paper and question IDs use `ru-sci-*`; the separate non-science 197-question D1 Group-1 pack remains excluded.
- **Question state:** 4,144 verified in both dimensions and eligible for default verified practice. 105 stay unverified in both answer/content fields and remain browseable. The explicit structural review predicate admits 86 unresolved candidates; these were not promoted to verified.
- **Exam boundary:** every RU pack has `examRules: []`. No paper-specific Standard Exam pattern, question quota, timer or marking rule was inferred. Custom Practice remains available. Existing RU 2024–25 Marking Profile remains separate and does not establish an exam pattern.
- **Pre-CU integration checkpoint totals (2026-11-18): 204 Varsity packs / 12,021 university questions; combined seed 205 entries / 13,849 rows / 55,396 options, including one separate ASPECT Library book (1,828 questions, 26 units). Seed schema v12; DB size 26,165,248 bytes; seed ID `b8c40409b656a9432ed0`.
- **Regression coverage:** updated JU/HSTU pack expectations and RU retirement/seed tests. Fresh install checks 46 active RU Science papers with no rule rows; v10→v12 sync checks legacy `ru-c-*`/`ru-vq-*` rows remain retired while the 46 new `ru-sci-*` papers become active. Existing JU/HSTU and ASPECT totals/flows remain covered.
- **Pre-CU verification at the 2026-11-18 RU checkpoint (historical):** full suite 301/301; targeted import/migration tests 9/9; typecheck; lint; packs validation 204 / 12,021, 0 errors / 5,199 warnings; question-assets 65 / 66; content build/check 205 / 13,849; Android no-bytecode export 2,043 modules / 146 assets / ~4 MB JS; SQLite quick_check `ok`; foreign_key_check 0. The later CU integration checks are recorded above.
- **Scope:** no schema migration, DB/runtime logic, scoring implementation, UI or app identity change. Only the RU source packs/assets, generated `bundledManifest.ts`, generated question asset index, three regression test files and project docs changed. The ignored SQLite seed was regenerated locally for builds; it is not committed.
- **Not done:** no APK/EAS build, no physical-device UI test, no push. The released v0.1.9 APK does not contain these RU packs; a new Android build is needed to distribute them.

---

## Android preview v0.1.9 — built and owner-tested — 2026-11-18

- Release metadata: Expo app version `0.1.9`, Android `versionCode 9`, package `com.admissionbd.app`; resolved Expo config retains the existing EAS project ID.
- EAS preview build `5cdcf931-9b67-46f2-9038-47bb7e144c40` completed successfully (**FINISHED**). [EAS build page / APK download](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/5cdcf931-9b67-46f2-9038-47bb7e144c40).
- Owner manually installed and ran the APK on Android and reports that everything checked is working normally; no issue is currently reported. Any subsequently discovered issue will be recorded by the owner. This is an owner-reported manual smoke check; handset/OS and exhaustive screen/accessibility coverage were not recorded.
- Automated checks on Node 22.23.1: 301/301 tests; typecheck; lint; content check (159 packs / 9,600 questions); question-assets check (20/20); ASPECT attestation; pack validation (0 errors / 5,085 warnings); resolved Expo config and diff hygiene all passed.
- The test changes only reconcile stale expected counts with the existing duplicate-correct-option eligibility guard. No app/runtime eligibility code changed during release preparation. Source PDF page 56 Q12 remains held/unverified/unscored because the printed option and working contradict one another.
- GitHub pre-release publication remains an owner action after pushing and merging this branch: tag `v0.1.9`, target the merged default branch, attach the APK downloaded from the EAS page, and include a generated SHA-256 checksum. No push or merge has been performed here.

---

## ASPECT Library UX, verification and performance — implemented 2026-11-18

Supersedes the 2026-11-17 audit and RU-V integration sections below wherever they say the ASPECT book is unverified, permission-pending, shown under Unknown, or rendered as a flat unit list.

- **Landing/logo:** ADR-040 presentation-layer attribution (`src/features/library/presentation.ts`): the ASPECT-collection book is shown under the ASPECT publisher card, the empty duplicate Unknown card is dropped, stored `pub-unidentified` provenance is unchanged. ASPECT logo bundled as `assets/publishers/aspect.png` (256×256 PNG, byte-identical to the owner's file; kept raster because tracing would lose the fine lettering) and registered in `publisherLogos.ts`. RU logo reuses `assets/universities/ru.svg` via `UniversityLogo`.
- **Session drawers:** `src/components/library/SessionDrawer.tsx` + `src/features/library/sessions.ts` render 9 expandable session cards holding the 17 source-set cards (Set n — name, unit chip, question count). Every session and set has Flash, Timed practice (existing `/exam/setup` Custom Practice, unscored, not an official RU exam) and Browse, scoped by `bookId`/`unitId` (descendants included once).
- **Verification:** owner attestation of 2026-11-18 applied by `scripts/ruv-aspect-attest.mjs`; content version 2, book `verified`/`licensed`; 1,826 questions verified (1,804 scorable incl. 6 multiple-answer, 22 no-correct-option browse-only), 2 conflicting-key questions held unverified/unscored. `ELIGIBLE_SQL` now also excludes any question whose correct option duplicates another option. See `docs/ASPECT_OWNER_VERIFICATION.md`.
- **Performance:** book/unit-scoped queries are driven from the book's membership rows; Flash uses one single-fallback pool query (`countFlashPool`); landing/book counts come from one conditional aggregate; Browse loads its first page without waiting for subject counts and counts subjects in one grouped pass. Host-side medians (3 runs, node:sqlite on a temp seed copy, not a phone): Flash setup whole book 4,580 → 19.6 ms, Browse entry 4,609 → 7.0 ms, Custom pool 2,223 → 23.3 ms, landing 32.8 → 23.1 ms. No new index: measured times did not justify a schema migration. Raw results in `.local/bench-*.json` (git-excluded); `scripts/bench-library.mjs` reproduces them.
- Verification: `pnpm typecheck`, `pnpm lint`, `pnpm content:check` (159 packs / 9,600 questions), `question-assets:check` (20/20), `node scripts/ruv-aspect-attest.mjs --check`, `git diff --check`, focused library/seed/startup/exam/UI-logic tests (60/60 in the library+seed group incl. fresh install, v1→v2 upgrade, repeat sync, newer-edition protection; 149/150 earlier in the wider group, the one failure was a wrong assertion that was fixed and re-run) and the Android Metro no-bytecode export (passed, one ~4 MB Android bundle). No physical-device, TalkBack, light/dark visual or Bangla/English on-screen QA was performed; no APK was built.

---

## Owner-requested ASPECT Library UX/runtime audit — completed 2026-11-17 (audit only)

- Read-only audit report: `docs/audits/ASPECT_LIBRARY_UX_RUNTIME_AUDIT_2026-11-17.md`. The two owner screenshots, supplied ASPECT PNG, Library UI/data tree, RU logo registry, exam scope and SQLite query paths were cross-checked.
- Confirmed: the ASPECT book is assigned to `pub-unidentified` with `collection: ASPECT` (the publisher identity is intentionally unknown under ADR-038), while the seeded `pub-aspect` placeholder is empty; the Library should present one ASPECT collection card without rewriting source attribution. 9 session parents / 17 source-set children are rendered as a flat list; per-session Exam action is absent; all 1,828 imported question answer/content flags and the book status remain unverified in the current pack/seed.
- Owner's latest instruction confirms the publication/logo permissions and that the imported question material/existing source answers have been checked. This owner attestation is not yet propagated to the pack/seed; do not treat the current build as already updated. Preserve the three unresolved answer conflicts and explicitly reconcile the eleven duplicate-option cases before scored eligibility changes.
- App-wide multi-select is already implemented in the current branch. Session-level practice should use the existing book/unit scope and be labelled timed Custom Practice, not an official RU Standard Exam until an exact source-matched paper/rule exists.
- Host-side, read-only SQLite measurements identified expensive full-scan book-count queries and a duplicated provisional count in Flash setup; device timing remains unmeasured.
- No app source, question data, asset, seed, config, APK or runtime behavior was changed in this audit. Implementation handoff is pending Claude.

---

## Android preview v0.1.7 — EAS build finished — 2026-11-17

- App version `0.1.7`, Android `versionCode 8`; package `com.admissionbd.app`, EAS project and signing identity unchanged.
- Target: EAS `preview` / internal Android APK for the current RU-V ASPECT Library seed and seed-sync version-protection fix.
- EAS preview build `f1584fb8-0be9-4398-a314-d0fc21507603` is **FINISHED** (completed 2026-11-17 17:41:42 Asia/Dhaka); [build page / logs](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/f1584fb8-0be9-4398-a314-d0fc21507603). [Download v0.1.7 APK](https://expo.dev/artifacts/eas/2wSz5i5tBMwbqy5BPwu3CAUXn6cJrXmx6fvZZwp6DYU.apk) (121,037,466 bytes (~115.4 MiB); expires 2026-12-01 17:21 Asia/Dhaka). APK endpoint was checked and returned HTTP 200. No physical-device installation or Library visual QA is claimed.

---

## RU-V ASPECT Library integration — completed local implementation — 2026-11-17

- RU-V is bundled as one separate ASPECT Library publication, not as an active RU university question-pack batch. The original 15 archived JSON packs / 17 printed source sets and the Lokkho archive remain untouched and independently verifiable.
- Prepared Library publication: 1 book, collection `ASPECT`, 26 units, 1,828 questions, 7,312 options, 1,828 source explanations, 20 figure assets and original PDF page/question provenance on all 1,828 records.
- Source-key semantics are preserved honestly: all 1,828 question answer/content states are stored `unverified`; 1,797 are single-choice records with a marker printed in the compiled PDF (provisional only); 31 are browse-only (22 PDF `×`/no correct option, 6 multiple-answer, 3 source contradictions with keys withheld). Eleven additional duplicate-option questions are excluded from the provisional single-choice pool, leaving 1,786 provisional practice candidates. All 1,828 remain browsable.
- The 154 raw extraction records outside the prepared set remain excluded: 38 are non-MCQ records and 116 MCQs did not have reliably extracted options. They are retained in the exclusion ledger rather than silently omitted from the audit trail.
- Offline delivery: `data/library-packs/ruv-aspect-library-pack.json` plus 20 files under `data/question-packs/assets/ruv-aspect/` feed the generated content manifest and SQLite seed. The seed has 159 bundled entries (158 university question packs plus 1 Library pack), 9,600 question rows, 38,400 option rows and schema v12. Library storage has one book, 26 units and 1,828 unit-question memberships.
- Startup sync supports Library publisher/book/unit/membership records. A focused regression now ensures an older bundled edition cannot overwrite an already-installed newer Library edition; the old bundled signature is checkpointed before content rows are touched.
- Verification: focused Library/seed/startup tests 24/24; RU retirement/migration tests 5/5; Library catalogue tests 6/6; typecheck, lint, `content:check`, `question-assets:check`, `git diff --check`, Android Metro no-bytecode export, staging SHA-256 76/76, RU-V archive 36/36 and Lokkho archive 90/90 all pass. See `docs/RUV_ASPECT_IMPORT.md` for commands and scope.
- Not performed: native APK build, physical Android installation, Library visual QA or TalkBack. The latest owner-verified v0.1.6 APK predates this change; a new preview build is needed before the device sees the new seed. These are release/device follow-ups, not failures of the local seed build/sync checks.

---

# Current state

## Historical implementation checkpoint — Phase C and Phase D archive/removal — 2026-11-17 (before RU-V Library integration)

- Repository: /home/kali/gpt-workspace/bd-admission-app.
- Branch: feat/import-hstu-verified-answers-2026-11-12.
- Phase C is committed locally as fe86f53: shared offline asset pipeline + CI check, structured MathBlock rendering for fractions, roots, matrices, determinants, piecewise/aligned forms, and the 20-question RU-V source-figure inventory.
- Phase D is committed locally: the 59 RU packs and 45 Lokkho question images are removed from active app source; schema v11 retires already-imported RU/RU-V records without deleting history; active catalogue and practice queries exclude retired papers/batches.
- External archives are independently verified:
  - Lokkho: 44 packs / 4,009 questions / 45 assets / 46 references; 90/90 SHA-256 entries pass.
  - RU-V: 15 packs / 1,828 questions / 17 printed source sets / 20 figure crops; 36/36 SHA-256 entries pass.
- Generated active content: 158 non-RU packs / 7,772 questions / 31,088 options; 2,512 verified eligible questions; 5 active institutions / 168 papers. The regenerated seed has no RU batches, questions or Lokkho asset references. assets/universities/ru.svg remains.
- Verification on Node 22.23.1: 282/282 tests; TypeScript, lint, content build/check, asset check, pack validation (0 errors; 5,085 warnings), Android no-bytecode Metro export (~4 MB JS bundle), and git diff --check passed. Both archive verifiers and both SHA-256 manifests passed.
- Migration tests cover realistic schema-v10 upgrade, history/user-data preservation, repeated sync, re-delivered RU seed rows, database reopen, a fresh synthetic install and fresh install with the real 158-pack seed.
- Not performed: physical Android device/emulator QA, dark-theme/narrow-width visual review of MathBlock, TalkBack testing or installation of an APK containing this Phase C/D state. The latest owner-verified APK remains v0.1.6 and predates these changes; a new preview build/install is required for device verification.
- Final implementation, documentation and diff review are committed locally. No push was performed.

Detailed evidence:
- Phase C: docs/implementation/PHASE_C_SHARED_VISUAL_RENDERING.md.
- Phase D and migration: docs/audits/RU_PACK_EXTERNAL_ARCHIVE_AND_APP_REMOVAL_HANDOFF_2026-11-17.md.
- Source figures: docs/audits/RU_V_FIGURE_INVENTORY_2026-11-17.md.
- Decisions: ADR-035, ADR-036 and ADR-037 in docs/DECISIONS.md.

## Latest implementation and release candidate — 2026-11-13

- Home Hero is now a compact composite card: a decorative campus-photo cover with navy text scrim, separate native practice/mock-exam CTA controls, responsive stacking and resume behavior. Current asset: `assets/home/hero-cover.jpg` (782×382 crop from the supplied UI/UX reference); it is a temporary reference-derived image, not final bespoke artwork. Rights confirmation is required before public distribution. See `docs/implementation/PHASE_07_HOME_HERO.md` and `assets/home/README.md`.
- Fixed the Hero CTA styling issue by removing unsupported callback-valued Pressable styles. Fixed dark Profile Stat values with an explicit semantic foreground; no global `Txt` change.
- Exam setup received only a minimal duplicate-query reuse: the provisional-only subject-pool count is read once. The large-catalogue selection work is otherwise intentionally unchanged.
- Automated validation on Node 22.23.1: full suite 240/240, TypeScript, lint, `pnpm content:check` (217 packs / 13,609 questions), Expo public config and Android no-bytecode Metro export passed before the EAS build. The owner subsequently installed and ran the v0.1.6 APK and confirmed the previously reported runtime issues are fixed; no current app issue was reported.
- Release metadata: app/package version 0.1.6, Android versionCode 7, application ID `com.admissionbd.app`; EAS project ID and signing identity unchanged. EAS preview build `dcf1b743-ea08-4d27-b01f-82fe26374ffa` is **FINISHED** (completed 2026-11-13 11:50:33 UTC / 17:50:33 Asia/Dhaka): https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/dcf1b743-ea08-4d27-b01f-82fe26374ffa. [Download the v0.1.6 APK](https://expo.dev/artifacts/eas/YQKciJKyuDUM1AJVS8fRe3xqjnNz-k0xvT0MjSe7bD8.apk).
- Previous v0.1.5 / code 6 build `35d0f228-a328-4e1c-898d-a853445b00ee` is FINISHED but predates the current Home Hero runtime fixes. APK: https://expo.dev/artifacts/eas/J56SlEhV00jiqA1bmUe6BhQfFLExyGH5UASE5wkprnw.apk.
- Owner verification: v0.1.6 installed and launched successfully; owner reports the previously raised Hero/theme/runtime issues are fixed and there are no known outstanding app issues. Exact handset/OS and a per-screen test matrix were not recorded. Keep additional device checks optional unless a new issue appears.

## Historical Publications & Books Library audit — 2026-11-17 (before current owner archive decision)

- Verdict: Phase 8 foundation exists, but the end-to-end Library publishing/content workflow is **not complete**. The five seeded publisher rows are metadata-only; pub-aspect currently has no book/questions and no actual LibraryPack is present.
- Implemented: Home shortcut; publisher/book/unit screens; migration v8; LibraryPack v1 type/validator/transactional importer; book/unit Browse/Flash/book-level Custom Practice scopes; history/result labels; soft remove/restore contracts.
- Missing: actual RU-V LibraryPack conversion/build and installation path; runtime/UI caller for installLibraryPack; real catalogue/content source; install/update UI; Phase 9 source/hash/download UI wiring; Phase 10 backend/CMS.
- App-wide gap (not RU-specific): multiple-answer questions remain single-select in the shared QuestionCard/Flash/Standard Exam paths and are excluded from ELIGIBLE_SQL. Existing question-image rendering is tied to the Lokkho-only static asset index. MathText supports common notation but is not a full TeX/matrix/diagram renderer. These shared runtime, scoring, persistence and visual-asset capabilities must serve all university packs and Library content.
- Focused checks: Library/content-manager/brand tests 25/25 pass; typecheck pass; lint pass. No real ASPECT pack, Metro/Android export or device visual QA was exercised.
- Next target: one RU-V ASPECT book with 17 test units only. RU Lokkho must be archived outside the app/ASPECT and remains a separate optional reuse audit.
- Detailed report: docs/audits/LIBRARY_IMPLEMENTATION_STATUS_AUDIT_2026-11-17.md.

## Historical RU source audit and initial ASPECT proposal — superseded by ADR-035

- RU-V is currently 15 JSON batches / 15 paper rows / 1,828 questions, but represents 17 source sets. The two combined batches cover 2021–22 PDF pages 67/78 and 2022–23 pages 44/55. The target is 17 logical test entries, not necessarily 17 JSON batches.
- The PDF prints Unit A on both 2024–25 sets: মহানন্দা (p1) and পদ্মা (p12). The earlier C catalogue correction is superseded; restore source-facing A in a future authorized data change. No pack JSON was edited.
- Scanner findings: 35 duplicate-option pairs across 30 questions; 15 Bangla caret candidates; 2 replacement characters; 3 null separate-explanation fields plus additional option/explanation boundary defects. Selected examples were source-checked, but the full visual audit is not complete.
- RU-V includes 22 no-correct-option and 6 multiple-answer records. Current eligibility remains 1,800 single-choice questions. Multiple-select needs Flash/Standard controls, persistence and exact-set scoring before multi-answer records enter scored pools.
- All 1,828 RU-V records currently have empty assetPaths. RU-V needs its own source-driven visual inventory/crops, but the multi-select engine, diagram renderer and validated offline asset pipeline are app-wide capabilities shared with every supported question source.
- Owner decision: only the 17 audited RU-V source sets will be added under one ASPECT Library book. The 44 RU Lokkho packs / 4,009 candidates must be moved to an external archive and kept out of ASPECT; audit them for optional reuse only. Muse has separately been asked to create a new pack, so Lokkho may remain unused. The archive move has not happened yet: the candidate packs/assets are still in the app repository.
- Documentation-only checkpoint. App-wide multi-select/visual-content implementation, RU-V source visual audit, LibraryPack conversion and RU-V cutover remain pending; no commit/push.

Reports: docs/audits/RU_VERIFIED_QUESTION_BANK_SOURCE_AUDIT_2026-11-17.md and docs/audits/RU_ASPECT_LIBRARY_INTEGRATION_PLAN_2026-11-17.md.

## RU/HSTU catalogue identity correction — 2026-11-16

- Historical implementation snapshot only: the two RU-V 2024–25 sets were changed to C Unit. The 2026-11-17 source audit found both source headers print Unit A; current source-facing metadata should be A. This correction is pending and not implemented.
- The five duplicated normal-HSTU 2024–25 A/B shift papers now use the existing canonical IDs. Normal HSTU is 17 papers / 950 questions / 939 verified practice-ready; all 34 added verified IDs remain. HSTU-U retains 105 pending questions.
- Migration v9 merges old alias appearances and active session filter references while preserving question rows, bookmarks, answers, immutable result snapshots and marking-profile snapshots. replaceExistingPaperIds keeps shared canonical questions safe during pack replacement/re-import.
- Full implementation and verification: docs/audits/RU_UNIT_NAMING_AND_HSTU_PAPER_GROUPING_AUDIT_2026-11-16.md.

## Roadmap status — see table (reconciled 2026-11-13)

| Phase | Status |
|---|---|
| 1 Loading UI Polish | Implemented — Pending Owner Verification |
| 2 University identity, logos, filters | Implemented — Pending Owner Verification |
| 3 Shared subject selection | Implemented — Pending Owner Verification |
| 4 Configurable marking rules | Implemented — Pending Owner Verification |
| 5 Standard Exam improvements | Implemented — Pending Owner Verification |
| 6 Settings & dark mode | Implemented — Pending Owner Verification |
| 7 Home hero redesign | Implemented — Owner-reported runtime verification pass |
| 8 Publications & books library | Implemented — Pending Owner Verification |
| 9 Online + offline content management (optional) | Partially implemented — local contracts only; no remote source |
| 10 Backend & CMS foundation (optional) | Deferred — contract documented; nothing deployed |

Authoritative table and chronological log: docs/implementation/IMPLEMENTATION_LOG.md (this table must always match it).

- Phase 1 (docs/implementation/PHASE_01_LOADING_UI.md): Phase 1 added: returning-launch escalation to the progress UI after 1.5 s, a 4 s Home-ready fallback, splash-matching setup first frame, shorter/Reduce-Motion-aware ready hold, and a 150 ms delayed `LoadingView` spinner. Lightweight checks only (policy test 5/5, targeted tsc/eslint); full suite, builds and device QA are deferred to the owner. See docs/implementation/PHASE_01_LOADING_UI.md.
- Phase 2 (docs/implementation/PHASE_02_UNIVERSITY_EXPERIENCE.md): Varsity tab shows parent universities with an All|DU|RU|JU|HSTU filter bar; logos use a monogram fallback until licensed assets are supplied.
- Phase 3 (docs/implementation/PHASE_03_SHARED_SUBJECT_SELECTION.md): shared All/Single/Multiple subject selection for Flash, Custom Practice and generic Standard Exam; validated route params; grouped pool counts; implemented, pending owner verification (device testing deferred).
- Phase 4 (docs/implementation/PHASE_04_CONFIGURABLE_MARKING_RULES.md): configurable marking profiles with per-value provenance, migration v6, per-university/global defaults, user profiles, session snapshots; implemented, pending owner verification.
- Phase 5 (docs/implementation/PHASE_05_STANDARD_EXAM_IMPROVEMENTS.md): question palette, mark-for-review (migration v7), time warnings, submit summary, per-subject results, review filters, practice-missed; implemented, pending owner verification.
- Phase 6 (docs/implementation/PHASE_06_SETTINGS_DARK_MODE.md): Settings screen and light/dark/system theme (CSS-variable tokens via src/settings), persistent preferences (theme, motion, haptics, question text size), dark splash; implemented, pending owner verification (needs native rebuild for expo-haptics).
- Phase 7 (docs/implementation/PHASE_07_HOME_HERO.md): compact cover-based Hero with separate native CTAs and resume mode; implemented and owner-reported runtime verification pass.

## HSTU verified-question import — 2026-11-12

- Claude's accepted HSTU verification ledger was the source of truth: **664 unique question IDs** are now in the normal HSTU catalogue with both answer and content status set to verified.
- **657** questions moved from HSTU-U appearances to 15 new HSTU papers; **7** questions already attached to HSTU received their accepted answer mappings/status update.
- At the 2026-11-12 import checkpoint, normal HSTU contained **22 paper rows / 950 questions**; after the 2026-11-16 consolidation it contains **17 logical papers / 950 questions**. **939** have verified answers and content and are eligible single-choice records. Eleven older baseline questions remain pending answer status in HSTU (10 unknown, 1 unverified).
- HSTU-U retains **105 pending questions** across 15 papers (102 answer-unverified, 3 answer-unknown; content remains unverified). The **116 baseline pending** questions were not promoted or modified. Three off-baseline pending-ledger records were also left unchanged.
- Question IDs, stems, option order/text and source references were preserved. No JU, RU or DU content, runtime logic, or exam rules changed.
- Verification: 18 pack files and the generated manifest updated; 217 packs / 13,609 questions rebuilt. Full test suite passed 142/142; typecheck, lint and content check passed; SQLite quick_check passed and foreign-key check returned zero issues. All 664 ledger IDs and keys reconcile, pending objects match the pre-import backup, and staged/app pack hashes match.
- No new APK was built or installed for the 2026-11-12 import or 2026-11-16 catalogue consolidation; migration v9 and the updated seed reach an installed device through a new app build.

## Startup UI targeted implementation — 2026-11-11

- The branded five-stage setup UI is now reserved for first-run library setup and actionable startup failures/retries. Returning cold launches keep the native splash visible while SQLite startup/content reconciliation runs; the setup sync gate is released when progress.mode becomes returning.
- The returning splash is hidden only after Home's initial query has settled and its data-backed or actionable error view has laid out. First-run setup also remains on screen until this Home-ready signal, preventing the old Home LoadingView from showing beneath the exit fade.
- The five real stage states and progress math are unchanged. Completed checkmarks now use a 65 ms stagger / 180 ms native-driver opacity-scale animation; Reduce Motion is respected. Existing brand mark, gradient, shimmer, progress fill and overall layout are retained.
- Fatal DB/migration errors still show the branded retry UI. The retry action keeps that recovery screen mounted through the next attempt. SQLite sync, seed transactions, content and user records are unchanged.
- Verification: 142/142 tests, pnpm typecheck, full pnpm lint, pnpm content:check (217 packs / 13,609 questions) and Android no-bytecode Metro export (1,853 modules / 3.5 MB JS / 123 assets) passed. No dependency, app version or native identity changed.
- No APK build or physical-device recording was done in this pass. The previous square flash is mitigated by the new readiness handoff in source, but its actual disappearance still needs release-device visual QA. Full evidence: docs/STARTUP_UI_AUDIT.md; checklist: docs/QA_CHECKLIST.md.

## Incident follow-up — v0.1.3 first-launch failure and v0.1.4 fix (2026-11-05)

- Owner-reported device result: v0.1.3 / Android versionCode 4 opens the branded setup screen but fails at **Importing question library**. The on-screen retry state says the primary profile/bookmark/practice data is preserved; do not uninstall or clear app storage while updating.
- The previous build was verified only at the packaging layer: its embedded content_seed.db hash/CRC and SQLite integrity were checked. That was not a physical-device runtime test, and the app must not have been represented as device-ready.
- Source-level defect found: expo-sqlite.defaultDatabaseDirectory returns an absolute filesystem path (for example /data/user/0/.../SQLite), while Expo File's File constructor expects a file:/// URI. v0.1.3 passed the raw path directly when creating the disposable sidecar destination. This invalid URI/path-type handoff is a concrete startup failure candidate at the exact seed-materialization stage.
- v0.1.4 now converts the SQLite path to a proper file:// URI before constructing File, converts the URI back to an absolute path for SQLite ATTACH, and uses expo-file-system/legacy copyAsync so Android raw-resource identifiers are handled by the native resource copier as well as ordinary file URIs. The retry screen also displays the native error message (truncated) to make any remaining device-only issue diagnosable.
- App version is now **0.1.4**, Android **versionCode 5**; package ID com.admissionbd.app, EAS project and signing identity are unchanged.
- Verification after the fix: **139 tests**, TypeScript, ESLint, seed/content integrity, all 217 pack validation, Expo config, Android prebuild and Android Metro export pass. EAS v0.1.4 preview build 040c75b2-0bbd-47b5-b859-cdb7f179f968 completed successfully (FINISHED) on 2026-11-05 at 14:59:43 UTC / 20:59:43 Asia/Dhaka. Build metrics: queue 23m07.529s, worker build 18m48.733s (Gradle phase 17m19.883s), total 42m00.902s. App version 0.1.4, Android versionCode 5, application ID com.admissionbd.app. APK: https://expo.dev/artifacts/eas/ePmli5F3NH4vc9q1RupboKmJbt2FxkI8YdjbMW54-Jo.apk (~112 MiB; 117,408,124 bytes). APK SHA-256: 980cdfdd216ac588148b8d78a079df6660143a35f793d543b24fc25d8bfab670. The embedded assets/content_seed.db is 23,724,032 bytes; its SHA-256 1f26f2eb1ad59b2d3dee7272908bc1e91476452dc1c1035dfb06a60785fbf32e exactly matches the generated source seed. Full APK ZIP integrity passed across all 1,367 entries, SQLite quick_check is ok, user_version=5, and foreign_key_check reports zero violations. Seed catalogue counts: 217 exam papers/packs, 13,609 questions, 54,436 options, 217 question batches. User-owned bookmarks, profiles and practice-session tables are empty in the bundled seed as expected.
- Expo Doctor: **20/21 checks passed**; the sole failure was an Expo SDK patch-version mismatch across five packages. It did not block prebuild, Gradle or APK creation. Record patch alignment and a Doctor rerun for a separate dependency-maintenance pass; no rebuild is needed solely for this advisory.
- Owner has installed and verified v0.1.4 on a physical phone; the v0.1.3 first-import failure is closed for that candidate. The later square-flash observation received a targeted Home-readiness handoff fix on 2026-11-11; actual disappearance still awaits release-device visual QA. The separate Expo Doctor patch-alignment advisory remains a maintenance follow-up.


## Previous seed-based Android preview — v0.1.3 (built; owner-reported first-launch failure)

- Release version: **0.1.3**, Android **versionCode 4**, package `com.admissionbd.app`; EAS project `16ba69b8-96d7-4856-a197-77acddebe1ec`, owner `sk_king13`. The previous v0.1.2 / code 3 APK predates the SQLite seed runtime.
- EAS internal Android APK build **FINISHED** on 2026-11-05 at 13:32:51 UTC (19:32:51 Asia/Dhaka): `37cb93c4-74d3-4cca-a708-8b6ee3e01bfd`. [Open the EAS build/install page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/37cb93c4-74d3-4cca-a708-8b6ee3e01bfd) or [download the v0.1.3 APK](https://expo.dev/artifacts/eas/GbpVc5weeTUfrjGYtI-rQmizgW6eGG52y1xPM2kDdr8.apk). APK size: 117,428,288 bytes (~112 MiB).
- The generated seed filename is `content_seed.db` (Android resource names do not allow hyphens). The `expo-asset` config plugin copies it to `android/app/src/main/assets/content_seed.db` during native prebuild. Source and native copies have identical SHA-256 `1f26f2eb1ad59b2d3dee7272908bc1e91476452dc1c1035dfb06a60785fbf32e`. The finished EAS APK's `assets/content_seed.db` entry was extracted from the packaged APK and checked: SHA-256 matches the source, ZIP CRC passes, SQLite `quick_check=ok`, foreign-key issues `0`, schema v5, 217 packs / 13,609 questions, seed ID `c8f23baab9c12b7c2f24`.
- The exact EAS `eas-build-pre-install` package script ran successfully under Node 22.23.1 without installed project dependencies; it regenerates the ignored DB before Expo prebuild. Generated `android/` and `ios/` native projects are ignored so managed EAS prebuild runs from app config.
- Latest automated verification before EAS build: **139/139 tests**, TypeScript, ESLint, frozen-lockfile install, EAS pre-install hook, 217-pack validation (13,609 questions / 0 errors / 9,785 warnings), SQLite integrity, benchmark, resolved Expo config, Android native prebuild, Metro export and EAS APK build pass. Native, exported and APK-embedded DB copies pass quick_check, FK, schema v5, 217-pack and 13,609-question checks. EAS Expo Doctor returned 20/21 because five Expo SDK dependencies are one patch behind its current recommendation; Gradle continued and the build finished successfully.
- Latest Node host benchmark: seed import **1,419 ms**, returning sync **2 ms**; legacy JSON parse **414 ms**, legacy returning signatures **271 ms**, legacy sample 25 packs / 1,249 questions **740 ms**, projected legacy full import **8,066 ms** (linear extrapolation only). These are not Android-device timings.
- Android Metro export: 1,864 modules, 3.5 MB JS bundle and 123 assets including a 23.72 MB SQLite seed. This does not imply the total APK shrank by the same proportion.
- Owner installed/tested v0.1.3 over the previous app and reported failure at the first question-library import. That historical issue was addressed in v0.1.4, which the owner has since installed and verified successfully on a physical phone.

## Seed-based startup implementation — 2026-11-05

- Replaced 217 JSON runtime imports with a generated SQLite seed asset (22.63 MiB locally, gitignored) plus a small generated/committed manifest. The source-of-truth JSON packs remain unchanged: 217 packs / 13,609 questions.
- Added build-time validation and seed generation through the real migrations/importer; the builder checks SQLite integrity, foreign keys, schema/format, ordered pack signatures, question counts, content-table totals and empty user-owned seed tables. CI builds the seed and runs a read-only integrity check before tests.
- Runtime imports the seed lazily only when signatures are pending, checks seed metadata before copying, uses set-based SQL and grouped transactions capped at 1,500 questions. A group commit and its batch signatures are atomic. Failed groups are isolated pack-by-pack; a killed process resumes from missing signatures on the next launch.
- Provider state now preserves the libraryComplete result and exposes incomplete sync as a warning. Startup metrics use per-attempt elapsed windows while retaining process-relative app/font marks across retries.
- Progress fill uses native-driver translateX instead of JS-driven width animation. Existing Reduce Motion/accessibility support remains. Reanimated APIs are not used; no extra plugin/configuration was added.
- Latest host benchmark (Node 22.23.1): legacy 25-pack sample 740 ms, extrapolated full first import 8,066 ms; new full 217-pack seed copy 1,419 ms; new returning content sync 2 ms. Android no-bytecode export confirms the JS bundle is now 3.5 MB and contains a separate 23.72 MB SQLite asset. These are host/export measurements, not APK-size or Android-device startup results; see `docs/STARTUP_PERFORMANCE.md`.
- Background behavior remains lifecycle-aware retry and transaction-safe next-launch recovery, not guaranteed continuous background execution. No WorkManager/foreground service is included; rationale and reassessment criteria are documented in `docs/STARTUP_PERFORMANCE.md`.
- The v0.1.2 APK predates the seed changes and does not validate the seed asset path. It is superseded by v0.1.3, which built successfully but later failed on the owner's phone during the first question-library import; see the incident record above.

## Android correctness preview preparation — 2026-11-05 (pre-seed APK checkpoint)

- Release candidate source version: **0.1.2**, Android **versionCode 3**, package **com.admissionbd.app**; the Expo slug, EAS project ID and signing identity are unchanged.
- EAS CLI authentication was checked against account **sk_king13**. The EAS build history contained only the earlier v0.1.1 (code 2) and v0.1.0 (code 1) completed preview jobs; no v0.1.2 job existed at this checkpoint.
- The v0.1.2 preview profile was built successfully as EAS internal APK `af78b85f-7a2b-4fba-b693-532c7d218f8b` after this initial preparation checkpoint. It contains the correctness changes but predates the seed-based asset path; v0.1.3 is the previous seed-based build; its physical first-import failure is recorded at the top of this document.
- Resolved Expo public config confirms version 0.1.2, Android versionCode 3, package ID, slug and EAS project ID. The version/documentation update is committed locally as c93c7f3; device-level verification remains owner-pending after the APK is installed.

## Profile, math notation and exam-rule integrity — 2026-11-05

- Profile display-name writes now use `saveDisplayName`: write → read back → compare normalized value → report success only after persistence is confirmed. Drafts are saved on blur/submit and best-effort when leaving the profile screen; a synchronous ref guard prevents duplicate concurrent writes. The raw question-pack batch list has been removed from the student profile.
- `MathText` renders a conservative set of scientific notation at the UI layer (question and option text), including powers/subscripts, ionic charges, common units/scientific notation, vector hats, permutations and nuclides. Source strings in pack JSON and SQLite are not transformed. Ambiguous/unsupported patterns remain verbatim; the new component supplies spoken math labels for accessibility.
- Exam rules now distinguish `totalMarks` for an MCQ component from the three values required to calculate a score. DB migrations v4/v5 persist component total and snapshot it to a practice session. No unknown penalty or unanswered value is defaulted to zero. Partial rule notices show only the sourced fields and suppress numeric scores.
- Exact-paper sessions require their own complete count and duration. Generic 100 questions/60 minutes applies only to general all-catalogue practice. Exact papers with missing/unusable formats offer an explicitly user-configured, unscored Custom Practice choice.
- Official 2024–2025 source research: partial rule facts applied to 3 JU and 5 HSTU verified-source packs; the remaining 49 of 57 original JU/HSTU rules stay unconfigured. All 99 JU-U/HSTU-U candidate-bank rules remain unconfigured. RU official rules are documented but not attached to the current 127/128-item third-party C-unit variants because neither is an exact official 80-question paper. See `docs/EXAM_RULE_RESEARCH.md`.
- Read-only quality audit scans all **217 packs / 13,609 questions**: **148 findings** overall, **137** at review or higher (117 duplicate-option candidates, 15 Bangla caret artefacts, 3 likely option-label remnants, 2 likely replacement-character candidates; 9 informational findings are excluded from the review threshold). These are triage flags, not confirmed errors. No source question/option was edited by this audit.
- Automated implementation work is recorded in `docs/QA_CHECKLIST.md`; device-level QA and a new APK build remain pending. The published v0.1.1 EAS APK predates this branch.

## Historical implementation snapshots

### Historical branded startup/setup UI implementation — 2026-11-01 (runtime JSON loader superseded on 2026-11-05)

- Added a branded Bangla/English setup screen with the app logo/name, responsive layout, animated progress, five startup stages, a processed question-pack counter, offline reassurance, retry state, accessibility progress semantics and Reduce Motion support.
- Progress is emitted from the actual pack-sync loop. The library bar is weighted by each pack's question count; `done/total` means processed pack attempts (including failures), not that all imported records are valid or successful. Database/app-data/finalizing stages are stage-level indicators, not exact percentages for every SQL operation.
- At that historical checkpoint, the setup screen deferred evaluation of the runtime `bundledPacks` JSON modules until first layout. That loader was removed on 2026-11-05 and replaced by the generated SQLite seed architecture described at the top of this file and in `docs/STARTUP_PERFORMANCE.md`.
- At that 2026-11-01 checkpoint, no SQLite schema or question-pack content changed and the UI covered startup while the legacy sequential importer ran. The later 2026-11-05 seed implementation is documented separately above; background execution still is not guaranteed.
- Automated verification: **76/76 tests**, `pnpm typecheck`, `pnpm lint`, and Android `expo export --platform android --no-bytecode` passed (2,058 modules, 22 MB JS bundle, 122 assets). This export is not an installable APK and does not prove on-device UI behavior.
- **Current EAS preview:** version `0.1.1`, Android `versionCode 2`, build ID `b4745dc4-0069-4a86-bb5b-234e5f377dfd`, profile `preview` / internal APK, package `com.admissionbd.app`. [Open the Expo build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/b4745dc4-0069-4a86-bb5b-234e5f377dfd). The build finished from the current branch using the existing EAS-managed Android keystore; [download the APK](https://expo.dev/artifacts/eas/D9pljPNWvlCv1Z9QPKhyeDs0OKW8T5Bo-CmM53iFC30.apk). EAS reports `FINISHED` (completed **2026-11-01 12:19:53 +06:00**); its device install/update QA remains pending.
- **Pending:** check fresh-install and returning-install flows on a physical Android device, including Bangla/English, progress, retry, small-screen layout, reduced motion and data preservation. The historical `v0.1.0-preview.1` APK does not contain this interface or the latest JU/HSTU packs.


## Current Android preview build — v0.1.1 (2026-11-01)

- EAS build ID: `b4745dc4-0069-4a86-bb5b-234e5f377dfd`; [build/install page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/b4745dc4-0069-4a86-bb5b-234e5f377dfd).
- App version `0.1.1`, Android `versionCode 2`, package `com.admissionbd.app`, EAS profile `preview`, distribution `INTERNAL` (APK), Expo SDK `57.0.0`.
- Includes the branded startup/setup UI and the current 217-pack / 13,609-question catalogue. The previous EAS-managed Android keystore is reused so the APK can update the previous installation without changing the application ID/signing identity.
- Build status: **`FINISHED`** at **2026-11-01 12:19:53 +06:00**. [Download the installable APK](https://expo.dev/artifacts/eas/D9pljPNWvlCv1Z9QPKhyeDs0OKW8T5Bo-CmM53iFC30.apk) or use the [Expo build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/b4745dc4-0069-4a86-bb5b-234e5f377dfd). The build page says it expires on **2026-11-15 12:05 +06:00**. No GitHub release was created for this internal preview. Physical-device verification remains owner-pending.

## Android preview release — 2026-10-31 (Asia/Dhaka)

- GitHub repository: [itssourov13/bd-admission-app](https://github.com/itssourov13/bd-admission-app); default branch `main` is at merge commit `3aa125d4e12cdca1702f976f20c1f60a765923d1` (PR #2 merged).
- Public GitHub pre-release: [BD Admission v0.1.0 Preview 1](https://github.com/itssourov13/bd-admission-app/releases/tag/v0.1.0-preview.1), tag `v0.1.0-preview.1`, published **2026-10-31 04:16:28 +06:00**. The release is explicitly a pre-release, not a Google Play production release.
- APK asset: [`BD.Admission.v0.1.0.apk`](https://github.com/itssourov13/bd-admission-app/releases/download/v0.1.0-preview.1/BD.Admission.v0.1.0.apk); size **112,443,213 bytes (107.2 MiB)**; SHA-256 `da7f928827ae6945eddebedc817dabe2c9b0467240dc0d59ec4a0170d0a14f9d`.
- EAS preview build ID: `d5e516cd-eefe-44f4-866d-b440ef188da9`. Its APK was uploaded to the GitHub Release and installed/checked by the owner on a physical Android device; the owner reported the device verification as successful. Owner-observed startup: about one minute on the initial first load, then about 2–3 seconds on subsequent opens.
- CI: PR #2 merged successfully. The [PR workflow run](https://github.com/itssourov13/bd-admission-app/actions/runs/41109514896) and [main push workflow run](https://github.com/itssourov13/bd-admission-app/actions/runs/41109555081) both completed successfully.
- Still open: production EAS AAB, Play Console listing/assets/privacy declarations and production rollout. The README artwork is a three-screen showcase, not the final Play Console asset pack.

## JU-U + HSTU-U unverified candidate-bank import — 2026-11-01

- Added 99 packs / **5,773 candidate questions** from `/home/kali/gpt-workspace/museai/admission-app-research/unverified-import-ready/Admission_Import_Format_Unverified_Questions.zip` (SHA-256 `b1de68b088229d8bbeb8e216e7409f2e6de6f88bd14755e766d00a177a9392a8`). JU-U: 84 packs / 5,011; HSTU-U: 15 packs / 762.
- Separate institution identities: `ju-unverified-bank` / `JU-U` and `hstu-unverified-bank` / `HSTU-U`. Existing verified `ju` / `JU` and `hstu` / `HSTU` entries were preserved unchanged.
- Every question content status remains `unverified`. Answer statuses: JU-U 4,820 unverified / 191 unknown; HSTU-U 743 unverified / 19 unknown (combined 5,563 unverified / 210 unknown). There are 19 multiple-choice records.
- The provisional single-choice pool contains **5,502** candidates (JU-U 4,780; HSTU-U 722). Forty-two one-key questions with repeated normalized option text remain browseable but are withheld from provisional scoring. Normal verified eligibility remains zero for both candidate banks.
- All 99 exam rules remain `unconfigured`; no official timing, question count, section rule or marking scheme was inferred. Provisional source-key feedback may be wrong.
- All 99 transformed packs passed exact round-trip comparison after reversing only identity remaps. Source ID collisions were namespaced; all references were updated. Question/option/key/status/provenance fields were preserved.
- Exact overlap audit found 12 text+ordered-option matches and 95 additional same-stem/different-option-order/text matches against current packs. No question records were merged automatically.
- The separate `GST_CLUSTER` folder (3 packs / 287 questions) was excluded completely and is reserved for a separate import task. Some HSTU paper records cite a compilation whose title mentions GST but remain institutionally HSTU-specific.
- The bundle now contains **217 packs / 13,609 questions** across 7 institutions. The published preview APK predates this import; a new build/install is required to deliver these banks to devices.

## README showcase — 2026-10-31

- Added three 1080×1920 portrait JPEG composites in `docs/assets/showcase/`: Home, Varsity catalogue and Profile. The layouts use generated abstract brand artwork behind the supplied runtime UI captures; the app interface itself was not redrawn.
- Personal display-name text is replaced with `Learner`. The visible profile counters remain values from the captured local sample profile and are not product-wide usage metrics.
- These assets are for the repository README showcase, not a final Play Console listing package. Google Play highly recommends at least four high-resolution screenshots for app recommendation surfaces; one more authentic runtime screen is needed before preparing that set.

## Verified JU + HSTU question-bank import — 2026-11-01 (separate from JU-U/HSTU-U candidate banks)

- The generated bundle index now contains **118 schema-valid JSON packs / 7,836 questions**: DU 2/180, RU C 44/4,009, RU-V 15/1,828, JU 50/1,526 and HSTU 7/293.
- The latest import added **57 packs / 1,819 questions**. JU spans academic sessions 2010–2011 through 2024–2025 (31 represented session/unit combinations). HSTU includes 2016–2017, 2017–2018 and 2024–2025 only; its 15–20-year collection target remains incomplete.
- All new questions have `contentVerificationStatus: verified`. Answer states were preserved: JU 1,414 verified / 111 unverified / 1 unknown; HSTU 275 verified / 8 unverified / 10 unknown. The combined verified single-choice practice addition is **1,668** (JU 1,393; HSTU 275). Six JU multiple-choice items, 16 JU no-correct-option items and six repeated-option-text warnings were not normalized into different questions or answers.
- Source archive SHA-256: `cd3f0b449ae9cb18a254197dfe557198e2039ab74d4e0ff64e2abf69cd972f1b`. One source ID reused across 24 JU packs was batch-namespaced, with all references updated. The original archive remains unchanged outside the app repo.
- **At the 2026-11-01 checkpoint only**, all 57 JU/HSTU rules remained `unconfigured` and no official pattern had been inferred. This historical snapshot is superseded by the 2026-11-05 source-backed metadata update above. Current exact-paper behavior must use only the corresponding paper's own count and duration; global defaults do not apply to exact papers.
- Validation: 57/57 new packs pass with 0 errors / 125 warnings. The pack index has 118 imports. Full fresh SQLite dry-run imported all 118 packs with zero failures: 7,836 questions, 31,344 options, 168 source documents, 7,836 appearances and 5 institutions. All 57 new packs re-imported idempotently.
- The Muse archive was reported verified by the user; question-by-question re-verification was intentionally not repeated. Per-question answer verification fields remain the practice-eligibility source of truth. The published 2026-10-31 preview APK predates this content import; a new Android build/install is needed for the JU/HSTU packs to appear on a device.

## Previous question-bank snapshot — 2026-10-30 (superseded by the JU/HSTU import above)

This snapshot supersedes the prior RU-V count and import-status checkpoints further down this file.

- Bundle index: **61 schema-valid JSON packs / 6,017 questions** — 2 DU packs / 180 questions; original RU C candidate bank / 44 packs / 4,009 questions; rebuilt RU-V verified-source bank / 15 packs / 1,828 questions.
- The original RU C candidate bank keeps its separate `ru` institution and 4,009 source-key candidates. Its prior status/asset data is unchanged by this replacement. The new RU-V source-bank operation touched only the 15 `ru-vq-*.json` pack files and their 15 matching paper IDs.
- RU-V institution ID remains `ru-verified-bank`, code `RU-V`, and display name `Rajshahi University — Verified Question Bank`. It contains the 15 source paper/set packs represented in the user-supplied PDF, covering sessions 2016–2017 through 2024–2025 and units A/C/D1/F/H.
- All **1,828 imported questions** have `contentVerificationStatus: verified` and `answerVerificationStatus: verified`. Of these, 1,800 are single-choice with exactly one printed A/B/C/D key; 22 preserve the source `X` marker as `answerDisposition: no_correct_option` with no correct option; and 6 preserve complete multi-letter source keys as verified `multiple_choice` records. Every imported record has four non-empty options, a subject, and source page/question-number provenance. The user confirmed the source/question content as verified; this import did not perform a second question-by-question fact check. No RU-V record carries `unknown` or `unverified` status.
- The existing single-choice Flash/Standard practice pool contains **1,800 RU-V questions**. The 22 no-correct-option records and 6 multiple-choice records stay in the verified source bank and browse catalogue but are not forced into a single-choice practice mode.
- **154 records are held outside the app packs** in `/home/kali/gpt-workspace/bd-admission-app-data/ruv-work/EXCLUSION_MANIFEST.csv`: 36 written-part items, 90 incomplete-option records, 26 with missing extracted option text, and 2 without an extracted answer marker. No missing option or answer was fabricated. Thirty included questions with repeated extracted option text are logged in the external `IDENTICAL_OPTION_TEXT_AUDIT.csv` as extraction/display warnings, not re-labelled unverified.
- A white Sutonny text-shadow on page 137 was incorrectly treated as a section banner in the intermediate extraction. The parser now filters paired shadow copies; page 137 Q4 remains under the Mathematics section and its printed B answer marker is captured. A regression assertion covers this record.
- The previous 15 RU-V packs were backed up outside the repository before replacement. Each new RU-V pack uses `replaceExistingPaperContent: true`: only active question appearances for its own paper are replaced in the import transaction. Old question rows and FK-backed bookmarks/session/answer history are retained; questions removed from the active source bank are no longer discoverable from that paper catalogue or the active practice pool.
- The app still adds no RU-specific time, marking or section-count rule. General Standard Exam remains 100 questions / 60 minutes. Total bundle remains 61 JSON packs.

## What exists and is wired end to end
- **Database/startup**: `DbProvider` (src/db/provider.tsx) opens SQLite, enables WAL, and delegates migrations, profile/session housekeeping and pack synchronization to `src/services/startup.ts`. `app/_layout.tsx` renders the branded Bangla/English setup UI after fonts/language are ready, hides the native splash after the setup screen's first layout, and keeps routes gated until startup completes. Progress uses a separate context. The bundle index is evaluated on demand after the UI has laid out. First-run total import failure has a retry state; returning sync failure is a warning and keeps existing content available. No user-owned database records are cleared.
- **Repositories** (src/repositories): content (catalogue, eligibility, question loading, rule resolution), sessions (Flash/exam persistence, exactly-once exam finalization, history), userData (profile, bookmarks, activity summary).
- **Screens** (app/): Home, Varsity (institutions), Institution detail (papers), Paper detail (rule notice, Flash/Exam/Browse), Medical (papers), subject-filterable Question browser, subject-filterable Flash setup/play, Standard Exam setup/play with one continuously scrollable question list, Result (Flash and Exam, with exam answer review), Profile (name, language, default timer, target category, real progress, imported packs), Bookmarks, History, Engineering (clearly marked Coming Soon).
- **Flash Question**: one question at a time, 30 s default and configurable (5-600 s) timer, wall-clock deadlines refreshed on app foreground, no repeats until the pool is exhausted then reshuffle, answer/feedback/next/skip/finish, tap-vs-timeout race guarded, unlimited continuation, results with counts/accuracy/score/advice, persisted history.
- **Standard Exam**: exact-paper runs use the paper's configured question count, duration and optional subject-selection rule; general all-catalogue runs retain a 100-question/60-minute fallback. Questions render in one virtualized, continuously scrollable list grouped by canonical subject order (Physics, Chemistry, Biology, Higher Mathematics, Bangla, English, ICT), with source order preserved inside each subject. Options are selectable in place; a serialized write queue preserves rapid answer changes and is drained before finalization. A persistent Submit action, answer clearing, unanswered confirmation, timeout auto-submit, exactly-once finalization, resume and results use the original session question IDs/deadline. DU question-bank practice currently uses four complete 15-question sections (60 MCQs, 45 minutes); the source rule is `illustrative`, because the official DU 2025–2026 notice also requires a 40-mark written section, 45 minutes. This is not the complete official DU exam simulation.
- **Scoring and candidate practice**: the default verified pool requires verified content and answer key, single-choice type, 2+ options and one correct option. A separate, explicit provisional path is available only when the selected scope has no verified-eligible items; it admits structurally safe unverified single-choice candidates, clearly labels feedback/results, preserves `unverified`/`unknown` states, and does not invent official rules. Candidate-key feedback/accuracy may be wrong. The RU C, JU-U and HSTU-U banks contribute 3,991, 4,780 and 722 structurally safe candidates respectively; 18 RU C and 42 JU/HSTU candidate records with repeated normalized option text are withheld from provisional scoring but remain browsable.
- **Import**: validator + transactional idempotent importer + startup sync of bundled packs (`src/content/bundledPacks.ts` is generated by `pnpm packs:index`). The current index has **217 packs / 13,609 questions**. It includes the 57 verified JU/HSTU packs (1,819 questions) and the separate JU-U/HSTU-U candidate import (99 packs / 5,773 questions). The verified JU/HSTU answer states and eligibility are unchanged. All candidate content remains unverified, with 5,563 unverified and 210 unknown answer states; 5,502 safe candidates enter only the existing provisional path. The 42 repeated-option candidate records and 19 multiple-choice questions are browse-only for this single-choice engine. All 99 new rules remain unconfigured. Source IDs were namespaced where needed; all references were updated. The three separate GST_CLUSTER packs / 287 questions are reserved for a later import.
- **Paper-specific Standard Exam patterns**: the runtime reads `totalQuestions`, `durationSeconds`, marking values and optional `selectionConfig` from the selected paper rule. DU A Unit question-bank practice uses 60 questions in 45 minutes and requires four of six 15-question subjects; each section must have 15 eligible questions. General all-catalogue practice retains the 100-question/60-minute fallback. The publisher scan is not an official past-paper notice: the [official DU 2025–2026 notice](https://www.du.ac.bd/du_post_details/news/25400) states 60 marks of MCQ plus 40 marks of written questions, with 45 minutes for each part. Because this differs from the scan’s MCQ-only four-of-six pattern, that pattern and its −0.25 penalty remain `illustrative`; the implemented mode is question-bank practice, not the complete official DU admission exam.
- **Localization**: Bangla/English dictionary (all keys have both languages and matching placeholders, enforced by a test); language persisted in AsyncStorage and mirrored in the profile table; Bangla digits for numbers.

## Verification results (Node 22.23.1, pnpm 11.10.0)
See the "Verification" section of docs/QA_CHECKLIST.md for the exact commands and outcomes.

## Not done / not verifiable here
- The supplied PDFs are scanned publisher question-bank pages; question/options and printed answer-key letters were transcribed and programmatically cross-checked against each printed key. This batch was not externally fact-checked question-by-question. Some diagram-based choices are represented with text labels where practical. Two items are content-unverified: a figure-only physics question because its diagram is not represented as an asset, and a mathematics formula whose scan is too unclear to guarantee the exact expression.
- **Official DU format mismatch is known**: the scanned publisher MCQ-only practice set differs from the official DU 2025–2026 notice (60 MCQ marks plus 40 written marks, 45 minutes each). The runtime supports the publisher bank’s four-of-six MCQ practice pattern but must not be described as full official DU exam simulation; its rule remains illustrative.
- **Physical Android verification:** the owner reports that the published preview APK installed and worked normally on a physical Android phone. The initial first load took about one minute and subsequent opens took about 2–3 seconds. This is owner-reported device QA, not an emulator/lab run or a separately captured step-by-step test log. The earlier Expo Go SDK mismatch was a development-client issue; the released standalone APK was installed for device verification.
- SQLite runs through expo-sqlite on device; tests use node:sqlite behind the same SqlDb contract.
- The final app name remains provisional (see docs/BRANDING.md).

## RU research and staged data (2026-10-29)

Initial deep web research for **RU Unit A only** is staged outside the app repo at `/home/kali/gpt-workspace/bd-admission-app-data/ru/`. The source ledger covers 2010-2011 through the latest completed 2025-2026 session and records a future 2026-2027 placeholder. Eight review-only sample packs contain 21 questions across sessions 2012-2013, 2013-2014, publisher-labelled 2018, 2019-2020, 2022-2023, 2023-2024, 2024-2025 and 2025-2026. A Unit 2023-2024 and 2024-2025 candidate keys remain unverified; one 2025-2026 answer is unknown. Twelve linked year-specific PDFs (2012-2013 to 2023-2024) were discovered but not downloaded because the Google Drive links are restricted; 2010-2012 archive papers need historical A1-A6 mapping. Two 2025-2026 Group 1/2 scanned PDFs have been archived and visually checked across all seven pages, but neither full paper is transcribed. This is not yet a complete question bank. Details are in the external `RESEARCH_REPORT.md`, `A_UNIT_YEAR_COVERAGE.csv`, `SOURCE_REGISTER_A_ONLY.csv` and `REVIEW/ANSWER_AUDIT_A_ONLY.csv`.

**The separate A-only research sample packs are still not bundled.** The new RU-V PDF import does include the A Unit 2024–2025 sets appearing in that source, but it does not complete the separate historical Unit A ledger. The legacy RU C Science candidates remain the distinct unverified source bank. Preserve set/session variants and do not infer official exam rules.

## RU C Unit Science Group source collection and import staging (2026-10-29)

External workspace: `/home/kali/gpt-workspace/bd-admission-app-data/ru/science-unit-c/`. The public Lokkho index yielded 44 C Unit Science-labelled source variants across sessions 2010-2011 through 2025-2026. Paginated retrieval matched source-reported counts for 44/44 variants: 4,185 source records total. After excluding 18 source rows without usable options, `source-capture/lokkho/` preserves 4,167 usable-option records with all source subject labels.

The curated `import-ready/lokkho/` folder contains 44 schema-v1 candidate packs with 4,009 records labelled Physics, Chemistry, ICT, Biology or Higher Mathematics. Another 158 records with other subject labels (English, Bangla, General Knowledge, civics, statistics, IQ, psychology and finance) remain preserved in `REVIEW/LOKKHO_OFFSCOPE_SUBJECT_AUDIT.csv` pending source-specific historical scope review; no such record was silently discarded. The 18 no-option records are in `REVIEW/LOKKHO_EXCLUDED_INCOMPLETE_ITEMS.csv`. Forty-five image/SVG assets (2,356,641 bytes) are present and all 46 asset references in curated packs resolve.

Validation from `scripts/validate-question-pack.mjs`: 44/44 curated packs pass with 0 schema errors. The validator reported 4,023 warnings: all 4,009 answer keys are unverified, and 14 records have exact duplicate option text. All 4,009 retained question texts and keys remain `unverified`; zero candidate answers were independently checked against an official RU key. The five-subject filter matches the recent C Unit Science structure, but that does not prove identical subject scope for every historical session. The site is third-party, not an official RU paper archive, and source suffixes are preserved rather than inferred to be official group/set names.

The separate 265-page third-party scan indexes 14 variants from 2017-2018 to 2024-2025; full-page and column OCR cover 84 indexed question/key pages, but remain unverified and unmerged. Pages 205-265 are not classified and some historical PDF links are inaccessible. At the initial staging checkpoint, `QuestionCard` did not display `assetPaths`; the subsequent app import added a static local-PNG asset map and question-figure rendering. Android visual verification remains outstanding.

**At the initial staging checkpoint, no RU C Unit Science pack had been copied into app `data/question-packs/` or bundled in `src/content/bundledPacks.ts`.** This historical checkpoint was superseded by the explicit browse/review import recorded later in this document. Do not score or advertise these candidates as verified practice content. Read external `import-ready/README.md`, `research/IMPORT_READINESS.md`, `research/LOKKHO_QUESTION_AUDIT.csv` and this repo's `docs/QUESTION_IMPORT_WORKFLOW.md` for provenance and limits.


## Pre-import repository/status audit — 2026-10-29

- App repository is on `main` with a clean working tree and is **3 local commits ahead of `origin/main`** (`7c928da`, `b1be405`, `de9e409`). Nothing was pushed during this audit.
- Fresh local checks passed: `pnpm test` (54/54), `pnpm typecheck`, `pnpm lint`, `git diff --check`, and validation of both bundled DU A Unit packs (each 0 errors / 0 warnings). The generated bundle index references those two DU packs only.
- Current bundled content remains DU A Unit 2024–2025 and 2025–2026, 90 questions each. **No RU Unit A or RU C Unit content is bundled.**
- RU C Unit Science external staging remains 44 schema-valid candidate packs / 4,009 questions. All question text and answer keys remain unverified; 158 non-core subject-label records require historical/session review; 18 no-option records are separately logged; 14 duplicate-option cases need review. The app renderer still does not display the staged `assetPaths`.
- Release gates remain: source-by-source question and option review, answer-key verification, C Unit scope/duplicate/media review, approved-pack import only after those checks, real Android device QA, and a proper native release build. Expo Doctor was not re-run in this audit; the previously recorded latest attempt was blocked by an Expo API network fetch error.


## RU C Unit Science year-by-year audit-only checkpoint — 2026-10-29

An isolated audit report has been generated outside the app bundle at `/home/kali/gpt-workspace/bd-admission-app-data/ru/science-unit-c/audit-only/2026-10-29-year-by-year-verification/` (ZIP beside the folder). It indexes all 4,009 candidate questions over 44 packs, 17 academic-session rows (2010-2011 through 2026-2027), 20 partial SattAcademy snapshots, and 14 variants in the third-party scan index. Cross-source/OCR similarity is triage evidence only: 117 high-confidence text matches were found against partial Satt snapshots, 35 answer-text mismatch flags require review, and 278 stems have high text similarity to scan OCR. These are not official question/key verification. **Zero question contents or answer keys were independently verified** in this audit. Exact duplicate option text remains flagged in 14 records. SHA-256 checks show 166 protected source/candidate/asset files unchanged. No existing question file was edited or imported. Details and per-question IDs/scores are in the isolated audit output.


## Latest RU C Unit Science app import — 2026-10-29

- Imported **44 RU C Unit Science candidate packs / 4,009 questions** for browse/review, covering 2010–2011 through 2025–2026. The two existing DU A Unit packs remain, so the generated bundle index has 46 JSON packs and 4,189 total questions.
- Added 45 local PNG figure assets and a generated static Metro asset map; all 46 candidate asset references resolve. QuestionCard now renders local question figures. Image layout still needs Android/device visual QA.
- All 4,009 RU questions retain `answerVerificationStatus: unverified` and `contentVerificationStatus: unverified`. No RU exam rules were inferred or added. The verified-only pool remains zero; the separate provisional pool returns 3,991 structurally safe items after excluding duplicate-option questions.
- The source pack and asset files outside the app were not changed: all 166 protected external files matched pre-import SHA-256 and size checks.
- Verification after import: all 46 JSON packs validate (0 errors, 4,023 expected warnings); this was followed by provisional Flash/Standard integration coverage. Latest automated checks: `pnpm test` 57/57, `pnpm typecheck`, `pnpm lint` and `git diff --check` pass under Node 22.23.1; the current Expo Metro Android development bundle also returned HTTP 200 after compiling 2,042 modules. This is not a native release export. No APK/AAB or physical-device test has been produced.

## Provisional RU C practice recovery — 2026-10-29

At the 2026-10-29 checkpoint, the initial import had a usability gap: Flash and Standard setup only queried the verified pool, so the 4,009 unverified RU C candidates were not usable in either mode. The provisional path was added without promoting any records to verified. At that historical checkpoint, a scope with candidates and no verified-eligible questions could start a general 100-question/60-minute Standard Exam against third-party source keys; the current 2026-11-05 runtime hardening now limits that default to no-exact-paper all-catalogue practice and requires explicit unscored Custom Practice for an exact paper with no usable rule. Institution/paper catalogue entries show candidate counts. Verified-first scopes continue using the strict verified pool; the RU provisional route is not represented as official scoring.

Repository filtering now restricts provisional candidates to single-choice questions with at least two options, exactly one source-key option and no duplicate normalized option text. Current RU C counts: 4,009 imported, 3,991 in the provisional pool, 18 withheld for duplicate option text, zero in the verified-only pool. The answer and content statuses of all 4,009 remain `unverified`, and no RU question count/duration/marking rule is inferred. Flash feedback and result/review screens explicitly call out that the candidate key is unverified; because no RU scoring rule is configured, a normative exam score is not displayed.

Automated verification at this **2026-10-29 provisional-practice checkpoint**: 57 tests passed, typecheck passed, lint passed and diff-check passed under Node 22.23.1. Its release-status sentence predates the 2026-10-31 preview APK release and is superseded by the Android preview summary at the top of this document. The separate RU C figure/content visual-review work remains open.


## Android CI and EAS release setup — 2026-10-31

- Added .github/workflows/ci.yml: triggers on pushes to main, pull requests targeting main, and manual dispatch. It runs frozen pnpm install, tests, typecheck, lint, public Expo config validation and Android expo export --no-bytecode.
- Initialized EAS project @sk_king13/bd-admission-app with ID 16ba69b8-96d7-4856-a197-77acddebe1ec; app.config.js now declares its owner and project ID. eas project:info and resolved Expo config both succeeded.
- Added eas.json: preview creates an internal-distribution APK for phone installation; production creates an Android App Bundle (AAB) and enables version-code auto-increment.
- Added docs/ANDROID_RELEASE.md with the cloud build command, Expo dashboard URL, signing-credential handling, device QA, Play Store and GitHub Releases guidance.
- This was the setup checkpoint before release. It is superseded by the Android preview release record at the top of this document: PR #2 is merged, both CI runs succeeded, the EAS preview APK is published as `v0.1.0-preview.1`, and the owner-confirmed physical-device check is complete.

## Phase 8 content availability (2026-11-13)
Library UI, importer, validator and SVG logo system are implemented. **No book or question content exists**: all five publishers (Udvash, ASPECT, ACS, Pankouri, Joykoli) are metadata-only. Logos: DU/RU/JU SVG and HSTU PNG bundled (sources in assets/universities/SOURCES.md); no publisher logos yet (owner-provided SVGs awaited, slots in assets/publishers/). CI-equivalent Android export with --no-bytecode passed and compiled the Metro/SVG path; a normal bytecode export hit a host Hermes SIGILL. New native dependency react-native-svg still requires a dev-client rebuild and device verification. Details: docs/implementation/PHASE_08_CONTENT_LIBRARY.md.


## Home hero / dark-theme runtime audit — 2026-11-13

- Owner screenshots from `/home/kali/screenshort/admission-runtime/` show two confirmed UI regressions: the Home hero Start practising / Take a mock exam controls have lost their intended button surfaces; Profile progress values (3, 13, 46.2%) render near-black against dark cards.
- Root causes: `HomeHero.tsx` uses callback-valued `Pressable.style` under NativeWind 4.2.7 (unsupported; callback style object is not applied); `Stat.tsx` sends only `text-xl`, replacing `Txt`'s default semantic foreground.
- Hero grew vertically after adding a 78×104dp phone motif, three wrapping feature pills, offline count and a full 52dp secondary CTA. The earlier Phase 7 implementation was more compact. Recommended target: ~190–220dp mobile card, tuned in device QA.
- Existing university assets are compact logos (DU/RU/JU SVG, HSTU 1072×1363 PNG); no landscape cover registry or prior 1024×500 asset was found. A 1024×500 Home cover is the proposed new asset contract, not a verified historic university-cover spec.
- Audit report: `docs/audits/HOME_HERO_RUNTIME_AUDIT.md`. App source/config/release metadata untouched. Verification: `pnpm test` 234/234 under Node 22.23.1. CTA/Stat fixes and device QA remain follow-up implementation work.

## RU unit naming and HSTU paper grouping audit — 2026-11-16

- **Audit only; no app/data changes.** RU-V has two 2024–25 Science question-bank packs incorrectly catalogued as A Unit because the supplied PDF prints Unit A. RU's official 2024–25 circular says A=Humanities, B=Commerce, C=Science; the catalogue-facing label should therefore be C, with the source's printed A preserved in provenance. Each set has 126 bank questions, versus 80 questions in the official exam format, so keep them identified as question-bank sets rather than exact exam sittings.
- Historical RU labels are not globally interchangeable: 2010–13 has split science subunits; the final revised 2014–15 notice says C=Science; 2016–17/2017–18 C=Science; 2018–19 C included Science and Engineering; 2019–25 C=Science. The oldest candidate packs and 2015–16 require source-specific review before relabelling.
- The five duplicated 2024–25 HSTU logical-paper entries (A shifts 1–3 and B shifts 1–2) have been consolidated under the existing canonical IDs. Their 34 additional unique verified questions remain; normal HSTU now has 17 logical papers / 950 questions / 939 verified practice-ready questions. The 105 HSTU-U pending questions and historical unassigned HSTU papers remain separate.
- Across all five HSTU pairs there are no question-ID collisions, no exact normalized stem overlaps and no duplicate subject/question-number positions. The issue is paper identity fragmentation in the importer/catalogue, not duplicate question records. HSTU-U pending records and historical `unassigned` papers must remain separate.
- Node 22.23.1 `pnpm content:check` passed: 217 packs / 13,609 questions, seed 22.68 MiB. Audit report and source links: `docs/audits/RU_UNIT_NAMING_AND_HSTU_PAPER_GROUPING_AUDIT_2026-11-16.md`. No code, assets, tests or question packs changed.


## Android preview candidate v0.1.10 — 2026-11-18

- Release identity: app / brand / package version `0.1.10`, Android `versionCode 10`, package `com.admissionbd.app`; existing EAS project, Expo slug and signing identity retained.
- Target: EAS `preview` / `INTERNAL` Android APK, including the approved RU Science content. Production AAB / Play Store submission is out of scope.
- Release status: v0.1.10 / Android versionCode 10 was built through EAS preview (build `64584a92-b1c7-4353-86ef-894152c94550`) and installed/run by the owner on Android. The owner reports normal operation in the checks performed. A few answer explanations have formatting issues; further examples will be collected and fixed together. Automated source gates remain 301/301 tests plus typecheck, lint, content/pack/assets validation, ASPECT attestation and Expo config checks.

## CU A Unit Science — third-pass answer-key review — 2026-11-19

- External package: `/home/kali/gpt-workspace/bd-admission-app-data/CU/CU_Science_AI_Import_Ready_2026-11-19/`; Varsity university catalogue, institution `cu` / `CU`, category `varsity` only. It is not an ASPECT/Library pack.
- Third-pass review covered 721 clean Tier-A candidates with prior AI agreement and owner manual checking. 708 passed and are now `answerVerificationStatus: verified` under the owner-approved standard; 13 remain `unverified` due to a specific ambiguity/transcription defect recorded in the package review. No key mapping or question/option text was changed.
- Final external package status: 26 packs / 2,558 questions / 11,397 options / 68 source docs; answers 2,185 verified / 373 unverified; content 2,558 verified / 0 unverified (owner-confirmed prior Muse AI source review). Validator: 26/26, zero errors, 337 warnings.
- Actual app importer dry-run into fresh in-memory SQLite: all 26 packs accepted; 2,558 questions / 11,397 options / 68 source docs; foreign-key check zero; second import inserted/updated zero and skipped all 2,558. Practice predicates in the dry-run: 2,185 verified-eligible; 307 answer-review candidates.
- CU 2025–26 official exam rule remains incomplete in the app schema; other 25 rules remain unconfigured. No exact CU exam Standard Exam is enabled by this package.
- **Not imported into active app source/seed/device DB.** The owner must approve the flat copy to `data/question-packs/`; no APK, push or deployment occurred. Final third-pass evidence: package `reports/THIRD_PASS_AI_KEY_REVIEW.md` and `review/third_pass_review.csv`. Promotion means answer-key correctness under the owner-approved review standard, not university official-key authentication or full page-by-page transcription verification.

## JU final polish & import readiness (2026-11-29, branch feat/ju-final-import-readiness-2026-11-29)
- Data-side audit and dry-run only; **no app code, DB, version or build change; nothing imported**. Full evidence: `bd-admission-app-data/ju/final-polish/FINAL_JU_IMPORT_READINESS_REPORT_2026-11-29.md` (backup: `/home/kali/gpt-workspace/backups/ju-final-import-readiness-20261128T183552Z/`, checksums verified).
- Current incoming JU collection: 86 packs / 7,253 Q / 7,253 unique IDs; verified 7,150, unverified 96, unknown 7 (**103 unresolved**, unchanged; earlier "125" not reproducible; external "1,386" is historical). Validator: 0 errors, 138 warnings.
- `ju-a-2010-2011-set2-chemistry-16` type change multiple_choice -> single_choice is justified (verified key is C only; validator requires 2+ keys for multiple_choice).
- Corrected dry-run (`ju_import_dry_run_v2.mjs`, Node 22.23.1): CRLF mapping parser fixed; 5,011/5,011 JU-U targets resolve; bookmarks, session questions/answers and issue report remap; FK clean; legacy JU-U retired not deleted; second import is a no-op. Practice-eligible 1,396 -> 6,841; none of the 1,396 current JU practice questions is lost (the "16" is not reproducible).
- **Blockers (NOT READY):** (1) the three verified JU 2024-25 exam rules arrive `unconfigured` in incoming packs and would be downgraded; (2) current importer rejects 64/86 packs (source-document ownership); (3) extractionNote/explanationSource/explanationVerification not persisted (needs migration v14 + importer change); (4) retirement + remap step not implemented; (5) re-verify steady-state import with pack_signature excluded.
- Next import procedure: restore the 3 rules in staging (or add no-downgrade guard) -> migration v14 (3 columns, `legacy_question_remap`, retire JU-U) + adoption logic + tests -> swap packs in data/question-packs, run scripts/build-content.mjs and validator -> on first run apply the 5,011-row map in one transaction. Rollback: restore pre-migration SQLite copy; fallback invert `legacy_question_remap` and clear `retired_at`.

## JU collection replacement — implementation complete / source gates passed — 2026-11-29

This section supersedes the earlier audit-only JU readiness checkpoint below. The old checkpoint is retained as historical evidence; it no longer describes the current implementation state.

- Current source: 86 JU packs / 7,253 questions; answer states unchanged at 7,150 verified, 96 unverified, 7 unknown. Legacy mapping is 5,011 unique old IDs to 5,011 unique new IDs; every target exists.
- Replacement/cutover: schema v14, seed format v2, startup gating, allowlist-scoped adoption, transactional reference remapping/conflict archival, JU-U cleanup, retry and idempotency are implemented. Full details: docs/JU_COLLECTION_MIGRATION.md.
- Source counts: 182 question packs / 15,295 questions / 0 validation errors / 709 warnings. Full generated seed: 183 entries / 17,123 question rows / 41.88 MiB (includes the separate Library entry).
- Automated verification (Node 22.23.1): full suite 334 tests / 333 passed / 0 failed / 1 skipped. The skipped test is the isolated RU-V ASPECT staging test because its external staging pack is not present. Typecheck, lint, pack validation, content check and git diff check passed.
- Real-data rehearsal: genuine V13 fixture from the old packs committed at Git HEAD, then V14, current bundled seed and cutover. Before: 50 JU + 84 JU-U packs, 6,537 questions; 674 synthetic bookmarks, 400 session questions, 400 session answers, 225 issue reports. After: 86 active JU packs / 7,253 questions; JU-U batches/questions/papers/institution/options/appearances all zero; all synthetic student counts unchanged; missing references 0; FK violations 0; quick_check=ok; second launch no-op.
- Boundary: rehearsal student data is synthetic, and no production/device database was accessed or modified. No Android build, version change, EAS submission, push or deployment was performed. Source implementation is READY FOR APP BUILD; device install/update smoke testing remains a separate release check.


## ASPECT Master QB independent re-audit — preliminary checkpoint (2026-11-29)

The independent re-audit is still **IN PROGRESS**, not an import approval. Working evidence is in `/home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026/reaudit-2026-11-29/`; repo snapshot at audit start was branch `feat/ju-final-import-readiness-2026-11-29`, HEAD `70d60a2`. Current app baseline: v0.1.14 / Android versionCode 14, 183 seed entries / 17,123 questions / 41.88 MiB. The seed now includes the separately bundled RU-V ASPECT Library book (1,828 questions / 26 units), so older statements that the app has no Library content are superseded.

Fresh APK dissection found the 43,917,312-byte seed packaged in both `assets/content_seed.db` (7,984,301 compressed bytes) and `res/wr.db` (7,705,272 compressed bytes), a 15,689,573-byte combined archive payload candidate. Code evidence points to the `require`-loaded copy as runtime source and an additional Expo asset inclusion. **No fix has been applied**; actual APK savings must be measured on a fresh build.

Direct-SQL Library rehearsals measured candidate DBs at 69,578,752–84,234,240 bytes depending on metadata/membership layout. A standalone book DB without FTS was 31,535,104 bytes raw / 5,291,408 gzip-9; the FTS-enabled DB was 33,918,976 bytes. These are not real importer or APK measurements. PostgreSQL feasibility appears positive with a significant SQLite-dialect/API rewrite; PostgreSQL alone does not reduce APK size. Keep device-side SQLite for offline books and practice in any future online architecture.

Data-side re-audit confirms 14,564 questions / 58,917 options and highlights flag/explanation inconsistencies, answer conflicts, 1,572 cross-source stem overlaps, figure-role gaps, source-page mismatches and other items. The final figure analysis and APK sizing report are incomplete. See `docs/audits/ASPECT_MASTER_QB_2026_REAUDIT_CHECKPOINT_2026-11-29.md` for exact preliminary counts, evidence, caveats and continuation gates. No app code, packs, seed, version or build were changed.


## ASPECT Master QB 2026 — final independent audit and owner figure decision (2026-11-29)

- Final audit: `docs/audits/ASPECT_MASTER_QB_2026_REAUDIT_FINAL_2026-11-29.md`; disposition at audit time **NOT IMPORT-READY** (rights portion superseded: owner attestation 2026-11-29, package `licensed`/`distributable: true`; provenance/flag retention now provided by the v2 package). The source dataset has 14,564 questions / 58,917 options. The real Library validator/importer accepted the prototype pack (0 validation errors, 102 warnings); a fresh DB had 14,564 Q, 58,917 options, 736 units, 14,564 memberships, integrity OK and 0 FK violations. Second install was idempotent; version update/downgrade protection and rollback were exercised.
- Importer gap: source flags, confidence and several provenance fields (PDF page, original sequence, source tag, university/subsection/continuation metadata) are not preserved by the current importer; extraction_note remained null for 14,564/14,564. The review-candidate query returned 14,281 because those flags were lost. Zero questions were promoted to verified; do not treat E0/E1/E2/E3 (14,212 / 14,118 / 13,998 / 13,492) as approved answer-verification counts.
- Rights for this exact Science Master QB edition remain unresolved. The existing RU-V ASPECT attestation is for a different publication. The source PDF was unavailable for edition/page verification.
- APK v0.1.14 is 132,243,069 bytes. The same 43,917,312-byte seed is present in two APK entries with a combined 15,689,573 compressed bytes. Duplicate removal remains unimplemented and actual APK savings are unmeasured. Hermes export failed with SIGILL; no fresh APK/device size measurement was produced.
- Owner decision ADR-043: **do not import any of the 499 supplied extracted figure PNGs**. Create original app-native visuals independently from educational concepts, prioritising explanation figures. No tracing, crop reuse, recolouring or watermark removal. The 293 unclassified roles must be reviewed; ambiguous diagrams must not be fabricated. See `docs/audits/ASPECT_MASTER_QB_2026_FIGURE_RECREATION_POLICY_2026-11-29.md`.
- Next phase remains separate: resolve rights/source and answer blockers; implement provenance-safe Library import, optional book packages/catalogue/downloader/reader and figure placement/rendering; independently create and verify needed visuals; then run a final import rehearsal. No Master QB content or source PNGs have been imported.

## 2026-11-29 Library platform foundation
Schema v15 is the latest. The ASPECT Master QB package installs in tests but no reader UI exists yet; do not describe it as a delivered feature.

## Direct Telegram question reporting (2026-12-03)

- **Implemented locally:** app UI on `app/reports/index.tsx` and `app/reports/[id].tsx`, `src/features/reports/` (`telegramLabels.ts`, `DeliveryStatusLine.tsx`, `useTelegramSend.ts`), `src/services/telegramReports/`, `src/repositories/telegramDelivery.ts`, SQLite schema v18, translations, relay in `backend/telegram-reports/`. Implementation baseline commit: `685ded5` (local branch; no push).
- **Root test suite — verified 2026-12-03:** `pnpm test`, Node `22.23.1`, pnpm `11.10.0`: **474 tests / 473 passed / 0 failed / 1 skipped / 0 cancelled**, exit code `0`. The one skip is `RU-V ASPECT pack: validates and dry-runs into an isolated database`, because the external staging pack is not present. Log: `/tmp/test-rerun-20261203.log`.
- The earlier `308/359`, `EXIT 143` record was an interrupted run, not an assertion failure: execution history shows `pkill -f "node --test"` was issued while the test worker was running. The fresh run completed normally with no `not ok` records.
- **Not done:** Neon project/migration/deploy, Telegram bot and community permissions (group vs channel unknown), real delivery, on-device check. Send buttons stay hidden until `EXPO_PUBLIC_TELEGRAM_REPORT_URL` is set at build time.
- Guide: `docs/backend/TELEGRAM_REPORT_DELIVERY.md`.


## Store / online-offline content platform audit — 2026-12-03

**Disposition: NOT READY as a complete university-pack Store. Audit only; no app/schema/content/backend changes.** Full evidence: `docs/audits/STORE_ONLINE_OFFLINE_ARCHITECTURE_AUDIT_2026-12-03.md`.

- Current build/startup still embeds and syncs all 182 university QuestionPacks (15,295 questions) into SQLite. This conflicts with install-on-demand and requires an explicit fresh-install and existing-device transition.
- Current Library packages are publisher/book-oriented. They do not represent grouped university QuestionPacks with institution/paper/appearance/exam-rule data and do not provide a managed university-pack lifecycle.
- Book Package Format 2 excludes package-contained assets; runtime figures resolve through a static Metro require registry. 737 local images currently exist, while ZIP reader maxEntries is 200; simply allowing assets/** is insufficient.
- Existing Neon provider audit is a proposed direction only. No general content API/catalogue/CMS, Neon content migration, object-storage package store or app auth/sync is implemented. Telegram's isolated Neon relay is not the content backend.
- Latest SQLite migration is v18 (package-management tables arrived in v17; Telegram delivery is v18). Several older docs still call v17 the latest schema; see audit report.
- No test/build/device QA run as part of this read-only audit. No files outside documentation were changed.
