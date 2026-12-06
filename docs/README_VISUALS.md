# README and screenshot artwork

Last updated: 2026-12-06

## Source of truth and regeneration

The README banner and the five showcase panels are generated from genuine device captures by `scripts/readme-showcase.py` (Python 3 + Pillow; fonts are the project's own `@expo-google-fonts` Fraunces and Manrope packages). The captures are **not** stored in the repository; they were supplied in `/home/kali/gpt-workspace/bd-admission-app-data/issues/screenshort/` (1220×2712 JPEG, dark theme, Android). Regenerate with:

```sh
python3 scripts/readme-showcase.py [SOURCE_DIR]
```

What the script does to a capture: removes only the top 96 source pixels (the Android status bar: clock, network speed, battery of the capture device), scales the rest, and places it inside a plain rounded frame on the brand background with a short English headline. App pixels are never redrawn, retouched or combined with invented UI. Nothing fabricated is shown: no metrics, no extra screens.

## Showcase panels

All panels are 900×1800 JPEG (progressive, quality 84). Sizes are measured from the generated files.

| Output | Source capture | Screen | Size |
|---|---|---|---|
| `docs/assets/showcase/01-home.jpg` | `showcase-09.jpg` | Home: hero, Start practising / Take a mock exam, intentional empty catalogue with Open Store | 124 KiB |
| `docs/assets/showcase/02-store.jpg` | `showcase-05.jpg` | Store: offline shelf, search, filters, installed JU and RU collections | 122 KiB |
| `docs/assets/showcase/03-publications.jpg` | `showcase-06.jpg` | ASPECT publisher page with two university question banks | 97 KiB |
| `docs/assets/showcase/04-flash.jpg` | `showcase-03.jpg` | Flash Question with countdown, progress and Skip | 80 KiB |
| `docs/assets/showcase/05-standard-exam.jpg` | `showcase-04.jpg` | Standard Exam: counter, countdown, question list, Submit | 106 KiB |

`docs/assets/brand/readme-banner.png` is a 1600×560 PNG (about 271 KiB) showing the brand mark, name, tagline, four capability chips and three real captures (Store `showcase-05`, Home `showcase-09`, Flash `showcase-03`). The old banner previews (Varsity catalogue and Custom Practice captures from 2026-11-18) and the four old panels `01-home-screen.jpg`, `02-varsity-screen.jpg`, `03-flash-screen.jpg`, `04-custom-practice-screen.jpg` were removed.

README alt text describes what each screen actually shows; the README places the panels in a 3 + 2 grid (260 px wide each) with a one-line caption.

## Audit of the supplied captures

| Capture | Decision | Reason |
|---|---|---|
| `showcase-09.jpg` | **Used (mandatory)** | Latest genuine Home: brand identity, Home Hero, practice actions and the new empty-catalogue state with Open Store. The empty catalogue is intentional; the README says collections are downloaded from the Store and does not claim preloaded questions. |
| `showcase-05.jpg` | Used | Store. The "8 Installed" count is specific to the capture device; the README caption says so. |
| `showcase-06.jpg` | Used | ASPECT publisher page. Its "Unverified" and "Installed" labels are real and kept. |
| `showcase-03.jpg` | Used | Flash Question. The empty lower half is the real screen. |
| `showcase-04.jpg` | Used | Standard Exam with a figure question. |
| `showcase-01.jpg` | Not used | Outdated offline question count. |
| `showcase-02.jpg` | Not used | Outdated JU verification count. |
| `showcase-07.jpg` | Not used | Temporary download state. |
| `showcase-08.jpg` | Not used | Transient Store state. |
| `profile-section-name-section-implement.jpg` | Not used | Pre-upgrade Profile reference; it does not represent the new inline-name and photo Profile. |

## Limitations

- No capture of the upgraded Profile (inline name, photo avatar, photo sheet) exists yet, so Profile is not in the showcase. Add one from a device that runs the new build, then extend `PANELS` in the script.
- All captures use the dark theme and the Bangla/English mix of the capture device; no light-theme capture is shown.
- The Store capture's installed count and the question content are specific to the capture device and are not product-wide claims.
- The artwork is README documentation, not a finished Google Play listing pack. Check Play Console asset requirements at submission time ([guidance](https://support.google.com/googleplay/android-developer/answer/9866151)).
- The previous showcase described real captures from 2026-11-18 (`/home/kali/screenshort/bd-admission-apk-preview/`); those source files are no longer referenced.
