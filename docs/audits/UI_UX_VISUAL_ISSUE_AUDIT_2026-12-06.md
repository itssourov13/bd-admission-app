# UI/UX Visual Issue Audit — 2026-12-06

## Status

**Audit complete — read-only. No implementation performed.**

| Item | Value |
|---|---|
| App repository | `/home/kali/gpt-workspace/bd-admission-app` |
| Issue evidence | `/home/kali/gpt-workspace/bd-admission-app-data/issues/screenshort/` |
| Branch reviewed | `feat/runtime-benchmark-issue-fixes` |
| HEAD reviewed | `f3db1f3` — `chore(release): prepare v0.2.1 Android preview` |
| Runtime/toolchain | Node 22.23.1 |
| Screenshots inspected | 8 JPEG files |
| Scope | Home cards, Store refresh/offer marks/progress, Profile sections, app-owned branding |
| Change boundary | Documentation only; no app source, tests, content, assets or dependencies changed |

This report compares the supplied screenshots with the current route/component/service code and the related progress/branding tests. It does not claim that the screenshots were generated from the exact HEAD commit, and it does not replace a fresh physical-device reproduction. The supplied captures are predominantly dark-theme screenshots; light-theme conclusions are therefore also checked against the asset and component configuration.

## Executive findings

| # | Area | Audit verdict | Priority | Evidence confidence |
|---|---|---|---|---|
| 1 | Home category and Quick Practice card dimensions | Confirmed visual mismatch | Medium | High |
| 2 | Store refresh control | Confirmed discoverability issue | Medium | High |
| 3 | Store offer logo/artwork overlap | Rendering-layer problem confirmed; visual impact depends on asset transparency | Medium | High for code path; medium for every logo |
| 4 | Profile section order | Current order confirmed; requested new order needs product-level interpretation | Low–medium | High |
| 5 | Store live download percentage | Arithmetic defect not demonstrated; metric-scope ambiguity confirmed | Medium | High |
| 6 | App identity logo, light/dark visibility and premium direction | Theme-awareness limitation confirmed; redesign preference is subjective | Medium | High for current asset use; subjective for new direction |

---

## 1. Home — paired card dimensions

**Verdict: Confirmed.**

### What the evidence shows

- `card-visual-render-issue-01.jpg` shows University admission and Medical admission cards with visibly different heights.
- The same capture shows Flash Question and Standard Exam cards with unequal heights.
- `card-visual-render-issue-02.jpg` shows the same general inconsistency in Bangla, so this is not limited to English copy.
- The screenshots include different subtitle line counts. Longer/multi-line text makes the difference more visible.

### Source cross-check

- `app/(tabs)/index.tsx:60–72` defines both category destinations with `min-h-[150px]`, not an explicit common rendered height.
- `app/(tabs)/index.tsx:134–137` places the two category cards in a two-column row.
- `app/(tabs)/index.tsx:143–161` renders Quick Practice only when an active exam exists. Both cards use `min-h-[128px]`, while titles and descriptions are allowed to wrap.
- The shared `Tappable` adds an inner animated wrapper around the card. The current source does not establish a tested equal-height contract for each pair.

### User impact

The adjacent cards appear visually unbalanced, reduce the sense of a deliberate grid and make the screen look less polished. Different English/Bangla wrapping and text scaling can expose the inconsistency more strongly.

### Possible recommendation

Treat each adjacent pair as one visual group whose card surfaces should feel aligned and balanced, while still allowing readable multi-line content. Review both category cards and Quick Practice cards in English and Bangla, including narrow screens and larger system font settings. The empty-state and hero variations should also remain visually coherent.

### Suggested validation

- Both pairs look balanced when one subtitle wraps to an extra line.
- English and Bangla remain consistent.
- Larger font scale does not clip text or make actions difficult to reach.
- Home with an empty catalogue and Home with an active exam remain usable.

---

## 2. Store — refresh control discoverability

**Verdict: Confirmed.**

### What the evidence and source show

The Store currently renders a circular icon-only header action. The text passed to it is not visible:

- `app/(tabs)/store.tsx:70–84` passes `label={t("store.refresh")}` to `HeaderAction`.
- `src/components/common/TabHeader.tsx:24–31` uses the label as `accessibilityLabel`; the visible button body renders the icon (or a loading indicator) only.
- The control is styled as a 44dp circular button.

Therefore, the user's observation is correct: the visible interface communicates refresh through the arrow icon alone. The presence of a label in the call site does not make it a visible “Refresh” button.

### User impact

People may not immediately identify the icon's purpose, especially when scanning the Store header. An accessibility label helps assistive technology but does not solve visual discoverability.

### Possible recommendation

Consider a visibly named action such as “Refresh” or an equally clear localized equivalent, with a recognizable loading/disabled state during catalogue sync. Keep the header action visually proportionate to the Store title and subtitle.

### Suggested validation

- The action is recognizable without relying on icon interpretation.
- Bangla and English labels fit the header.
- The loading state is understandable and cannot be mistaken for a completed refresh.

---

## 3. Store — offer logo and fallback artwork overlap

**Verdict: Rendering-layer issue confirmed; the extent of visible impact varies with the logo asset.**

### What the evidence shows

The Store captures show university marks, including CU/DU/HSTU examples, contained inside the offer cards. Some marks visually combine with their underlying tile/backplate treatment.

### Source cross-check

- `src/components/store/OfferCard.tsx` resolves a university or publisher logo through `UniversityLogo` / `PublisherMark`.
- `src/components/ui/UniversityLogo.tsx` and `PublisherMark.tsx` supply a monogram/tile as the fallback.
- `src/components/ui/BrandLogo.tsx:11–25` renders that fallback as a full-size child, then renders the real logo as an absolutely positioned image/SVG above it.
- The fallback is not conditionally removed after the real image has loaded. For assets with transparent pixels, the fallback can remain visible through the actual artwork. The same concern applies to transparent SVG artwork.

This confirms a real layering concern in the component. It does not prove that every opaque logo is affected or that every screenshot's visible blend is caused by this component alone.

### User impact

A logo can look double-layered, visually crowded, or inconsistent with its original artwork. It may reduce logo recognition and make different offers look less polished.

### Possible recommendation

Review the relationship between the loading fallback, failed-logo fallback and successfully rendered transparent artwork. The final visual treatment should preserve the original logo's intended appearance without losing a graceful loading/error state. Review raster PNG/WebP and SVG separately, as well as university and publisher marks.

### Suggested validation

- Transparent artwork does not unintentionally reveal a monogram or category tile.
- Missing, loading, invalid and successfully loaded logo states remain distinguishable.
- University and publisher marks look consistent across offer cards and supported themes.

---

## 4. Profile — section order and dedicated Settings group

**Verdict: Existing order confirmed; requested change is a valid information-architecture improvement.**

### Current screen

The supplied `question-feedback-order-in-profile.jpg` and `app/(tabs)/profile.tsx` show:

1. **Study:** View bookmarks, Practice history
2. **Tools & preferences:** Marking rules, Settings
3. **Question feedback:** Reported questions

Settings is currently grouped with Marking rules, and Question feedback is the final feature group.

### Requested intent — working interpretation

The most natural interpretation of the request is:

1. **Study**
2. **Question feedback**
3. **Tools & preferences** (e.g. Marking rules)
4. **Settings** — a separate, final section containing the Settings entry

This interpretation preserves Study as the first group, moves feedback ahead of general preferences, and gives Settings its own visual section at the bottom. It should be treated as the proposed product direction rather than an already-approved exact wireframe.

### Source cross-check

The current order is explicit in `app/(tabs)/profile.tsx`: Study group, Tools & preferences group (including Settings), then Question feedback group, followed by the app identity/about card.

### User impact

Settings currently appears as one row among study tools and feedback is placed last. A separate Settings section makes the distinction between a specific study utility, feedback activity and app-wide preferences clearer.

### Possible recommendation

Keep the group hierarchy short and predictable. Preserve existing destinations, labels, badges and accessibility semantics while reviewing the new order. The separate Settings group should feel intentionally placed rather than like an unrelated footer.

### Suggested validation

- The order is understandable in both languages.
- Existing row navigation and report-count badge behaviour are preserved.
- The separate Settings group appears after the other feature groups.

---

## 5. Store — live percentage and downloaded bytes

**Verdict: A calculation defect is not demonstrated by the supplied screenshot. A progress-label scope ambiguity is confirmed.**

### Screenshot evidence

The screenshot `downloading-percentence-false-calculation.jpg` shows approximately:

- Overall displayed percentage: **58%**
- Downloaded data: **28 MB / 35 MB**
- Download-only completion from the rounded numbers: approximately **80%**

Those figures initially look inconsistent, but the percentage and byte count do not measure the same thing.

### Source cross-check

- `src/features/store/offerModel.ts:83–96` assigns weighted ranges to the full operation: manifest (0–3%), download (3–70%), verification (70–78%), import (78–98%), and finishing (98–100%).
- During the downloading phase, the byte fraction is mapped only into the download phase's 3–70% share.
- `src/components/store/OfferProgress.tsx:30–40` displays the overall percentage alongside a separate downloaded/total byte line.
- `tests/store-offer-model.test.ts:94–104` exercises the multi-phase progression and verifies that the overall percentage progresses monotonically across phases.

Using the displayed rounded values, 28/35 is about 80% of the download. Mapping that into the weighted download range gives roughly 3% + (67% × 80%) = 56.6% overall. The exact byte values are not shown at full precision, and the screenshot is a live capture, so a displayed 58% is plausible. It is not evidence by itself of a wrong arithmetic operation.

The heading does contain “Downloading and installing” and the current phase “Downloading”, but the percentage's overall-operation scope is not explicit enough beside the download-only byte counter.

### User impact

People naturally compare 58% with 28/35 MB and assume the counter is wrong. That can undermine trust in the progress indicator even when the underlying lifecycle calculation is behaving as designed.

### Possible recommendation

Make the distinction between **overall installation progress** and **download-only progress** clear. The interface can communicate one primary metric or both, but it should not leave users to infer which scope a percentage belongs to.

### Suggested validation

- A progress percentage can be reconciled with its label.
- Download-only byte progress is not mistaken for overall installation completion.
- Verification/import stages do not appear to make the progress counter regress.
- Resumed downloads and multiple package objects remain understandable.

---

## 6. App identity — in-app logo contrast and premium direction

**Verdict: Theme-awareness limitation confirmed; desired redesign is a subjective brand direction.**

### Current visual assets inspected

All four assets under `assets/brand/` were inspected:

| Asset | Current role |
|---|---|
| `app-icon.png` (1024×1024) | Main launcher/store icon; navy background with the open-book/rising-arrow mark |
| `adaptive-icon.png` (1024×1024) | Android adaptive foreground; transparent |
| `logo-mark.png` (512×512) | Shared in-app logo; transparent |
| `splash-icon.png` (512×512) | Splash artwork; transparent |

The mark is an open book with a rising gold arrow, using white and mint details. The icon system uses navy as the strong background and green as a brand accent. It is not simply a green square with a book.

### Source cross-check

- `src/components/ui/Logo.tsx:1–5` always renders `assets/brand/logo-mark.png`. It does not choose a different in-app logo for light and dark mode.
- `app.config.js:10–23` configures automatic system UI style, a fixed app icon and an Android adaptive foreground on the navy background.
- `app.config.js:33` uses the same splash artwork with separate light and dark background colors.
- `brand.config.json` defines the current palette and brand colors.

The same transparent in-app mark is therefore used on different surfaces. The white/light parts have less contrast on a light surface than on a dark surface. The screenshots do not include a direct light-theme capture, so the extent of the issue on every screen remains to be confirmed on-device.

### User impact

The logo may lose visual definition on some light surfaces. The identity also risks feeling less cohesive if in-app, launcher, adaptive and splash artwork are changed independently.

### Possible recommendation

Explore a more premium, high-contrast identity using the user's preferred white/light mark direction, while retaining a restrained accent color if it supports recognition. Treat this as a brand-design exploration, not as a mandated color specification. Evaluate the same identity across in-app light/dark surfaces, launcher, adaptive icon and splash screen before settling on it.

The book-and-progress concept may be retained or refined; the owner should decide whether that concept still represents the product.

### Suggested validation

- Mark remains legible at small in-app sizes in both light and dark themes.
- Launcher/adaptive/splash assets read as one brand family.
- The design remains recognizable without depending on a large green tile.
- The visual direction is approved before assets are replaced.

---

## Cross-cutting observations and audit limitations

1. The supplied evidence contains both English and Bangla Home captures, but Store/Profile/branding evidence is primarily dark theme. It is not enough to certify all light/dark combinations.
2. Card wrapping, logo transparency, screen width and text scale can alter the visible result. They are relevant dimensions for validation, not proof of additional defects.
3. Store progress is lifecycle-weighted in code and is covered by a phase progression test. No test failure or independently reproduced wrong calculation was found in this audit.
4. Source review does not prove the screenshot was captured from the exact reviewed HEAD. A device-level reproduction should be part of the next implementation/QA checkpoint.
5. This was a focused UI/UX audit. It did not run the full app suite, an Android build or device/emulator interaction tests.

## Overall direction

The observations are mostly valid. Four findings are direct visual/structural defects or limitations (Home pair sizing, refresh discoverability, offer-logo layering risk, Profile ordering); the progress issue is primarily a wording/metric-scope problem rather than a demonstrated arithmetic error; and the logo request combines a confirmed theme-awareness limitation with a subjective brand redesign proposal.

The highest-value design outcomes are a balanced Home grid, a recognizable Store refresh action, clean logo rendering, a predictable Profile hierarchy, and progress labels whose meaning is unambiguous. A more premium logo direction can be explored independently but should be evaluated as a coherent brand family.

**This report intentionally records findings and possible design directions only. It does not prescribe a component rewrite, code patch, dependency, asset-generation approach or fixed layout implementation. The implementation owner should choose the solution after reviewing the evidence and existing architecture.**

## Change and verification record

- [x] Inspected the eight supplied screenshots.
- [x] Cross-checked the affected routes and shared components.
- [x] Traced Store progress calculation and its relevant test coverage.
- [x] Inspected current app identity assets and Expo icon/splash references.
- [x] Confirmed starting Git worktree was clean.
- [x] Kept application code, tests, source content, assets and dependencies unchanged.
- [ ] Physical-device or emulator reproduction — not performed.
- [ ] Full suite, build or EAS workflow — not run; this was a read-only UI audit.

---

## Implementation and verification record — 2026-12-06

The following implementation is present in the current working tree. This is a source/host-verification checkpoint, **not a release or device-QA sign-off**.

| Finding | Current implementation | Host evidence |
|---|---|---|
| Home paired cards | Fill-aware `Tappable` wrapper and flexible Card/text layout for both category and Quick Practice pairs | `tests/ui-visual-fixes.test.ts`; full suite |
| Store refresh | Visible localized `HeaderTextAction` with a busy label/state and haptic feedback; right-hand header action keeps its width | `tests/ui-visual-fixes.test.ts`; full suite |
| Offer logo overlap | Explicit loading/ready/failed lifecycle; fallback is removed once artwork is ready; SVG path reports readiness | `tests/logo-phase.test.ts`, `tests/ui-visual-fixes.test.ts`; full suite |
| Profile order | Study → Question feedback → Tools & preferences → separate App settings group | `tests/profile-shortcuts.test.ts`, `tests/ui-visual-fixes.test.ts`; full suite |
| Store progress | Overall install, stage and download-only metrics are separately labelled; concurrent/resumed byte aggregation is monotonic | `tests/store-progress-view.test.ts`, resumed case in `tests/store-package-delivery.test.ts`; full suite |
| Premium branding | White-led open-book + spark family; light/dark in-app marks; launcher, adaptive foreground, monochrome icon layer and theme-specific splash assets | `tests/brand-identity-assets.test.ts`; generator reproduced all nine image/SVG outputs identically |

### Verified host checks

- Node **22.23.1**, pnpm **11.10.0**.
- `pnpm typecheck`: exit 0.
- `pnpm lint`: exit 0.
- `pnpm test`: **814 total / 813 passed / 0 failed / 1 skipped / 0 cancelled**.
- The one skipped test is `RU-V ASPECT pack: validates and dry-runs into an isolated database`; its external staging pack is not present.
- `git diff --check`: exit 0.
- The generated branding preview/contact sheet was inspected. Generator output comparison reported identical image bytes/SVG text for every generated asset.

### Local Android export environment mismatch and remaining verification

An Android export was attempted into `/tmp/uiux/android-export`, outside the repository. Metro bundled 2,120 modules, then bytecode generation failed:

```text
Failed to generate Hermes bytecode for: node_modules/expo-router/entry.js
.../hermes-compiler/hermesc/linux64-bin/hermesc ... exited with signal: SIGILL
Android Bundling failed ... (2120 modules)
Process exit: 1
```

The host reports aarch64; file identifies the installed hermesc as an x86-64 ELF executable, and direct hermesc --version exits with SIGILL/132. This confirms a local host/toolchain architecture mismatch, not a project-code defect. No successful local export artifact was produced. An EAS cloud build of this tree and physical-device/emulator QA have not yet been performed; the earlier v0.2.1 preview predates these changes.

**Repository state:** application/source implementation, tests and branding assets are committed locally as 86f35ac; no push. Host verification is complete, but the project has not yet been built with EAS and no device visual QA is recorded. Do not describe the work as release-verified until the EAS APK is inspected and device QA is complete.
