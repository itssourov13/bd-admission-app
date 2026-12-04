# University Question Formatting Remediation — Stable Host Baseline

**Date:** 2026-12-03
**Branch:** `feat/ju-final-import-readiness-2026-11-29`
**Base HEAD before remediation commits:** `cf2f9a7`
**Implementation commit:** `1cad5d2` (`fix: complete question formatting display remediation`)
**Runtime:** Node `22.23.1`, pnpm `11.10.0`
**Status:** Renderer/UI remediation implemented; host verification passed; evidence-gated findings recorded; Android visual QA not performed.

## Scope and outcome

This pass completed the outstanding renderer/UI implementation baseline and regression coverage. It did not rewrite university question packs, the RU-V Library pack, answer keys, option ordering, provenance, verification states, or practice gates.

The display path now includes:
- Expanded display-only math handling for nested/grouped exponents and scripts, roots/fractions within script groups, vector/accent marks on subscripted bases, selected TeX spacing commands, chemical charges, and supported symbols.
- Conservative display-only normalization for clear scientific notation and chemical formula patterns. Ambiguous strings are preserved.
- A shared figure-placeholder splitter used by the question stem, option and explanation paths. File-reference markers are removed from learner text; written figure descriptions without an available figure are presented as a labelled, accessible “Figure description” fallback card. No diagram is invented or substituted.
- A learner-view scanner that uses the same text/figure split and math/layout display services, and separates confirmed defects from review candidates and handled informational fallbacks.

## Formatting scan result

Latest command: `node scripts/scan-question-formatting.mjs --json --verbose`

Coverage: **183 packs / 17,123 questions**, consisting of 182 university question packs and the separate RU-V Library pack.

| Classification | Group / finding | Fields | Unique questions |
|---|---|---:|---:|
| Confirmed | All confirmed display-defect categories | **0** | **0** |
| Candidate | University spaced chemical-formula patterns | 57 | 48 |
| Candidate | RU-V Library spaced chemical-formula patterns | 20 | 20 |
| Candidate | University Bangla caret/OCR patterns | 5 | 5 |
| Candidate | RU-V Library Bangla caret/OCR patterns | 15 | 14 |
| Candidate | Truncated/unmatched inline math fragments | 6 | 6 |
| Info | Written figure descriptions displayed through UI fallback | 16 | 5 |

The scanner exits successfully because no confirmed learner-visible formatting defect remains in the scanned fields. Candidate findings do not become confirmed errors merely because a heuristic detected them.

### Candidate details retained for evidence review

**Truncated math fragments — six option fields**
- CU: `cu-a-2021-2022-math-21`, option C.
- RU: `ru-sci-c-2011-2012-ruc-mcq-q041-107808-ch`, option C.
- RU: `ru-sci-c-2015-2016-ruc-mcq-q046-109003-ch`, option C.
- RU: `ru-sci-c-2015-2016-ruf-mcq-q065-109488-ch`, option C.
- RU: `ru-sci-c-2016-2017-ruc-mcq-q052-109997-ch`, option D.
- RU: `ru-sci-c-2016-2017-ruc-mcq-q058-110032-ch`, option C.

The current display output for these source fragments is a simple value such as `0` or `1`, but the raw text has an unmatched inline-math opener. Keep them as source-integrity candidates until the original paper/page or other explicitly accepted evidence is available.

**Spaced chemical formula candidates** are retained for manual/source review even though clear patterns are normalized for display. Examples include nested groups, OCR letter-spacing, and ambiguous element-looking tokens. The normalizer deliberately leaves ambiguous text unchanged.

**Bangla caret candidates** are retained exactly as captured. A caret within a Bangla word may be an OCR/transcription defect, but the intended word must not be guessed.

### Figure-description fallback

Sixteen description fields across five questions are now represented by the labelled UI fallback instead of literal `[image: ...]` capture text. The fallback communicates that the original figure is not included in this copy; it does not reconstruct or claim to show the missing figure. This is not a replacement for acquiring a verified source figure where one becomes available.

## Regression coverage added

- `tests/plain-notation.test.ts`: clear formulas, hydrate notation, ionic charges, scientific exponents, arithmetic preservation, ambiguous tokens and math-region spacing.
- `tests/question-display.test.ts`: learner-view figure splitting, no invented figure descriptions, unsupported macro detection, truncated-source candidate classification, and scanner field/question counts.
- `tests/figure-placeholders.test.ts`: file markers, written descriptions, mixed content and malformed marker-like text.
- `tests/math-text.test.ts`: nested exponents, vector marks on subscripted bases, roots/fractions inside script groups, limit bounds and Bangla unit exponents.

Focused regression suite: **42 passed / 0 failed / 0 skipped**.

## Full host verification

All commands used Node `22.23.1` and pnpm `11.10.0`.

| Gate | Result |
|---|---|
| `pnpm test` | **570 total / 569 passed / 0 failed / 1 skipped** |
| Skip reason | Optional RU-V ASPECT staging pack not present |
| `pnpm typecheck` | Pass |
| `pnpm lint` | Pass, 0 errors / 0 warnings after removing an unused local |
| `pnpm packs:validate` | Pass: 182 packs / 15,295 questions / 0 errors / 709 warnings |
| `pnpm question-assets:check` | Pass: 737 assets / 730 references / 729 unique / 6 held |
| Asset overlays | 543 question IDs; 297 stem / 128 option / 237 explanation placements; 668 asset records checksum-verified |
| University figure manifest | 2 records, 0 placed, both superseded source assets retained; held review state unchanged |
| `pnpm content:build` | Pass: 183 packs / 17,123 questions / 42.14 MiB SQLite seed |
| `pnpm content:check` | Pass: content up to date |
| Formatting scanner | Pass: 0 confirmed defects; candidates/info reported above |
| `git diff --check` | Pass |

Node emitted non-fatal experimental SQLite and module-type reparse warnings during content/scanner execution. These did not cause verification failures.

## Evidence and content boundary

No candidate source wording, scientific transcription, Bangla spelling, answer key or option was changed. No question-pack or Library-pack JSON, figure manifest, source asset or answer metadata was modified during this baseline pass.

The 6 RU Physics q024 / RU Chemistry q052 figure redraws remain held, with technical and subject reviews pending. Their pending edit ledger remains unapproved and no pack references those new figures.

A candidate is to be promoted to a confirmed defect only after its exact field is supported by the original paper/page image or another evidence source explicitly accepted for that field. When that evidence is available, fix only the proven issue, preserve unrelated fields and identities, use the guarded question-edit workflow where content changes are required, and add a regression test.

## QA and release boundary

No Android build, APK, emulator run, or physical-device visual QA was performed in this pass. In particular, the device font/rendering of combining vector arrows and overline marks, and the actual layout/accessibility of the figure-description fallback, remain unverified on Android.

The host baseline is stable for the tested code and content build; this does not claim that every review candidate is a defect-free source transcription or that device rendering has been certified.
