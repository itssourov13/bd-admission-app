# ASPECT Master QB 2026 — Visual Asset Integration Report

**Date:** 2026-11-30
**Repository:** `/home/kali/gpt-workspace/bd-admission-app`
**Branch:** `feat/ju-final-import-readiness-2026-11-29`
**Base HEAD:** `b20a45206dd3e6078b4fa17ea4d4083001b994b4`
**Delivery state:** Integrated and host-validated; v0.1.15 installed-device overall smoke QA is owner-reported PASS (2026-12-01). Individual visual-placement and airplane-mode coverage are not exhaustively recorded.

## Outcome

Integrated the 668 regenerated lossless WebP files as bundled, local application assets. Question records and their answer/content/explanation verification metadata were not rewritten. Runtime placement is applied through a question-ID keyed overlay when question views are loaded.

The six suspicious option placements remain held and are not attached to incorrect option rows. Their six binary WebP files remain in the asset tree and Metro asset bundle.

## Asset and placement accounting

| Item | Result |
|---|---:|
| WebP files copied into app asset tree | 668 |
| WebP checksums verified against overlay metadata | 668/668 |
| Runtime placed assets | 662 |
| Held assets (unassigned) | 6 |
| Questions with runtime placement references | 543 |
| Source visual-dependent question set | 544 |
| Stem placements | 297 |
| Option placements | 128 |
| Explanation placements | 237 |

The difference between 134 candidate option placements and 128 runtime option placements is the six intentionally held images. `ASP-CHEM2-C02-P379-RU-09` has all four option images held because numeric options do not support those Fischer-projection placements. For `ASP-CHEM2-C02-P409-CoU-01`, A/D are held and B/C retain provisional option placements.

The rest of the 232 medium/low-confidence dossier mappings were not sent through another manual source-book review. They remain provisional; integration is not a scientific or pedagogical certification.

## Implementation

- Runtime images: `data/question-packs/assets/aspect-master-qb-2026/`
- Placement metadata: `data/asset-overlays/aspect-master-qb-2026.json`
- Staging utility: `scripts/stage-aspect-master-qb-visuals.mjs`
- Overlay logic: `src/services/assetOverlay.ts`
- Overlay generated module: `src/content/questionAssetOverlays.ts`
- Metro static asset registry: `src/content/questionAssets.ts`
- Index and overlay validation: `scripts/lib/asset-index.mjs`, `scripts/build-question-assets.mjs`
- Question view integration: `src/repositories/content.ts` applies the overlay in `loadQuestions`.

SVG masters and PNG reference exports remain in the external visual-reconstruction workspace, not in the runtime asset directory. The app bundle uses WebP only. Option assets are matched by option ID, never by array order. Held files are indexed/bundled but omitted from question placement references.

`app/browse.tsx` loads rows through `loadQuestions` and renders `QuestionCard`. The card sends stem and option asset paths to `QuestionFigures` without a verification/practice-gate condition. Explanation figures follow the existing reveal state and render when either explanation text or an explanation asset exists. This confirms the Browse code path is wired; it is not a substitute for an installed-device screenshot.

## Eligibility and status preservation

The overlay changes only stem, option and explanation asset path lists. The source package and verification/gate fields remain separate from asset visibility.

The real-package integration test checked the v3 package round trip and retained these baseline counts:
- Answer-verified questions: 14,165
- Content-verified questions: 14,104
- Explanation-verified questions: 10,418
- Practice-blocked questions: 1,334
- Practice-eligible questions: 13,230

It also verifies that Browse question views receive mapped visual paths, including blocked records; blocked questions do not enter the tested practice pools or Standard Exam selection, and cannot receive answer submissions in that exam session. A figure-only explanation remains an asset without generating explanation text.

## Verification results

| Check | Result |
|---|---|
| Relevant ESLint files | PASS |
| Existing compatibility suite | 94 passed, 0 failed |
| Targeted integration/library suite | 43 passed, 0 failed |
| TypeScript `npx tsc --noEmit` | PASS |
| `node scripts/build-question-assets.mjs --check` | PASS |
| Asset index | 735 assets; 730 refs; 729 unique refs; 6 held |
| Overlay checksum/placement check | 543 questions; 668 asset records verified |
| `node scripts/build-content.mjs --check` | PASS; 183 packs, 17,123 questions; 42.12 MiB seed |
| Bundled question-pack validator | PASS; 182 packs, 15,295 questions; 0 errors, 709 warnings |
| `git diff --check` | PASS |
| Android Metro export | PASS with `--no-bytecode` |

The Android export's Metro manifest lists exactly 668 WebP assets. All 668 exported asset files exist; total WebP payload is 11,258,552 bytes (about 10.74 MiB). Export output is under `/tmp/aspect-final-android-export` and is a temporary verification artifact, not a release build.

A normal bytecode-generating Android export previously stopped in the local `hermesc` binary with `SIGILL`. Retrying with Expo's `--no-bytecode` option completed successfully without changing app or Expo configuration. This proves Metro bundling and asset inclusion, not a production Hermes build.

## Remaining verification boundary

- `adb` is not installed in the connected Kali environment; no physical Android device or emulator UI session was available.
- The owner subsequently confirmed that the v0.1.15 APK was built, installed and the app checks performed are working. Record this as an overall owner-reported physical-device smoke PASS.
- No handset model/Android version, screenshots, per-question visual checklist or dedicated airplane-mode test cases were supplied. The report does not claim that all 668 files / every placement were individually inspected on-device.
- The 709 package-validator warnings were counted but not individually investigated in this focused task.
- Provisional placement mappings are still not scientific/pedagogical approvals.

## Release version and owner device QA outcome (2026-12-01)

The app/package/brand version is `0.1.15` and Android `versionCode` is `15`. Commits: `4d02468` (visual integration) and `8079a3f` (version metadata). EAS accepted Android `preview` build `367d7ea0-2553-4edf-b4c5-1c8275484294`; the initial `build:view` snapshot returned `IN_PROGRESS` at 2026-12-01 11:30:10 Asia/Dhaka.

The owner subsequently confirmed that the v0.1.15 APK was built and installed and that the app checks performed work correctly. This is an owner-reported overall manual device smoke PASS. No later EAS status payload, artifact URL, device details, screenshot set or individual visual test matrix was captured in this documentation update. The six held option placements and the provisional confidence mappings are unchanged. No Google Play submission or push.

See the current package/media boundary and online-compatibility evidence in `LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md`.

## Changed implementation files

`scripts/build-question-assets.mjs`, `scripts/lib/asset-index.mjs`, `scripts/tests/asset-index.test.mjs`, `scripts/stage-aspect-master-qb-visuals.mjs`, `data/asset-overlays/aspect-master-qb-2026.json`, `data/question-packs/assets/aspect-master-qb-2026/*`, `src/content/questionAssets.ts`, `src/content/questionAssetOverlays.ts`, `src/services/assetOverlay.ts`, `src/repositories/content.ts`, `tests/aspect-visual-integration.test.ts`.

## Post-release QA record

The owner has since confirmed that v0.1.15 was built, installed and passed the app checks performed. The exact device details and case list were not supplied. This report contains no further implementation or architecture direction; the current limitations and unverified online/media compatibility are documented separately in `LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md`.
