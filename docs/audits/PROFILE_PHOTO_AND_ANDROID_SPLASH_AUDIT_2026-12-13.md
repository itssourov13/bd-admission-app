# Profile Photo Confirmation and Android Launch Branding Audit

**Audit date:** 2026-12-13
**Audit type:** Read-only source, screenshot and platform-behaviour audit
**Branch / baseline:** `feat/runtime-benchmark-issue-fixes` at `51e3061`
**Scope:** The two owner-reported observations in `bd-admission-app-data/issues/screenshort/`
**Implementation status:** No application code, native resources, assets, dependencies or runtime configuration were changed.

> **Update 2026-12-13:** both items are implemented (ADR-080), pending owner device verification. The text below describes the state before that change.

## Executive summary

| ID | Owner observation | Audit verdict | Classification |
|---|---|---|---|
| UI-003 | Profile photo crop screen shows `CROP`, not `Save`; pressing it saves the photo. | **Visually confirmed; functional save defect not confirmed.** The crop action is the native editor's confirmation. The app then automatically processes and commits the image to private storage and SQLite. | UX clarity / action-label expectation |
| BRAND-001 | App launch displays only the logo, without `BD Admission` beneath it. | **Confirmed.** The screenshot is the Android native splash, configured with a mark and background only. The app name exists in launcher metadata, but that metadata is not rendered as splash text. | Branding consistency / enhancement |

Neither observation indicates a demonstrated data-loss or startup failure. Both are legitimate polish requests. The most important distinction is that the first is already functionally saved after the crop confirmation, while the second is a limitation of the current native splash presentation and startup policy—not a missing app-name setting.

## 1. UI-003 — Profile photo crop confirmation labelled `CROP`

**Owner evidence:** `profile-pic-save-button-missing.jpg`. The screenshot shows the Android crop editor with a top-right `CROP` action. No separate `Save` action is visible on that screen.

### Source trace

1. `app/(tabs)/profile.tsx` opens the native gallery flow from the Profile photo sheet (`photo.choose()`). The sheet is closed before the picker is launched.
2. `src/services/profilePhotoPicker.ts` calls `ImagePicker.launchImageLibraryAsync()` with `allowsEditing: true` and a square `[1, 1]` aspect. Its documented purpose is to expose the platform's crop UI. When the cropper returns, the app normalizes the image and creates a temporary JPEG in the cache.
3. `src/features/profile/useProfilePhoto.ts` awaits the picker result and, unless it was cancelled, calls `commitProfilePhoto()` automatically. There is no second app-level Save tap in this path.
4. `src/services/profilePhoto.ts` validates the temporary file, copies it into the app-private `profile/` directory, verifies the copied byte size, and then persists the relative path in `user_profile.photo_path`. Only after the new file and database reference are committed does it remove the previous photo. A copy or database failure removes the attempted new file and preserves the previous photo/reference.
5. On successful completion, the hook triggers the success haptic and Profile reload. Cancellation returns without changing the existing photo.

### What the label means

The screenshot's `CROP` control belongs to the native crop editor surfaced by Expo ImagePicker. It confirms the crop/edit operation and returns the edited image to the app; it is not the app's own final persistence button. The app's save/commit work happens after that native action returns.

The installed SDK 57 ImagePicker config plugin exposes crop toolbar colours, including `cropToolbarActionTextColor`; it does not expose a configurable action-label string. Therefore, a simple app-config text substitution is not evidenced by the current supported plugin API. Expo's SDK 57 reference documents `allowsEditing` as the native crop/rotate experience on Android and lists the available crop-toolbar colour properties.

### Verdict

- **Confirmed:** the user sees `CROP` rather than a button explicitly labelled `Save`.
- **Not confirmed:** that the app fails to save the picture. The source path automatically commits after the cropper completes, matching the owner's report that tapping `CROP` saves the photo.
- **Likely root cause:** the visible action is owned by the native crop editor, while persistence is an app-side automatic follow-up. The label describes the immediate crop action, not the complete user journey.
- **Severity:** Low / UX clarity. This is not currently evidenced as a functional blocker.
- **Coverage gap:** the existing tests strongly cover transform planning, successful durable storage, SQLite persistence, replacement ordering, rollback, cleanup and picker permission configuration. They do not assert the native cropper's rendered toolbar label or provide a physical-device visual test of this interaction.

### Possible recommendation (non-prescriptive)

Review the complete photo-selection journey from the user's perspective and decide whether the final confirmation communicates the whole outcome clearly. A coherent experience could retain the native crop semantics with clearer context, or use a different confirmation experience if that better fits the product and platform consistency. There is no evidence that a second Save step is required for data correctness. Any chosen experience should keep cancellation non-destructive, make successful completion apparent, and preserve the current failure-safety behaviour. The implementation approach is intentionally left open.

## 2. BRAND-001 — Native launch screen displays only the brand mark

**Owner evidence:** `app-opening-time-brand-name-missing.jpg`. The screenshot shows the dark launch background and centered open-book/sparkle mark, without a wordmark or text underneath.

### Source trace

1. `brand.config.json` defines the display name as `BD Admission`. `app.config.js` uses this as the Expo app name.
2. Android's `android/app/src/main/res/values/strings.xml` already contains `app_name = BD Admission`. The installed app's Android display-name metadata is therefore present; the screenshot is not evidence that the app name is missing from the application identity.
3. `app.config.js` configures `expo-splash-screen` with a splash image, image width, light background and dark-mode image/background. It does not define a separate title or text field.
4. The generated Android splash theme (`android/app/src/main/res/values/styles.xml`) sets the splash background, `windowSplashScreenAnimatedIcon`, post-splash theme and `icon_preferred`. It does not define a separate brand-name text element or branding image.
5. `src/components/startup/SetupScreen.tsx` already renders the brand mark, `BRAND.name` and the localized tagline together. However, `src/services/startupUiPolicy.ts` and `app/_layout.tsx` deliberately do not mount this full branded setup screen on a normal returning launch. Returning cold launches remain behind the native splash while initialization/readiness work completes; the branded setup UI is reserved for first-run, failure/retry, or a sufficiently slow returning startup.

### Platform behaviour and constraints

Android 12+ uses a system splash window during app launch. The standard documented elements are the app icon, optional icon background and window background. Android has an optional `windowSplashScreenBrandingImage` that places an image at the bottom of the splash, but its design guidance recommends against using a branding image. This is not a normal arbitrary text slot positioned immediately beneath the central icon.

The installed Expo SDK 57 SplashScreen config plugin exposes image/background/dark-mode/image-width and platform configuration options; it has no app-name text property. Expo also recommends checking the appearance on a release build because Expo Go and development builds do not fully reproduce the standalone splash experience.

### Verdict

- **Confirmed:** the normal native launch screenshot contains the icon/mark only; there is no visible `BD Admission` text beneath it.
- **Not a missing-name configuration bug:** `BD Admission` is already configured as the Android application label and central brand name.
- **Likely root cause:** native Android splash composition is icon/background-led, while the in-app branded setup layout (which includes name and tagline) is intentionally skipped on ordinary returning launches.
- **Severity:** Low / branding consistency enhancement. No launch failure or incorrect app identity was found.
- **Important constraint:** placing text directly below the icon on the system splash is not a first-class text option in the current Expo splash config; Android's optional branding image is a different placement and is discouraged by the platform design guidance.

### Possible recommendation (non-prescriptive)

Consider whether the product should display a fuller brand lockup during every launch, only during selected startup states, or keep the faster icon-only native splash. If the full name is important on returning launches, assess the entire transition into the first app frame rather than treating the OS splash as an ordinary React Native screen. Keep the initial experience visually continuous, avoid blank/duplicate branding, and do not extend the splash or delay Home readiness solely to hold a decorative label. The implementation approach and cross-platform treatment are left to the implementer.

## Cross-check and verification

### Focused automated tests

Executed on **Node v22.23.1 / pnpm 11.10.0**:

```text
node --test tests/profile-photo.test.ts tests/startupUiPolicy.test.ts

25 tests
25 passed
0 failed
0 skipped
```

This run covers 20 profile-photo/migration/privacy/configuration tests and 5 startup-visibility/readiness-policy tests. It validates the relevant pure/service logic, not the native screen's rendered appearance.

### Environment and evidence limits

- Screenshots were read from the supplied issue screenshot directory and compared with the current source/configuration.
- Source references, existing regression tests and official Android / Expo SDK 57 documentation were cross-checked.
- `adb` is unavailable on the audit host and no Android handset/emulator was connected. A new APK was not installed or visually tested as part of this audit.
- The existing v0.2.3 owner observation remains the source of physical-device evidence. No fresh device result is claimed here.
- No full test suite, APK build, EAS job, database publication or runtime implementation was performed; none was needed for this read-only audit.

## Existing issue register reconciliation

- `UI-003` was already recorded as open in `docs/ANDROID_RELEASE.md` and `docs/ANDROID_BUILD_GUIDE.md`. This audit refines its classification: the missing explicit Save wording is confirmed, but the app's automatic save/commit path is present and covered by tests.
- `BRAND-001` is a newly documented branding consistency request. It is separate from the existing Profile photo issue.
- The separately reported active-Store-download responsiveness issue (`RUNTIME-004`) is outside this audit's scope and remains untouched.

## Handoff to implementation

This document records observations, confirmed source behaviour, uncertainty, platform constraints and possible directions. It does **not** prescribe a specific code change or architecture. The implementation owner should independently review these findings against the target release/device, compare viable options, choose the best product/platform solution, update the issue status based on what is actually fixed, and verify the resulting release build on Android. No application changes are included in this audit commit.

## References

- Android Developers — [Splash screens](https://developer.android.com/develop/ui/views/launch/splash-screen/) (system splash composition, branding-image guidance, launch/transition guidance; page last updated 2026-12-09).
- Expo SDK 57 — [ImagePicker](https://docs.expo.dev/versions/v57.0.0/sdk/imagepicker/) (`allowsEditing`, Android crop/rotate behaviour and configurable crop-toolbar properties; documentation modified 2026-08-12).
- Expo SDK 57 — [SplashScreen](https://docs.expo.dev/versions/v57.0.0/sdk/splash-screen/) (config-plugin fields, manual visibility and release-build visual testing guidance; documentation modified 2026-07-29).
