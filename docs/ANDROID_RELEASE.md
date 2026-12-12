## Latest Android preview — 2026-12-07 (v0.2.3; FINISHED, installed and owner-checked)

- Release metadata: package / brand / Expo version `0.2.3`; Android `versionCode 23`; application ID `com.admissionbd.app`; Expo slug `bd-admission-app`; EAS project `16ba69b8-96d7-4856-a197-77acddebe1ec`.
- EAS Android `preview` / `INTERNAL` build `7a1a0ea2-9932-4321-8081-bd238d1dd148` reached **FINISHED** on 2026-12-07 at 12:09:51.909 UTC. [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/7a1a0ea2-9932-4321-8081-bd238d1dd148) · [Download v0.2.3 APK](https://expo.dev/artifacts/eas/kFdSP3CLHJBUn6-Un2OSq2HuSg_sKRtqkih-xao3ruQ.apk).
- The artifact expires at **2026-12-21 11:52:42 UTC**. The project archive was 31.4 MB; the existing EAS-managed Android signing credentials were reused without reset or rotation.
- Preflight (Node 22.23.1 / pnpm 11.10.0 / EAS CLI 27.11.0): frozen-lockfile install, version tuple and Expo public-config assertions, `content:check` (183 packs), typecheck, lint and `git diff --check` passed. The source commit's full suite was **847 total / 846 passed / 0 failed / 1 skipped** (optional RU-V ASPECT staging dry-run unavailable); it was not rerun for the release metadata/build submission.
- Release scope: Profile editing/photo UX polish and the Store navigation responsiveness correction. The owner installed v0.2.3 and confirmed the previous Store-to-other-route pause is fixed when no download is active. The same device check surfaced two follow-up findings: UI-003 (the Profile photo crop flow shows `CROP` instead of a visible `Save` action) and RUNTIME-004 (active Store downloads cause app-wide UI slowdown / 1–2 second route stalls). The 2026-12-13 read-only audit confirms that `CROP` returns the edited image and the app then automatically commits it to private storage and SQLite; no missing app-side persistence step is evidenced. UI-003 remains a UX-clarity request, not a confirmed save failure. It has since been implemented (ADR-080), pending a new build and device check. RUNTIME-004 was not part of that audit and remains open.
- Device result is owner-reported manual smoke QA; handset model, Android version and a detailed test matrix were not supplied. This is an internal preview APK, not a production AAB or Google Play release.

---

## Latest Android preview — 2026-12-06 (v0.2.2; built, installed and owner-checked)

- Release metadata: package / brand / Expo version 0.2.2; Android versionCode 22; application ID com.admissionbd.app; Expo slug bd-admission-app; EAS project 16ba69b8-96d7-4856-a197-77acddebe1ec.
- EAS Android preview / INTERNAL build a05faa81-1bce-4bcb-acc2-67d6c7b6ad63 was accepted and subsequently confirmed by the owner as built. [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/a05faa81-1bce-4bcb-acc2-67d6c7b6ad63).
- Submission evidence: 31.6 MB archive; compression 12 seconds; upload 54 seconds. At submission, build:view verified Android / preview / INTERNAL / com.admissionbd.app / app 0.2.2 / build 22 and IN_PROGRESS. The later FINISHED state and APK availability are owner-confirmed; no direct artifact URL was captured in this update.
- Preflight (Node 22.23.1 / pnpm 11.10.0 / EAS CLI 27.11.0): frozen install, resolved Expo config/version tuple, content:check (183 packs), typecheck, lint and git diff --check passed. Full suite on implementation commit: 814 total / 813 passed / 0 failed / 1 expected skip (external RU-V ASPECT staging pack absent); not rerun for the version-only bump.
- Device QA: owner-reported PASS. Owner confirms the APK was installed and previously raised issues were checked and verified fixed. Handset model, Android version and individual test matrix were not supplied; record this as manual smoke QA, not exhaustive device/accessibility certification.
- Version metadata commit: 7bd644b; implementation commit: 86f35ac; EAS acceptance docs commit: bc553df. This is an internal preview APK, not a production AAB or Google Play release. No push is recorded.
---

## Previous Android preview — 2026-12-04 (v0.2.0; now finished)

- Release metadata: package / brand / Expo version `0.2.0`; Android `versionCode 20`; application ID `com.admissionbd.app`; Expo slug `bd-admission-app`; EAS project `16ba69b8-96d7-4856-a197-77acddebe1ec`.
- EAS build `3a3d3c48-bf6a-49f7-ab75-8d53092e6ca4` is now `FINISHED` (live EAS build list rechecked during v0.2.1 preflight). APK: [Download v0.2.0 preview APK](https://expo.dev/artifacts/eas/Fzk4iD9VDHdF49cVIEuxyWsQTi1wBuF2O32QbUuILyw.apk) · [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/3a3d3c48-bf6a-49f7-ab75-8d53092e6ca4).
- Android / `preview` / `INTERNAL` / `com.admissionbd.app`, app version `0.2.0`, build version `20`; completed 2026-12-04 13:05:46 UTC. The old note that this job was still queued is superseded by this live build-list check.
- Existing EAS-managed Android Keystore was reused. This is an internal APK, not a production AAB or Google Play release.

---

## Previous Android preview — 2026-12-01 (v0.1.15; built, installed and owner-checked)

- Source / Android build number: `0.1.15` / `15`; application ID `com.admissionbd.app`; Expo slug `bd-admission-app`; EAS project `16ba69b8-96d7-4856-a197-77acddebe1ec`.
- EAS accepted build `367d7ea0-2553-4edf-b4c5-1c8275484294` from the canonical Android `preview` / `INTERNAL` submission. The initial fresh `build:view` snapshot returned `IN_PROGRESS` at 2026-12-01 05:30:10 UTC / 11:30:10 Asia/Dhaka, with the expected Android/profile/distribution/package/version tuple.
- **Owner follow-up:** the owner subsequently confirmed that the v0.1.15 APK was built and installed on the Android device, and that the app checks performed are working correctly. This updates the earlier submission-time pending state. No later `build:view` output or APK artifact URL was captured here; completion/installation status is owner-reported, not independently re-polled in this documentation pass.
- Device result: owner-reported overall manual smoke PASS. Handset model, Android version, individual test cases and screenshots were not supplied. The 668-asset ASPECT visual integration is included in the source and is covered only by the owner's overall app QA statement; all-file/per-question visual certification and a separately enumerated airplane-mode matrix are not claimed.
- Archive upload: 49.1 MB; EAS reported upload in 1m 56s. Existing EAS-managed Android Keystore `Build Credentials 594v98UCsW` was reused. No paid plan/billing or credential changes were made.
- This is an internal preview APK, not a production AAB or Google Play submission.

---

## Previous quota-blocked retry — 2026-12-01 00:22 Asia/Dhaka (v0.1.15; EAS build not accepted)

- The committed source remains package / brand / Expo version `0.1.15`, Android `versionCode 15`; app ID, slug and EAS project remain unchanged.
- Re-ran the canonical `preview` submission using Node `22.23.1`, pnpm `11.10.0`, EAS CLI `27.11.0` and the existing EAS-managed Android Keystore `Build Credentials 594v98UCsW`.
- EAS compressed and uploaded the 49.1 MB archive completely. At 2026-12-01 00:22:36 Asia/Dhaka, EAS rejected build creation: the Free-plan monthly Android build allowance was still exhausted and the server reported reset “in 5 hours (on Tue Dec 01 2026)”. CLI exit code 1; **no build ID was returned**.
- A read-only post-attempt `build:list --platform android` returned the existing historical builds and no v0.1.15 build record. No job is queued, no APK exists for v0.1.15, and upload completion must not be described as successful submission.
- No billing/plan upgrade, keystore change or further duplicate retry was made. Retry only after the EAS-reported reset has passed, then verify the returned ID with `build:view` and stop at QUEUED/IN_PROGRESS.

---

## Previous source release attempt — 2026-11-30 (v0.1.15; EAS build not accepted)

- Source metadata is upgraded consistently: package / brand / Expo app version `0.1.15`, Android `versionCode 15`; application ID `com.admissionbd.app`, Expo slug `bd-admission-app`, EAS project ID `16ba69b8-96d7-4856-a197-77acddebe1ec` remain unchanged.
- Local commits: visual integration `4d02468` and version bump `8079a3f` on `feat/ju-final-import-readiness-2026-11-29`.
- Preflight passed: Node `22.23.1`, pnpm `11.10.0`, EAS CLI `27.11.0`, frozen-lockfile install, project:info, asset index and content consistency checks. The existing EAS-managed Android Keystore `Build Credentials 594v98UCsW` was selected and retained.
- EAS `preview` submission compressed a 49.1 MB project archive and completed the upload (`Uploaded to EAS 1m 49s`). EAS then rejected job creation because this Free-plan account had exhausted its monthly Android build allowance. CLI exit code 1; no build ID was returned.
- A subsequent `eas build:list --platform android --limit 10 --json` showed no `0.1.15` record; the newest accepted build remains v0.1.14 (`dccfc882-d3f2-4c94-92b6-7685cdfd4508`). Do not treat upload completion as build acceptance. No APK was produced and no cloud build is queued.
- EAS reported the Free-plan allowance resets on **2026-12-01**. Re-run the canonical preview submission from the same committed source after the allowance resets, then verify the new build ID with `build:view`. No paid plan change or billing action was made; no duplicate build was submitted.

---

## Current Android preview — 2026-11-29 (v0.1.14; FINISHED, installed and owner-checked)

- Release metadata: app / brand / package `0.1.14`, Android `versionCode 14`; application ID `com.admissionbd.app`; existing Expo slug, EAS project ID `16ba69b8-96d7-4856-a197-77acddebe1ec` and EAS-managed Android signing identity are retained.
- Release scope: targeted Issue Report bottom-sheet bottom-gap fix from `ad56158` (UI-only) and version metadata bump. No question content, database/schema, scoring logic or dependencies changed for this release-preparation step.
- Automated source gates on Node 22.23.1: frozen-lockfile install, resolved Expo config, TypeScript, full ESLint, `git diff --check`; full test suite **334 total / 333 passed / 0 failed / 1 skipped** (the unavailable external RU-V ASPECT staging test). The focused Issue Report tests also pass 10/10.
- EAS Android preview build `dccfc882-d3f2-4c94-92b6-7685cdfd4508` reached **FINISHED**. Fresh `build:view` verification on 2026-11-29 confirmed platform `ANDROID`, profile `preview`, distribution `INTERNAL`, app version `0.1.14`, build version `14`, and application ID `com.admissionbd.app`. Completed at 05:17:14 Asia/Dhaka. [Open EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/dccfc882-d3f2-4c94-92b6-7685cdfd4508).
- Archive upload: 38.2 MB; EAS reported `Uploaded to EAS 1m 20s`. Existing EAS-managed Android Keystore `Build Credentials 594v98UCsW` was reused; no credentials were created, reset or rotated.
- **[Download the v0.1.14 APK](https://expo.dev/artifacts/eas/h88cTwcEB06zeI78bAEoaKCHha8bKBb0_xzFXQn1PnM.apk)**. EAS artifact expiry: 2026-12-13 at approximately 04:56 Asia/Dhaka. This is an internal preview APK, not a production AAB.
- Owner installed the APK and reports all checks performed pass, including the Issue Report bottom-gap issue no longer being observed. UI-002 is owner-verified/closed. Handset model/OS and detailed test matrix were not supplied; record this as manual smoke QA, not exhaustive visual/accessibility coverage.
- This internal preview is not a Google Play release.

---

## Previous Android preview — 2026-11-22 (v0.1.12; built, installed and owner-checked)

- Release metadata: Expo app / brand / package `0.1.12`, Android versionCode `12`; application ID `com.admissionbd.app`; EAS `preview` / `INTERNAL` APK. Existing Expo slug, EAS project ID `16ba69b8-96d7-4856-a197-77acddebe1ec` and EAS-managed Android signing identity are retained.
- Feature scope: CU Bangla catalogue localization, Profile shortcut ordering, local question issue reports (SQLite v13), Profile list/detail/edit/delete, privacy-bounded versioned JSON export and native Android Sharesheet. Report action remains distinct from Standard Exam Flag for review.
- Automated source gates passed on Node 22.23.1: full tests 318/318, focused tests 54/54, TypeScript, lint, Expo install check, `git diff --check` and Expo Doctor 21/21.
- EAS build `32339eb3-cef2-45fa-b268-2917fecd82be` reached **FINISHED** on 2026-11-22 at 05:52:33 UTC / 11:52:33 Asia/Dhaka. Platform ANDROID, profile `preview`, distribution `INTERNAL`, app version 0.1.12, build version 12, application ID `com.admissionbd.app`. [Open EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/32339eb3-cef2-45fa-b268-2917fecd82be).
- **[Download the v0.1.12 APK](https://expo.dev/artifacts/eas/TMGMPfAQMCOrlZ4hKHmZSx-iDDCLjN57_FwM5zGA66Y.apk)**. The artifact is an internal preview APK, not a production AAB or Google Play submission. EAS artifact expiry is 2026-12-06 at approximately 11:37 Asia/Dhaka.
- Owner confirms the APK was installed and the app was checked on-device; the question-report feature works as expected. This is owner-reported manual QA; the exact handset/Android version and exhaustive case matrix were not supplied.
- Open non-blocking runtime observation: a short delay is noticed while WhatsApp prepares a report passed through Android Sharesheet. The report flow works as checked; the phase and elapsed time are unknown. Track [RUNTIME-001](RUNTIME_ISSUES.md) before attributing the delay to app code.

---

## Canonical build procedure

**Canonical repeatable procedure:** [ANDROID_BUILD_GUIDE.md](ANDROID_BUILD_GUIDE.md). Use it for future EAS Android builds from this workspace. It documents the verified Node/EAS CLI versions, exact pseudo-TTY submission command, how to distinguish hidden non-TTY progress from a real upload failure, how to verify EAS acceptance and when to stop monitoring.

---

## Previous completed preview — 2026-11-19 (v0.1.11; built and owner-tested)

- Release metadata: Expo app / brand / package version **0.1.11**, Android **versionCode 11**; application ID `com.admissionbd.app`; EAS `preview` / `INTERNAL` APK. The existing Expo slug, EAS project ID and EAS-managed Android signing identity are retained.
- Content: includes CU A Unit Science (26 papers / 2,558 questions / 11,397 options / 68 sources) and the existing RU/JU/HSTU/DU/ASPECT content. Combined generated seed contains 231 entries / 16,407 question rows; Varsity catalogue contains 230 packs / 14,579 questions. CU's original University website PNG is included.
- Versioned source gates passed on Node 22.23.1: 301/301 tests, typecheck, lint, content check (231 / 16,407), pack validation (230 / 14,579; 0 errors / 5,536 warnings), question assets (65 / 66 refs), resolved Expo config and `git diff --check`. EAS CLI 27.10.0 confirms the existing project identity.
- Target: EAS Android `preview` / `INTERNAL` APK. This is not a production AAB or Google Play submission. The v0.1.10 APK predates CU and is not the artifact to install for CU QA.
- EAS created Android preview build `8aa4643c-e312-4a0b-af08-9b3f7779b68c` on 2026-11-19. The owner confirms the build completed, installed the APK on an Android device, and checked the app successfully. [Open the EAS build page / APK](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/8aa4643c-e312-4a0b-af08-9b3f7779b68c). This is an owner-reported manual smoke check; handset model/OS and exhaustive screen/accessibility coverage were not recorded. The build is an internal preview, not a production AAB or Google Play release.

## Previous preview — 2026-11-18 (v0.1.9; built and owner-tested)


- Release metadata: Expo app/brand version **0.1.9**, Android **versionCode 9**; application ID `com.admissionbd.app`; EAS `preview` / `INTERNAL` APK. Resolved Expo config was checked and reports exactly these values and the existing EAS project ID.
- EAS Android preview build `5cdcf931-9b67-46f2-9038-47bb7e144c40` completed successfully (**FINISHED**). [Open EAS build page to download/install the APK](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/5cdcf931-9b67-46f2-9038-47bb7e144c40).
- Owner-reported Android QA: the owner manually installed and ran this APK and reports that everything checked is working normally; no issue is currently reported. The owner will record any issue discovered during continued use. Handset model/OS and exhaustive per-screen/accessibility coverage were not recorded, so this is a successful manual smoke check, not a claim of exhaustive QA.
- Automated gates on Node 22.23.1: full suite **301/301**, TypeScript, ESLint, content check (159 packs / 9,600 questions), asset check (20/20), ASPECT attestation check, pack validation (0 errors / 5,085 warnings), resolved Expo config and `git diff --check` pass.
- Release-preparation changes were limited to test expectations, version metadata and documentation; no app/runtime logic, question pack, generated seed, asset, dependency or EAS credential changed. This build is an internal preview, not a Google Play production release.


## Previous completed preview — 2026-11-17 (v0.1.7)

- Release metadata: app/brand version **0.1.7**, Android **versionCode 8**; application ID `com.admissionbd.app`; EAS `preview` / `INTERNAL` APK.
- EAS preview build `f1584fb8-0be9-4398-a314-d0fc21507603` is **FINISHED** (completed 2026-11-17 17:41:42 Asia/Dhaka); [build page / logs](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/f1584fb8-0be9-4398-a314-d0fc21507603). [Download installable APK](https://expo.dev/artifacts/eas/2wSz5i5tBMwbqy5BPwu3CAUXn6cJrXmx6fvZZwp6DYU.apk) (121,037,466 bytes (~115.4 MiB); expires 2026-12-01 17:21 Asia/Dhaka). APK endpoint returned HTTP 200. Existing EAS-managed Android keystore was reused. Physical-device installation/Library visual QA and Play Store production release are not yet claimed.

## Previous preview — v0.1.6 (2026-11-13)

- App/package/brand version: **0.1.6**; Android **versionCode 7**.
- Application ID: `com.admissionbd.app`; EAS account/project: `sk_king13` / `16ba69b8-96d7-4856-a197-77acddebe1ec`.
- Target: EAS `preview` profile, `INTERNAL` distribution, Android APK. Production remains configured for AAB and is not requested.
- Existing v0.1.5 / code 6 build `35d0f228-a328-4e1c-898d-a853445b00ee` is FINISHED but contains the previous source; do not install it as the Home Hero fix candidate. APK: https://expo.dev/artifacts/eas/J56SlEhV00jiqA1bmUe6BhQfFLExyGH5UASE5wkprnw.apk.
- Final local gates on Node 22.23.1: 240/240 tests, TypeScript, lint, content check (217 packs / 13,609 questions), Expo public config and Android no-bytecode export pass. Native EAS build and owner-reported installation/runtime verification are complete; no Play Store production AAB or rollout is claimed.
- EAS Android preview build `dcf1b743-ea08-4d27-b01f-82fe26374ffa` is **FINISHED** (2026-11-13 11:50:33 UTC / 17:50:33 Asia/Dhaka); https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/dcf1b743-ea08-4d27-b01f-82fe26374ffa. APK: https://expo.dev/artifacts/eas/YQKciJKyuDUM1AJVS8fRe3xqjnNz-k0xvT0MjSe7bD8.apk. The existing EAS-managed Android keystore was reused; no credential rotation.
- Owner QA: the owner has installed and run v0.1.6 and reports all previously raised issues fixed, with no current outstanding app issue. This is owner-reported; exact handset/OS and exhaustive per-screen coverage were not recorded. Keep a disposable device/profile for destructive fresh-install tests.

## Historical first-preview build procedure (v0.1.0-preview.1)

The command below records the original first-preview submission. For all future builds, follow the current pseudo-TTY workflow in docs/ANDROID_BUILD_GUIDE.md instead.

```sh
source "$HOME/.nvm/nvm.sh"
nvm use 22.23.1
EAS_NO_VCS=1 EAS_SKIP_AUTO_FINGERPRINT=1 pnpm dlx eas-cli@latest build --platform android --profile preview --non-interactive --no-wait
```

The `preview` profile uses internal distribution and creates an installable APK. `EAS_NO_VCS=1` uses the project directory instead of EAS's temporary shallow Git clone; `EAS_SKIP_AUTO_FINGERPRINT=1` bypasses the known host fingerprint issue. Use this workaround only where required. The `eas-build-pre-install` hook regenerates the ignored SQLite seed from tracked canonical packs before Expo prebuild. Node 22.23.1 is pinned in `eas.json`.

---

## Historical v0.1.4 incident and candidate (superseded)

- v0.1.3 / Android versionCode 4 was built and its embedded SQLite seed was integrity-checked, but the owner-reported phone test fails at **Importing question library**. Treat that APK as a failed runtime candidate, not as release-ready.
- The source fix is v0.1.4 / Android versionCode 5. It corrects the SQLite sidecar destination from raw filesystem path to an Expo file:/// URI, uses Expo FileSystem legacy native copy for Android resource-aware copying and displays the underlying error on the retry screen.
- Automated verification is complete. EAS v0.1.4 preview build 040c75b2-0bbd-47b5-b859-cdb7f179f968 completed successfully (FINISHED) on 2026-11-05 at 14:59:43 UTC / 20:59:43 Asia/Dhaka. Build metrics: queue 23m07.529s, worker build 18m48.733s (Gradle phase 17m19.883s), total 42m00.902s. App version 0.1.4, Android versionCode 5, application ID com.admissionbd.app. APK: https://expo.dev/artifacts/eas/ePmli5F3NH4vc9q1RupboKmJbt2FxkI8YdjbMW54-Jo.apk (~112 MiB; 117,408,124 bytes). APK SHA-256: 980cdfdd216ac588148b8d78a079df6660143a35f793d543b24fc25d8bfab670. The embedded assets/content_seed.db is 23,724,032 bytes; its SHA-256 1f26f2eb1ad59b2d3dee7272908bc1e91476452dc1c1035dfb06a60785fbf32e exactly matches the generated source seed. ZIP integrity passed, SQLite quick_check is ok, user_version=5, and foreign_key_check reports zero violations. Seed catalogue counts: 217 exam papers/packs, 13,609 questions, 54,436 options, 217 question batches. User-owned bookmarks, profiles and practice-session tables are empty in the bundled seed as expected. Expo Doctor: 20/21 checks passed; only an SDK patch-version mismatch across five Expo packages failed. This did not block prebuild, Gradle or APK creation. Align patches and rerun Doctor in a separate maintenance pass. The owner has now installed and verified v0.1.4 on a physical phone and reports that everything works as expected. The original v0.1.3 first-import issue is considered resolved for this candidate. The subtle loading-to-home square flash and Expo Doctor patch alignment are tracked as non-blocking follow-ups in docs/QA_CHECKLIST.md.
- Keep the existing app installed when updating. Do not uninstall or clear app storage; the package ID and EAS-managed signing identity are unchanged.

Last updated: 2026-12-04 (EAS Preview Store environment guidance added; current submission procedure remains in ANDROID_BUILD_GUIDE.md)

## Release configuration

- App: **BD Admission**
- Android application ID: `com.admissionbd.app`
- Expo slug: `bd-admission-app`
- Expo account/project: `@sk_king13/bd-admission-app`
- EAS project ID: `16ba69b8-96d7-4856-a197-77acddebe1ec`
- Current preview: v0.1.12 / Android versionCode 12, EAS build 32339eb3-cef2-45fa-b268-2917fecd82be (IN_PROGRESS when verified on 2026-11-22 05:38 UTC). Current EAS build page: https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/32339eb3-cef2-45fa-b268-2917fecd82be. The previous v0.1.11 / code 11 build is the last completed and owner-tested APK; v0.1.12 device QA is pending. Prior v0.1.10 and v0.1.9 releases are historical. v0.1.3 / code 4 is superseded after the owner-reported first question-library import failure; the v0.1.4 fix resolved that historical issue.
- Build profiles: `preview` (installable APK) and `production` (Play Store AAB).
- GitHub Actions CI workflow: `.github/workflows/ci.yml`.

The EAS project is initialized and linked to the app config. The v0.1.3 / code 4 seed-based APK passed package-integrity checks but failed during the owner's physical-phone question-library import. The v0.1.4 / code 5 source fix was built successfully, its embedded seed passed integrity checks, and the owner has since verified the app on a physical phone. The two remaining notes are non-blocking follow-ups in docs/QA_CHECKLIST.md. Production AAB and Google Play rollout are not complete.

## Prerequisites

Use Node 22.23.1 and pnpm 11.10.0 from the repository's `.nvmrc` and package configuration:

```sh
source "$HOME/.nvm/nvm.sh"
nvm use 22.23.1
pnpm install --frozen-lockfile
```

Use the pinned, validated EAS CLI through pnpm so an old globally installed `eas` binary does not block current project configuration:

```sh
pnpm dlx eas-cli@27.11.0 login
pnpm dlx eas-cli@27.11.0 project:info
```

The project must remain linked to the EAS account above. Do not commit EAS auth tokens, Android keystores, service-account JSON, or other credentials.

### Build-time Store environment (reviewed 2026-12-04)

The current app build intentionally bundles no production question/book content. A content-enabled fresh-install APK therefore needs the signed Store's **public** catalogue URL and public verification key at build time. The app remains usable offline after content is installed; an unconfigured Store only removes the in-app catalogue/download path.

The preview profile uses internal distribution and explicitly selects the EAS **preview** environment. As of 2026-12-04, EXPO_PUBLIC_STORE_BASE_URL and EXPO_PUBLIC_STORE_PUBLIC_KEYS are configured and remotely verified in Preview only; they point to the signed Neon development Store (bd-admission-dev-2026). Production EAS variables remain unset because the production object bucket is empty. EXPO_PUBLIC_TELEGRAM_REPORT_URL is not yet configured; add it only after tgreports is deployed and a Telegram send test is approved. To re-check current values stored on Expo (names only; do not dump plaintext values):

```sh
pnpm dlx eas-cli@27.11.0 env:list --environment preview
```

Confirm both `EXPO_PUBLIC_STORE_BASE_URL` and `EXPO_PUBLIC_STORE_PUBLIC_KEYS` exist in that Preview environment and match the intended signed catalogue. The values are public client configuration and can use plaintext visibility. If missing, add them through the Expo dashboard or EAS CLI, for example:

```sh
pnpm dlx eas-cli@27.11.0 env:set --name EXPO_PUBLIC_STORE_BASE_URL --value '<public-catalogue-url>' --environment preview --visibility plaintext
pnpm dlx eas-cli@27.11.0 env:set --name EXPO_PUBLIC_STORE_PUBLIC_KEYS --value '<public-key-json>' --environment preview --visibility plaintext
```

Set `"environment": "preview"` explicitly on `build.preview` in eas.json as a configuration-hardening step so the profile's intended environment is visible in source. EAS cloud workers use Expo-hosted environment variables; a local `export` alone does not prove that those values are present in the cloud build environment. Never expose the private signing key, Neon credentials, object-storage credentials or Telegram bot token in `EXPO_PUBLIC_*` variables. Configure `EXPO_PUBLIC_TELEGRAM_REPORT_URL` only after the relay is deployed and its real-delivery setup is verified.

Official guidance: https://docs.expo.dev/eas/environment-variables/usage/ and https://docs.expo.dev/eas/environment-variables/faq/.

## First preview APK — build and published artifact (v0.1.0-preview.1)

Historical note: this was the first-preview command, before the non-TTY progress issue was diagnosed. For every new build, use the current ANDROID_BUILD_GUIDE.md procedure with a pseudo-terminal and the pinned EAS CLI.

Start the historical first cloud build from the project root:

```sh
pnpm dlx eas-cli@latest build --platform android --profile preview
```

The first build may ask EAS to create or configure Android signing credentials. Prefer EAS-managed Android credentials and retain them in the EAS account. Do not replace/reset the keystore between builds.

The `preview` profile uses internal distribution and `android.buildType: apk`. Before EAS installs packages or runs Expo prebuild, the `eas-build-pre-install` hook runs `node scripts/build-content.mjs --ensure` to regenerate the ignored SQLite seed from tracked source packs. This timing is required because the expo-asset config plugin copies the .db file during native prebuild. The builder uses only Node built-ins and repository-local modules, so it does not depend on installed packages. Node 22.23.1 is pinned in `eas.json`. Custom/non-EAS build flows must run `pnpm content:ensure` before Expo prebuild/Metro/Gradle bundling. The first preview build completed with EAS build ID `d5e516cd-eefe-44f4-866d-b440ef188da9`. On this ARM/NetHunter host, the build upload required the no-VCS/fingerprint workaround documented below.

```sh
EAS_NO_VCS=1 EAS_SKIP_AUTO_FINGERPRINT=1 pnpm dlx eas-cli@latest build --platform android --profile preview
```

`EAS_NO_VCS=1` uses the project folder rather than EAS's temporary Git shallow clone; `EAS_SKIP_AUTO_FINGERPRINT=1` skips the fingerprint computation that stalled after the successful upload on this host. Use this workaround only where needed. The successful build is visible in the [EAS Builds dashboard](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds). The generated APK was uploaded to the GitHub pre-release [`v0.1.0-preview.1`](https://github.com/itssourov13/bd-admission-app/releases/tag/v0.1.0-preview.1) and installed/checked on a physical Android phone by the owner. The release is a preview, not a Play Store production release.

## Previous seed-based preview — v0.1.3 (EAS build finished; owner-reported runtime failure)

- App/brand/package version: `0.1.3`; Android `versionCode 4`; application ID: `com.admissionbd.app`.
- EAS profile: `preview`, internal distribution, Android APK. EAS account `sk_king13`; project ID: `16ba69b8-96d7-4856-a197-77acddebe1ec`.
- Includes the SQLite seed startup, compact manifest, public Expo Asset/File sidecar copy, integrity validation and lifecycle-aware resume alongside the profile/math/exam-rule correctness changes.
- EAS build ID: `37cb93c4-74d3-4cca-a708-8b6ee3e01bfd`; status: **`FINISHED`**, completed **2026-11-05 13:32:51 UTC / 19:32:51 Asia/Dhaka**. [Open the EAS build/install page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/37cb93c4-74d3-4cca-a708-8b6ee3e01bfd) or [download the APK](https://expo.dev/artifacts/eas/GbpVc5weeTUfrjGYtI-rQmizgW6eGG52y1xPM2kDdr8.apk) (~112 MiB).
- Artifact inspection: APK contains `assets/content_seed.db` (23,724,032 bytes). The asset was extracted and its SHA-256 matched the generated source seed; ZIP CRC passed; SQLite `quick_check` is `ok`, foreign-key issues `0`, schema v5, 217 packs / 13,609 questions. This validates packaging/integrity, not the on-device `Asset.downloadAsync` + `File.copy` runtime path.
- EAS Expo Doctor reported 20/21 checks because five Expo SDK patch packages (`expo`, `expo-asset`, `expo-constants`, `expo-router`, `expo-splash-screen`) were one patch behind the recommended versions. The build continued through prebuild/Gradle and reached `FINISHED`; align these patch versions in a follow-up maintenance pass.
- The owner later installed v0.1.3 and reported failure at first question-library import. The replacement v0.1.4 must be tested on the phone; this build host has no ADB or connected Android device.

## Previous correctness preview — v0.1.2 (pre-seed; historical)

- App/brand/package version: `0.1.2`; Android `versionCode 3`; application ID: `com.admissionbd.app`.
- EAS profile: `preview`, internal distribution, Android APK. EAS account `sk_king13`; project ID: `16ba69b8-96d7-4856-a197-77acddebe1ec`.
- Includes the 2026-11-05 correctness implementation: profile display-name persistence, accessible display-only math rendering, exact-paper exam-rule/scoring safeguards, partial official rule facts and the read-only question-quality audit. It predates the seed-based startup changes now on the working branch and does not verify the generated SQLite asset import.
- EAS build ID: `af78b85f-7a2b-4fba-b693-532c7d218f8b`; status: **FINISHED**; started **2026-11-05 12:44:49 +06:00** and finished **2026-11-05 13:00:01 +06:00**.
- [Open the Expo EAS build/install page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/af78b85f-7a2b-4fba-b693-532c7d218f8b) or [download the v0.1.2 APK](https://expo.dev/artifacts/eas/CaI6tX3jbyvV5ghfjc0gxU_D4-U1oSlfWHD9M_4DaVY.apk).
- **Physical-device QA remains pending.** Install over the prior app without clearing its data to exercise the update/migration path; use a disposable profile/device for destructive fresh-install checks.

## Previous preview APK — v0.1.1 (historical; superseded by v0.1.2 source)

The previous internal preview build was **`0.1.1` / Android `versionCode 2`**. It includes the branded startup/setup UI and the current JU/HSTU verified and unverified question banks. EAS build ID: `b4745dc4-0069-4a86-bb5b-234e5f377dfd`. EAS status is **`FINISHED`** (completed **2026-11-01 12:19:53 +06:00**). Open the [Expo EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/b4745dc4-0069-4a86-bb5b-234e5f377dfd) with the owner account and tap **Install**, or [download the APK directly](https://expo.dev/artifacts/eas/D9pljPNWvlCv1Z9QPKhyeDs0OKW8T5Bo-CmM53iFC30.apk). The preview profile is internal distribution and created an installable APK. The old `v0.1.0-preview.1` GitHub asset is historical and does not include this newer UI/content.

The `0.1.1` build reuses the existing EAS-managed Android keystore and retains application ID `com.admissionbd.app`; Android `versionCode` was incremented from `1` to `2` for upgrade installation. No GitHub release was created for this internal build. The Expo build page indicates expiry on **2026-11-15 12:05 +06:00**. Physical-device install/update QA is still required.

To reproduce the cloud build from the same source branch:

```sh
source "$HOME/.nvm/nvm.sh"
nvm use 22.23.1
pnpm install --frozen-lockfile
EAS_NO_VCS=1 EAS_SKIP_AUTO_FINGERPRINT=1 pnpm dlx eas-cli@latest build --platform android --profile preview
```

Install the generated APK on the Android device. Installing over the existing app exercises the returning-install path and should retain the local database. The current EAS build link is scheduled to expire on **2026-11-15 12:05 +06:00**; install it from the Expo build page before expiry. For a genuine empty-database first-install check, use a disposable device/profile. Uninstalling the app or clearing its storage deletes the local profile, bookmarks, practice sessions, answers and history; do not clear the primary installation without accepting that loss.

Device checks: native splash transitions to the setup UI without a blank frame; Bangla and English copy render; stage/progress updates as packs are processed; completion opens Home; initial setup works in airplane mode; retry appears after an initialization/import failure; an update on an existing installation preserves local data; short screens, Reduce Motion and accessibility labels remain usable. Record device/OS and observed timings separately. The no-bytecode export in `docs/QA_CHECKLIST.md` is not an APK build or a substitute for this device check.

## Production AAB — Google Play

After preview APK installation and physical-device QA are complete:

```sh
pnpm dlx eas-cli@latest build --platform android --profile production
```

The `production` profile produces an Android App Bundle (AAB), suitable for Google Play upload. It is not directly installable like an APK. Check the generated artifact and resolved target SDK against the Play Console requirements in effect at the actual submission date.

Play Store submission also requires a configured Play Console app, listing assets, privacy/data-safety declarations, a privacy policy, signing setup and any account-specific testing/access requirements. Configure and review those separately before using EAS Submit.

## GitHub Releases

Use **GitHub Releases**, not GitHub Packages, for downloadable app binaries.

### Publish the v0.1.9 Android preview

After the owner pushes this verified branch and merges it into the repository's default branch, create the GitHub release from the merged default-branch commit:

- Repository: `itssourov13/bd-admission-app`
- Release title: **BD Admission v0.1.9 — Android Preview**
- Tag: `v0.1.9` (create a new tag on the merged default-branch commit)
- Target: the default branch after the merge (currently expected to be `main`)
- Mark **Set as a pre-release**.
- Download the APK from the [v0.1.9 EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/5cdcf931-9b67-46f2-9038-47bb7e144c40), rename it `BD-Admission-v0.1.9-android.apk`, and attach that APK as the release asset. This preview uses the EAS `preview` profile and creates an installable APK; an AAB is not needed for this preview.
- Generate and publish the checksum beside the asset: `sha256sum BD-Admission-v0.1.9-android.apk`. Copy the actual output; do not handwrite or assume the hash.
- Suggested release notes: ASPECT Library collection and session-based question sets; Flash, Browse and Custom Practice entry points for supported sessions and sets; verified-question eligibility and source-conflict safeguards. State that the owner manually installed and ran the APK, and that automated tests passed 301/301.
- Include build identity: app version 0.1.9; Android versionCode 9; package `com.admissionbd.app`; Expo SDK 57; EAS profile preview (INTERNAL APK); build `5cdcf931-9b67-46f2-9038-47bb7e144c40`. Label it a preview, not a Google Play production release.

Do not create the release tag from the pre-merge feature-branch state. The owner handles push and merge; documentation work does not publish the GitHub release.

The first Android preview has already been published:

- Release: [BD Admission v0.1.0 Preview 1](https://github.com/itssourov13/bd-admission-app/releases/tag/v0.1.0-preview.1)
- Tag: `v0.1.0-preview.1` (GitHub `prerelease: true`)
- Published: 2026-10-31 04:16:28 +06:00
- APK: [BD.Admission.v0.1.0.apk](https://github.com/itssourov13/bd-admission-app/releases/download/v0.1.0-preview.1/BD.Admission.v0.1.0.apk)
- Size: 112,443,213 bytes (107.2 MiB)
- SHA-256: `da7f928827ae6945eddebedc817dabe2c9b0467240dc0d59ec4a0170d0a14f9d`

For future releases, create a new version tag, write release notes and attach the matching APK (and AAB only when appropriate). Include a SHA-256 checksum for distributed artifacts. Never attach signing keystores, credentials, environment files or service-account keys.

## GitHub Actions CI

`.github/workflows/ci.yml` runs on pushes to `main`, pull requests targeting `main`, and manual `workflow_dispatch`. It performs:

1. Frozen pnpm dependency install.
2. Build the bundled SQLite seed, run the read-only content/seed integrity check and ensure the generated manifest is clean.
3. Automated tests, TypeScript and ESLint.
4. Public Expo config validation.
5. Android JavaScript bundle export with `--no-bytecode`.

The CI workflow does not build an APK/AAB and does not need an Expo token. PR #2 (`chore/ci-eas-android-build-2026-10-31`) was merged into `main` at `3aa125d4e12cdca1702f976f20c1f60a765923d1`. The [pull-request CI run](https://github.com/itssourov13/bd-admission-app/actions/runs/41109514896) and [main push CI run](https://github.com/itssourov13/bd-admission-app/actions/runs/41109555081) both completed successfully. The CI job omits `expo doctor` because that check can fail on transient Expo API/network fetches; run it separately when needed.

## Production release gates still open

- [x] EAS preview APK build completed and published as GitHub pre-release `v0.1.0-preview.1`.
- [x] Owner-confirmed installation and physical Android smoke verification of the preview APK. The owner reported normal operation; the first load took about one minute and subsequent opens about 2–3 seconds. Detailed step-by-step results are recorded as owner-reported, not instrumented QA evidence.
- [ ] Build and inspect the production AAB using the `production` profile.
- [ ] Confirm the final production display name and Play Console app identity.
- [ ] Prepare the Play Console listing, final store screenshots/graphics, privacy policy and data-safety declarations.
- [ ] Verify target API and account-specific testing/access requirements at the actual submission date.
- [ ] Complete Play Console submission/review and production rollout.

The GitHub preview release is not a Play Store production release. A no-bytecode JavaScript export or CI run alone does not replace native APK installation and physical-device QA; those preview steps have now separately been completed.
