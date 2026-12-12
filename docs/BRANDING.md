# Branding guide

## Current provisional identity

The product identity is centralized in brand.config.json:

- Display name: **BD Admission** (provisional; final name awaits owner decision).
- Slug: bd-admission-app.
- Android application ID / iOS bundle identifier: com.admissionbd.app.
- Deep-link scheme: bdadmission.
- Version: 0.2.3 (Android `versionCode 23`); see `brand.config.json`, `package.json` and `app.config.js` for the current values.
- Bangla tagline: ভর্তি প্রস্তুতি, আত্মবিশ্বাসের সাথে
- English tagline: Prepare smarter. Move forward.

## Visual direction

The visual identity is academic and admission-focused: deep navy for trust/focus, emerald green for progress and restrained gold accents for achievement. The custom mark combines an open book, a rising progress path and a star. It is intentionally distinct from the original ScholarHub wordmark and artwork.

## Single source of truth

brand.config.json owns the app name, slug, scheme, application ID, taglines and palette. app.config.js uses it for Expo identity and asset references; src/brand.ts, src/theme.ts and tailwind.config.js read the same configuration. Change the central JSON rather than scattering branding values across screens.

Palette anchors:

- Navy: #14243A
- Emerald / primary brand: #16866A
- Gold accent: #E8AB35
- Body background: #F5F7FA
- Surface: #FFFFFF

## Local assets

| Asset | Purpose |
|---|---|
| assets/brand/app-icon.png | 1024×1024 launcher/store icon |
| assets/brand/adaptive-icon.png | Transparent Android adaptive foreground |
| assets/brand/splash-icon.png | Transparent splash lockup: mark + brand name (regenerate after a rename; name from `brand.config.json`) |
| assets/brand/logo-mark.png | Bundled in-app logo mark |
| assets/brand/brand-mark.svg | Editable vector master |

Assets are stored locally and do not require remote images during rendering.

## README preview showcase

The README uses five branded portrait panels in `docs/assets/showcase/` plus the banner `docs/assets/brand/readme-banner.png` (1600×560 PNG). Each panel is **900×1800 JPEG** and shows one genuine runtime capture (status bar removed) in a plain phone frame on the navy brand background, with the Fraunces headline and Manrope eyebrow used by the app. The generator is `scripts/readme-showcase.py`; the source-to-output mapping, sizes, audit of rejected captures and limitations are in [README_VISUALS.md](README_VISUALS.md).

| File | Runtime screen |
|---|---|
| `01-home.jpg` | Home with the intentional empty catalogue and Open Store entry point |
| `02-store.jpg` | Store offline shelf and installed collections |
| `03-publications.jpg` | Publisher page (ASPECT) |
| `04-flash.jpg` | Flash Question |
| `05-standard-exam.jpg` | Standard Exam |

No device-store listing pack exists yet; these files are README artwork only. Google's guidance recommends at least four 1080px-or-higher screenshots for store surfaces, so capture dedicated genuine screens before preparing Play Console assets. See [Google Play preview-asset guidance](https://support.google.com/googleplay/android-developer/answer/9866151).

## Naming and future changes

The name remains provisional. When the owner chooses the final name, update brand.config.json, then re-check the Expo config, app label, documentation and store assets. The icon mark contains no embedded text, so it can remain unless the visual direction changes.

Changing applicationId after a native build changes the app identity; generate and install a new native binary after any such decision.

## Verification status

- [x] Central brand config resolves through expo config.
- [x] Expo Doctor passed 21/21 checks during the 2026-10-28 verification pass.
- [x] The Android JavaScript bundle exported successfully with --no-bytecode.
- [ ] Launcher icon and splash appearance have not been separately recorded as a focused visual QA result.
- [x] Owner-reported physical-device installation and smoke verification completed for the preview APK. Detailed per-control visual measurements were not separately recorded.
- [ ] Product display name remains provisional.
- [ ] Final Play Console listing assets/screenshots have not been finalized; the five README showcase panels are not a complete store listing pack.
