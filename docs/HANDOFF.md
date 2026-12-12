## Handoff — Crop `Save` label and launch brand lockup — 2026-12-13

- Branch `feat/runtime-benchmark-issue-fixes`, on top of `46f6f50`. Local commit only; no push, EAS or APK build. Version unchanged (0.2.3 / 23); bump all three places before the next release if wanted.
- Design: ADR-080. The audit's two constraints (no label option in the ImagePicker plugin, no text slot in the splash API) are real but have supported ways around them: Android app-resource override, and the name drawn inside the splash icon.
- `android/` is gitignored and the local copy is stale; EAS prebuilds from `app.config.js`, so the plugin and new images apply there. A local Gradle build needs `expo prebuild --clean` first.
- Not verified: no Android SDK build or device on this host, so resource merging and on-device appearance are unconfirmed. Device checklist is in TASK_STATE.
- RUNTIME-004 untouched and still open.
- Full `pnpm test` (Node 22.23.1): **853 total / 846 passed / 6 failed / 1 skipped**; typecheck, lint and `git diff --check` pass. The 6 failures also occur on a clean export of `46f6f50` against the same content repo, so they predate this change. They are in `brandAssets`, `ju-hstu-question-packs`, `ju-hstu-unverified-import`, `ru-retirement-migration` and `store-publisher` tests, which read the sibling content repo.

---

## Handoff — Profile photo confirmation and Android launch branding audit — 2026-12-13

Read-only audit: `docs/audits/PROFILE_PHOTO_AND_ANDROID_SPLASH_AUDIT_2026-12-13.md`. Baseline `51e3061` on `feat/runtime-benchmark-issue-fixes`.

- UI-003: screenshot confirms native crop screen's `CROP` action and no explicit `Save` label. Pressing it returns the cropped asset; app code automatically normalizes and commits it to app-private storage and SQLite. The picker-cancel branch returns without committing; existing tests cover durable success, replacement, rollback, reconciliation and privacy. Treat the remaining issue as UX clarity unless device testing finds a real persistence defect.
- BRAND-001: screenshot confirms icon-only Android native splash. Android app label `BD Admission` already exists. Normal returning launches deliberately skip the branded React Native SetupScreen; first-run/failure/slow-returning UI includes the brand name and tagline. Native Android / Expo SDK 57 splash constraints are in the audit.
- Possible recommendations are intentionally non-prescriptive. The implementer should choose the best platform-consistent solution rather than treating any one option as mandatory.
- Focused tests: 25/25 passed (20 profile-photo, 5 startup-policy). No app code changed. `adb` unavailable; no APK build or physical-device verification performed.
- RUNTIME-004 (active-download app responsiveness) was not part of this audit and remains untouched.

---

## Handoff — Agri GST external Store content — 2026-12-13

The content repo has published gst-agri@1 in signed Neon development catalogue v4. It contains seven separate annual packs (2019–20 to 2025–26), 698 questions / 2,792 options, under identity gst-agriculture / GST-AGRI. Brand registry v2 carries the official standalone ACAS logo. Catalogue v4 has 11 offers and 968 current content objects; content-side deep reconciliation is clean.

The app repo intentionally contains no copy of these packs. Store remains the delivery path; SQLite is populated only when the user installs the offer. No app implementation, schema, dependency, seed, release metadata or APK changed for this publication. The source explanations are AI-written and were not all independently re-verified; see bd-admission-content/provenance/gst-agri/README.md.

Remaining owner check: refresh the development Store on a device, install Agri GST, restart, enable airplane mode, and check Browse/Practice. The last verified app release metadata remains v0.2.3 / Android versionCode 23.

---

## Handoff — Profile UX remediation and v0.2.3 metadata — 2026-12-07

- Branch `feat/runtime-benchmark-issue-fixes`; commit `68bf1bf` (`feat(profile): polish profile editing and release metadata`) on top of `149fd1c`. Local commit only; not pushed. No EAS/APK build or release started.
- Verification: full `pnpm test` **847 total / 846 passed / 0 failed / 1 skipped** (optional RU-V ASPECT staging pack unavailable); `pnpm typecheck`, full `pnpm lint` and `git diff --check` passed on Node 22.23.1 / pnpm 11.10.0.
- Behaviour decisions: the name editor saves only on Save/Done; Cancel, Android Back and tab change discard. Photo removal confirms first. `Alert.alert` stays the app's dialog pattern (about a dozen call sites), so photo/name failures keep using it. The tab bar hides while the keyboard is open (app-wide, `AppTabBar`).
- Rejected: picker-interruption recovery. `ImagePicker.getPendingResultAsync` keeps its result only in the native module's memory (`pendingMediaPickingResult`), so it survives an activity recreation inside a live process but not the process death that a low-memory kill causes; it would add a rarely reachable path that cannot be tested here. Home-greeting avatar left as optional polish. 11 px captions left as the app-wide caption size (tab labels use it too).
- Config: stale gitignored `android/` is only relevant to local Gradle builds (it predates the picker config); EAS cloud builds prebuild from `app.config.js`. Regenerate it with `expo prebuild --clean` only if a local native build is ever needed. `autoIncrement` was removed from the production profile (see CHANGELOG); preview builds are unaffected. Next release: bump `brand.config.json`, `package.json` and `app.config.js` `versionCode` together.
- Not verified: no ADB/emulator/device on this host. Keyboard + tab-bar behaviour, Back key, Bengali rendering, photo flows and dark theme still need the owner's device check.

---

## Handoff — Profile identity and README showcase refresh — 2026-12-06

- Profile name editing is integrated into the identity header; the old standalone Name card is removed. Optional profile photos are selected through the device gallery, processed to a square JPEG and stored under the app-private document directory. SQLite migration v22 adds nullable `user_profile.photo_path` containing a relative managed path only.
- Photo replacement verifies the durable file and database reference before removing the old file. Failed replacement preserves the current photo; remove and reconciliation paths are covered by service tests. Profile photos are not read by issue reports, exports or network modules.
- README/banner showcase has five branded composites. The Home panel uses the latest supplied `showcase-09.jpg`; the other selected captures are Store, ASPECT publications, Flash Questions and Standard Exam. The old four showcase JPEGs were deleted. `docs/README_VISUALS.md` maps final source captures and output dimensions.
- Production content stays `bundle=none`; the source build validated 183 packs and regenerated the schema-v22 seed without bundling question rows. The sibling content repository was not modified.
- Verification (Node 22.23.1 / pnpm 11.10.0): focused Profile/photo/migration suite **45/45**; full suite **840 total / 839 passed / 0 failed / 1 skipped** (optional RU-V ASPECT staging dry-run; external staging pack absent); frozen install, typecheck, lint, content check, question-assets check and `git diff --check` all PASS. `packs:validate`: 182 packs / 15,295 questions / 0 errors / 709 warnings. `content:check`: 183 source packs validated, bundle=none, 0 bundled questions; rebuilt seed schema v22 and SQLite quick_check=ok.
- Showcase generator was rerun and all five 900×1800 panels plus the 1600×560 banner matched their prior SHA-256 hashes. README local link/image audit: 55 references / 0 missing. The previous four showcase panels were deleted.
- Permission review: resolved Expo config disables the image-picker camera/microphone usage and blocks CAMERA/RECORD_AUDIO; the repository Android manifest source has neither permission. READ/WRITE_EXTERNAL_STORAGE remain limited to SDK 32. No new EAS/Gradle release APK or merged device manifest was generated.
- Host has no ADB/device, so physical photo-picker/crop, replace/remove, restart persistence and name editor/keyboard QA remain owner-side checks.

---

## Handoff checkpoint — RUNTIME-003 correction (host verified; device check pending) — 2026-12-06

Branch `feat/runtime-benchmark-issue-fixes`, on top of `f58a2f1`; local only, not pushed.

- Cause (inferred, host-measured call counts only): synchronous native file walk of `store/objects` run by StorageCard on Store focus (twice on first focus) and by the 4 s startup sweep held the JS thread. Fixed in `objectStorage.ts`, `housekeeping.ts`, `runtime.ts`; details and rejected hypotheses in the audit file.
- Job continuity unchanged: the job controller was not modified; the sweep now aborts rather than deleting when a job becomes active.
- Verification (Node 22.23.1 / pnpm 11.10.0, host only): typecheck PASS; lint PASS; full suite 820 total / 819 passed / 0 failed / 1 skipped (the RU-V ASPECT staging dry-run); content:check PASS (183 packs, bundle=none); `git diff --check` PASS. No Android device, release APK, profiler or logcat was available: no physical-device verification.
- Next: owner/device check on the release APK with the same route sequence before and after (see audit “Remaining / owner device check”). Do not close RUNTIME-003 until then. The fixed download-percentage issue was not touched.

---

## Handoff checkpoint — Android preview v0.2.2 built, installed and owner-checked — 2026-12-06

Branch: feat/runtime-benchmark-issue-fixes; version commit 7bd644b; implementation commit 86f35ac.

- EAS accepted Android preview / INTERNAL APK build a05faa81-1bce-4bcb-acc2-67d6c7b6ad63. Submission-time build:view verified Android, package com.admissionbd.app, app version 0.2.2 and build version 22. The owner subsequently confirmed the cloud build finished and APK was available. [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/a05faa81-1bce-4bcb-acc2-67d6c7b6ad63).
- Owner confirms APK installation and manual device QA PASS for previously reported issues. Exact device details and test matrix were not supplied; direct APK artifact URL is not recorded.
- Node 22.23.1 / pnpm 11.10.0 / EAS CLI 27.11.0 preflight passed: frozen install, Expo config tuple, content check (183 packs), typecheck, lint, diff check. Full implementation suite: 814 total / 813 passed / 0 failed / 1 skipped.
- Release metadata and documentation commits are local; no push. Internal preview only, not a production AAB/Play release.
- Focused source audit is recorded in docs/audits/STORE_NAVIGATION_STUTTER_AUDIT_2026-12-06.md and tracked as RUNTIME-003. The issue remains open pending release-device profiling; no root cause is confirmed. Claude should own independent planning and evidence-led implementation. The fixed download-percentage issue is out of scope.

---

## Handoff checkpoint — UI/UX remediation committed; EAS/device QA pending — 2026-12-06

Branch: `feat/runtime-benchmark-issue-fixes`; implementation commit `86f35ac` on top of docs checkpoint `58783a8`. Changes are committed locally and not pushed.

- Implementation covers Home card pairs, Store refresh visibility, Store logo lifecycle, Profile grouping, progress presentation/aggregation and the new branding family. See the implementation record in `docs/audits/UI_UX_VISUAL_ISSUE_AUDIT_2026-12-06.md`.
- Host verification: Node 22.23.1 / pnpm 11.10.0; TypeScript PASS; ESLint PASS; full suite **814 total / 813 passed / 0 failed / 1 skipped / 0 cancelled**; diff check PASS. The one skip is RU-V ASPECT staging dry-run because its external staging pack is absent.
- Brand generator reproduced all nine image/SVG outputs exactly; its contact sheet was reviewed at the authored display sizes and Android mask shapes.
- Local Android export to `/tmp/uiux/android-export` failed after Metro bundled 2,120 modules: the host is `aarch64`, while `hermes-compiler/hermesc/linux64-bin/hermesc` is an x86-64 ELF binary and exits with SIGILL/132. Confirmed local environment/toolchain mismatch; no successful local export artifact was produced. Use EAS cloud build for Android.
- No EAS build of this source tree and no physical-device/emulator QA. The accepted v0.2.1 EAS build predates these changes.
- Implementation is committed locally as `86f35ac`. Next: run an EAS cloud Android preview build from this commit, inspect the resulting APK, and complete light/dark + Bangla/English device QA. No further source change is implied by the local Hermes host mismatch.

---

## Handoff checkpoint — UI/UX screenshot audit complete — 2026-12-06

Branch: `feat/runtime-benchmark-issue-fixes`; audit baseline `f3db1f3`. Report: `docs/audits/UI_UX_VISUAL_ISSUE_AUDIT_2026-12-06.md`.

- Eight screenshots were reviewed and cross-checked with current Home, Store, Profile, progress and branding source.
- Confirmed: unequal Home card pairs; Store refresh is visibly icon-only because `HeaderAction.label` is accessibility-only; Profile currently places Settings under Tools & preferences and Question feedback after it.
- Confirmed code-level risk: `BrandLogo` leaves the fallback tile underneath the actual image/SVG, which can show through transparent artwork.
- Important distinction: 58% is weighted overall installation progress; 28 MB / 35 MB is download-only progress. The screenshot does not prove a bad percentage calculation, but the UI does not make the two scopes sufficiently obvious.
- The in-app mark is a single fixed transparent PNG for all themes. Light-surface contrast needs physical visual QA; the requested premium/white-led brand change is a design preference, not an approved specification.
- No implementation was performed; app code, content, tests, assets and dependencies remain unchanged. No full test suite, APK build or device QA was run for this audit.
- Profile order is captured as a working interpretation: Study → Question feedback → Tools & preferences → separate Settings group last.
- Next: give the report to Claude for independent implementation planning. Claude should decide the appropriate solution, validate both themes and languages, and update this audit with implementation/test/device evidence. Do not treat this audit as a component-level implementation specification.

---

## Handoff checkpoint — Android preview v0.2.1 accepted — 2026-12-06

Branch: `feat/runtime-benchmark-issue-fixes`; starting implementation commit: `6072070742d2fe81108e931e17fd93a686fc8c01`. Release metadata is updated locally to app/package/brand `0.2.1` and Android `versionCode 21`.

- EAS Android `preview` / `INTERNAL` APK submission accepted: `7e3ebbee-1ef9-45ad-88d8-aa8a4eec0a36`. [Open EAS build](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/7e3ebbee-1ef9-45ad-88d8-aa8a4eec0a36).
- Fresh `build:view --json` verified `IN_PROGRESS`, platform `ANDROID`, profile `preview`, distribution `INTERNAL`, app ID `com.admissionbd.app`, app version `0.2.1`, build version `21`. This confirms EAS acceptance; it does not mean cloud build finished. The artifact list was empty at the verification point.
- 31.5 MB archive uploaded in 1m 25s using the repository guide's pseudo-TTY wrapper and `--no-wait`; EAS CLI exit 0. Existing EAS-managed Android Keystore `Build Credentials 594v98UCsW` was reused.
- Preflight (Node 22.23.1 / pnpm 11.10.0 / EAS CLI 27.11.0): frozen install, version tuple check, Expo public config, content check (183 packs), typecheck, lint and `git diff --check` passed. Full tests were not rerun for the metadata-only version change.
- APK download, device install/update and physical-device QA are still pending. No production AAB/Play Store submission, push or merge.
- Docs updated: Android build/release guide, release history, QA checklist, README, changelog, current state and task state.

Next owner handoff: check the EAS build page for `FINISHED` and the APK artifact, then install/update the existing app and run the device checklist. Do not start a duplicate build; no new upload is needed for the already accepted job.

---

## Handoff checkpoint — Runtime performance and Store asset index — 2026-12-06

Branch: feat/runtime-benchmark-issue-fixes. The runtime performance work, regression tests, benchmarks and documentation are committed in local HEAD; nothing was pushed or merged. Baseline was f182bb1.

- Catalogue reads now use a per-connection content epoch, bounded in-memory memoization and a shared pool index. User-owned writes do not invalidate catalogue data; derived classifications are not persisted in SQLite.
- Home uses lightweight catalogue size for first paint; eligibility is deferred and the index is warmed after interactions.
- Store post-change work is scoped to the operated offer and offers sharing its figures. Missing-file findings are independent of assetsState transitions and force a full resolver rebuild. Catalogue-only sync skips file checks.
- Full app test suite: 787 total / 786 passed / 0 failed / 1 skipped / 0 cancelled. The skip is the RU-V ASPECT staging dry-run because the external staging pack is not present.
- Local CI-equivalent gates all passed: content build/check, generated manifest, question assets, full tests, TypeScript, ESLint, Expo public config, Android no-bytecode export (4.4 MiB JS bundle) and git diff check. This is not an APK/AAB build.
- GitHub-hosted Actions was not dispatched against this exact tree: changes were local and unpushed, and the available GitHub integration did not expose workflow dispatch. The remote branch still points at baseline f182bb1. Do not claim a hosted run.
- Performance numbers are host-only: sequential journey 1,660.6 ms baseline → 293.3 ms cold / 52.1 ms warmed / 14.6 ms revisit. No Android device timings or visual QA are claimed.
- Deferred finding: Exam Setup resolves rules for multi-paper scopes with one getPaperRule query per paper. Keep this separate from the completed performance task unless a dedicated batching change is requested.
- Other documented limitations: per-operation Store checks do not scan unrelated offers; full integrity rebuilds remain expensive; setTimeout(0) host timings differ from benchmark-only immediate-yield measurements.

Full report: docs/audits/RUNTIME_PERFORMANCE_AUDIT_2026-12-06.md. Continue with device/emulator profiling when one is available; avoid changing question/answer content or persisting derived pool state without a separate decision.

---

## Handoff checkpoint — 2026-12-06 — Premium UI/UX upgrade

Branch `feat/runtime-benchmark-issue-fixes` (base 4260442) carries the four-tab navigation and shared UI kit as one local commit; nothing is pushed. Verification: Node 22.23.1 / pnpm 11.10.0: `pnpm typecheck` exit 0; `pnpm lint` exit 0 (no errors or warnings; the 4 `react-hooks/immutability` errors in AppTabBar/Tappable are resolved); full `pnpm test` **751 total / 750 passed / 0 failed / 1 skipped / 0 cancelled, exit 0**; `git diff --check` clean. Not performed: Android build, physical-device or emulator visual QA (no ADB on this host).

Run all gates with Node 22.23.1 (`export PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH"`); the system Node 24.19.0 cannot load `.ts` tests. New animated code must use `shared.get()`/`shared.set()`, not `.value =`. Next: visual QA on a device/emulator in light/dark and bn/en, and the deferred Home/Profile performance profiling.

---

## Handoff checkpoint — 2026-12-05 — Branding migration

Neon migration 004 is applied to the development branch only (`bd-wandering-queen-bidiwu5f`, project `solitary-field-48581844`, database `bd_admission`; checksum `d546a62439cdd46a07eacc2a2a6f04723437cddaf03609f01ca62c10bda6c7a2`). Production was not modified. Brand tables are empty until the next signed registry-bearing release is registered.

App university/publisher logo files and static maps have been removed. App-owned brand assets remain. The app shows monograms until verified Store logo objects have been downloaded; once installed they remain usable offline. Read `docs/store/BRANDING.md` and ADR-075/076. Do not claim logos are already available from the currently published Store v1; no new tree was uploaded or published in this task.

Host verification on Node 22.23.1 / pnpm 11.10.0: app typecheck/lint pass; full app suite 748 total / 747 passed / 0 failed / 1 skipped; Android no-bytecode Metro export pass (not an APK). Content tests 23/23, validation 9 offers / 869 objects, signed local catalogue v2 / 869 objects verification and register dry-run pass. Both diff checks pass. Issue 4 performance profiling is intentionally deferred. Physical Android visual/logo rendering checks remain outstanding. Remote development Store v1 (862 objects) was not changed; candidate v2 is local only. Continue from the current worktree; never push.

---

<!-- STORE:BEGIN -->
## Current release handoff — v0.2.0 EAS Preview queued (2026-12-04)

- Submitted APK candidate: app/brand/package `0.2.0`, Android `versionCode 20`, package ID `com.admissionbd.app`, EAS `preview` / `INTERNAL`.
- EAS build `3a3d3c48-bf6a-49f7-ab75-8d53092e6ca4` is verified `IN_QUEUE` by `build:view`; this is acceptance, not build completion. No APK artifact URL yet. Guide: `docs/ANDROID_BUILD_GUIDE.md`; do not submit a duplicate.
- Telegram relay: Neon production `tgreports` deployment #2 completed, `/health` reports configured=true, and read-only bot/community preflight passes. EAS Preview relay URL is set. No public test document has been sent; approve a labelled test and confirm real delivery separately.
- Full tests were not rerun for this release, per owner request. Previously recorded 739 / 738 pass / 0 fail / 1 skip baseline and 99/99 focused regression checks remain historical. Physical-device QA is pending; host has no ADB/attached Android device.
- Next: wait for build completion only if requested, install the APK over v0.1.15, then test upgrade/data preservation, question browsing/practice, Store downloads/offline restart, issue-report consent/send/status/edit/resend/duplicate prevention. Record actual device model, Android version and outcomes. No push.

## Earlier migration handoff — content-repository migration complete (2026-12-04)

### Audit remediation — 2026-12-04

Read [docs/audits/AUDIT_REMEDIATION_2026-12-04.md](audits/AUDIT_REMEDIATION_2026-12-04.md). Work is committed locally only (never pushed). Verified on this implementation (Node 22.23.1 / pnpm 11.10.0, final candidate tree based on 76af914; committed locally after verification): full app `pnpm test` **739 total / 738 passed / 0 failed / 1 skipped / 0 cancelled, exit 0** (the one skip is the RU-V ASPECT staging dry-run: external staging pack absent); `pnpm typecheck` exit 0; `pnpm lint` exit 0 with no errors or warnings; `packs:validate` 182 packs / 15,295 questions / 0 errors / 709 warnings; `content:check` 183 source packs validated / 0 bundled; `question-assets:check` exit 0; Telegram relay `pnpm test` 63/63, relay typecheck exit 0, relay `bundle:check` exit 0; `npx expo config --type public` exit 0; bytecode-enabled `pnpm export:android` hit the local Hermes compiler failure; the no-bytecode Android JS export passed (2,108 modules, 82 assets, 4.5 MiB JS bundle, 14 MiB output; not an APK/AAB); `git diff --check` exit 0; `.github/workflows/ci.yml` parses as YAML and `tests/ci-workflow.test.ts` passes (actionlint is not installed). Audit report SHA-256 unchanged (`114d424f6059c171a8e6b7d1ca0d47409ce33637b5a7f39a26bc1e29c9ebdc4d`). Focused Store/Library/archive/UI/CI remediation regression group: **99/99 passed**.

Historical owner actions at the migration checkpoint (Telegram setup and Preview APK actions are superseded by the current release handoff above): create a read-only `CONTENT_REPO_TOKEN` secret and push/pin the content repo; authorize a labelled Telegram test document; install the v0.2.0 APK after EAS finishes and perform physical Android QA (tab insets, Flag/Clear, countdown across backgrounding/finalisation retry, Reader bookmark failure notice, offline Store questions/books/figures and Telegram send). EAS Preview Store URL/public-key variables remain development-only; production Store bucket is empty and production environment remains unset. The build host currently has no `adb` or attached Android device. Deferred: AUD-03 update-in-place, AUD-09, AUD-11, AUD-12, AUD-14, RUNTIME-002.

### Full project deep audit — completed 2026-12-04

Read the full report: [docs/audits/FULL_PROJECT_DEEP_AUDIT_2026-12-04.md](audits/FULL_PROJECT_DEEP_AUDIT_2026-12-04.md).

The audit was read-only; app code/config/data/tests remained unchanged and no test suite was rerun at that point. Highest-priority follow-ups were (1) CI must checkout/pin bd-admission-content and set CONTENT_ROOT for content-dependent tests, and (2) confirm EXPO_PUBLIC_STORE_BASE_URL / EXPO_PUBLIC_STORE_PUBLIC_KEYS exist in the Expo-hosted Preview environment. The report also recorded the Store book transaction boundary, timer re-render pattern and Telegram relay rate-limit design risks. **Historical deployment gate:** relay admission was subsequently serialized with an advisory lock in the audit-remediation work; the production Function was deployed after that remediation and the read-only bot preflight. See the current release handoff above. RUNTIME-002 remains deferred by the owner. No EAS build, device QA, deployment or push was performed during the audit itself.


Read `AGENTS.md`, `docs/CURRENT_STATE.md`, `docs/store/ARCHITECTURE.md`, `docs/store/CONTENT_ROOT.md`, `docs/store/PACKAGE_DELIVERY.md`, `docs/store/OVERLAYS.md`, `docs/store/PUBLISHING.md` and the content repo's `docs/HANDOFF.md`.

**Canonical content source:** the sibling repository `bd-admission-content` (branch `main`, local commits only; GitHub currently reports it *public* — the owner must make it private before any push). The app repository contains **no production question packs, books, figures, overlays or Store collections**; only code, the publisher/validators, and small synthetic fixtures (`tests/fixtures/`, temporary per-test fixtures).

**Delivery path:** `bdc validate → build --sign → verify → register → upload → publish → reconcile` (content repo) reuses the app's S7 publisher via `APP_ROOT` and publishes a signed Ed25519 catalogue, versioned manifests and SHA-256 content-addressed objects to an S3-compatible bucket with Postgres release metadata. The app downloads through the signed Store, verifies catalogue signature, manifest hashes and object SHA-256 before install, and writes questions, books and overlay placements to local SQLite and figures to app-private storage. After installation the app works **offline, including after restart**; the Store is optional and never required at startup.

**Neon development Store v1 (published, development branch only):** catalogue v1, key id `bd-admission-dev-2026`, 9 offers, 862 content objects / 870 files under `v1/`, region `aws-ap-southeast-1`. Signature verified; deep reconciliation clean (870/870, all discrepancy counts 0). No production project, bucket or catalogue exists or is approved.

**ASPECT Master QB 2026:** delivered as Format-2 book parts + overlay document + 668 independent figure objects (662 placed / 6 held); RU-V is a separate offer. The static `require()` image registry and generated overlay modules were removed; placements load from SQLite overlay rows. Answer/content verification, practice gates and rights status are unchanged and independent of figure presence.

**Content-root resolution for tooling:** `--content-root`, then `CONTENT_ROOT`, then the sibling `../bd-admission-content` (see `docs/store/CONTENT_ROOT.md`). Normal app build, lint, typecheck and runtime do not read the deleted `data/` directory.

**Final commits (local, unpushed):** app `4fbcd9f` on `feat/external-content-root-2026-12-04`; content `3b13849` on `main`; each followed by a docs-only commit recording these hashes (the branch tip).

**Do not** republish or upload to Neon, add production content back into this repository, or push either repository without explicit owner instruction. Routine content releases are made in `bd-admission-content` (see its `docs/PUBLISHING.md`); the app needs no change for a new pack or book unless the format changes.

### Owner-only: full suite, APK and device QA (not run by the agent)

```bash
export PATH=$HOME/.nvm/versions/node/v22.23.1/bin:$PATH
cd /home/kali/gpt-workspace/bd-admission-app
git status --short && git log --oneline -3
pnpm install --frozen-lockfile
pnpm typecheck && pnpm lint
export CONTENT_ROOT=/home/kali/gpt-workspace/bd-admission-content     # optional: the sibling checkout is auto-detected
pnpm packs:validate && pnpm content:check && pnpm question-assets:check
pnpm test                                                              # FULL suite (long); expect 0 failed
pnpm export:android                                                    # optional JS bundle check (not an APK)
cd ../bd-admission-content
node bin/bdc.mjs validate && pnpm test
python3 -m unittest discover -s tools/authoring/figure-masters -p "test_*.py"
node bin/bdc.mjs verify --tree dist/store && node bin/bdc.mjs inspect && node bin/bdc.mjs reconcile --tree dist/store
```

Build the preview APK with the **public** Store settings only (never put the private key, `DATABASE_URL` or `AWS_*` values in the app or `eas.json`):

```bash
cd /home/kali/gpt-workspace/bd-admission-app
export EXPO_PUBLIC_STORE_BASE_URL=<HTTPS base URL whose root contains v1/>
export EXPO_PUBLIC_STORE_PUBLIC_KEYS='[{"keyId":"bd-admission-dev-2026","publicKey":"<STORE_PUBLIC_KEY from the content repo .env.local>"}]'
eas build --platform android --profile preview        # APK; production profile is an AAB and is NOT approved
```

Manual APK/device QA checklist:
1. Fresh install: Home, Browse and Library open with **no** content and no network (empty-state behaviour correct).
2. Online: Store tab lists 9 offers (JU, CU, DU, HSTU, HSTU unverified, ASPECT Master QB, ASPECT RU-V, Medical and Engineering coming soon) with correct counts/sizes.
3. Install one small offer (DU), then JU, CU, HSTU, ASPECT RU-V and ASPECT Master QB; progress, cancel, retry and resume after backgrounding work; no crash or out-of-memory on the large ASPECT book.
4. Force-stop and restart; enable airplane mode; confirm installed offers still open, practice/exam/flash work, books read, and figures (university, RU-V, ASPECT stem/option/explanation) render offline.
5. ASPECT: spot-check mapped visuals; the 6 held visuals are not attached to options; practice-blocked questions still show visuals in Browse.
6. Update, remove and reinstall an offer; storage cleanup; shared figures survive while another installed offer owns them; bookmarks, history, attempts and reading progress persist.
7. Upgrade-over-existing install (older build with bundled content): existing content is adopted without losing learner data.
8. Low storage / interrupted download / offline Store open: clear, recoverable messages; cached catalogue remains visible.
9. Bangla and English labels; dark/light; Android back navigation; rotation.
10. Record device model, Android version and results honestly in `docs/TASK_STATE.md`.

Limitations: ZIP/package delivery and the Expo filesystem adapters are host-tested only; real Android behaviour (memory on the 14,564-question ASPECT book, background resume) is unverified until device QA. The development catalogue is signed with a development key and is not a production release.

> Everything below this line is **historical**. Historical record — written before the 2026-12-04 content-repository migration; paths such as `data/question-packs/` refer to the old app layout (now `<CONTENT_ROOT>/data/...` in `bd-admission-content`).

---

## Store (Online/Offline) — final handoff (S0–S7 completed, 2026-12-03)

**Current position:** S0–S7 implementation and host verification are complete and locally committed. Physical-device QA and production hosting remain unverified.

**Read in this order:** AGENTS.md → docs/STORE_IMPLEMENTATION_PLAN.md → Store block at top of docs/TASK_STATE.md → ADR-053–069 in docs/DECISIONS.md → docs/store/ADOPTION_AND_BUNDLE_POLICY.md → docs/store/RUNTIME.md → docs/store/BACKEND.md → docs/store/PUBLISHING.md.

**Completed commits:** S0 dce9e45; S1 b768064; S2 d656b8a; S3 f2fdd7c; S4 ac243b0; S5 0a97e31; S6 e33bfc4; S7 e457699 (`feat(store): finalize online offline store integration`). No remote push has been made.

**S0–S6 result:** the production seed is empty by default (bundle=none); existing installs are adopted without rewriting question or learner data; JU legacy replacement is atomic; publisher manifests and objects are signed/content-addressed; the Expo SDK 57 runtime stores objects in app-private persistent storage; downloaded figures resolve static-first/dynamic-second; tabs are Home · Store · Profile, with Varsity/Medical preserved as hidden routable destinations. Store actions use a pure view-model and shared FIFO job controller, catalogue refresh occurs on Store focus, and Home/Library provide Store entry points.

**S7 verification:**
- Full suite: 683 total / 682 passed / 0 failed / 1 skipped. The sole skip is the optional external RU-V ASPECT staging-pack test.
- Typecheck and lint pass; lint is 0 errors / 0 warnings.
- Pack validation: 182 packs / 15,295 questions / 0 errors / 709 warnings.
- Content check: 183 source packs validated, 0 bundled packs/questions, 0.50 MiB seed.
- Asset check: 737 assets / 730 refs / 729 unique / 6 held; 668 ASPECT overlay records checksum-verified.
- Temporary development publisher: 8 offers / 6 manifests / 160 objects; signature/project verifier/determinism pass, wrong-key rejection works, independent Node crypto checks all 160 refs and files including JU legacyRemap, zero orphans.
- Android no-bytecode Expo export: exit 0, 750 assets, 4.9 MiB JS bundle, ≈27 MiB output at /tmp/expo-export. Not a native APK/AAB build.

**Integrity audit (ADR-069):** delayed housekeeping audits at most 8 MiB / 40 objects per run, least-recently-verified first, rechecking after 30 days and stopping between objects while a Store job is active. A corrupt file is deleted but ownership rows remain; checkAssets marks all owners incomplete and normal install repairs the shared object. Unreadable files are retained/skipped. Detection is eventual, not instant.

**Known limits / owner work:**
- No physical Android/iOS Store QA: touch/gesture flows, offline figures, document-directory durability, app background/process-kill transfer recovery and low-storage still require a real device.
- No production base URL, bucket/CDN, signing key or live catalogue has been provisioned. Downloads remain unavailable in builds without the endpoint and trusted public key. The temporary development key/tree were outside Git and are not production artifacts.
- Expo export is JavaScript/assets packaging only; no APK/AAB was built in S7.
- General auth, paid-content entitlement and cross-device learner sync remain deferred (ADR-054). App remains offline-first.

**Resume protocol:** inspect git status --short, git log -8 --oneline, and the actual implementation before further changes. Use Node 22.23.1 and preserve the project agent rules. Do not rerun the 683-test full suite for docs-only changes. Any physical-device, production-hosting or account-sync work should be a separately scoped, evidence-backed task.

No push, deployment or cloud provisioning was performed.
<!-- STORE:END -->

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

## Handoff — 2026-12-03 — University remediation checkpoint (pipeline implemented; content held)

Read first:
- docs/audits/UNIVERSITY_SOURCE_EVIDENCE_LEDGER_2026-12-03.md
- docs/audits/UNIVERSITY_QUESTION_QUALITY_AND_ASSET_RENDERING_AUDIT_2026-12-03.md
- docs/QUESTION_QUALITY_AUDIT.md
- AGENTS.md

- The 2026-12-03 issue intake contains 58 unique reports: RU Varsity 54, JU 1, DU 1, ASPECT Master QB Library 1, RU-V Library 1. The university source scan covers 182 packs / 15,295 questions / 154 candidate findings (130 at review severity or higher); these are review candidates, not confirmed defects.
- Shared renderer hardening is implemented and committed in the existing baseline a717e93: measured image fit/shrink constraints for stem, option and explanation figures; display-only capture-marker removal; display-only LaTeX/math symbol fixes. These improve rendering but do not correct all source question formatting/content.
- The committed university figure pipeline (commit `3b2a3fa`) includes manifest validation, deterministic SVG/master-to-WebP build, guarded edit ledgers, collision checks, and read-only quality triage. RU Physics q024 and RU Chemistry q052 redraws remain held with technical + subject review pending; their pending ledger is dry-run only and neither WebP is referenced by a question pack.
- Source evidence: no original RU/JU/CU/HSTU paper PDFs/page images were found locally. ASPECT Master QB is a secondary transcription only. Cross-check of 125 candidates: 11 duplicate-option candidates corroborated as identical in ASPECT; 8 differed under same-university/subject matching (low-confidence candidates); 99 had no qualifying match. No source pack question, option, answer key, explanation, ID, provenance, verification status or practice gate was changed. See docs/audits/UNIVERSITY_SOURCE_EVIDENCE_LEDGER_2026-12-03.md.
- Pipeline tests: 52 JS tests passed; Python figure-manifest tests: 8 passed. Figure build output is byte-deterministic; manifest sync is byte-idempotent; pending q024/q052 ledger dry-run passes its two identity-guarded edits without writing.
- Full verification on Node 22.23.1 / pnpm 11.10.0: pnpm test = 555 total / 554 passed / 0 failed / 1 skipped (expected: optional RU-V staging pack not present); typecheck, lint, packs:validate, question-assets:index, question-assets:check, and git diff --check pass. Pack validator: 182 packs / 15,295 questions / 0 errors / 709 warnings. Asset check: 737 assets / 730 refs (729 unique) / 6 held; 668 ASPECT records checksum-verified; 2 university figure manifest records, 0 placed, both held.
- pnpm content:build and pnpm content:check pass: 183 packs / 17,123 questions / 42.14 MiB local SQLite seed; check reports up to date. Non-fatal Node warnings: experimental SQLite API and module-type reparse for src/services/libraryPackValidator.ts.
- Not performed: Android export/build or physical-device visual QA. No remote push/deploy. The current remediation work is committed locally in `3b2a3fa`; review later formatting fixes separately before any additional commit.


### Strict continuation rules
- Never edit stored text to make math/scientific notation look prettier. Formatting belongs in the display renderer.
- Do not treat scanner flags or ASPECT differences as confirmed defects. Original source-page evidence is required before semantic pack edits.
- Keep unknown answer keys unknown. No answer/key promotion from formatting review.
- Do not use --approve for q024/q052, do not move their pending ledger, and do not reference their WebPs until actual technical and subject reviews approve them.
- Run commands with export PATH=$HOME/.nvm/versions/node/v22.23.1/bin:$PATH.
- Current branch: feat/ju-final-import-readiness-2026-11-29; current HEAD after the pipeline commit: 3b2a3fa. Review git status and full diff before any future code/content commit. Never push.

---

## Handoff — Automatic Answer-Key presentation (implemented locally, 2026-12-03)

- Read ADR-053 in `docs/DECISIONS.md` and the outcome section of `docs/implementation/ANSWER_KEY_PRESENTATION_PLAN_2026-12-03.md`.
- Logic: `src/services/answerSummary.ts`; rendering: `src/components/common/QuestionCard.tsx` (one block with `testID="answer-summary"` before the Explanation heading). Never write `Ans:` into data; extend the pure module and tests for new states.
- Flash no longer has its own answer line; the multi-select panel keeps only Your/Missing/Extra detail.
- Host verification: 12/12 answer-summary tests independently rerun; wider focused group 96/96 is Claude-reported; typecheck and lint independently rerun and passed on Node 22.23.1. Full suite, Android export/build and physical-device QA were not run.
- **Known deferred issue RUNTIME-002:** 23 mapped ASPECT Master QB conflict records can currently appear as amber unverified source keys on Library surfaces. Answer-exception provenance is persisted but not loaded into `QuestionView`/`answerSummary`. The owner chose to defer this correction. Read `docs/RUNTIME_ISSUES.md` before revisiting it.
- Remaining separate actions: physical Android QA of the new answer-summary/Browse/Contents UI; later RUNTIME-002 correction; Telegram deployment/real-send validation. Nothing pushed.


## Handoff — v0.1.15 Android preview installed and owner-checked (2026-12-01)

The source remains committed locally on `feat/ju-final-import-readiness-2026-11-29`: `4d02468` (ASPECT visual integration) and `8079a3f` (version bump). Package/brand/Expo metadata are `0.1.15`; Android `versionCode 15`; package ID `com.admissionbd.app`. EAS accepted build `367d7ea0-2553-4edf-b4c5-1c8275484294`. Its initial `build:view` snapshot was `IN_PROGRESS` at 2026-12-01 11:30:10 Asia/Dhaka.

**Owner follow-up:** owner confirms that the v0.1.15 APK was subsequently built and installed on the Android device and that the app checks performed are all working. Overall manual device smoke QA is therefore recorded as PASS. The later EAS completion state and APK artifact URL were not independently captured in this documentation pass; handset model, Android version, detailed case matrix and screenshots were not supplied. Do not expand this report into exhaustive accessibility, every-image or dedicated airplane-mode certification.

The build source contains the 668 WebP ASPECT visual bundle and the status-independent question-ID asset overlay. Existing six held placements and provisional mapping caveats are unchanged. Generic Format 2 package import, image-asset delivery and future online compatibility limitations are recorded in `docs/audits/LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md`; this record makes no future architecture or implementation decision. EAS signing identity was retained. No paid-plan change, production AAB, Play submission or push.

## Handoff — Neon vs Supabase future backend audit (2026-12-02; recommendation only)

Read `docs/audits/NEON_VS_SUPABASE_FUTURE_BACKEND_AUDIT_2026-12-02.md` and proposed ADR-052 before starting general online-backend work.

- Current state remains offline-first: Expo SDK 57 / SQLite v17, no auth or general cloud sync. Local practice, learner state and installed content must continue to work without a network.
- Recommended direction: Neon PostgreSQL + Neon Functions + Managed Better Auth + Neon Object Storage. Prefer Singapore (ap-southeast-1) when available for both DB and matching Functions; measure from real Bangladesh devices before treating it as final.
- Use Postgres for account-linked cloud state, sync metadata, catalogue/publication metadata and delivery records; use Object Storage for versioned book ZIPs/assets. Keep SQLite as the device store and continue local package import/checksum/offline retention.
- Supabase remains the stronger alternative if mature built-in Realtime and a more turnkey integrated Expo BaaS become top priority. Neon Realtime is Beta; do not rely on it for sync correctness. Evaluate pull/push outbox sync first; PowerSync supports Neon but would require an existing-SQLite compatibility proof.
- Better Auth Expo integration must be proven against Expo SDK 57 before account rollout. No Neon project, DB, Functions, Auth, storage or app integration has been provisioned/implemented in this audit.

---

## Handoff — Direct Telegram question-report send audit (2026-12-02; audit only)

Read `docs/audits/QUESTION_REPORT_DIRECT_TELEGRAM_SEND_AUDIT_2026-12-02.md` before implementing report delivery.

- Baseline: branch `feat/ju-final-import-readiness-2026-11-29`, HEAD `f3dd4c3`, app `0.1.15` / Android `versionCode 15`; worktree was clean before audit docs were created.
- Current report flow is complete offline capture + SQLite storage + versioned JSON + manual OS Sharesheet. It does not send to Telegram directly.
- Recommended path: a separate online-only Send to Telegram action -> private HTTPS relay -> server-held Telegram bot token -> one `sendDocument` JSON + caption. Never place bot credentials in the APK. Preserve manual Share JSON and local report data.
- Keep report saving independent of network; add distinct delivery state, consent, dedupe/retry and a provider-neutral delivery interface for later online sync. ZIP only when binary attachments are required.
- Confirm `BDAdmissionCommunity` type and bot posting permission before coding. Actual Telegram post, native send performance and device QA have not been tested. Existing WhatsApp delay remains open/unmeasured as `RUNTIME-001`.
- This checkpoint changed documentation only. No code, schema, package, app version, build, bot, server or remote delivery was changed. No push.

---

## Previous handoff — v0.1.15 source ready; EAS Free-plan quota still blocks build submission (2026-12-01)

The source remains committed locally on `feat/ju-final-import-readiness-2026-11-29`: `4d02468` visual integration and `8079a3f` version bump. Package/brand/Expo metadata agree at `0.1.15`; Android `versionCode 15`. Package ID `com.admissionbd.app`, Expo slug, EAS project and EAS-managed Android signing key were retained.

The canonical retry used Node `22.23.1`, pnpm `11.10.0` and EAS CLI `27.11.0`. EAS compressed and fully uploaded the 49.1 MB archive, then rejected build-job creation because the Free-plan monthly Android build allowance was still exhausted. At 00:22:36 Asia/Dhaka the server reported reset in 5 hours on Tue 2026-12-01. The post-attempt Android build list contains no v0.1.15 record. **There is no accepted/queued build ID and no v0.1.15 APK.**

No billing/plan change, keystore change, or further retry was made. Next action: after the EAS-reported quota reset has passed, rerun the canonical pseudo-TTY command in `docs/ANDROID_BUILD_GUIDE.md`, verify the returned ID using `build:view`, and stop monitoring once it is QUEUED/IN_PROGRESS. Do not mistake archive upload completion for EAS acceptance. Last accepted artifact remains v0.1.14 (`dccfc882-d3f2-4c94-92b6-7685cdfd4508`).

The v0.1.15 visual-integration host checks remain green (94 compatibility tests, 43 targeted tests, lint/TypeScript, asset index, content/package checks and Android Metro export). At this earlier 00:22 quota-retry checkpoint, physical-device UI/offline QA was still pending; the later owner-reported v0.1.15 install/smoke PASS is recorded in the current handoff at the top of this file.

---

## Previous handoff — v0.1.15 source ready; EAS build submission awaits quota reset (2026-11-30)

The source is committed locally on `feat/ju-final-import-readiness-2026-11-29`: `4d02468` visual integration, `8079a3f` version bump. Package/brand/Expo metadata agree at `0.1.15`; Android `versionCode 15`. Existing package ID, slug, EAS project and EAS-managed keystore are unchanged.

The documented EAS CLI 27.11.0 `preview` command compressed and uploaded the 49.1 MB archive successfully. EAS then rejected build creation because the Free-plan monthly Android build allowance was exhausted. A fresh build list contains no v0.1.15 record; last accepted build remains v0.1.14. EAS reported quota reset on 2026-12-01. No plan upgrade, payment or duplicate submission was attempted. After reset, use `docs/ANDROID_BUILD_GUIDE.md`, run the same PTY submission, then `build:view` the returned ID and stop at QUEUED/IN_PROGRESS as documented.

The visual integration host checks remain green (94 compatibility tests, 43 targeted tests, lint/TypeScript, asset index, content/package checks and Android Metro export). Physical-device UI/offline QA remains pending.

---

## Handoff — ASPECT visual integration host verification (2026-11-30)

The app contains all 668 WebP files under `data/question-packs/assets/aspect-master-qb-2026/`; overlay metadata is in `data/asset-overlays/aspect-master-qb-2026.json`. The integration adds 662 references across 543 question IDs (297 stem / 128 option / 237 explanation); six suspicious option mappings are held. Existing practice gates and question verification metadata were preserved.

Host verification passes: ESLint, TypeScript, 94 compatibility tests, 43 targeted integration/library tests, asset-index/checksum validation, content check, package validator (0 errors; 709 warnings), and Android Metro export with `--no-bytecode` (668 WebP files emitted). Normal Hermes bytecode export hit local `hermesc` SIGILL. No ADB/emulator is available, so install-level Browse rendering and airplane-mode QA remain the next owner/device check. Do not treat Metro export as a production APK. The integration is committed locally as `4d02468`; the version bump is `8079a3f`. No push. Full handoff/evidence: `docs/audits/ASPECT_MASTER_QB_VISUAL_INTEGRATION_2026-11-30.md`.

---

## Handoff — ASPECT v3 and package download-resume completion (2026-11-29)

**Repo:** `/home/kali/gpt-workspace/bd-admission-app`
**Branch:** `feat/ju-final-import-readiness-2026-11-29`
**Node/pnpm:** 22.23.1 / 11.10.0
**Previous documentation commit:** `a52dd16`

Read first:
1. `docs/CURRENT_STATE.md`
2. `docs/TASK_STATE.md`
3. `docs/library/PACKAGE_MANAGEMENT.md`
4. `docs/audits/ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md`

Current changes are intentionally local. Preserve all pre-existing package UI/schema/service work. No push.

**ASPECT v3:** package `aspect-varsity-solution-master-qb-science-2026@3`, 2,347,198 bytes, SHA-256 `80ba08aa3653058abc75caf8a968f2c58142c82dd07e9901bb55144ffc8728e5`. Permanent ZIP under the external data workspace `dist/aspect-master-qb-2026.v3.zip`; extracted package `package-v3/aspect-master-qb-2026/`. Catalogue and tests point to v3; v1 and v2 remain preserved.

**Muse mapping:** 14,165 answer verified / 399 exceptions; 14,104 content verified / 460 exceptions; 13,230 gate open / 1,334 blocked. Explanation: 10,418 verified / 223 unverified / 3,923 absent. Muse review method is authoritative. Keep answer/content/explanation/confidence/practice gate/rights independent. Visual presence never downgrades answer verification.

**Resume implementation:** `downloadResume.ts` is integrated; document-private files, two-slot resume-record persistence, singleton AppState checkpoint, Android resume by on-disk offset with backoff/If-Range, iOS genuine native pause state only. SDK 57.0.7 `savable()` is called only while paused. Final SHA-256 gates package preview. Physical device QA is still outstanding.

**Final host verification:** full suite 446 total / 445 passed / 0 failed / 1 skipped; typecheck/lint pass; pack validation 182 / 15,295 / 0 errors; content build/check 183 / 17,123 / 42.12 MiB; asset check 67 files / 68 refs; real v3 package lifecycle 12/12; Muse mapping 41/41; download resume 16/16; Markdown links 72 / 0 broken; `git diff --check` clean. `npx expo install --check` identifies eight pre-existing Expo patch-version mismatches; no SDK-wide upgrade was made.

Implementation commit: `023a8c7`. Documentation is committed separately. No push. The 499 extracted visual crops remain paused/excluded. No APK was built. Next phase is original app-native visual/asset work; APK build only after that.


## Historical handoff checkpoint (superseded by the latest handoff above) — answer-status correction + package integration verification (2026-11-29)

**Read first:** `docs/audits/ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md`, then `docs/library/PACKAGE_MANAGEMENT.md`, `docs/library/BOOK_PACKAGE_FORMAT.md`, `docs/TASK_STATE.md`.

- Repo branch: `feat/ju-final-import-readiness-2026-11-29`; baseline HEAD `9098d45`. Package integration source is currently uncommitted. Preserve all current worktree changes; do not reset.
- Typecheck, lint, content:check and diff check pass. Focused package/catalogue/startup/migration set passes 38/38. This is host-only verification.
- Package-management screens and services are implemented, with schema v17. The ASPECT Master QB is discoverable by bundled metadata and acquired by choosing the local ZIP (no catalogue download URL configured).
- **Critical data correction:** Muse's extraction README documents triple-checking answer badges against the book explanation and option text. The JSONL has per-record confidence/flags but no explicit verification status. Our converter nevertheless hard-coded both status fields to `unverified` on all 14,564 records. The previous blanket “all answers remain unverified” statement was wrong. This is not a valid per-question result. The new reconciliation audit documents evidence and counts. Next, fix the per-question status mapping, add converter tests/report counts, regenerate/re-hash the ZIP and verify real import; do not bulk-promote all records.
- Still pending: reader's explicit visual-pending notice for visual-dependent records; download resume after network errors/process death (Expo SDK 57 `savable()` only works in paused state); EAS build and physical Android QA.
- The 499 original source crops remain paused/excluded. Do not process or import them.
- No data/code/ZIP/seed was changed by this documentation update. No push. Commit only verified, scoped changes; do not stage Claude's uncommitted app implementation with a docs-only commit.

---

## Next handoff — templates UI / formula search checkpoint (2026-11-29)
- Template cards, formula-aware search, v16 seed and count reconciliations are in; nothing has been run on a device. Next: original visual workflow, package/ZIP manager, APK seed check, device QA. Use Node 22.23.1 (`~/.nvm/versions/node/v22.23.1/bin`).

## Next handoff — Library reader/search checkpoint (2026-11-29)
- Read docs/library/BOOK_READER.md first. Reader and search are code-complete and unit-tested but have NOT been exercised on a device. The bundled seed is still v15 until `pnpm content:build` is re-run (v16 adds a table); the Master QB package is installed from an external package, not bundled.
- Next: book test templates, original visuals, package/ZIP manager, APK/v14 migration evidence (see TASK_STATE).

## Next handoff — Android preview v0.1.14 built and owner-checked (2026-11-29)

- Current branch: `feat/ju-final-import-readiness-2026-11-29`; release metadata commit `d7d45f7`; documentation/README commit `6de0cb6`; version `0.1.14` / Android `versionCode 14`.
- EAS Android `preview` / `INTERNAL` APK build `dccfc882-d3f2-4c94-92b6-7685cdfd4508` is **FINISHED**. Fresh `build:view` confirmed Android, package `com.admissionbd.app`, app version `0.1.14`, build version `14`; completed 2026-11-29 05:17:14 Asia/Dhaka. [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/dccfc882-d3f2-4c94-92b6-7685cdfd4508).
- APK: [download v0.1.14](https://expo.dev/artifacts/eas/h88cTwcEB06zeI78bAEoaKCHha8bKBb0_xzFXQn1PnM.apk); EAS artifact expires 2026-12-13 04:56 Asia/Dhaka.
- Owner installed v0.1.14 and reports all checks performed pass, including the Issue Report bottom-gap symptom no longer appearing. UI-002 is owner-verified/closed. Exact handset/Android version and case-by-case checklist were not supplied; retain the owner-reported/manual-smoke limitation.
- Local checks from release preparation: TypeScript, ESLint, diff hygiene and full suite 333 passed / 0 failed / 1 skipped (external RU-V ASPECT staging dependency unavailable).
- No further action is pending for this bottom-gap fix. Do not create another build for v0.1.14. This remains an internal preview APK, not a production AAB or Play release. No push was performed by this work.

## Question artwork integration — 2026-11-23

The 43-item artwork campaign is integrated and all automated validation passed. Start with docs/QUESTION_VISUAL_ASSETS.md; the external working set and final question map live under /home/kali/gpt-workspace/bd-admission-app-data/visual-asset-workspace/. Only pending manual QA is representative physical Android QuestionCard viewing. No app runtime/UI logic changed. Do not re-import the old whole-question RU-V crops; the figure-only replacements and 3 false-positive removals are already in the content packs.

## CU + HSTU explanation upgrade — content complete (2026-11-23)

- Completed verified explanation review for CU and HSTU packs. CU: 2,100/2,185 verified rows explained; HSTU: 850/939. Combined: 2,950/3,124 verified rows explained. Subject-level coverage and deferred-review handling are documented in docs/implementation/CU_HSTU_EXPLANATION_QUALITY_UPGRADE.md.
- Only explanation fields were added to already-verified records. Question stems, options, keys, verification statuses, metadata and app logic were not changed. All remaining verified rows are accounted for by deferred groups with evidence; CU has 84 deferred groups (85 rows, one duplicate member), HSTU 89 groups.
- CU content commit: f1cd865. HSTU content is committed locally in the current feature branch. Final Node 22.23.1 validation passed: packs:validate (230 packs / 14,579 questions / 0 errors / 5,536 warnings), content:build and content:check (231 packs / 16,407 questions / 29.64 MiB SQLite seed), TypeScript noEmit, and pnpm test (318 passed / 0 failed). No push or app build was performed.

## RU explanation upgrade — checkpoint 29 — 2026-11-22

- RU explanation upgrade — checkpoint 29 (2026-11-22): RU content explanation quality work is complete. All five RU subject queues are empty. Since checkpoint 28, 199 unique verified question records were updated (Biology batches bio_16–bio_19 plus the final Physics rewrite batch); every update is explanation-only, remains verified, and matches the latest ledger row. Final verified coverage is 3,929/4,144 (94.8%); overall question explanation coverage is 3,979/4,249 (93.6%). 219 unique question IDs are documented as deferred; five Higher Mathematics heuristic false positives are documented in reviewed_ok.txt. Group-level reconciliation reports zero unresolved items. Ledger 2,962 rows / 2,957 unique IDs. CU/HSTU untouched. Final generated-content validation also passed on Node 22.23.1: packs:validate (230 packs / 14,579 questions, 0 errors; 5,536 warnings), content:build/content:check (231 packs / 16,407 questions; 28.84 MiB seed), TypeScript noEmit, and all 318 tests (0 failures).

## RU explanation upgrade — checkpoint 28 — 2026-11-22

- RU explanation upgrade — checkpoint 28 (2026-11-22): RU Biology batches bio_11–bio_15 applied after checkpoint 27. 272 authored groups produced 274 unique verified record updates (incl. exact-duplicate propagation). Biology explanation coverage 1,199/1,416; overall RU verified coverage 3,819/4,144 (92.2%). All changes limited to explanation fields, every updated record remains verified, and source/key ambiguities are documented as deferred. Ledger 2,763 rows / 2,758 unique IDs; deferred list 202. Remaining eligible queue: 193 Biology groups and 23 Physics rewrites. CU/HSTU not started.

## RU explanation upgrade — checkpoint 27 — 2026-11-22

- RU explanation upgrade — checkpoint 27 (2026-11-22): RU Biology batches bio_06–bio_10 applied after checkpoint 26. 278 authored groups produced 290 unique verified record updates (incl. exact-duplicate propagation). Biology explanation coverage 946/1,416; overall RU verified coverage 3,566/4,144 (86.0%). Only explanation fields changed, all updates remain verified, and answer/source ambiguities were deferred. Ledger 2,489 rows / 2,484 unique IDs; deferred list 175. Remaining queue: 492 Biology groups and 23 Physics rewrites. CU/HSTU not started.

## RU explanation upgrade — checkpoint 26 — 2026-11-22

- RU explanation upgrade — checkpoint 26 (2026-11-22): Five RU Biology batches reviewed and applied (274 unique verified records updated incl. exact-duplicate propagation); Biology explanation coverage 657/1,416, overall RU verified coverage 3,277/4,144 (79.1%). All changes limited to explanation fields, all remain verified, and source/key ambiguities are recorded as deferred. Ledger 2,199 rows / 2,194 unique IDs; deferred list 152. Remaining eligible queue: 792 Biology groups plus 23 Physics garbled-explanation rewrites. CU/HSTU not started.

## RU explanation upgrade — checkpoint 25 — 2026-11-22

- RU explanation upgrade — checkpoint 25 (2026-11-22): Final RU Chemistry reconciliation: ch_12 replaced 4 garbled explanations in the 2018-19 D1 VQ book; ch_13 added 3 authored explanations plus 2 exact duplicate propagations = 5 ledger additions across 5 Varsity packs. Combined checkpoint delta: 9 question updates (4 replacements + 5 additions) across 6 packs. Total explanations 3,055/4,249 (71.9%); verified explained 3,005/4,144 (72.5%). RU Chemistry 905/947; its remaining 42 verified questions are all explicitly documented in deferred.txt (no unreviewed eligible gaps; live q2.py Chemistry queue empty). Other coverage: Physics 819/845, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. Five repeated 3.2% Na2CO3 pH copies were added to the existing deferral record. Ledger 1,925 rows / 1,920 unique IDs; deferred.txt = 109 rows. verify_final.py 1916 passed: 9/9 tree changes match the ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build/tests run; generated manifest and seed remain untouched.

## RU explanation upgrade — checkpoint 24 — 2026-11-22

- RU explanation upgrade — checkpoint 24 (2026-11-22): ch_11 applied (59 ledger rows across 6 packs: 48 additions + 11 garbled-text replacements; no duplicate propagation). Coverage 3,050/4,249 (71.8%); verified explained 3,000/4,144 (72.4%); Physics 819/845, Chemistry 900/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. One question deferred (RU 2025-26 ruc Group 2 q054-112166; aqueous CaCl2 cannot plate Ca metal; deferred.txt = 103). Three organic reaction/structure images inspected. Additional OCR, unit, equilibrium and convention notes recorded. Ledger 1,916 rows / 1,911 unique IDs. verify_final.py 1857 passed: 59/59 tree changes match ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation upgrade — checkpoint 23 — 2026-11-22

- RU explanation upgrade — checkpoint 23 (2026-11-22): ch_10 applied (57 ledger rows across 6 packs: 42 additions + 15 garbled-text replacements; no duplicate propagation). Coverage 3,002/4,249 (70.7%); verified explained 2,952/4,144 (71.2%); Physics 819/845, Chemistry 852/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. Three questions deferred (RU 2021-22 ruc Group 1 q056-111202; RU 2021-22 ruc Group 2 q051-110726; RU 2022-23 ruc Group 1 q049-110662; deferred.txt = 102). Three images were inspected: one scheme deferred due to absent reagents/conditions; nitration image confirmed meta-nitroaniline; substituted benzene image confirmed 1-butyl-2,4-dimethylbenzene. Source/OCR/convention notes recorded. Ledger 1,857 rows / 1,852 unique IDs. verify_final.py 1800 passed: 57/57 tree changes match ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation upgrade — checkpoint 22 — 2026-11-22

- RU explanation upgrade — checkpoint 22 (2026-11-22): ch_09 applied (56 ledger rows across 6 packs: 53 additions + 3 garbled-text replacements; no duplicate propagation). Coverage 2,960/4,249 (69.7%); verified explained 2,910/4,144 (70.2%); Physics 819/845, Chemistry 810/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. Three questions deferred (RU 2017-18 ruh q044-109841; RU 2020-21 ruc Group 1 q036-110309; RU 2021-22 ruc Group 1 q043-111225; deferred.txt = 99). Additional source/convention notes recorded. Ledger 1,800 rows / 1,795 unique IDs. verify_final.py 1744 passed: 56/56 tree changes match ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation upgrade — checkpoint 21 — 2026-11-22

- RU explanation upgrade — checkpoint 21 (2026-11-22): ch_08 applied (60 ledger rows: 59 authored explanations + 1 intentional identical-text duplicate propagation; all 60 additions across 5 packs). Coverage 2,907/4,249 (68.4%); verified explained 2,857/4,144 (69.0%); Physics 819/845, Chemistry 757/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. One question deferred (RU 2017-18 rug q043-110423; deferred.txt = 96). Several source/convention notes recorded without source edits. Ledger 1,744 rows / 1,739 unique IDs. verify_final.py 1684 passed: 60/60 tree changes match ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation upgrade — checkpoint 20 — 2026-11-22

- RU explanation upgrade — checkpoint 20 (2026-11-22): ch_07 applied (62 ledger rows: 57 authored explanations + 5 intentional identical-text duplicate propagations; 58 additions and 4 replacements across 9 packs). Coverage 2,847/4,249 (67.0%); verified explained 2,797/4,144 (67.5%); Physics 819/845, Chemistry 697/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. Three questions deferred (RU 2015-16 rug q044-109904, rug q049-109337, ruh q049-109986; deferred.txt = 95). Historical/context and source-convention notes were added without editing source questions or keys. Ledger 1,684 rows / 1,679 unique IDs. verify_final.py 1622 passed: 62/62 tree changes match ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation upgrade — checkpoint 19 — 2026-11-22

- RU explanation upgrade — checkpoint 19 (2026-11-22): ch_06 applied (62 ledger rows: 55 authored explanations + 7 intentional identical-text duplicate propagations; all 62 additions across 13 packs). Coverage 2,789/4,249 (65.6%); verified explained 2,739/4,144 (66.1%); Physics 819/845, Chemistry 639/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. Five questions deferred (RU 2012-13 ruh q027, q028, q036; RU 2013-14 ruh q046; RU 2014-15 ruf q042; deferred.txt = 92). Additional typo/convention notes recorded without source/key edits. Ledger 1,622 rows / 1,617 unique IDs. verify_final.py 1560 passed: 62/62 tree changes match ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation upgrade — checkpoint 18 — 2026-11-22

- RU explanation upgrade — checkpoint 18 (2026-11-22): ch_05 applied (61 ledger rows: 58 authored explanations + 3 intentional identical-text duplicate propagations; 61 additions across 6 packs). Coverage 2,727/4,249 (64.2%); verified explained 2,677/4,144 (64.6%); Physics 819/845, Chemistry 577/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. Two questions deferred (RU 2014-15 ruh q032-109591, RU 2015-16 ruc q043-109716; deferred.txt = 87). Additional notes record source variability, OCR and conceptual nuances without editing stems or keys. Ledger 1,560 rows / 1,555 unique IDs. verify_final.py 1499 passed: 61/61 changes match ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation upgrade — checkpoint 17 — 2026-11-22

- RU explanation upgrade — checkpoint 17 (2026-11-22): ch_04 applied (68 ledger rows: 63 authored explanations plus 5 intentional identical-text duplicate propagations; 67 additions and 1 replacement; RU Chemistry 2012-13 rug/ruh through 2013-14 ruc/ruf/rug, 10 packs). Coverage 2,666/4,249 (62.7%); verified explained 2,616/4,144 (63.1%); Physics 819/845, Chemistry 516/947, Biology 385/1,416, Higher Mathematics 799/838, ICT 97/98. Three new questions deferred (ruc 2013-14 q027-108431 and q039-108561; rug q024-108993; deferred.txt = 85); a source spelling issue in rug q031-109123 was noted without changing the question. Ledger 1,499 rows / 1,494 unique IDs. verify_final.py 1431 passed: 68/68 tree changes match the ledger, final text matches, zero non-explanation field changes, all changed questions remain verified. No full build or tests run; manifest and SQLite seed remain untouched.

## RU explanation upgrade — checkpoint 16 — 2026-11-22

- RU explanation upgrade — checkpoint 16 (2026-11-22): ch_03 applied (65 ledger rows: 57 authored + 8 duplicate propagations; 62 additions + 3 replacement of a garbled explanation; RU Chemistry 2011-12 ruh and 2012-13 ruc/ruf/rug, 11 packs). Coverage 2,599/4,249 (61.2%); verified explained 2,549/4,144 (61.5%); Physics 819/845, Chemistry 450/947, Biology 384/1,416, HM 799/838, ICT 97/98. 5 new deferrals documented (ruc 2012-13 q020-108872, q021-108457, q027-108539, q035-108874; ruf 2012-13 q032-108053; deferred.txt = 82), reasons in REVIEW_FLAGS.md. Ledger 1,431 rows / 1,426 unique IDs. verify_final.py 1366 passed (65/65 match, 0 non-explanation changes, all still verified). No build or test run by design.

## RU explanation upgrade — checkpoint 15 — 2026-11-22

- RU explanation upgrade — checkpoint 15 (2026-11-22): ch_02 applied (77 explanation additions: 64 authored + 13 duplicate propagations; RU Chemistry 2010-11 ruh and 2011-12 ruc/ruf/rug/ruh, 15 packs). Coverage 2,537/4,249 (59.7%); verified explained 2,487/4,144 (60.0%); Physics 819/845, Chemistry 388/947, Biology 384/1,416, HM 799/838, ICT 97/98. 6 new deferrals documented (ruh 2010-11 q038; ruf 2011-12 q027, q029, q031; rug 2011-12 q025; ruh 2011-12 q032; deferred.txt = 77), reasons in REVIEW_FLAGS.md. Ledger 1,366 rows / 1,361 unique IDs. verify_final.py 1289 passed (77/77 match, 0 non-explanation changes, all still verified). No build or test run by design.

## RU explanation upgrade — checkpoint 14 — 2026-11-22

- RU explanation upgrade — checkpoint 14 (2026-11-22): ch_01 applied (61 explanation additions: 55 authored + 6 duplicate propagations; RU Chemistry 2010-11 plus later-year duplicates, 8 packs). Coverage 2,460/4,249 (57.9%); verified explained 2,410/4,144 (58.2%); Physics 819/845, Chemistry 311/947, Biology 384/1,416, HM 799/838, ICT 97/98. 5 new deferrals documented (stored key conflicts with the chemistry; deferred.txt = 71). Ledger 1,289 rows / 1,284 unique IDs. verify_final.py 1228 passed (61/61 match, 0 non-explanation changes, all still verified). No build or test run by design.

## RU explanation upgrade — checkpoint 13 — 2026-11-22

- RU explanation upgrade — checkpoint 13 (2026-11-22): ph_16 applied (61 ledger rows, all additions; 1,228 rows total / 1,223 unique). RU explanations 2,399/4,249; verified explained 2,349/4,144; Physics 819/845 (26 remaining, all documented deferrals); Chemistry 250/947; Biology 384/1,416; HM 799/838; ICT 97/98. Four new Physics deferrals (ruc g1 2025-26 q009-111184, q019-111788; ruc g2 2025-26 q010-111594, q011-111600), reasons in REVIEW_FLAGS.md; deferred.txt = 66 entries. verify_final.py 1167: 61/61 changes match the ledger, 0 non-explanation changes, all still verified. Source images inspected for two circuit questions. No build run; manifest and seed untouched. RU Physics done. Next: RU Chemistry (ch_01).

## RU explanation upgrade — checkpoint 12 — 2026-11-22

- RU explanation upgrade — checkpoint 12 (2026-11-22): ph_15 applied (37 ledger rows: 29 additions + 8 replacements; 1,167 rows total / 1,162 unique). RU explanations 2,338/4,249; verified explained 2,288/4,144; Physics 758/845 (87 remaining, of which 22 are documented deferrals, so 65 eligible); Chemistry 250/947; Biology 384/1,416; HM 799/838; ICT 97/98. Three new Physics deferrals (ruc 2021-22 g2 q028-111318, ruc 2022-23 g2 q016-111370, q032-111389), each with a reason in REVIEW_FLAGS.md; deferred.txt = 62 entries. verify_final.py 1130: 37/37 changes match the ledger, 0 non-explanation changes, all still verified. Targeted re-check of uncertain items (force triangle, node-voltage circuit, pump HP, escape velocity, unit ordering) passed. No build run; manifest and seed untouched. Next: ph_16.

## RU explanation upgrade — checkpoint 11 — 2026-11-22

- RU explanation upgrade — checkpoint 11 (2026-11-22): ph_13-ph_14 applied (74 ledger rows: 39 + 35; 1,130 rows total / 1,125 unique). RU explanations 2,309/4,249; verified explained 2,259/4,144; Physics 729/845 (116 remaining incl. ~20 documented deferrals); Chemistry 250/947; Biology 384/1,416; HM 799/838; ICT 97/98. Six new Physics deferrals (ph_13: ruc 2020-21 g1 q021-110413; ph_14: ruc 2020-21 g1 q030-110428, g2 q024-110996, 2021-22 g1 q008-110536, q009-110537, q022-110531), each with a reason in REVIEW_FLAGS.md; deferred.txt = 59 entries. verify_final.py 860: 74/74 changes vs HEAD match the ledger, 0 non-explanation changes, all still verified. Six source images inspected. No build run; manifest and seed untouched. Next: ph_15.

## RU explanation upgrade — checkpoint 10 — 2026-11-22

- RU explanation upgrade — checkpoint 10 (2026-11-22): ph_08-ph_12 applied (196 ledger rows: 40/39/40/39/38; 1,056 rows total / 1,051 unique; one intentional duplicate propagation, ru-sci-c-2015-2016-ruh-mcq-q017-109954-ch, in ph_09). RU explanations 2,246/4,249; verified explained 2,196/4,144; Physics 666/845 (179 remaining incl. deferrals); Chemistry 250/947 (697 remaining); Biology 384/1,416 (1,032 remaining); HM 799/838 (39 documented deferrals); ICT 97/98. Five new Physics deferrals (ph_09: rug q012-109344, rug q020-109900; ph_11: ruh q031-110341; ph_12: ruc q016-109755, rug q025-110801), each with a reason in REVIEW_FLAGS.md; deferred.txt now 53 entries. verify_final.py 860: 196/196 changed ids match the ledger, 0 non-explanation changes, all still verified. No build run; manifest and seed untouched (last full cycle: checkpoint 5). Next: ph_13.

## RU explanation upgrade — checkpoint 9 — 2026-11-22

- RU explanation upgrade — checkpoint 9 (2026-11-22): ph_07 applied (42 ledger rows, 860 total / 855 unique): Physics 476/845 (369 remaining); Chemistry 250/947; Biology 384/1,416; HM 799/838; ICT 97/98. RU verified explained 2,006/4,144; 2,056/4,249 total. No deferrals in ph_07. Full build/validation intentionally deferred to the end of all RU/CU/HSTU content work (last full cycle: checkpoint 5).

## RU explanation upgrade — checkpoint 8 — 2026-11-22

- RU explanation upgrade — checkpoint 8 (2026-11-22): ph_02-ph_06 + fix_03 (ICT gate image verified) applied: 168 ledger rows (818 total / 813 unique). 2,014/4,249 explanations; verified explained 1,964/4,144; Physics 434/845 (411 remaining incl. deferrals), Chemistry 250/947, Biology 384/1,416, HM 799/838, ICT 97/98. Six more Physics deferrals recorded. No build run; manifest and seed untouched. Next: ph_07.

## RU explanation upgrade — checkpoint 7 — 2026-11-22

- RU explanation upgrade — checkpoint 7 (2026-11-22): ph_01 applied (22 authored + 1 duplicate-propagated = 23 ledger rows; 650 rows / 646 unique IDs total) and mathematically reviewed (0 errors, 0 key disagreements). 1,847/4,249 explanations; verified explained 1,797/4,144; Physics 267/845 (578 remaining), Chemistry 250/947 (697), Biology 384/1,416 (1,032), HM 799/838 (39 deferred), ICT 97/98. Three Physics deferrals recorded (q004-108134, q006-108142, q015-108171). Full build/validation deferred to the final cycle; manifest and seed untouched. Next: ph_02.

## RU explanation upgrade — checkpoint 6 — 2026-11-22

- RU explanation upgrade — checkpoint 6 (2026-11-22): Higher Mathematics batches hm_16–hm_19 and ICT batch ict_03 close out the Higher Mathematics and ICT queues: 106 ledger entries (hm_16: 23, hm_17: 29, hm_18: 28, hm_19: 16 rewrites of OCR-garbled vq explanations, ict_03: 9 logic-circuit items written after viewing the circuit images + 1 C-programming rewrite), 627 ledger rows total. Every answer was recomputed independently (sympy/numeric); 6 more questions with keys or stems that do not check out were deferred, not explained (see REVIEW_FLAGS.md). Totals: 1,824 / 4,249 explanations; verified questions explained 1,774 / 4,144 (Higher Mathematics 799 / 838, the 39 left are deferred; ICT 97 / 98). Remaining RU work: Physics, Chemistry, Biology. Content build/check/typecheck/tests intentionally NOT rerun (deferred to the final cycle); bundledManifest.ts is unchanged since checkpoint 5 and is stale relative to the packs until that final build.

## RU explanation upgrade — checkpoint 5 — 2026-11-22

- RU explanation upgrade — checkpoint 5 (2026-11-22): 521 ledger rows / 517 unique question IDs (82 explanations in hm_15: 62 add, 20 replace); coverage 1,740/4,249 (41.0%), verified 1,690/4,144 (40.8%), 2,454 verified still unexplained; Higher Mathematics 724/838 verified explained (114 remaining). All 82 explanations independently re-derived with sympy, 0 key disagreements. Pack validation PASS (0 errors), content:check OK, typecheck clean, 318/318 tests pass. Unfinished; see docs/implementation/RU_EXPLANATION_QUALITY_UPGRADE.md. No push, no APK.

## RU explanation upgrade — checkpoint 4 — 2026-11-22

- RU explanation upgrade — checkpoint 4 (2026-11-22): 439 ledger rows / 435 unique question IDs (73 explanations authored in hm_12-hm_14 plus 2 precision refinements); coverage 1,678/4,249 (39.5%), verified 1,628/4,144 (39.3%), 2,516 verified still unexplained; Higher Mathematics 662/838 verified explained. Pack validation PASS (0 errors), content:check OK, typecheck clean, 318/318 tests pass. Unfinished; see docs/implementation/RU_EXPLANATION_QUALITY_UPGRADE.md. No push, no APK.

## RU explanation upgrade — checkpoint 3 — 2026-11-22

- RU explanation upgrade — checkpoint 3 (2026-11-22): 364 explanations authored in total; coverage 1,608/4,249 (37.8%), verified 1,558/4,144 (37.6%), 2,586 verified still unexplained. Unfinished; see docs/implementation/RU_EXPLANATION_QUALITY_UPGRADE.md. No push, no APK.

## RU explanation upgrade — checkpoint 2 — 2026-11-22

- RU explanation upgrade — checkpoint 2 (2026-11-22): 280 explanations authored in total; RU coverage 1,529/4,249 (36.0%), verified 1,479/4,144 (35.7%), 2,665 verified still unexplained. Work is unfinished; details and resume steps in docs/implementation/RU_EXPLANATION_QUALITY_UPGRADE.md. Tooling/ledger: bd-admission-app-data/ru-quality-upgrade/. No push, no APK.

# Latest handoff — v0.1.12 APK completed, installed and owner-checked — 2026-11-22

**Workspace:** `/home/kali/gpt-workspace/bd-admission-app`
**Branch:** `feat/import-hstu-verified-answers-2026-11-12`
**Release:** app / brand / package `0.1.12`, Android versionCode `12`, application ID `com.admissionbd.app`.
**EAS target:** `preview` / `INTERNAL` Android APK; existing Expo slug, EAS project ID and managed Android signing identity retained.
**Build ID:** `32339eb3-cef2-45fa-b268-2917fecd82be`
**Build status:** `FINISHED` — 2026-11-22 05:52:33 UTC / 11:52:33 Asia/Dhaka.
**APK:** https://expo.dev/artifacts/eas/TMGMPfAQMCOrlZ4hKHmZSx-iDDCLjN57_FwM5zGA66Y.apk
**Build page:** https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/32339eb3-cef2-45fa-b268-2917fecd82be

## Release and device verification

- EAS build `FINISHED`; the artifact is available at the APK link above. This is an internal preview, not a production AAB or Play Store release.
- Owner installed the APK on an Android device and checked the app. Owner specifically confirms that question reporting works correctly. Exact device model/Android version and a detailed exhaustive case matrix were not recorded.
- Source automated gates before build: full test suite 318/318, focused tests 54/54, TypeScript, lint, Expo install check, `git diff --check` and Expo Doctor 21/21 — all passed on Node 22.23.1.
- Source scope includes CU Bangla localization, Profile shortcut ordering, offline question issue reports, SQLite v13, Profile report management and privacy-bounded JSON export through native Android Sharesheet.
- **Open follow-up RUNTIME-001:** a short perceived delay occurs while the chosen share target (observed with WhatsApp) prepares the shared report. The flow still works; no elapsed time or phase-level instrumentation is available. Do not assume this is an app defect or change code before determining whether the time is spent serializing/writing the file, launching Android Sharesheet, or preparing inside WhatsApp. See [RUNTIME_ISSUES.md](RUNTIME_ISSUES.md).

## Repository state / next agent guidance

- This follow-up is documentation-only. Do not alter app logic, package versions, question data, assets, SQLite schema or EAS credentials as part of recording this device result.
- No push or merge has been performed.
- For RUNTIME-001, first reproduce and capture timestamps around export start, JSON serialization, cache-file write completion, `Sharing.shareAsync` invocation/return and WhatsApp's ready state. Compare a small and larger report set and at least one alternate target (for example Files). Only propose a source change once the slow phase is isolated.
- The exact repeatable EAS workflow, pinned toolchain and host-specific pseudo-TTY upload behavior are in [ANDROID_BUILD_GUIDE.md](ANDROID_BUILD_GUIDE.md).
---

# Historical implementation handoff — CU localization, Profile ordering & issue reporting — 2026-11-22

*Historical snapshot:* the following handoff predates EAS completion and owner device QA. The current release status is in the handoff above.

**Workspace:** /home/kali/gpt-workspace/bd-admission-app
**Branch:** feat/import-hstu-verified-answers-2026-11-12
**App metadata:** 0.1.11 / Android versionCode 11 (not bumped)
**SQLite:** schema v13
**Status:** Local implementation, final automated verification, documentation and commit 1a76488 are complete. No push and no EAS build.

## Delivered
- CU catalogue display name switches between “চট্টগ্রাম বিশ্ববিদ্যালয়” and “University of Chittagong”.
- Profile shortcut order is Bookmarks, Practice history, Marking rules, Settings, followed by Reported questions.
- Users can report an issue from Browse, Bookmarks, Flash, active Exam and Result. The alert-circle action is directly below Bookmark in a fixed 44px action column. Existing question and A/B/C/D option layout remains separate.
- The report composer captures multiple issue categories and up to 1,000 characters of optional detail; during timed Exam/Flash it explicitly states the timer continues.
- Local SQLite v13 stores one report per canonical question, origin surface and a question snapshot. Reports can be listed, opened, edited and deleted from Profile.
- JSON export uses bd-admission-question-issues schema v1 and hands a UTF-8 cache file to the Android Sharesheet. App/version/platform/language/DB schema, report timestamps/types/notes and question snapshots are included; personal identity and exam attempts/answers are excluded.
- The existing Standard Exam flag remains migration-v7 session_answers.flagged, per session/question, with its original palette/progress/result behavior.

## Final automated verification — Node 22.23.1
- TypeScript tsc --noEmit: PASS (exit 0).
- expo lint: PASS (exit 0).
- expo install --check: PASS — dependencies up to date.
- Targeted issue-report/localization/Profile/Exam/repository/UI suites: **54/54 PASS**.
- Full pnpm test: **318/318 PASS**.
- git diff --check: PASS.
- Expo Doctor: **21/21 PASS**, no issues detected.
- Expo SDK patch line: expo 57.0.33, expo-asset 57.0.21, expo-constants 57.0.24, expo-linking 57.0.14, expo-router 57.0.31, expo-splash-screen 57.0.11, expo-sqlite 57.0.5, expo-sharing 57.0.26, direct @expo/metro-runtime 57.0.18; @expo/cli resolves to 57.0.34.

## Release/device work still pending
1. Create a new Android preview build only when the owner asks; current v0.1.11 installed APK does not include this source change.
2. On a physical device verify layout at narrow and wider widths, the Report sheet while Exam/Flash timers run, valid JSON attachment hand-off and file readability in installed WhatsApp, Telegram, Files/Drive or other chosen targets.
3. A share-sheet opening is not evidence that a recipient received the report. Reports remain stored locally.

---

# Historical handoff — Standard Exam flag / question issue reporting separation audit — 2026-11-22

**Workspace:** `/home/kali/gpt-workspace/bd-admission-app`
**Branch:** `feat/import-hstu-verified-answers-2026-11-12`
**Audited app source:** unchanged from `a636fb8`; prior docs audit commit `3451639`.
**Historical status at that checkpoint:** Follow-up audit and documentation only; it predates the implementation handoff at the top of this file.

## Confirmed existing Exam behavior

- Migration v7 (`exam_answer_review_flag`) adds `session_answers.flagged INTEGER NOT NULL DEFAULT 0`.
- The flag is keyed by exam session and question, not globally. It is used in active Exam question markers/palette/progress/submission warning and retained for the completed Result review's Flagged filter.
- The write requires an active, unexpired session. The feature is independent of answer selection and scoring, and post-finalization updates are rejected.
- `tests/exam-review.test.ts` passes 7/7, including state persistence across reload and finalization.

## Required issue-report separation

- Do not repurpose `session_answers.flagged`, its repository methods, translations, gold flag marker, progress counters or result filter.
- The content issue report is a persistent, global question-level record in its own v13 table/repository; it represents an asserted content defect, not a learner's reminder to revisit an unanswered/uncertain exam question.
- Label it **Report question issue / প্রশ্নে সমস্যা জানান** and use a distinct `alert-circle-outline` / bug-style icon, never a flag glyph.
- The initial audit proposed a separate bottom section for reporting. The owner's final placement decision superseded that proposal: the implemented Report icon is directly below Bookmark in the QuestionCard vertical action stack. It remains separate from the Exam “Flag for review” / “Remove flag” control row. During an active exam the timer continues while the report composer is open.

The original CU/Profile/issue-report analysis, proposed schema and JSON export contract remain in `docs/audits/PROFILE_CU_LOCALIZATION_AND_QUESTION_ISSUE_REPORTING_AUDIT_2026-11-22.md`. The owner's final placement clarification supersedes the original bottom-section proposal: Report is placed directly below Bookmark, while the Exam Flag remains in its own controls below the options.

**Verification:** `tests/exam-review.test.ts` — 7/7; earlier localization + repository suite — 27/27, all under Node 22.23.1. No full suite, typecheck/lint, APK or device UX test was run. No push.

---

# Historical handoff — Profile actions, CU localization & question issue reporting audit — 2026-11-22

**Workspace:** `/home/kali/gpt-workspace/bd-admission-app`
**Branch / audited HEAD:** `feat/import-hstu-verified-answers-2026-11-12` / `a636fb8`
**Historical status at that checkpoint:** Read-only audit complete; the implementation described in the current handoff above was still pending.

## Findings

1. CU's institution key is normalized correctly to `cu`, but `src/features/catalog/universities.ts` does not contain a CU entry in `KNOWN_UNIVERSITIES`. Therefore Bengali mode falls back to the stored English name. Recommended label: `চট্টগ্রাম বিশ্ববিদ্যালয়`. The existing CU PNG registry is already in place.
2. Profile currently renders Bookmarks → Practice history → Settings → Marking rules. Swap the last two blocks only; keep their labels, icons, handlers and routes.
3. At that historical checkpoint, Shared QuestionCard supported bookmarking but no issue-report action existed. The report table, Profile list, JSON export and share flow have since been implemented.

## Recommended implementation sequence

- **Phase 1:** add CU bilingual display metadata and reorder the two Profile buttons. Keep the changes display-only and add localization/order regression coverage.
- **Phase 2 (historical plan, now implemented):** add append-only SQLite migration v13 and a local issue-report repository; add a distinct report action and bilingual issue composer; show a reported-question count/list under Profile with view, edit and delete. Preserve a question/source snapshot and deduplicate by canonical question ID.
- **Phase 3 (historical plan, now implemented; device verification remains pending):** export a versioned JSON bundle and use the SDK 57-compatible Expo Sharing package to open Android's system Sharesheet. The learner chooses WhatsApp, Telegram, email or another compatible target and confirms the recipient/send action. Do not silently send, mark delivery based only on share-sheet launch, or delete local reports. Keep personal profile/attempt data out of the export.

Detailed schema, proposed JSON format, privacy boundary, Android test requirements, sources and checklist: `docs/audits/PROFILE_CU_LOCALIZATION_AND_QUESTION_ISSUE_REPORTING_AUDIT_2026-11-22.md`.

**Verification:** reproducible CU display fallback confirmed; focused existing tests `tests/universities.test.ts` + `tests/repositories.test.ts` pass 27/27 under Node 22.23.1. Full suite, typecheck/lint, APK build and physical-device QA were not run for this audit. No push.

---

# Latest handoff — Android preview v0.1.11 with CU — built and owner-tested — 2026-11-19

- **Workspace:** `/home/kali/gpt-workspace/bd-admission-app`
- **Branch:** `feat/import-hstu-verified-answers-2026-11-12`
- **Release:** app / brand / package `0.1.11`, Android `versionCode 11`, package `com.admissionbd.app`.
- **EAS target:** `preview` / `INTERNAL` Android APK, existing Expo slug/project ID/signing identity retained.
- **Source content:** includes 26 CU A Unit packs / 2,558 questions / 11,397 options, official-site CU PNG, existing 46 RU Science packs and separate ASPECT Library content. Combined generated seed: 231 entries / 16,407 questions.
- **Build and device status:** The owner confirms EAS build `8aa4643c-e312-4a0b-af08-9b3f7779b68c` completed, installed the APK on Android, and checked the app successfully. [Open the EAS build page / APK](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/8aa4643c-e312-4a0b-af08-9b3f7779b68c). This is an owner-reported manual smoke check; handset model/OS and exhaustive screen/accessibility coverage were not supplied. No push.

Pre-build source gates: 301/301 tests, typecheck, lint, content check 231 / 16,407, pack validation 230 / 14,579 (0 errors), question assets 65 / 66, resolved Expo config. See `docs/ANDROID_RELEASE.md`, `docs/QA_CHECKLIST.md` and the task at the top of `docs/TASK_STATE.md`.

---

# Latest handoff — CU A Unit Science imported and bundled — 2026-11-19

- **App workspace:** `/home/kali/gpt-workspace/bd-admission-app`
- **Branch:** `feat/import-hstu-verified-answers-2026-11-12`
- **CU package:** `/home/kali/gpt-workspace/bd-admission-app-data/CU/CU_Science_AI_Import_Ready_2026-11-19/`
- **Package ZIP SHA-256:** `0a2b398bbdaf2554ec3cc8ecd8dd1098e282534de686ed24c29d5cdecec521ba`
- **Status:** Imported to Varsity source, generated seed rebuilt, and all automated gates pass. Locally committed; no push.

## Imported content

- 26 CU A Unit packs / 26 papers / 2,558 questions / 11,397 options / 68 source documents, institution `cu` / code `CU`, copied flat into `data/question-packs/`. No name/ID collisions; no existing file overwritten; nothing copied to Library/ASPECT.
- Answer states remain 2,185 verified / 373 unverified; all 2,558 content records remain verified by the previously owner-confirmed Muse AI content review. The app's existing predicates return 2,185 normal practice-eligible questions and 307 structurally safe answer-review candidates. All 26 papers have at least one verified-eligible item, so no CU paper triggers the provisional-only fallback. Unverified answers remain Browse-only for this CU dataset.
- CU 2025–26 rule preserves only the sourced 100-mark / 60-minute facts and is incomplete for the official subject-selection/scoring pattern; its Standard Exam plan remains unavailable. Other 25 rules are unconfigured.
- Added the original University of Chittagong website PNG as `assets/universities/cu.png` (429×581 RGBA, SHA-256 `9cc7ef6e5577c21aa8d6a1f6dea1298a35c032b63abf7388c4dc38c5361d8829`) and registered it in `src/features/catalog/universityLogos.ts`. Metro export confirms the logo is bundled.

## Current bundle and verification

- Varsity source: **230 packs / 14,579 questions / 59,481 options / 7 institutions / 240 papers / 385 sources**.
- Generated content: **231 manifest entries / 16,407 question rows / 66,793 options**, including the separate ASPECT Library publication (1,828 questions / 26 units). Seed schema v12; generated SQLite seed 28.05 MiB (gitignored/local).
- `pnpm test`: **301/301 PASS**; `pnpm typecheck`: PASS; `pnpm lint`: PASS.
- `pnpm packs:validate`: 230 / 14,579, 0 errors / 5,536 warnings; `pnpm question-assets:check`: 65 assets / 66 refs / 65 unique; `pnpm content:check`: 231 / 16,407, up to date.
- SQLite: `quick_check=ok`, foreign-key violations 0; CU rows 2,558 with 2,185 answer-verified / 373 unverified / 0 content-unverified, 26 papers and 26 rule records.
- Android no-bytecode Metro export: **2,044 modules / 147 assets / ~4 MB JS**, including `assets/universities/cu.png` and the 29 MB seed asset. This is not a native APK.

## Scope / handoff

Only CU pack files, the original PNG plus one existing logo-registry entry, generated manifest, three affected integration/seed test files (stale expected counts plus CU regression checks), and focused documentation changed. No app logic, importer, scoring/practice implementation, schema, release version, or Library content was changed.

No APK/EAS build or physical-device QA was performed. The already installed v0.1.10 APK predates this CU addition; a new Android preview build is required to test/distribute the content on a phone. **Commit:** `feat(content): import CU A Unit question bank`. Final worktree is clean. No push.

---

# Latest implementation handoff — RU Science import and Android v0.1.10 preview — 2026-11-18

**Workspace:** `/home/kali/gpt-workspace/bd-admission-app`
**Branch:** `feat/import-hstu-verified-answers-2026-11-12`
**Status:** RU Science content is integrated and committed locally. Android preview candidate is now `0.1.10` / versionCode `10`; EAS `preview` / `INTERNAL` APK delivery is the current task. Nothing pushed.

## Integrated content

- Destination: Varsity / Rajshahi University (`ru`, code `RU`). Added 46 packs and 46 papers containing 4,249 questions, 16,996 options and 90 source documents; 45 referenced PNG assets copied into `data/question-packs/assets/lokkho/`.
- Source labels: 44 C Unit — Science papers, one D1 Unit and one F Unit. The separate D1 Group-1 pack with 197 non-science questions remains excluded. The question-pack schema does not have a separate admission-group column; unit metadata is preserved on each paper.
- Verification: 4,144 questions are verified in both dimensions; 105 remain unverified in both. All original/unresolved keys and statuses are retained. The default RU eligible pool has 4,144; the explicit review predicate admits 86 unresolved candidates. All 105 remain browseable.
- All RU package `examRules` remain empty. No Standard Exam pattern or scoring rule was invented; Custom Practice is available. The existing RU 2024–25 Marking Profile remains independent of paper-rule configuration.

## Bundle and compatibility

- Active university question-pack files: 204 / 12,021 questions. Combined seed: 205 entries / 13,849 question rows / 55,396 options; one ASPECT Library publication and its 1,828 questions/26 units remain separate.
- Seed schema v12, 26,165,248 bytes, seed ID `b8c40409b656a9432ed0`; 65 local assets / 66 references / 65 unique references.
- `ru-sci-*` IDs avoid v11 legacy retirement patterns. Fresh install and v10→v12 upgrade tests confirm all 46 new RU papers active and all old `ru-c-*`/`ru-vq-*` records remain retired/history-preserving.
- No schema migration, runtime importer logic, scoring, exam UI, app identity, Library pack or EAS configuration change. The ignored SQLite seed is a local build artifact; tracked `src/content/bundledManifest.ts` is regenerated.

## Verification

- Package SHA-256 manifest verified before import; no source/destination ID or asset path conflicts.
- Question pack validator: 204 / 12,021; zero errors / 5,199 warnings. Question asset check: 65 assets, 66 refs (65 unique), no missing references.
- `pnpm content:build` and `pnpm content:check`: 205 / 13,849, seed 24.95 MiB.
- Targeted JU/HSTU/RU import and retirement group: 9/9. Full app suite: 301/301.
- TypeScript, lint, Android no-bytecode Metro export (2,043 modules / 146 assets / ~4 MB JS), SQLite `quick_check`, zero foreign-key issues, actual generated seed fresh install, and v10 existing-database upgrade+seed sync all pass on Node 22.23.1.

## Remaining owner release QA

No APK/EAS build or physical Android QA was run. The existing v0.1.9 APK does not include RU Science. A new preview build and owner device checks are required before the user can browse/use this new bundled content on their installed app. No push or deployment was performed.

---

# Release handoff — Android preview v0.1.9 built and owner-tested — 2026-11-18

**Workspace:** `/home/kali/gpt-workspace/bd-admission-app` · **Branch:** `feat/import-hstu-verified-answers-2026-11-12` · local commits only, nothing pushed.

## Release-prep follow-up — 2026-11-18

- **Release metadata:** Expo app version `0.1.9`, Android `versionCode 9`, package `com.admissionbd.app`; resolved Expo config confirms the existing EAS project link.
- **Full verification:** `pnpm test` 301/301; typecheck; lint; content check (159 / 9,600); question-assets check (20/20); owner-attestation check; pack validation (0 errors / 5,085 warnings); Expo config assertion; `git diff --check` all pass on Node 22.23.1.
- **Test expectation reconciliation:** the full-suite reruns exposed eight stale expected values across three test files. They included two JU questions whose correct option duplicates another option's text; the existing runtime eligibility guard correctly excludes both. Current verified eligible counts are 2,510 university-wide, JU 1,396, HSTU 939. The ASPECT upgrade expectation now correctly checks 2 remaining held/unverified records rather than 1,828. Only test expectations changed; app/runtime query logic did not.
- **PDF page 56 Q12:** original source page reviewed. Option C prints `+2/7 k̂`, while the printed working derives `−2/7 k̂`; keep the key withheld. The two held questions remain unverified/unscored.
- **EAS preview build:** `5cdcf931-9b67-46f2-9038-47bb7e144c40` is **FINISHED**. [EAS build page / APK download](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/5cdcf931-9b67-46f2-9038-47bb7e144c40).
- **Owner device check:** owner manually installed and ran v0.1.9 on Android and reports normal operation/no currently observed issue. Further issues, if any, will be noted by the owner. Exact device/OS and exhaustive screen/accessibility coverage are not documented.
- Follow-up changes in release preparation: test expectations, `brand.config.json`, `app.config.js` and documentation only. No app/runtime code, content pack, seed, asset, dependency or EAS credential changed. EAS build was submitted after the owner's instruction. No Git push or merge has been performed.

---


- **Landing/logo:** ADR-040 presentation-layer attribution (`src/features/library/presentation.ts`): the ASPECT-collection book is shown under the ASPECT publisher card, the empty duplicate Unknown card is dropped, stored `pub-unidentified` provenance is unchanged. ASPECT logo bundled as `assets/publishers/aspect.png` (256×256 PNG, byte-identical to the owner's file; kept raster because tracing would lose the fine lettering) and registered in `publisherLogos.ts`. RU logo reuses `assets/universities/ru.svg` via `UniversityLogo`.
- **Session drawers:** `src/components/library/SessionDrawer.tsx` + `src/features/library/sessions.ts` render 9 expandable session cards holding the 17 source-set cards (Set n — name, unit chip, question count). Every session and set has Flash, Timed practice (existing `/exam/setup` Custom Practice, unscored, not an official RU exam) and Browse, scoped by `bookId`/`unitId` (descendants included once).
- **Verification:** owner attestation of 2026-11-18 applied by `scripts/ruv-aspect-attest.mjs`; content version 2, book `verified`/`licensed`; 1,826 questions verified (1,804 scorable incl. 6 multiple-answer, 22 no-correct-option browse-only), 2 conflicting-key questions held unverified/unscored. `ELIGIBLE_SQL` now also excludes any question whose correct option duplicates another option. See `docs/ASPECT_OWNER_VERIFICATION.md`.
- **Performance:** book/unit-scoped queries are driven from the book's membership rows; Flash uses one single-fallback pool query (`countFlashPool`); landing/book counts come from one conditional aggregate; Browse loads its first page without waiting for subject counts and counts subjects in one grouped pass. Host-side medians (3 runs, node:sqlite on a temp seed copy, not a phone): Flash setup whole book 4,580 → 19.6 ms, Browse entry 4,609 → 7.0 ms, Custom pool 2,223 → 23.3 ms, landing 32.8 → 23.1 ms. No new index: measured times did not justify a schema migration. Raw results in `.local/bench-*.json` (git-excluded); `scripts/bench-library.mjs` reproduces them.
- Verification: `pnpm typecheck`, `pnpm lint`, `pnpm content:check` (159 packs / 9,600 questions), `question-assets:check` (20/20), `node scripts/ruv-aspect-attest.mjs --check`, `git diff --check`, focused library/seed/startup/exam/UI-logic tests (60/60 in the library+seed group incl. fresh install, v1→v2 upgrade, repeat sync, newer-edition protection; 149/150 earlier in the wider group, the one failure was a wrong assertion that was fixed and re-run) and the Android Metro no-bytecode export (passed, one ~4 MB Android bundle). No physical-device, TalkBack, light/dark visual or Bangla/English on-screen QA was performed; no APK was built.

## Remaining work
- Owner may continue using v0.1.9 and record any newly discovered issue; the current manual Android smoke check found no issue.
- Owner to push and merge the verified branch, then create GitHub pre-release `v0.1.9` from the merged default-branch commit and attach the APK from the EAS build page. Procedure and release-note guidance are in `docs/ANDROID_RELEASE.md`.
- The two held questions (page 56 no. 12; page 87 no. 65) remain unverified/unscored; page 56 was checked against the original PDF and is contradictory.
- Older sections below that call the ASPECT book unverified/permission-pending are superseded.

---

# Latest implementation handoff — ASPECT Library UX and runtime follow-up — 2026-11-17

**Workspace:** `/home/kali/gpt-workspace/bd-admission-app`
**Branch at audit:** `feat/import-hstu-verified-answers-2026-11-12`
**Audited HEAD:** `c2727b0ce2c7aebe92c911601d0d4fca2b0a9fb7`
**Audit:** `docs/audits/ASPECT_LIBRARY_UX_RUNTIME_AUDIT_2026-11-17.md`

The owner reports the app's general behavior is working and has personally checked the current visual state. The requested changes are limited to the ASPECT Library/publisher presentation, session grouping and actions, imported question verification state, and Library loading performance. This checkpoint performed an audit only; no app code, source pack, SQLite seed, artwork, configuration or APK was changed.

## Findings to implement

- The 1,828-question book is intentionally assigned to `pub-unidentified` and tagged with `collection: ASPECT` under ADR-038. Present this specific collection as the visible ASPECT card and suppress the empty `pub-aspect` placeholder; preserve generic Unknown publisher data unless the owner explicitly identifies ASPECT as the actual publisher/imprint.
- Add the owner-supplied 256×256, 77 KB ASPECT logo as a raster PNG in the publisher registry. Reuse `assets/universities/ru.svg` through the existing `UniversityLogo` component in the RU Library context; the Varsity catalogue already uses it.
- Render nine session accordion/drawer cards containing the existing seventeen source-set child rows. Preserve current unit IDs, question memberships and descendant counts. Align the card composition with the existing university cards.
- Add a session-scoped timed Custom Practice action using the existing `bookId`/`unitId` path. Do not advertise it as an official RU Standard Exam: current source-set pools do not correspond to exact official papers/rules.
- Record the owner's new permission and question-review attestation in provenance and verification metadata. Reconcile the 22 source no-correct answers, 6 multi-answer records, 3 conflicting keys and 11 duplicate-option cases before final scoring eligibility. Existing app-wide multi-select is already implemented.
- Remove the duplicated provisional pool count in Flash setup and optimize book-scoped eligibility/subject counts so the Library does not scan the whole question catalogue unnecessarily.

## Guardrails and verification

Preserve source keys/option ordering, unit/question identities, bookmarks, attempts, sessions and results. Bump the LibraryPack content version for synced metadata/status changes and test fresh install, existing DB upgrade, repeat sync and protection of a newer installed edition. Run focused checks and physical-device Library QA. Do not redesign unrelated screens, introduce generic 100/60 exam defaults for this book, or push the branch.

---

## Handoff — RU-V ASPECT Library bundled integration — 2026-11-17

**Status:** RU-V is bundled as a separate ASPECT Library publication. Implementation and focused automated verification are complete. Release metadata is v0.1.7 / Android versionCode 8. EAS internal APK build `f1584fb8-0be9-4398-a314-d0fc21507603` is **FINISHED** ([build page / logs](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/f1584fb8-0be9-4398-a314-d0fc21507603)). [Download v0.1.7 APK](https://expo.dev/artifacts/eas/2wSz5i5tBMwbqy5BPwu3CAUXn6cJrXmx6fvZZwp6DYU.apk) (121,037,466 bytes (~115.4 MiB); expires 2026-12-01 17:21 Asia/Dhaka). The download endpoint returned HTTP 200. Physical-device install/visual QA remains pending.

- Repository: `/home/kali/gpt-workspace/bd-admission-app`
- Branch: `feat/import-hstu-verified-answers-2026-11-12`
- Source PDF: `/home/kali/gpt-workspace/bd-admission-app-data/ru/RU Question Bank.pdf`
- Immutable RU-V archive: `/home/kali/gpt-workspace/bd-admission-app-data/ru/verified-pack-archive/`
- Reproducible staging: `/home/kali/gpt-workspace/bd-admission-app-data/ru/ruv-aspect-staging/`
- App Library pack: `data/library-packs/ruv-aspect-library-pack.json`

### Integrated content

One ASPECT Library book; 17 printed source sets represented by 26 units; 1,828 questions; 7,312 options; 1,828 source explanations; 20 offline figure assets. The 158 university packs / 7,772 university questions remain separate. The generated seed contains 159 bundled entries and 9,600 question rows overall.

Every RU-V question answer/content status is `unverified`. The 1,797 single-choice records with printed source markers are provisional; 31 explicit answer-review records remain browse-only (22 source `×`, 6 multi-answer, 3 source contradictions with keys withheld). Eleven duplicate-option records are additionally withheld from provisional scoring, leaving 1,786 provisional practice candidates. All 1,828 questions remain available to browse. The 154 raw extraction records not included in this pack remain recorded in the exclusion ledger (38 non-MCQ; 116 MCQs without reliably extracted options).

Rights metadata: collection `ASPECT`; publisher/rights holder unidentified; licence not verified; `permission_pending` is stored as informational/non-blocking metadata. No unsupported publisher or licence attribution was invented.

### Seed delivery and regression protection

`build-content.mjs` validates bundled LibraryPacks and incorporates them into the offline SQLite seed. Startup sync creates the Library publisher/book/unit tree and membership in the local DB. The seed-sync version guard runs before any question/source/option writes; a newer installed edition is preserved and the older bundled signature is checkpointed so it is not retried on each launch.

### Verification

- Consolidated focused Library seed, startup, RU-V dry-run, retirement/migration and Library catalogue tests: 35/35 pass, including real-seed fresh install and schema-v10 upgrade with the new Library book.
- TypeScript, lint, content check (159 entries / 9,600 rows), asset check (20/20), Android Metro no-bytecode export, staging SHA-256 (76/76), RU-V archive (36/36), Lokkho archive (90/90) and `git diff --check`: pass.
- The complete application test suite was not run. No native APK or physical-device visual QA was performed; v0.1.6 predates the new seed.

Detailed source, answer-disposition, exclusion and verification notes: `docs/RUV_ASPECT_IMPORT.md`.

---

# Historical handoff — Phase C + Phase D archive implementation — 2026-11-17

Workspace: /home/kali/gpt-workspace/bd-admission-app
Branch: feat/import-hstu-verified-answers-2026-11-12
Phase C commit: fe86f53
Phase D: implementation, automated verification and documentation committed locally. No push.

## Completed implementation

- Both RU datasets have separate external archives. Lokkho: 44 packs / 4,009 questions / 45 images / 46 refs / 90 SHA-256 entries. RU-V: 15 packs / 1,828 questions / 17 printed sets / 20 figure crops / 36 SHA-256 entries. Both verifiers pass.
- All 59 original RU pack JSON files and 45 Lokkho images were byte-for-byte reconciled against the archives before app removal.
- Active app source contains 158 non-RU packs / 7,772 questions / 31,088 options. RU packs and RU-only question images are absent; assets/universities/ru.svg is retained.
- Schema v11 retires pre-existing RU/RU-V papers and batches without deleting question/source rows, bookmarks, saved answers, active/completed sessions or results. Active catalogue and practice queries exclude retired content.
- Verification on Node 22.23.1: 282/282 tests, typecheck, lint, content build/check, asset index/check, pack validation (0 errors), archive verification/SHA-256 and Android no-bytecode Metro export passed.

## Remaining owner verification

No physical Android/emulator test, TalkBack review, dark-theme/narrow-width MathBlock visual QA, or new APK installation was performed. The v0.1.6 APK predates Phase C/D. A new preview APK and upgrade install are required before on-device migration and visual QA can be considered complete.

## Scope boundaries

Historical scope decision at the Phase C/D archive checkpoint: the owner had deferred the RU-V Library import. That deferral is superseded by the current completed bundled integration in the handoff at the top of this file. Lokkho remains unverified and outside ASPECT. JU/HSTU/DU and other university content remain separate. The original RU PDF, extraction workspace, both external archives and assets/universities/ru.svg are preserved.

Evidence: docs/CURRENT_STATE.md; docs/TASK_STATE.md; docs/QA_CHECKLIST.md; docs/audits/RU_PACK_EXTERNAL_ARCHIVE_AND_APP_REMOVAL_HANDOFF_2026-11-17.md; ADR-035 through ADR-037 in docs/DECISIONS.md.

---

# Historical handoff — Publications & Books Library foundation audit — 2026-11-17

> Historical checkpoint only, before the RU-V ASPECT LibraryPack was bundled. The current integration and seed-sync status is in the active handoff at the top of this document.

Phase 8 is implemented as a foundation (screens, v8 schema, LibraryPack schema/validator/importer, book/unit scopes and synthetic tests), but the end-to-end Library is not publication-ready. pub-aspect currently has metadata only; there are no real books or LibraryPacks. installLibraryPack() is not connected to an app UI/runtime content source. Phase 9 has local contracts only; Phase 10 backend/CMS is deferred.

Focused verification: 25/25 Library/content-manager/brand tests, typecheck and lint passed. No real ASPECT pack install, Metro/Android export or device visual QA was run.

App-wide platform work (shared runtime; applies to all university/paper packs, active bundled content, LibraryPacks and future imports):
- Implement type-aware single/multiple choice controls, multi-answer interaction, Flash confirmation, selection persistence/resume, source-backed scoring and result review.
- Generalize stem/option/explanation visual rendering and offline image/diagram asset indexing/validation for every supported content source.
- Add source-driven MathText/matrix/diagram rendering where required and preserve all existing single-choice behavior.
- Test the shared engine against both university-pack and LibraryPack content, including offline bundle and Android visual QA.

RU-V ASPECT content-delivery work (separate from the global platform capabilities):
- Generate one deterministic RU-V LibraryPack with 17 test units.
- Wire an actual bundled/offline pack install path.
- Audit and attach RU-V's own source-specific diagrams/assets and correct its source-specific math content.
- Finish fresh-install/upgrade and book/unit QA before the RU-V catalogue cutover.

RU Lokkho is external archive-only and must not be added as an ASPECT book. Full report: docs/audits/LIBRARY_IMPLEMENTATION_STATUS_AUDIT_2026-11-17.md.

---
# Historical handoff — initial RU source audit and ASPECT proposal — superseded by ADR-035

**Workspace:** /home/kali/gpt-workspace/bd-admission-app
**Branch / HEAD:** feat/import-hstu-verified-answers-2026-11-12 / a5c46ed
**Historical status:** interim source-audit checkpoint before the current Phase B/C and ADR-035 decisions. Use the active handoff at the top of this file instead.

Historical proposal: RU-V's 17 source sets were identified as the only future ASPECT payload. Current ADR-035 defers the Library import to the owner and instead requires both RU pack families to be separately archived and removed from active app content. The existing Lokkho archive now verifies; its app copies remain until cleanup. See the active handoff and audit report at the top of this file.

Phase 8 LibraryPack is a useful foundation for one RU-V book with 17 test units. The shared multi-select engine, scoring/persistence/review, visual-question renderer and validated offline asset pipeline are app-wide requirements under ADR-033; they must support every university pack and LibraryPack, not only RU-V. RU-V-specific work is deterministic question-pack → LibraryPack conversion, its 17 test units and source-specific asset audit, plus a safe RU-V-only existing-database cutover. RU Lokkho is an independent external archive, not a LibraryPack. Read:
- docs/audits/RU_VERIFIED_QUESTION_BANK_SOURCE_AUDIT_2026-11-17.md
- docs/audits/RU_ASPECT_LIBRARY_INTEGRATION_PLAN_2026-11-17.md

No question/code/DB/asset changes, no build, no commit, no push in this documentation checkpoint. Full audit is not complete.

---

# Latest implementation handoff — RU/HSTU catalogue correction — 2026-11-16

**Workspace:** /home/kali/gpt-workspace/bd-admission-app
**Branch:** feat/import-hstu-verified-answers-2026-11-12
**Previous HEAD:** 59acc2b (docs: audit RU unit labels and HSTU paper grouping)
**Release baseline:** BD Admission 0.1.6 / Android versionCode 7; app identity unchanged.

## Implemented scope

- RU: only the two 2024–25 RU-V Science packs were changed from catalogue A to C Unit. Source title/printed label remains A in provenance; no other historical RU pack was relabelled.
- HSTU: the 34 verified questions from five import segments now reference the existing canonical 2024–25 A Shift 1–3 and B Shift 1–2 paper IDs. Catalogue total: 17 papers / 950 questions / 939 ready. HSTU-U's 105 pending questions remain separate.
- Preserved canonical HSTU totalMarks=100 partial verified rules; removed duplicate unconfigured alias rules only.
- Added replaceExistingPaperIds for targeted replacement and SQLite migration v9 for already-installed databases. Migration updates legacy paper appearances and active session filters without changing question rows, bookmarks, answers, result JSON or marking-profile snapshots.
- Tests include all five pairs, user-history migration, pack importer scoping and generated-seed replacement metadata.
- Node 22.23.1: focused tests 15/15 pass; full suite passed; typecheck, lint and content build/check passed. The SQLite seed passed quick_check and foreign_key_check.
- No UI, dependencies, app version or unrelated university packs were changed. No APK was built or installed.

## Source cross-check for owner

Please check the five merged HSTU shifts against the original paper/source PDFs, especially the final question numbers and page/source references in each segment. Question IDs, answer keys and source records remain intact so discrepancies can be traced to the correct source batch.

## Commit / device status

- New Android preview is not built or installed; existing installed devices will receive migration v9 only through a new app build.
- Commit will be created after final diff review. No Git push.

Detailed report: docs/audits/RU_UNIT_NAMING_AND_HSTU_PAPER_GROUPING_AUDIT_2026-11-16.md.

---

# Previous release handoff — Android preview v0.1.6 — 2026-11-13

**Workspace:** `/home/kali/gpt-workspace/bd-admission-app`
**Branch:** `feat/import-hstu-verified-answers-2026-11-12`
**Release:** BD Admission `0.1.6`, Android `versionCode 7`, package `com.admissionbd.app`.
**Implementation commit:** `0c9e90f` (`feat(ui): finalize home hero runtime fixes`).
**Documentation finalization:** documentation-only; local commit only, not pushed.

## EAS artifact

- Build: `dcf1b743-ea08-4d27-b01f-82fe26374ffa` — **FINISHED** (2026-11-13 11:50:33 UTC / 17:50:33 Asia/Dhaka).
- Build/install page: https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/dcf1b743-ea08-4d27-b01f-82fe26374ffa
- APK: https://expo.dev/artifacts/eas/YQKciJKyuDUM1AJVS8fRe3xqjnNz-k0xvT0MjSe7bD8.apk
- Profile: `preview` / `INTERNAL` APK. EAS project ID and existing signing identity are unchanged.

## Owner device verification

The owner confirms the APK was installed and launched successfully. The previously reported Home Hero CTA visibility, dark-theme Profile metric text and related runtime issues are resolved. The owner reports no currently outstanding app issue. This is an owner-reported verification; exact handset/Android version and exhaustive per-screen coverage were not recorded.

## Repository/documentation integrity

- Immediately before this final documentation pass, the working tree was clean.
- The two most recent pre-existing commits, `2f1176b` (`docs: audit ASPECT master QB import readiness`) and `6b7eeac` (`docs: authorize ASPECT master QB offline import`), were inspected with `git diff-tree`. Both changed only `docs/` paths; neither changed app source, assets, config, dependencies or tests.
- The finalization in this task is documentation-only. No app code, release metadata, assets or question data are changed.
- No push is performed. The owner can push the branch when ready.

---

# Handoff addendum — 2026-11-13 (ASPECT Science Master QB approved intake)

**Workspace:** `/home/kali/gpt-workspace/bd-admission-app`
**Source directory:** `/home/kali/gpt-workspace/bd-admission-app-data/master-qb/`
**PDF:** `@AdmissionStuffs_Aspect Varsity Solution Master QB - Science.pdf`
**Pages / size:** 1,027 / 464,316,608 bytes
**SHA-256:** `b88b45ed5863385d98a3a43f8232562d51628208d06c0c7a6898bb7f203c83fa`

## Authorization and instruction

The owner confirms the purchased book has full permission for digitisation, transcription, transformation into structured question data, app storage, offline bundling and distribution in BD Admission App. Treat the source as approved for this project. Do not pause for a copyright/permission check or ask the owner to reconfirm.

Watermark is part of the source scan and is not a workflow blocker. Do not spend time removing it. Extract from rendered page images and verify the OCR/transcription visually against those pages.

## App integration

ASPECT publisher is already seeded as `pub-aspect`. Use the existing Phase 8 LibraryPack, validator and transactional importer. The target deliverable is a useful book section containing the Science subject/topic hierarchy, all MCQs/options, answer markers, worked solutions, formulae, diagrams and printed university/year/unit/set references.

Implement any missing math rendering, local asset indexing, structured reference data or library UI support required by the actual source. These are implementation tasks; do not stop at reporting them as limitations.

Set the library pack's `licenseStatus: "licensed"` and record the owner-confirmed permission in `licenseNote`.

## Execution status

- Intake/source/app architecture audit: complete.
- Full page inventory and question extraction: not started.
- Pack generation and import: not started.
- App enhancements and Android QA: not started.

Work in resumable subject/topic batches, maintain a page/question reconciliation ledger, preserve the original source, and document actual counts. Never infer absent answer keys or source facts. Once extraction is complete: validate pack(s), run fresh SQLite import and idempotency tests, content build/check, full automated tests, and Android visual review.

Detailed plan: `docs/audits/ASPECT_MASTER_QB_IMPORT_AUDIT_2026-11-13.md`.

---

# Historical implementation handoff — 2026-11-13 (v0.1.6 preview preparation; superseded by the verified release handoff above)

**Workspace:** `/home/kali/gpt-workspace/bd-admission-app`
**Branch:** `feat/import-hstu-verified-answers-2026-11-12`
**Previous HEAD before this follow-up:** `2dfd402` (`docs: audit home hero runtime issues`).
**Implementation commit:** `0c9e90f` (`feat(ui): finalize home hero runtime fixes`), local only; not pushed.
**Release candidate:** app/package/brand `0.1.6`, Android `versionCode 7`; package `com.admissionbd.app`; EAS project `16ba69b8-96d7-4856-a197-77acddebe1ec`. The `preview` profile remains INTERNAL APK and the existing EAS-managed signing identity is retained.

## Implemented

- HomeHero uses a decorative 782×382 landscape cover crop from the owner-supplied UI/UX reference, with a navy text scrim. Actual app text and interactive actions render natively below the photo; buttons stay responsive and preserve existing routes/resume behavior.
- Removed callback-valued `Pressable.style` usage that caused NativeWind to drop CTA surfaces.
- Profile Stat values have an explicit semantic foreground in dark mode; no broad `Txt` default change.
- The provisional-only exam setup path reuses one read-only question-pool count instead of issuing the same query twice. No exam selection, eligibility, scoring or session semantics changed.
- Full automated suite: 240/240. TypeScript, lint, content check (217 packs / 13,609 questions), Expo public config, Android no-bytecode Metro export and `git diff --check` passed on Node 22.23.1.

## Release notes / limitations

- The previous v0.1.5 / code 6 EAS preview `35d0f228-a328-4e1c-898d-a853445b00ee` is FINISHED but predates the Home Hero runtime follow-up. APK: https://expo.dev/artifacts/eas/J56SlEhV00jiqA1bmUe6BhQfFLExyGH5UASE5wkprnw.apk.
- EAS preview build `dcf1b743-ea08-4d27-b01f-82fe26374ffa` subsequently completed FINISHED; APK: https://expo.dev/artifacts/eas/YQKciJKyuDUM1AJVS8fRe3xqjnNz-k0xvT0MjSe7bD8.apk. See the latest verified handoff at the top of this file.
- The new preview uses version `0.1.6` / Android code `7`; v0.1.5/code 6 must not be reused. EAS account/project and signing identity remain unchanged.
- Current cover is a temporary crop from the owner-provided reference, not a bespoke 1024×500 generated original. English decorative book-spine wording remains; verify quality and rights before a public store distribution.
- Owner subsequently installed and ran v0.1.6 and reported the previously raised issues fixed with no current outstanding issue; exact handset/OS and exhaustive per-screen coverage were not recorded.
- No Git push, production AAB or Play Store submission is included.

## Commands

Use Node 22.23.1 (`.nvmrc`). Preview APK command: `EAS_NO_VCS=1 EAS_SKIP_AUTO_FINGERPRINT=1 pnpm dlx eas-cli@latest build --platform android --profile preview --non-interactive --no-wait`.

---

## Current handoff — 2026-11-11 (v0.1.4 release baseline; startup UI targeted fix)

**Workspace:** /home/kali/gpt-workspace/bd-admission-app
**Branch:** fix/profile-persistence-math-render-exam-rules-2026-11-05
**Previous seed implementation commit:** 2370513 (local; no push).
**v0.1.4 seed-path fix commit:** 8855821 (local historical commit; no push). The current startup UI changes are committed separately after their verification.
**Current app candidate:** v0.1.4 / Android versionCode 5. EAS preview build 040c75b2-0bbd-47b5-b859-cdb7f179f968 is FINISHED. EAS v0.1.4 preview build 040c75b2-0bbd-47b5-b859-cdb7f179f968 completed successfully (FINISHED) on 2026-11-05 at 14:59:43 UTC / 20:59:43 Asia/Dhaka. Build metrics: queue 23m07.529s, worker build 18m48.733s (Gradle phase 17m19.883s), total 42m00.902s. App version 0.1.4, Android versionCode 5, application ID com.admissionbd.app. APK: https://expo.dev/artifacts/eas/ePmli5F3NH4vc9q1RupboKmJbt2FxkI8YdjbMW54-Jo.apk (~112 MiB; 117,408,124 bytes). APK SHA-256: 980cdfdd216ac588148b8d78a079df6660143a35f793d543b24fc25d8bfab670. The embedded assets/content_seed.db is 23,724,032 bytes; its SHA-256 1f26f2eb1ad59b2d3dee7272908bc1e91476452dc1c1035dfb06a60785fbf32e exactly matches the generated source seed. ZIP integrity passed, SQLite quick_check is ok, user_version=5, and foreign_key_check reports zero violations. Seed catalogue counts: 217 exam papers/packs, 13,609 questions, 54,436 options, 217 question batches. User-owned bookmarks, profiles and practice-session tables are empty in the bundled seed as expected.

The owner tested v0.1.3 / code 4 on a physical Android phone. It opens the setup UI but fails while importing the question library. Earlier verification checked the APK's embedded SQLite payload but did not exercise Expo's runtime copy/attach path on a phone; that was an overstatement of readiness. Source audit found that the raw absolute path returned by expo-sqlite.defaultDatabaseDirectory was passed into Expo File's File constructor, which expects a file:/// URI. The fix now constructs the destination with an explicit file URI, converts it back to a raw path for SQLite ATTACH, and uses expo-file-system/legacy copyAsync for Android resource-aware copying. The error screen now displays the underlying native error.

Automated verification for the v0.1.4 seed fix: 139/139 tests, TypeScript, ESLint, content:check, whole-catalog validation, resolved Expo config, Android prebuild and Android Metro export passed. Expo Doctor passed 20/21 checks; the only failure was a non-blocking SDK patch-alignment advisory across five packages. The owner installed and verified v0.1.4 on a physical phone; the v0.1.3 first-import failure is closed for this candidate. The square-flash follow-up now has a targeted UI-readiness fix in the latest source; see the implementation entry below. The separate Expo SDK patch-alignment advisory remains open.

See docs/STARTUP_PERFORMANCE.md, docs/CURRENT_STATE.md, docs/QA_CHECKLIST.md, docs/ANDROID_RELEASE.md and docs/TASK_STATE.md. Do not push.

## Startup UI targeted implementation — 2026-11-11

Returning cold launches no longer mount the full branded SetupScreen. When the local startup mode is classified as returning, AppShell resolves the existing setup-layout gate directly and retains the native splash while SQLite/content synchronization runs. The splash is hidden after Home's initial query has settled and its data-backed or actionable error view has laid out. First-run setup keeps the current branded visuals and now waits for that same Home-ready signal before beginning its completion hold/fade. Fatal startup errors still expose the branded retry UI; the retry action latches it through the next attempt.

The five real stage states and progress model were not changed. Done checkmarks now use a 65 ms stagger / 180 ms native-driver opacity-scale transition, with Reduce Motion unchanged. No additional animation library, dependency, schema, question data or app/version identity was changed.

Verification: 142/142 tests, TypeScript, full lint, content:check (217 packs / 13,609 questions) and Android no-bytecode Metro export (1,853 modules / 3.5 MB JS / 123 assets) pass. No APK was built and no physical-device screen recording was captured in this pass; confirm the exact square-flash outcome on the same phone before calling it fully resolved. Full implementation/audit notes: docs/STARTUP_UI_AUDIT.md and docs/QA_CHECKLIST.md.

## Previous handoff snapshot — v0.1.3 (superseded by the v0.1.4 fix)

**Workspace:** `/home/kali/gpt-workspace/bd-admission-app`
**Branch:** `fix/profile-persistence-math-render-exam-rules-2026-11-05`
**Implementation commit:** `491ab36` (already pushed by the owner).
**Release-preparation commit:** c93c7f3 (local commit; not pushed).
**Previous app candidate:** v0.1.3 / Android versionCode 4; build finished but the owner reported a first-import failure on the phone. Current candidate v0.1.4 / code 5 is tracked above.

The owner has already pushed the correctness implementation and release-preparation commits; PR #6 remains the integration path. Current local HEAD at the start of this task was `34f7420`. The working tree contains the completed seed-startup implementation, verification fixes and documentation updates. The changes are to be committed locally after the final Git/diff review; do not push.

Historical v0.1.3 summary: the seed implementation replaced startup JSON imports with a generated SQLite asset, set-based SQL and bounded transactions while preserving user-owned records. The APK's embedded seed passed package-integrity checks, but the owner subsequently tested it on Android and reported that first question-library import fails. This packaging-only result is not runtime QA. The v0.1.4 source fix and required owner verification are documented in the current handoff at the top.

The finished v0.1.2 APK (build `af78b85f-7a2b-4fba-b693-532c7d218f8b`) contains the correctness branch but predates the seed implementation; it cannot verify the new .db asset path. The v0.1.3 replacement build `37cb93c4-74d3-4cca-a708-8b6ee3e01bfd` is `FINISHED`; [download the APK](https://expo.dev/artifacts/eas/GbpVc5weeTUfrjGYtI-rQmizgW6eGG52y1xPM2kDdr8.apk). The APK asset passed package-integrity checks, but the owner later tested it and reported the first question-library import failure on the phone. Background execution is not guaranteed while Android suspends/kills JS; current behavior is bounded foreground retry and transaction-safe recovery on relaunch, not WorkManager/FGS.

See `docs/STARTUP_PERFORMANCE.md`, `docs/CURRENT_STATE.md`, `docs/EXAM_RULE_RESEARCH.md`, `docs/QUESTION_QUALITY_AUDIT.md`, `docs/ANDROID_RELEASE.md` and `docs/QA_CHECKLIST.md`. Run commands with Node 22.23.1.

# Handoff

## Branded startup/setup UI — 2026-11-01

The active branch `feat/import-ju-hstu-unverified-question-banks-2026-11-01` now contains a branded BN/EN setup screen and testable startup progress. It displays the app brand, five startup stages, a question-pack processed counter (question-count weighted overall progress), an offline reassurance, a completion transition and retry state. Accessibility progress semantics, Reduce Motion and scrollable/small-screen layout are included. The generated pack bundle is loaded only after the setup screen's first layout; the route tree still waits for the existing sequential content sync to finish. This is not background sync or a measured import-performance fix.

Audit follow-up corrected React Hooks lint violations and added a test for the UI-before-bundle gate. App version is now `0.1.1` / Android `versionCode 2` (version commit `8b7e79b`). Latest verification: 76/76 tests, typecheck, lint and Android no-bytecode export (2,058 modules / 22 MB JS / 122 assets) pass. EAS internal APK build `b4745dc4-0069-4a86-bb5b-234e5f377dfd` is **finished** for the current source; [open its Expo build/install page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/b4745dc4-0069-4a86-bb5b-234e5f377dfd) or [download the APK](https://expo.dev/artifacts/eas/D9pljPNWvlCv1Z9QPKhyeDs0OKW8T5Bo-CmM53iFC30.apk). **Still pending:** owner installation and physical-device setup/update QA. The public `v0.1.0-preview.1` APK is the historical build and does not include the new UI or JU/HSTU packs. Use `docs/QA_CHECKLIST.md` for fresh/returning install checks. Installing over the existing app should retain local data; clearing the primary app's data deletes its local user records.

## README showcase — 2026-10-31

The README now presents three 1080×1920 portrait graphics in `docs/assets/showcase/` (Home, Varsity catalogue and Profile). Each retains actual runtime UI pixels over generated, brand-matched abstract artwork; profile display-name text is anonymized as `Learner`. Visible profile counters are from the captured local sample profile, not product-wide usage metrics. These are README presentation assets, not final Play Console listing screenshots. Before store submission, capture at least one additional authentic runtime screen and prepare the final store assets against the [Google Play preview-asset guidance](https://support.google.com/googleplay/android-developer/answer/9866151).

## Workspace
## Current data handoff — 2026-11-12

At the HSTU verified-import checkpoint on 2026-11-12, the app had 217 packs / 13,609 questions and normal HSTU had 22 paper rows / 950 questions, including 939 verified single-choice questions. The 2026-11-16 follow-up consolidated the five duplicate logical-paper IDs; current normal HSTU has 17 papers with the same question and ready counts. All 664 question IDs in Claude's accepted HSTU ledger are answer/content verified under HSTU: 657 appearances moved from HSTU-U and 7 existing HSTU IDs were updated. HSTU-U retains 105 pending questions; all 116 baseline pending IDs were left unchanged. Full test suite passed 142/142; typecheck, lint, content check and SQLite integrity/FK checks passed. No new APK has been built for this data update. See docs/QUESTION_IMPORT_WORKFLOW.md and docs/TASK_STATE.md.

Target: /home/kali/gpt-workspace/bd-admission-app (independent Git repo; current task branch `feat/import-ju-hstu-unverified-question-banks-2026-11-01`, based on the preceding local JU/HSTU verified-import commit; commit locally only, never push from automation).
ScholarHub (/home/kali/gpt-workspace/scholar-hub) is historical provenance only; there is no runtime/build dependency on it and it must not be edited.

## State

At the 2026-11-12 import checkpoint, the app bundled **217 packs / 13,609 questions** and normal HSTU had 22 paper rows / 950 questions, including 939 verified single-choice questions. After the 2026-11-16 consolidation, normal HSTU has 17 logical papers with unchanged question/ready totals. The accepted Claude ledger's 664 question IDs are fully verified in the normal HSTU catalogue: 657 moved from HSTU-U appearances to HSTU papers and 7 existing HSTU IDs were updated. HSTU-U retains 105 pending questions; all 116 baseline pending questions remain unchanged. JU-U stays at 84 / 5,011 candidates, and other DU/RU/JU data is unchanged. All original candidate-bank rules and the 15 new HSTU paper rules remain unconfigured. No new APK has been built for this import. See docs/QUESTION_IMPORT_WORKFLOW.md for complete source, backup and validation records.

## Run
    source ~/.nvm/nvm.sh && nvm use      # 22.23.1
    pnpm install
    pnpm test && pnpm typecheck && pnpm lint && pnpm doctor
    pnpm android                          # native local run (requires Android toolchain)
    pnpm dlx eas-cli@latest build --platform android --profile preview  # cloud APK build

## Next steps
1. Install the completed EAS v0.1.4 APK from the [Expo build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/040c75b2-0bbd-47b5-b859-cdb7f179f968) and complete the physical-device startup UI checklist in `docs/QA_CHECKLIST.md`. Test a fresh database separately from an existing installation; installing over the current app should preserve local data. Do not clear the primary app's local data without accepting that profile/bookmarks/attempts/history will be deleted.
2. The HSTU 2026-11-12 verified import is complete. Await the user’s direction before starting another university’s pending-question work or any further HSTU review.
3. Keep the publisher-derived DU A Unit pattern illustrative: the official DU 2025–2026 notice includes 40 written marks in addition to 60 MCQ marks. The current pattern is a source-bank practice mode only. General scopes retain the 100/60 fallback; new university/session rules must come from the matching primary source.
4. For the next app version, use the EAS `production` profile to create an Android AAB; inspect the artifact and verify target API/versioning.
5. Complete the Google Play listing, production screenshots, privacy policy/data-safety declarations and any account-specific testing/access requirements before Play Console rollout.
6. Keep the final product display name decision in sync with `brand.config.json` and `docs/BRANDING.md`.

## Boundaries
- Do not invent questions, answers, years, sources or scoring rules.
- By default, verified-content/answer single-choice questions with 2+ options feed the verified Flash/Exam pool. RU C and JU-U remain candidate banks; HSTU-U now contains only the 105 retained pending questions. The accepted 664-question HSTU batch is in the normal HSTU verified catalogue.
- Illustrative/unconfigured rules must never be presented as official.

## RU Unit A research checkpoint

Read `/home/kali/gpt-workspace/bd-admission-app-data/ru/README.md`, `RESEARCH_REPORT.md` and `A_UNIT_YEAR_COVERAGE.csv`. Scope is RU Unit A only. Eight external review-only JSON packs contain 21 questions. The year ledger covers 2010-2011 to 2026-2027, but complete transcription is not finished. Twelve linked PDFs for 2012-2013 to 2023-2024 were located but the direct downloads are restricted; two 2025-2026 Group 1/2 scanned PDFs are archived in `sources/2025-2026/`. 2010-2012 combined sources need historical A1-A6 mapping. The separate historical A-only research sample packs remain external; the user-provided PDF import includes the A Unit 2024–2025 sets present in that source. The original RU C Unit Science candidate bank remains separately labelled unverified and available through the provisional-practice path.

Next: acquire/verify each source paper, preserve group/shift/set variants, transcribe every option and source/page reference, and independently review every answer. Only then copy approved full-year/paper packs into `data/question-packs/`, validate, regenerate the index and run importer tests. Do not claim coverage complete until counts and answer states have been compared against original papers.


## RU C Unit Science Group collection and import staging — 2026-10-29

External root: `/home/kali/gpt-workspace/bd-admission-app-data/ru/science-unit-c/`. Read `README.md`, `import-ready/README.md`, `research/IMPORT_READINESS.md`, `research/LOKKHO_COLLECTION_SUMMARY.json`, `research/LOKKHO_QUESTION_AUDIT.csv`, and `research/SCHEMA_VALIDATION_SUMMARY.csv` first. Full paginated Lokkho source capture covers 44 third-party source variants and 4,185 records; count matching succeeded for 44/44 variants. `source-capture/lokkho/` preserves 4,167 usable-option items. `import-ready/lokkho/` contains 4,009 curated science-core candidates across 44 packs; 158 other-subject-label records are held in `REVIEW/LOKKHO_OFFSCOPE_SUBJECT_AUDIT.csv`, and 18 no-option records are logged in the exclusion ledger.

At the initial staging checkpoint, all 44 curated packs passed schema validation with zero errors and 4,023 warnings. All 4,009 content and answer states were unverified; none of the keys had been independently verified against an official RU key. Fourteen records had exact duplicate option text. This pre-import checkpoint was superseded by the browse/review import documented below; answer/key verification and device-level visual QA remain outstanding.

The separate 265-page third-party scan's 14 indexed variants and 84 pages of machine OCR remain unverified and unmerged; pages 205-265 and restricted historical PDF links remain gaps. At the original staging checkpoint, no RU C Unit pack was in the app bundle; that was superseded by the import checkpoint below.


## Latest status audit — 2026-10-29

At the pre-import audit checkpoint, local `main` was three commits ahead of `origin/main`, with only the two DU A packs bundled. That state has since been superseded by the browse/review import recorded below; no push was performed.

**Next content priority:** review original papers and answer keys for the 4,009 already-imported RU C candidates before allowing scored practice; resolve 14 duplicate-option records and assess the 158 held subject labels by historical session. Local image rendering has been added, but its Android visual QA remains outstanding. Keep native release build/device QA open, and confirm the official 2026–2027 circular before configuring rules for that session.


## Latest RU C Unit audit-only handoff — 2026-10-29

Audit output folder: `/home/kali/gpt-workspace/bd-admission-app-data/ru/science-unit-c/audit-only/2026-10-29-year-by-year-verification/`; ZIP: `/home/kali/gpt-workspace/bd-admission-app-data/ru/science-unit-c/audit-only/2026-10-29-year-by-year-verification.zip`. Read AUDIT_REPORT.md first, then YEAR_BY_YEAR_AUDIT.csv and QUESTION_LEVEL_AUDIT.csv. The pass generated per-year source/count evidence plus 4,009 row-level triage records, 14 duplicate-option records, 35 third-party answer-text mismatch review flags, and 26 exact normalized same-stem overlaps across variant packs. It has not independently verified any question content or answer key. Similarity against third-party snapshots/OCR is not source approval. All 166 protected candidate/source/asset/PDF inputs were SHA-256 identical before and after the audit. No staged question data or app bundle was changed.


## Previous RU C Unit import checkpoint — before separate RU-V source import (2026-10-29)

The app now bundles 44 RU C Unit Science candidate packs containing **4,009 questions** from sessions 2010–2011 through 2025–2026, plus the two DU A packs. There are 45 local PNG figures and 46 resolved asset references. The app index contains 46 JSON packs and 4,189 total questions. Local figures are rendered by QuestionCard via the generated static map in `src/content/questionAssets.ts`; regenerate it with `pnpm question-assets:index` after changing image files, then run `pnpm packs:index` after changing JSON packs.

**Verification boundary:** every imported RU question still has unverified answer and content status; no RU exam rules were added. The verified-only pool remains zero. The app now has a distinct provisional mode for 3,991 structurally safe candidates; the 18 records with duplicate normalized option text are withheld from provisional scoring. Answer feedback and accuracy use the third-party source key, may be wrong, and must not be presented as verified or official scoring. Review original-paper provenance, options/formulae/figures, duplicate options and answer keys before promoting any content to verified status.

At this earlier checkpoint, 46 pack JSON files and the provisional RU mode were verified. That count is superseded by the later separate RU-V PDF import described below. Physical Android QA and the host's known Hermes `SIGILL` release-build issue remain open; no push was performed.

## Latest practice usability fix — 2026-10-29

The previously imported RU C candidates were hidden from both practice modes by the verified-only eligibility query. That gate remains unchanged for normal practice; a separate provisional candidate pool and prominent UI warnings now enable practice where no verified pool exists. Candidate criteria: single-choice, at least two options, exactly one source-key key, no duplicate normalized option text. Current RU pool: 3,991 provisional, 18 withheld, 0 verified. All 4,009 keep their `unverified` states; the app does not configure an official RU scoring rule. Result feedback is explicitly provisional.

Latest tests: 57/57, TypeScript and ESLint pass under Node 22.23.1. Still required: verify original-paper/transcription/answer keys, exercise the actual Android app (including figures and Flash/Standard flows), run a compatible bundle/native release build, and only then release the APK/AAB. Do not push from automation.


## Latest verified-source import handoff — 2026-10-29

The rebuilt RU-V source artifacts are in `/home/kali/gpt-workspace/bd-admission-app-data/ruv-work/`. Read `IMPORT_BUILD_SUMMARY.json`, `PACK_RECONCILIATION.csv`, `EXCLUSION_MANIFEST.csv`, `IDENTICAL_OPTION_TEXT_AUDIT.csv`, `extract.py` and `build_verified_packs.py`. The 156-page PDF hash is `f1fc25faef0bba80d4495002f3006ac4ca1a7ce9da5c26e6a1f7db45218a49c7`. The current bundle has 61 pack files / 6,017 question records. RU-V: 15 packs / 1,828 verified source records; 1,800 single-choice questions are practice eligible, 22 explicit no-correct-option records and 6 multiple-choice records are kept verified but out of the single-choice engine. 154 source records are held for written/incomplete extraction reasons. The older RU C candidate bank and DU packs are unchanged.

Focused import tests cover the old/new section separation, import idempotency, provenance and Standard Exam startup. This is the 2026-10-29 RU verified-source handoff checkpoint; its device/release status was superseded on 2026-10-31 by the published Android preview and owner-reported physical-device smoke test recorded at the top of this handoff.

## Roadmap handoff — 2026-11-13

Roadmap work follows the brief in the owner's "Implementation Roadmap & Development Handoff": phases 1–10, no push, testing deferred to the owner. Status table and chronological log: docs/implementation/IMPLEMENTATION_LOG.md. **Phase 1 is Implemented — Pending Owner Verification** (docs/implementation/PHASE_01_LOADING_UI.md). Current branch: feat/import-hstu-verified-answers-2026-11-12. (Superseded: Phase 2 was implemented later the same day; see the Phase 2 note below.) Startup invariants to keep: native splash is held until SetupScreen's first layout (first run/failure/escalation) or Home's first layout (returning, with 4 s fallback); `waitForSetupScreen()` gate must always be released (SetupScreen layout, or directly in returning mode).

Phase 2 (University identity, logos, filters) Implemented — Pending Owner Verification — see docs/implementation/PHASE_02_*.md. Next: Phase 3 (shared subject selection) extends the same scope-param pattern.

## Roadmap handoff — Phase 3: Shared subject selection — 2026-11-13

Phase 3 is implemented and committed locally (not pushed); see docs/implementation/PHASE_03_SHARED_SUBJECT_SELECTION.md for scope, decisions and deferred owner tests. Tests need nvm Node v24.21.0 (system node lacks TypeScript support). **Next: Phase 4 (configurable marking rules).** Status table: docs/implementation/IMPLEMENTATION_LOG.md.

## Roadmap handoff — Phase 4: Configurable marking rules — 2026-11-13

Marking profiles live in src/services/markingProfiles.ts (pure) and src/repositories/marking.ts; sessions snapshot the profile in practice_sessions.rule_profile_json. No built-in profile can be 'verified' because no source states every scoring value. Do not relabel DU (third-party) or derived values as official; re-read the signed JU circular and fetch the official DU circular before upgrading provenance. Automatic profiles never score Custom Practice or partial-official papers. See docs/implementation/PHASE_04_CONFIGURABLE_MARKING_RULES.md. **Next: Phase 5 (Standard Exam improvements).** Status table: docs/implementation/IMPLEMENTATION_LOG.md.

## Roadmap handoff — Phase 5: Standard Exam improvements — 2026-11-13

Phase 5 logic lives in src/services/examReview.ts (pure) and src/components/common/ExamPalette.tsx; flags persist in session_answers.flagged via setExamFlag (guarded like selections). Practice-missed uses PoolFilter.retrySessionId (route param retry). Selection queue, deadlines and finalization were not changed. Palette/warning colours use brand tokens directly and need semantic tokens in Phase 6. **Next: Phase 6 (Settings & dark mode).** Status table: docs/implementation/IMPLEMENTATION_LOG.md.


## Roadmap handoff — Phase 6: Settings & dark mode — 2026-11-13

Status reconciled across IMPLEMENTATION_LOG, CURRENT_STATE, TASK_STATE and HANDOFF: Phases 1–5 Implemented — Pending Owner Verification; Phase 6 In Progress; Phases 7–10 Not Started. Phase 6 work begins from commit 26b704a. Next action: inspect NativeWind/Tailwind/theme.ts/app.config.js/root layout and design the theme system.

Phase 6 is implemented and committed locally (see docs/implementation/PHASE_06_SETTINGS_DARK_MODE.md). Use `useTheme()` from "@/settings" for any colour in style props; never import static colours. Needs a native rebuild (expo-haptics, splash/userInterfaceStyle). Tests/tsc need `nvm use 24`. **Next: Phase 7 (Home hero redesign).** Status table: docs/implementation/IMPLEMENTATION_LOG.md.

Phase 7 implemented and committed locally (docs/implementation/PHASE_07_HOME_HERO.md): src/components/home/HomeHero.tsx. **Next: Phase 8 (Publications & books library).**

## Roadmap handoff — Phase 8 (earlier-session note, superseded below) — 2026-11-13

Phase 8 (Publications & books library) is **In Progress**. Migration v8, PoolFilter.bookId/unitId, route params and the book membership filter were already in the working tree (uncommitted) and are preserved. Remaining work is tracked in docs/implementation/IMPLEMENTATION_LOG.md and, once created, docs/implementation/PHASE_08_CONTENT_LIBRARY.md. Do not push.

## Roadmap handoff — Phase 8 implemented — 2026-11-13

Phase 8 is **Implemented — Pending Owner Verification** and committed locally (not pushed). Remaining owner items: content packs, publisher logo SVGs, device verification, dev-client rebuild (react-native-svg). Phases 9–10 are optional and documented in their own phase files.

## Handoff — optional Phases 9–10 — 2026-11-13

Phase 9 local contracts exist (src/services/contentManager.ts, src/types/content-catalog.ts, src/repositories/installedContent.ts). Next concrete action if continued: owner chooses hosting, then implement a ContentSource adapter, a SHA-256 hasher (expo-crypto is a dependency decision) and a content-management screen. Phase 10 is documentation only.


## Phase 8/9/10 status reconciliation and Metro verification — 2026-11-13

- Required roadmap phases 1–8 are implemented and committed locally; each remains **Pending Owner Verification**. Current branch: feat/import-hstu-verified-answers-2026-11-12; Phase 8 commit ae0e0f5, optional Phase 9/10 commit 543088b; no push.
- Optional Phase 9 is partial local-only contract/service work. It has no concrete SHA-256 provider, remote source, downloader, or UI. Optional Phase 10 is documentation only; no backend/CMS was created or deployed.
- Follow-up check: pnpm exec expo export --platform android --no-bytecode passed on Node 24.19.0 and emitted a 3.9 MB Android JS bundle, validating Metro/SVG transformer compilation. The separate default bytecode export failed in the host Hermes compiler with SIGILL; this is not evidence of an SVG transform defect.
- Still owner-pending: rebuild the dev client for react-native-svg, inspect actual university logo rendering on Android (light/dark), supply content packs and authentic publisher logo files, confirm Bangla publisher names, and perform the planned app/device QA.


## Full pre-build verification handoff — 2026-11-13

- Current branch: feat/import-hstu-verified-answers-2026-11-12. Full pnpm test on Node 22.23.1: 211/211 pass, 0 failures/skips/cancellations/todos. pnpm typecheck, pnpm lint, pnpm exec expo config --type public, pnpm content:check, and Android no-bytecode Metro export also pass.
- A pre-existing ignored assets/content/content_seed.db was schema v5 while LATEST_VERSION is v8. Rebuilt it using pnpm content:build from canonical JSON packs; content check and SQLite integrity now pass. Counts: 217 pack checkpoints, 13,609 questions, 54,436 options; no source question-pack JSON changed. Seed is gitignored and EAS pre-install regenerates it.
- Android no-bytecode export bundled 2,008 modules, 3.9 MB JS and 124 assets including the 24 MB SQLite seed. A prior ordinary local Hermes bytecode export hit host SIGILL; cloud native build remains the definitive build check.
- No code/version changes or EAS build in this task. Current metadata: v0.1.4 / versionCode 5. Next internal preview candidate should be v0.1.5 / versionCode 6. Keep package ID, EAS project ID and signing identity unchanged. Run eas build --platform android --profile preview only after the version change is reviewed; install over the existing app for update/migration QA.


## Android preview candidate v0.1.5 — 2026-11-13

- Release metadata updated: package/brand/Expo app version 0.1.5; Android versionCode 6.
- Previous installable baseline remains v0.1.4 / code 5 until the new EAS preview APK finishes and is inspected.
- Build profile: preview (internal distribution, APK). Preserve application ID com.admissionbd.app, Expo/EAS project ID and EAS-managed signing identity.
- Full source/test gates before this version-only change: 211/211 tests, typecheck, lint, content:check, SQLite integrity, Expo public config and Android no-bytecode export all passed.
- EAS submission result: pending.


## EAS preview v0.1.5 submitted — 2026-11-13

- EAS build ID: 41bd1c7e-9376-41a7-abb0-860ab8031273
- Build page: https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/41bd1c7e-9376-41a7-abb0-860ab8031273
- Status checked once after submission: IN_PROGRESS.
- Target: Android, preview profile, INTERNAL distribution, APK; app version 0.1.5, versionCode 6, application ID com.admissionbd.app.
- Resolved project ID is unchanged: 16ba69b8-96d7-4856-a197-77acddebe1ec. EAS reused the configured remote Android keystore.
- The default VCS archive path failed before build creation while cleaning a temporary shallow Git clone (EPERM unlink in .git/objects/pack). Retry used the documented EAS_NO_VCS=1 project-directory archive path and EAS_SKIP_AUTO_FINGERPRINT=1; EAS accepted the source upload and created the build.
- Release metadata commit: 7798ef1. Build source was submitted from the clean local working tree. This task did not push the new version commit to GitHub.
- Do not start a duplicate build. Wait for this build's result, then inspect the APK and perform update installation/device QA. No APK URL is available yet.


## Phase 11 — Home UX, contrast, university-aware exam (2026-11-13) — IMPLEMENTED, PENDING OWNER VERIFICATION
- Branch `feat/import-hstu-verified-answers-2026-11-12`, base HEAD `2a458ac`. Working tree dirty (Phase 11 code + docs), not yet committed.
- Done: exam-pattern resolver (`src/services/exam.ts`, `PoolFilter.paperIds`, content repository pattern query, `app/exam/setup.tsx`), `>= 100` gates removed, hero/CTA/contrast work with tests. Detail: `docs/implementation/PHASE_11_HOME_UX_AND_EXAM_PATTERN.md`.
- Post-audit fixes: two stale tests updated (university scope now refused without Custom Practice), `use-memo` lint error fixed, `setup.tsx` loading gate added (no Custom-practice flash, no duplicate queries).
- Checks (Node 22.23.1): test 227/227, typecheck, lint, content:check, diff --check all clean. Metro export not run.
- Skipped on purpose: Expo Go `copyAsync` failure (dev-only; use APK/dev client).
- Next: commit locally (no push, no version bump, no EAS build); real-device check of hero (light/dark, Bangla/English), JU/DU/RU/HSTU exam options, setup-screen loading; decide U2 preset and exam-timer re-render fix.

## App-wide audit (read-only) — 2026-11-13 — COMPLETE
- Report: `docs/audits/APP_WIDE_AUDIT.md`. Audit only: no app code, config, dependency or test changed; no tests/lint/typecheck/export/dev server run; Phase 11 working tree preserved (HEAD `2a458ac`, uncommitted).
- Health: **good; no Critical findings; architecture adequate.** Repo is not yet "green" only because of Phase 11 test/lint debt.
- Previous issues: (1) the two failing tests (`tests/repositories.test.ts:170–183`, `tests/ru-verified-bank-import.test.ts:154`) are **stale expectations**; the Phase 11 rule (institution scope never uses generic 100/60; RU/RU-V have no stored exam rule) is correct, so update the tests, do not revert the app. (2) `use-memo` ×2 at `app/exam/setup.tsx:47`: two `.join(",")` calls in the dependency array; use plain key strings. (3) Expo Go `copyAsync` "not writable": Expo Go per-project file-system scope vs `expo-sqlite`'s app-wide `defaultDatabaseDirectory`; the APK path is owner-verified and needs no change.
- Next smallest steps: fix the two tests; fix setup.tsx deps and add a `patternsQuery` loading gate; run `pnpm test && pnpm typecheck && pnpm lint && pnpm content:check` once; reconcile the Phase 11 docs (they still say "In Progress / none yet", which is stale) and commit locally. No push, no version bump, no EAS build.
- Optional later: isolate the exam timer and memoize rows (smoothness), a full-length-practice preset (product decision), an Expo Go note in `docs/EXPO_LOCAL_PREVIEW.md`.

## UI/UX/visual audit (read-only) — 2026-11-13 — COMPLETE
- Report: `docs/audits/UI_UX_VISUAL_AUDIT.md`. No app code changed.
- Verdict: visual foundation good; no Critical findings. Top items: V1 no press feedback on 14 tappable cards (`PressableCard` unused), V2 text-only Result screen, V3 Browse has no search, V4 control borders/chevrons/placeholder below 3:1, V5 white-on-brand500 only 4.51:1.
- Next (priority order): V1 press feedback, V2 result ring/bars, V4/V5 contrast tokens + tests, V3 Browse search, then device checks for V6–V8/V10. Phase 11 commit still pending.

## UI/UX implementation pass — 2026-11-13 — IMPLEMENTED (static/focused checks only), PENDING DEVICE VERIFICATION
- Status table: `docs/audits/UI_UX_VISUAL_AUDIT.md` section 5. Nothing committed/pushed; no version, EAS or signing change; Phase 11 changes preserved.
- Done: V4/V5 contrast tokens; V1 press feedback on all 14 card locations; V2 Result `ScoreRing` + `AccuracyBar` (`src/components/common/ScoreRing.tsx`, Views only); V3 Browse search (debounced, bounded `LIKE` on question text via `src/repositories/search.ts`, optional trailing `search` arg on `listPaperQuestionIds`/`listBookQuestionIds`) + `onEndReached` paging; 4 new i18n keys (`browse.search*`, `browse.clearSearch`); `tests/browse-search.test.ts`.
- Deferred: V6-V10 (device look first); search over option/explanation text or FTS5; Home progress strip.
- Next: device check (light/dark, Bangla/English, large font) of Result ring on Android, Browse search typing/scroll smoothness, press feedback; then commit locally.

## Re-investigation follow-up — 2026-11-13 — FIXED (static/focused checks only)
- Confirmed and fixed: (1) `TextField` border and `ExamPalette` unanswered-cell border now use `colors.outline` instead of `sand300`; (2) Browse stale `loadMore()` failure no longer sets `error` after a newer search/filter (new `src/services/requestGate.ts`, used in `app/browse.tsx`).
- Tests added: `tests/request-gate.test.ts`, source-guard test in `tests/settings-theme.test.ts`. Details: `docs/audits/UI_UX_VISUAL_AUDIT.md` section 6.
- Left unchanged on purpose: `SettingsControls` selected-segment border, native Switch off-track colour.
- Still needs a device: border visibility (light/dark), Browse typing/paging/error behaviour. Nothing committed or pushed; no version/EAS/signing change.

## Preview candidate verification — 2026-11-13

- Final source state verified on Node 22.23.1 / pnpm 11.10.0: full suite **231/231 pass** (0 fail/skip/cancel); `pnpm typecheck`, full `pnpm lint`, `pnpm content:check`, `git diff --check`, and `pnpm exec expo export --platform android --no-bytecode` all pass.
- Content integrity: 217 packs / 13,609 questions; generated SQLite seed 22.68 MiB is current. Android Metro export bundled 2,010 modules into an approximately 4 MB JS bundle. This is a bundling check, not a native APK or device runtime test.
- The two follow-up issues in UI_UX_VISUAL_AUDIT.md section 6 were independently confirmed and fixed: TextField/ExamPalette borders now use `colors.outline`; Browse stale `loadMore` failures are guarded by the request gate. Focused tests passed 13/13 before this full-suite run.
- Previous EAS preview build `41bd1c7e-9376-41a7-abb0-860ab8031273` is now confirmed FINISHED (v0.1.5 / Android versionCode 6), artifact: https://expo.dev/artifacts/eas/YWujsXpdg9loC_JWWtF8aj4hVhaLt_vJ-VuIM3Bz1Kg.apk. This is the earlier pre-UI-implementation build, not the new candidate.
- Device QA remains pending: Result ring rendering, Browse typing/pagination/error recovery, light/dark contrast, Bangla/English and large font layouts. Expo Go tunnel/server is stopped.
- Changes remain local only; no push. Release metadata (`0.1.5`, Android versionCode `6`, app ID `com.admissionbd.app`, EAS project ID) is unchanged.

## New EAS Android preview submitted — 2026-11-13

- Build ID: `35d0f228-a328-4e1c-898d-a853445b00ee`
- Build page: https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/35d0f228-a328-4e1c-898d-a853445b00ee
- Submission accepted by EAS; status at submit response: `NEW` (build not yet completed; no APK artifact URL yet). The command used `--no-wait`; no long-running monitor was started.
- Target: Android `preview` profile, `INTERNAL` distribution, APK; app `0.1.5`, Android versionCode `6`, application ID `com.admissionbd.app`.
- Build message: "App-wide UX polish, browse search and stability fixes". EAS reused the configured remote Android keystore and project ID `16ba69b8-96d7-4856-a197-77acddebe1ec`.
- Source commit: `0b235f2` (`feat(ui): polish admission app experience`). Source upload completed successfully; fingerprint was skipped using `EAS_SKIP_AUTO_FINGERPRINT=1` and project-directory upload was used because the earlier VCS archive path had an EPERM cleanup issue.
- No push. Check this exact build ID for completion; do not start a duplicate build while it is running.


## Home hero runtime audit — 2026-11-13

Audit report: `docs/audits/HOME_HERO_RUNTIME_AUDIT.md`. Current Home screenshot confirms both hero CTA visual surfaces are missing because the Pressables use NativeWind-unsupported callback styles; Profile Stat values lack a semantic foreground when no tone is passed. Hero content is also taller than the previous Phase 7 layout. The university catalogue currently bundles logos, not landscape covers; 1024×500 is a proposed Home hero cover dimension, not a recovered historical source spec. Full suite: 234/234 pass on Node 22.23.1. No app code or release configuration changed. Next implementation order: CTA classes, Stat foreground + regression test, add Home cover, compact responsive hero, then Android device checks (light/dark, BN/EN, large font, both CTA routes). No push.

## Handoff addendum — RU unit and HSTU paper catalogue correction (2026-11-16)

**Implementation report:** docs/audits/RU_UNIT_NAMING_AND_HSTU_PAPER_GROUPING_AUDIT_2026-11-16.md

- Historical snapshot only: RU-V's two 2024–25 sets were previously changed to C. The 2026-11-17 source audit found both original PDF headers print Unit A; source-facing catalogue metadata should be A. This is pending correction and not implemented.
- Historical RU structures remain session-specific: 2010–13 split Science subunits; final revised 2014–15 says C=Science; C=Science in 2016–17/2017–18; 2018–19 C includes Science + Engineering; 2019–25 C=Science. Oldest candidate packs/2015–16 still need source-specific confirmation.
- The 34 additional HSTU verified questions now reference the five existing canonical 2024–25 A/B shift papers. Normal HSTU is 17 papers / 950 questions / 939 ready. The five duplicate unconfigured aliases were removed; each canonical partial totalMarks=100 fact remains.
- HSTU-U's 105 pending questions and historical unassigned papers remain separate. No question IDs, stems, options, answer mappings or source locators were rewritten.
- Migration v9 consolidates existing installed databases. Scoped replacement is shared by the pack validator, importer, seed builder and content-build checker to prevent later imports from clearing canonical-paper appearances.
- Node 22.23.1 verification: full suite 244/244, typecheck, lint, content build/check, seed quick_check and foreign_key_check all passed. A new APK was not built; source-PDF cross-check by the owner and on-device migration check remain follow-up steps.


## Android preview delivery — v0.1.10

- Version metadata: `brand.config.json` / `package.json` `0.1.10`; `app.config.js` Android `versionCode: 10`. Package remains `com.admissionbd.app`; EAS project ID and signing identity remain unchanged.
- EAS target: `preview` profile, internal distribution, Android APK. Do not use the production AAB profile for this request.
- Contents: the committed 46-pack RU Science bank is part of the normal combined seed generation. EAS `eas-build-pre-install` hook runs `node scripts/build-content.mjs --ensure`.
- EAS preview build `64584a92-b1c7-4353-86ef-894152c94550` ([build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/64584a92-b1c7-4353-86ef-894152c94550)) is complete; the owner installed and ran v0.1.10 on Android and reports normal operation in the checks performed. A few answer explanations have formatting defects; capture additional examples during use and fix them together in a focused follow-up. No push or merge.


## README and showcase — 2026-11-18

The repository README is now a compact landing page using `docs/assets/brand/readme-banner.png` and four owner-captured Android screens under `docs/assets/showcase/`. The longer product/engineering overview is in `docs/APP_OVERVIEW.md`; source capture mapping and visual-asset notes are in `docs/README_VISUALS.md`. This was documentation/artwork only; no application source or question content changed.

## CU A Unit third-pass handoff — 2026-11-19

- Final package report: `/home/kali/gpt-workspace/bd-admission-app-data/CU/CU_Science_AI_Import_Ready_2026-11-19/reports/THIRD_PASS_AI_KEY_REVIEW.md`; decision ledger: `review/third_pass_review.csv`.
- 721 candidates reviewed; 708 answer status `verified`, 13 held `unverified`. The 13 hold reasons are explicit and should be resolved from clearer source pages/notation before any promotion. Content verification was not changed during that third-pass answer review; it was subsequently set to verified for all 2,558 questions based on the owner-confirmed prior Muse AI review.
- Final package statuses: answers 2,185 verified / 373 unverified; content 2,558 verified / 0 unverified (owner-confirmed prior Muse AI content verification). Validation 26 packs / 0 errors / 337 warnings. Actual importer fresh-DB dry-run passed and is idempotent; foreign-key check zero.
- Dry-run app eligibility: 2,185 normal verified/content-verified eligible; 307 answer-review candidates.
- Owner step remains: review package and approve import. Copy JSON files flat into `data/question-packs/` for Varsity. Do not place in Library. No import/build of active content, no APK, no push/deploy was done.

## JU final polish & import readiness (2026-11-29, branch feat/ju-final-import-readiness-2026-11-29)
- Data-side audit and dry-run only; **no app code, DB, version or build change; nothing imported**. Full evidence: `bd-admission-app-data/ju/final-polish/FINAL_JU_IMPORT_READINESS_REPORT_2026-11-29.md` (backup: `/home/kali/gpt-workspace/backups/ju-final-import-readiness-20261128T183552Z/`, checksums verified).
- Current incoming JU collection: 86 packs / 7,253 Q / 7,253 unique IDs; verified 7,150, unverified 96, unknown 7 (**103 unresolved**, unchanged; earlier "125" not reproducible; external "1,386" is historical). Validator: 0 errors, 138 warnings.
- `ju-a-2010-2011-set2-chemistry-16` type change multiple_choice -> single_choice is justified (verified key is C only; validator requires 2+ keys for multiple_choice).
- Corrected dry-run (`ju_import_dry_run_v2.mjs`, Node 22.23.1): CRLF mapping parser fixed; 5,011/5,011 JU-U targets resolve; bookmarks, session questions/answers and issue report remap; FK clean; legacy JU-U retired not deleted; second import is a no-op. Practice-eligible 1,396 -> 6,841; none of the 1,396 current JU practice questions is lost (the "16" is not reproducible).
- **Blockers (NOT READY):** (1) the three verified JU 2024-25 exam rules arrive `unconfigured` in incoming packs and would be downgraded; (2) current importer rejects 64/86 packs (source-document ownership); (3) extractionNote/explanationSource/explanationVerification not persisted (needs migration v14 + importer change); (4) retirement + remap step not implemented; (5) re-verify steady-state import with pack_signature excluded.
- Next import procedure: restore the 3 rules in staging (or add no-downgrade guard) -> migration v14 (3 columns, `legacy_question_remap`, retire JU-U) + adoption logic + tests -> swap packs in data/question-packs, run scripts/build-content.mjs and validator -> on first run apply the 5,011-row map in one transaction. Rollback: restore pre-migration SQLite copy; fallback invert `legacy_question_remap` and clear `retired_at`.

## JU collection replacement — final handoff — 2026-11-29

Status: READY FOR APP BUILD (source and automated gates). Implementation and verification are complete.

The active source is 86 JU packs / 7,253 questions. The former 84-pack / 5,011-question JU-U bank is no longer part of the new source and is deleted from active content during the gated existing-install cutover. The 5,011-row mapping is one-to-one. Answer states remain 7,150 verified / 96 unverified / 7 unknown.

The cutover uses schema v14 and seed format v2. It imports all new JU packs before final cleanup; adoption is restricted to 37 exact old JU batch IDs and the batch-ju-unverified-% prefix. Bookmarks, session questions/answers, issue reports, Library membership and practice filters are remapped or archived on a collision. A failed import blocks cutover; transaction rollback and next-launch retry are covered. The successful path is idempotent.

Evidence:
- JU cutover dedicated tests: 15/15 pass.
- Focused migration/collection/seed-format tests: 40/40 pass.
- Full suite: 334 total / 333 pass / 0 fail / 1 skipped (external RU-V ASPECT staging pack absent).
- Typecheck, pack validation, content check, lint and diff check all pass.
- Real-data rehearsal from old Git-HEAD JU/JU-U packs through genuine V13-to-V14 migration and current seed: 86 active JU packs / 7,253 questions; zero old JU-U records in active tables; 674 synthetic bookmarks, 400 session questions, 400 answers and 225 reports preserved; FK check zero; quick_check=ok; second launch no-op.

Next release action, only when requested: build a new Android preview and have the owner install/update it for device smoke testing. This task did not run an app build, change version metadata, touch a production/device database, submit EAS, push or deploy. See docs/JU_COLLECTION_MIGRATION.md.


## ASPECT Master QB 2026 — independent re-audit handoff (2026-11-29)

**Current state: audit incomplete.** Start from the existing workspace; do not repeat completed APK download, archive extraction, dataset parse or direct-SQL candidate generation unless verification shows their outputs are invalid.

- Audit workspace: `/home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026/reaudit-2026-11-29/`
- Existing draft reports: `report_s3_s5.md`, `report_s4_s7.md`, `report_s9_s11.md`
- Existing APK: `v0.1.14.apk` (132,243,069 bytes); archive/source baseline and output details are in the new checkpoint report.
- Current app repo at checkpoint: `/home/kali/gpt-workspace/bd-admission-app`, branch `feat/ju-final-import-readiness-2026-11-29`, HEAD `70d60a2`.
- Figure script process was still running at PID 13484 (~98% CPU, >10 minutes) and the output file `out/05_figures.txt` was empty. First inspect process/progress/logs and script complexity. Resume or optimize safely; do not blindly launch duplicate figure jobs.
- Key finding to validate end-to-end: identical current seed appears twice in v0.1.14 APK; compressed entry sizes total 15,689,573 bytes. The runtime `require` copy appears to be used while Expo config also packages a second copy. This has **not** been fixed.
- Candidate DB figures are direct-SQL rehearsal only. A real TypeScript LibraryPack validator/importer rehearsal and Android artifact measurement remain required.
- PostgreSQL is feasible only with a non-trivial SQL/API migration; it does not itself shrink the APK. The offline SQLite requirement remains.

Follow the required continuation checklist in `docs/audits/ASPECT_MASTER_QB_2026_REAUDIT_CHECKPOINT_2026-11-29.md`. Final output must include a final audit report, measured vs estimated size table, evidence/reproducibility paths, unresolved risks, phased recommendations, updated docs, verification results and clean local commit. No push. No implementation/build/content import in this audit phase. The owner intends a separate next phase for issue fixes, book import/reader/download implementation and final ASPECT pack preparation.


## ASPECT Master QB 2026 — final audit handoff and owner figure decision (2026-11-29)

Final report: `docs/audits/ASPECT_MASTER_QB_2026_REAUDIT_FINAL_2026-11-29.md`. Disposition at audit time: **NOT IMPORT-READY**; the rights blocker was resolved by owner attestation on 2026-11-29 (answers remain unverified; the 499-crop visual work is paused).

Evidence highlights:
- Dataset: 14,564 Q / 58,917 options; real Library importer rehearsal passes mechanically (0 errors, 102 warnings; fresh DB integrity OK, FK 0, second install skips all 14,564).
- Critical importer defect: flags and several provenance fields are silently discarded; `extraction_note` is null for every imported question. The 14,281 review-candidate result is therefore unsafe as a practice-eligibility number.
- Rights/edition unresolved; source PDF unavailable.
- v0.1.14 APK: 132,243,069 bytes; identical seed DB packed twice with 15,689,573 compressed bytes total. Fix not applied; real APK savings unmeasured.
- Android export failed with Hermes SIGILL. No new APK or device QA.
- PostgreSQL is not a drop-in replacement; architecture B (SQLite on device + versioned downloadable packages + static catalogue) is the recommended first online-capable stage. PostgreSQL publishing can be added later; user-data sync is separate.

**Owner direction on images (ADR-043):** Do not import any of the 499 original extracted PNG crops. Recreate necessary visuals independently from the concepts and explicit content, especially the explanation diagrams. Use vector/app-native output where exact geometry or labels matter. The 293 heuristic `stem?` records need classification; do not blindly recreate all or assume they belong to the stem. No tracing, source crop reuse, recolouring or watermark removal. If details cannot be established, keep the item unresolved rather than inventing a diagram. This policy does not clear rights for the text/book itself.

Next implementation phase should cover, in a planned sequence: rights/source gate; answer/flag reconciliation; schema/importer provenance retention and practice gating; duplicate seed packaging fix; original figure creation/role-aware rendering; downloadable versioned book/catalogue/reader features; final acceptance rehearsal. Keep audit and implementation commits distinct. Do not import the Master QB until all release gates and owner approval are satisfied.

## 2026-11-29 checkpoint 1
Branch feat/ju-final-import-readiness-2026-11-29. Run gates with Node 22.23.1 (nvm). Rebuild seed with `pnpm content:build` after any schema change. Next: reader UI on app/library/book/[id].tsx, then search, exams, visuals. See docs/library/.

## Handoff — Direct Telegram question reporting (2026-12-03)

The app and relay implementation is committed locally; implementation baseline commit: `685ded5`, branch `feat/ju-final-import-readiness-2026-11-29`. A documentation-only verification follow-up records the completed root suite below; nothing has been pushed.

- **Full root suite (2026-12-03): PASS** — `pnpm test` under Node `22.23.1` / pnpm `11.10.0`: **474 total / 473 passed / 0 failed / 1 skipped / 0 cancelled**, exit code `0`. Log: `/tmp/test-rerun-20261203.log`.
- The sole skip is `RU-V ASPECT pack: validates and dry-runs into an isolated database`; the external staging pack is not present.
- The earlier `308/359`, `EXIT 143` log was caused by the recorded `pkill -f "node --test"` command while the test process was active, not by an assertion failure. The fresh run completed normally and contains no `not ok` records.
- Root TypeScript passed, root lint recorded `EXIT 0`, and focused Telegram app tests passed `22/22`. The backend relay's `61/61` tests passed in an earlier backend run; they were not rerun in this docs-only follow-up.
- Neon provisioning, bot configuration/permissions, physical-device QA and actual Telegram delivery remain pending. See `docs/backend/TELEGRAM_REPORT_DELIVERY.md` ("Remaining setup").

## Handoff — Publication Browse and Contents UX audit (2026-12-03)

Audit-only result at the time of the initial review: BRW-01 (same-selected subject leaves Browse loading) and TOC-01 (branch row navigation/expand affordance confusion) were confirmed shared UI behaviors, not ASPECT-specific package defects. Browse is also shared with paper question scopes. Four supplied Contents screenshots were reviewed. Focused related tests passed 18/18 on Node 22.23.1. Original audit evidence: `docs/audits/ASPECT_PUBLICATION_BROWSE_AND_CONTENTS_UX_AUDIT_2026-12-03.md`.

**Implementation follow-up (2026-12-03): both are now fixed in code.** Browse ignores re-selecting the active filter before entering loading. Contents branch rows expand/collapse on body tap, display direct-child counts and expose a distinct labelled Open action; leaf rows open directly. The shared implementation and regression coverage are recorded in `docs/CHANGELOG.md`, `docs/ARCHITECTURE.md` and `docs/library/BOOK_READER.md`. Physical-device visual/interaction QA remains pending.


## Handoff — Store / online-offline content platform audit (2026-12-03)

Read first: `docs/audits/STORE_ONLINE_OFFLINE_ARCHITECTURE_AUDIT_2026-12-03.md`.

**Status: audit complete; implementation not started.** Existing app bundles all 182 university packs into the generated SQLite seed and imports them at startup. Library ZIP packages support books only; university packs retain paper/rule/appearance semantics that the book package importer does not model. Package media is not supported by Format 2, image rendering depends on a static Metro registry, and the current 200-entry ZIP limit is below the present 737 image-file inventory. Existing installed-device migration, grouped-package atomicity, asset lifecycle, publisher authentication/signing and the Store route/navigation model are unresolved. Neon general content backend and learner sync are not implemented; the prior Neon provider decision was only proposed. This audit intentionally leaves architecture choice to the Claude implementation agent.

No app source/schema/content/backend/credential/deployment/build/device QA changed during this audit. No push.


## Full cross-repository test verification — 2026-12-04

Verification was rerun read-only against the committed migration state (app baseline badd83e on feat/external-content-root-2026-12-04; content baseline 6e4b668 on main) using Node 22.23.1 and pnpm 11.10.0.

- App root pnpm test: **721 total / 720 passed / 0 failed / 1 skipped / 0 cancelled**, exit 0. The only skip is “RU-V ASPECT pack: validates and dry-runs into an isolated database” because the external staging pack is absent. Real ASPECT Master QB v3 package-manager integration tests ran from the available ZIP.
- App quality gates: pnpm typecheck, pnpm lint, pnpm packs:validate, pnpm content:check, pnpm question-assets:check and git diff --check all exited 0. Pack validation: 182 packs / 15,295 questions / 0 errors / 709 warnings. Content check: 183 source packs validated / 0 bundled. Asset check: 737 assets scanned; 668 overlay records checksum-verified; 6 held.
- Content repo: pnpm test **23/23**, Python figure-master unittest suite **8/8**, and pnpm validate (9 offers / 862 objects) all passed.
- Telegram relay backend: pnpm test **61/61**, plus pnpm typecheck, passed.
- Consolidated evidence and exact /tmp log paths: docs/audits/FULL_TEST_VERIFICATION_2026-12-04.md. The content repo docs/CURRENT_STATE.md and docs/TASK_STATE.md record its own CLI/Python results.
- Final post-test Git checks confirmed both repositories clean before this documentation update. The tests did not require source/config/data changes.

Still owner-only: preview APK/EAS build, physical-device install and offline/restart QA, and making the public GitHub content repository private before any future push. No APK/EAS action, production mutation or push was performed during this verification.
