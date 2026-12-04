# University Question Quality & Shared Asset Rendering Audit

**Date:** 2026-12-03
**Status:** Audit complete; staged remediation plan documented. No question content, image, runtime code, schema, package or release artifact was changed by this audit.

## 1. Scope and evidence inspected

Local issue intake is now expected at:

`/home/kali/gpt-workspace/bd-admission-app-data/issues/`

This audit inspected the following evidence without modifying it:

- `reports/bd-admission-question-issues-20261203-044500.zip` — 58 report records, export timestamp 2026-12-03 04:45 UTC.
- `screenshort/admissionbd.app-assest-image-render-issue-01.jpg`
- `screenshort/admissionbd.app-assest-image-render-issue-02.jpg`
- Current question packs, Library RU-V pack, image files, asset registry/indexer, ASPECT placement overlay, shared QuestionCard/QuestionFigures renderer, package delivery limitations, quality-audit script and current architecture/online-backend decisions.

The screenshots and JSON are examples, not a complete census. The same patterns must be found by read-only scans and reviewed in source-specific batches.

## 2. Submitted issue report summary

There are **58 unique reported question IDs**:

| Source | Reported questions |
|---|---:|
| RU university question bank | 54 |
| JU university question bank | 1 |
| DU university question bank | 1 |
| ASPECT Master QB 2026 Library | 1 |
| RU Question Bank (RU-V) Library | 1 |

Across the 58 reports, issue labels are:

| Report category | Count |
|---|---:|
| Question text / formatting | 47 |
| Explanation | 11 |
| Figure / image | 11 |
| Option | 2 |
| Answer key | 3 |
| Other | 2 |

Counts are issue labels, not mutually exclusive questions; one report can carry more than one label.

### RU breakdown

The 54 RU reports are concentrated in these subjects:

| Subject | Reports | Main reported categories |
|---|---:|---|
| Chemistry | 24 | 22 question-text, 8 figure, 2 explanation, 2 answer-key, 1 option, 1 other labels (overlap allowed) |
| Physics | 20 | 15 question-text, 8 explanation, 1 figure, 1 answer-key |
| Higher Mathematics | 8 | 8 question-text, 1 explanation |
| ICT | 1 | 1 question-text |
| Biology | 1 | 1 question-text |

This makes RU Chemistry and Physics the first content-review queues. It does not justify rewriting every report immediately: source transcription, scientific notation, option formatting, explanation formatting and answer-key correctness must be reviewed as separate fields.

## 3. What the two asset screenshots demonstrate

### Screenshot 01 — wide circuit image overflows its card

Question: `ru-sci-c-2025-2026-ruc-group1-mcq-q024-111414-ch`

Current asset: `assets/lokkho/1d2ed6ddaaa2ffe3093762c7.png`
Intrinsic dimensions: **785 × 184 px** (ratio 4.27:1).

The diagram itself occupies most of its transparent canvas. It is intentionally wide. The screenshot shows that the rendered image/card is wider than the available question-card area and the right side is clipped.

### Screenshot 02 — large blank canvas around a structure

Question: `ru-sci-c-2025-2026-ruc-group2-mcq-q052-111670-ch`

Current asset: `assets/reconstructed/ru-lokkho-2025-26-pent-1-yn-3-one.png`
Intrinsic dimensions: **900 × 419 px**. The visible diagram occupies only about 31% of the full canvas bounding area; the PNG has an opaque white background.

This is not the same failure as screenshot 01. A renderer width guard cannot remove unnecessary source whitespace. The replacement must be redrawn with a tight artboard/viewBox and mobile-readable geometry.

### Initial technical diagnosis

The shared renderer already sets React Native `resizeMode="contain"`. That is necessary, but `contain` only fits an image *inside the frame it receives*; it cannot correct a frame whose parent layout exceeds the available width. React Native documents the distinction between `contain` and `cover`, and its layout system separately exposes flex shrink, min/max width and overflow constraints:

- https://reactnative.dev/docs/image
- https://reactnative.dev/docs/layout-props

The code path worth fixing centrally is:

- `src/components/common/QuestionFigures.tsx` — shared stem/option/explanation image component.
- `src/features/questions/figureLayout.ts` — intrinsic aspect-ratio limits.
- `src/components/common/QuestionCard.tsx` — figure placement in all question cards. Option figures are nested inside a horizontal `Pressable` and a flexible text/figure column.
- `app/reports/[id].tsx` — report preview reuses the same `QuestionCard`.

All three placements (question stem, an individual option, and explanation) already flow through `QuestionFigures`. The correct long-term fix is a shared measured-width/height fit function plus explicit shrinkable parent constraints—not three screen-specific patches.

**Root-cause confidence:** high that the shared renderer needs a stronger available-width contract; the exact native layout failure still requires Android device verification. The screenshot alone does not prove which parent first reports an incorrect width.

### Shared renderer acceptance design

1. The figure wrapper must be allowed to shrink to its real parent: width/maxWidth 100%, minWidth 0, flexShrink 1, alignSelf stretch, and a deliberate clipping boundary for the image frame.
2. The option text-and-figure column must also be shrinkable inside its horizontal option row. Do not allow the intrinsic width of a circuit/diagram to size the entire option card.
3. Calculate rendered dimensions using the actual available content width and a role-specific maximum height while preserving the intrinsic aspect ratio. For source dimensions (W_s,H_s), available width (W_a), maximum height (H_m):
   [
   s = \min\left(\frac{W_a}{W_s},\frac{H_m}{H_s}\right),\quad
   W_r=sW_s,\quad H_r=sH_s
   ]
   No image should be stretched, enlarged beyond the available width, or cropped by `cover`.
4. Keep the existing visible placeholder for an unresolved/missing figure. A referenced figure must never silently disappear.
5. Use the same fit helper for stem, option, explanation, report preview, Browse, bookmarks, practice, results and Library reader surfaces.
6. Test long landscape ratios (7.2:1, 4.3:1), ordinary landscape (2.1:1), square and portrait art. Include a very narrow screen and large text accessibility settings.
7. Keep source-canvas quality separate from renderer sizing. Fresh assets should use a tight artboard, transparent background where appropriate, a documented safe margin, and no neighbouring question text or page screenshot pixels.

## 4. Current question and Library inventory

Current university source files under `data/question-packs/`:

| University | Packs | Questions | Answer verified | Answer unresolved | Questions with stem asset refs | Explanations present |
|---|---:|---:|---:|---:|---:|---:|
| RU | 46 | 4,249 | 4,144 | 105 | 46 | 3,979 |
| JU | 86 | 7,253 | 7,150 | 103 | 0 | 7,253 |
| CU | 26 | 2,558 | 2,185 | 373 | 5 | 2,100 |
| HSTU | 22 | 1,055 | 939 | 116 | 0 | 850 |
| DU (out of this remediation scope) | 2 | 180 | 177 | 3 | 0 | 0 |

The answer/content states shown here are a source inventory only. Do not change those states as part of wording/figure cleanup. In particular, a text or figure improvement never promotes an answer from unverified to verified.

The separate RU Question Bank Library contains **1,828 questions** in `data/library-packs/ruv-aspect-library-pack.json`. It is deliberately kept outside the university-pack queue. Its text/format pass is scheduled after the university banks are complete.

## 5. Broader read-only text-quality scan

The existing `scripts/audit-question-quality.mjs` was run against the current 182 university pack JSON files (15,295 questions). It produced **154 findings**. This is a candidate detector, not an automatic correction engine.

| University | Findings | Duplicate-option candidates | Other signals |
|---|---:|---:|---|
| JU | 56 | 48 | 6 benign answer/source-word matches; 1 extraction-note candidate; 1 options-in-stem candidate |
| CU | 43 | 28 | 1 extraction-note candidate; 6 benign answer/source-word matches; 8 options-in-stem candidates |
| RU | 30 | 21 | 2 extraction-note candidates; 3 likely option-prefix contamination candidates; 4 Bangla caret/OCR candidates |
| HSTU | 25 | 21 | 1 extraction-note candidate; 3 benign answer/source-word matches |
| **Total** | **154** | **118** | Remaining findings are information/review candidates listed below |

All scan signals:

- 118 `OPT_DUPLICATE` — may indicate OCR/transcription errors, but can also be an authentic paper with repeated options. Compare with the source page before editing.
- 5 `EXP_EXTRACTION_NOTE` — likely extraction/source note text entered into explanations; manually review and remove only when the source confirms it is not educational content.
- 4 `BANGLA_CARET_ARTEFACT` — suspicious caret insertion within Bangla words; inspect glyph/source and repair the word without altering meaning.
- 3 `OPT_LABEL_PREFIX` — likely answer-label/formatting contamination in an option; compare the printed option.
- 15 `OPT_BOOK_OR_ANSWER_WORDS`, 9 `Q_OPTIONS_IN_TEXT` — informational candidates, not automatic defects. Some questions legitimately include those words or option references.

The existing scan excludes the separate Library packs. A direct read-only pass over the 1,828-question RU-V Library pack found **27 candidates**: 15 Bangla caret/OCR, 11 duplicate-option, and 1 options-in-stem informational candidate. These belong to the later Library pass.

The tracked `docs/QUESTION_QUALITY_AUDIT.md` was generated from an older inventory (217 packs / 13,609 questions) and has now been regenerated: the current report covers 182 packs / 15,295 questions / 154 findings, displaying 130 candidates at review severity or above.

## 6. University-by-university implementation plan

Work on one university at a time, then one subject and source paper/set at a time. Do not mix RU/CU/JU/HSTU records in one content-edit batch. The intended completion unit is a reviewable subject/paper batch with a before/after diff and a source-evidence ledger.

### Stage 0 — shared renderer safety guard (cross-app)

Do this before bulk image insertion so every newly generated image benefits from the same layout contract.

- Harden `QuestionFigures` and its option-row parent constraints.
- Add pure, deterministic fit-dimension logic to `figureLayout.ts`; test multiple source ratios and constrained width/height.
- Keep image sizing independent of answer verification, scoring and content-origin type.
- Add regression tests for stem, option and explanation placements using university pack, Library pack and ASPECT-overlay fixtures.
- Verify no clipping/overflow in physical Android screenshots at normal and narrow widths, with long diagrams and text scaling.
- Test the Issue Report detail screenshot path too, since it embeds the same shared QuestionCard.

**Done when:** every figure frame is no wider than its measured parent; no right-edge clipping; source aspect ratio remains unchanged; landscape/portrait content remains visible; no missing-asset placeholder regression.

### Stage 1 — RU University (first content batch)

There are 54 submitted RU reports. Start with **Chemistry (24 reports)** and **Physics (20 reports)**, then Higher Mathematics (8), ICT (1) and Biology (1).

For each subject:

1. Build a complete list of pack/question IDs from the report ZIP and the scanner output.
2. Group by original paper/set, then work in manageable subject-paper batches (roughly 25–100 questions, or one smaller paper where practical).
3. Review question text, each option, explanation and figure independently against its source. Fix spacing, Unicode/subscripts/superscripts, Bangla OCR artefacts, broken LaTeX delimiters, units/symbols, line breaks and extracted labels only where the evidence supports the repair.
4. Do not change `correctOptionIds`, option IDs/order, source references, appearances, verification status or practice gating in this pass. Any suspected answer-key issue is a separate key-review item.
5. Recreate every replaced/new diagram from scratch as an original app-owned SVG/vector or other original graphic. Never re-use the old screenshot/camera crops. Do not use the screenshot crop as an image-generation reference. Preserve the concept and exact labels/values from the source, and subject-review the geometry/chemistry before approving it.
6. Link each asset to its exact stable question ID and placement (stem, option key, explanation). If it is an option image, use the option key—not its display position.

### Stage 2 — JU University

- 56 scanner findings, including 48 duplicate-option candidates.
- Batch by JU unit/paper and subject. Start with duplicate-option candidates, since these dominate, but classify source-authentic repeated options as confirmed/expected instead of changing them.
- Review all candidate explanations and stem/option formatting in the same source batch. Keep all 7,150 answer-verified / 103 unresolved states unchanged.
- The 86-pack JU source set is independent of the former legacy JU/JU-U IDs. Do not resurrect, remap or modify legacy records during content cleanup.

### Stage 3 — CU University

- 43 findings; 28 duplicate-option candidates, 8 options-in-stem informational candidates, one explanation extraction-note candidate, and six answer/source-word informational matches.
- Work A Unit source papers subject-wise. Keep the 2,185 verified / 373 unresolved answer states unchanged.
- CU currently has five native question figure references. Replace/recreate only those whose source and quality review demonstrates a real issue; do not generate speculative images for text-only questions.

### Stage 4 — HSTU University

- 25 findings; 21 duplicate-option candidates and one explanation extraction-note candidate, plus three benign answer/source-word matches.
- Batch by unit/shift and subject. HSTU currently has no native stem-asset references; do not create illustrations unless the source question actually contains a figure.
- Keep the 939 verified / 116 answer-unresolved and 950 content-verified / 105 content-unverified states unchanged.

### Stage 5 — RU Question Bank Library (separate, after universities)

- Audit `data/library-packs/ruv-aspect-library-pack.json` independently from RU Varsity.
- Resolve the 27 candidate text/option findings against the Library source PDF and package provenance.
- Preserve the Library book ID, question IDs, units, source-page references and installed-package compatibility. Update the Library package content version and regenerate the ZIP only after a complete validated batch.
- Do not copy University RU records into this book or merge its answer/source state with the Varsity question bank.

## 7. New university asset generation and identity guard

The target should follow the asset discipline used for ASPECT Master QB, not repeat the old screenshot crop workflow.

**Create new assets from scratch.** Use an editable SVG/vector or structured source master and export an app-compatible raster (prefer WebP or PNG according to the current static-asset pipeline). The graphic must contain only the diagram/visual itself—not the question text, answer options, surrounding page, watermark, camera edge or screenshot background.

Every new asset needs a manifest record with at least:

- immutable `assetId` (not a question number by itself);
- stable `questionId`;
- `placement`: `stem`, `option`, or `explanation`;
- `optionId` when placement is `option`;
- university/source pack ID and source paper/set reference;
- relative local path and SHA-256;
- source dimensions, aspect ratio and normalized content bounds (to detect excess empty canvas);
- authoring source/master path and derivation note;
- technical review and subject review state/date;
- asset version/content revision.

Use a deterministic name such as `RU-PHY-<stable-question-id>--stem--v1.webp`, but do not use file names as the only identity. The manifest `assetId` is canonical; the storage path can change without changing the question or asset identity.

**Placement rules:**

- University question-pack records already support `assetPaths`, `options[].assetPaths` and `explanationAssetPaths`. Use these native fields for RU/CU/JU/HSTU rather than attaching an additional overlay to a question that already has image paths.
- ASPECT Master QB uses a Library-specific question-ID overlay because its external JSON package intentionally contains no image files. Keep that mechanism and its existing data unchanged.
- The current overlay service appends paths to the question's own path list. It does not replace an old image. Never layer a new image overlay over an old university asset without explicitly removing/replacing the stale reference.
- Option mapping must always use a stable option key/ID, never array position.
- Validator must reject duplicate `assetId` definitions, accidental duplicate use for unrelated placements, missing files, path traversal, mismatched question/option/placement, invalid dimensions/content bounds, stale hashes, unreviewed placement and orphan files. Permit shared reuse only through an explicit mapping/allow-list proving the same diagram is correct for each target question/placement. One current example is `assets/lokkho/008c3a8b364389451e4135af.png`, referenced by the 2013–14 and 2014–15 RU questions `...q045-108434-ch` and `...q051-108755-ch`; both stems and options are identical, so this appears to be intentional repeated-question reuse, not an accidental mismatch. Preserve it unless a source review says otherwise.
- Before introducing multiple overlay manifests, add a cross-file global uniqueness check. Current `renderOverlayModule` merges JSON files by question ID and can silently let a later document overwrite the earlier entry; current duplicate detection is per overlay document, not global.

**ASPECT preservation boundary:** the current ASPECT Master QB overlay contains **668 generated assets**, of which **662 are placed** and **6 are deliberately held**, across **543 question IDs** (297 stem / 128 placed option / 237 explanation placements; 6 additional option assets remain held). Do not regenerate, resize, recompress, rename, move, re-map or re-author those assets during this remediation. Keep their current file bytes, hashes, metadata, placements, held status and practice/answer state unchanged. The only intended interaction with ASPECT in the first implementation stage is the shared renderer improvement and regression testing.

## 8. Future online asset delivery compatibility

The app is currently offline-first. The preferred future cloud direction is Neon PostgreSQL + Functions + Object Storage; it is a proposed architecture, not a provisioned asset service. Local SQLite remains the offline question/practice/Library store.

Plan assets so a later online mode does not need a second identity or destructive import:

1. Keep stable `questionId` and `assetId`; keep `assetId` independent of a local/remote file path.
2. Publish a versioned manifest per content pack/book. Store the asset binary in object storage under an immutable content-hash/version key.
3. The server catalogue/manifest carries hash, size, media type, dimensions, placement and content revision. The client verifies the hash before activating the new version.
4. Download assets as part of a book/pack install/update job. Do not fetch a figure during rendering or make question display depend on the network.
5. Keep verified assets in app-private durable storage for offline reading. Use a local file URI through a resolver adapter; retain the existing static Metro registry for bundled assets. Avoid treating a temporary cache URI as the canonical asset record.
6. Use monotonic content versions, idempotent retries and tombstones for removed/replaced assets. Preserve learner references and installed older packages until a valid newer package is fully verified.
7. If a manifest update is incomplete or a binary hash fails, retain the last known-good local asset and package version. Never display a half-installed package.
8. Keep rights/permission, answer verification, content verification, visual review and practice eligibility as independent metadata axes.

The existing Expo SDK 57 asset API supports statically bundled resources and local assets; the future runtime resolver will need a separate downloaded-file source path. See https://docs.expo.dev/versions/v57.0.0/sdk/asset/. This is an additive asset adapter/package-format enhancement, not a reason to move offline question rendering to remote URLs.

## 9. Verification and release gates for each batch

A university or Library batch is not complete until it passes all applicable checks:

- Source-to-record review log records every changed question ID and original source page/set.
- Semantic diff proves that only intended text/asset metadata changed. Answer keys, option order/IDs, question identity, appearance, verification state, practice gate and provenance are unchanged unless a separately approved key-review task exists.
- Every new image has an original vector/source master, manifest row, expected question/placement, SHA-256 and subject-review status.
- `pnpm question-assets:check` validates all asset references, checksums and generated index/overlay consistency.
- `pnpm packs:validate` reports 0 errors. Warnings are classified; do not silence legitimate warnings by broad suppression.
- `pnpm content:build` and `pnpm content:check` pass and the seed manifest is current.
- Targeted tests prove pack import, asset resolution, missing-asset placeholder, overlay compatibility and preserved IDs/status.
- Full tests, typecheck and lint pass on Node 22.23.1.
- Android export/build and device screenshot QA prove no edge clipping in question, option, explanation and Issue Report preview. Test on narrow phone width and light/dark modes.
- Confirm offline rendering after installation; no image request should be required at render time.
- Only then update package content version, changelog/release notes and create the next APK if the release scope calls for one.

## 10. Verification performed and outstanding local build state

- `pnpm question-assets:check` — PASS: 735 files, 730 references / 729 unique referenced paths, 6 held; the 668 ASPECT asset records were checksum-verified and the generated index was current. One RU source image path is intentionally shared by the two semantically identical question records named in Section 7.
- `pnpm packs:validate` — PASS: 182 packs / 15,295 questions / 0 errors / 709 warnings. Warnings are existing validation output and were not mass-suppressed.
- Quality audit regeneration — PASS: 182 packs / 15,295 questions / 154 findings (130 at review severity or above).
- `git diff --check` — PASS before the final documentation note was added; rerun before commit.
- `pnpm content:check` — NOT PASS: the ignored local `assets/content/content_seed.db` is schema v17 while current source migrations expect v18. No question content changed in this audit, so the seed was deliberately not rebuilt. Run `pnpm content:build` and then `pnpm content:check` before the next build/release that consumes the seed.
- Full test suite, typecheck, lint, Android export/build and physical-device visual checks were not run because this was a documentation/read-only audit. The exact image frame behaviour still needs Android verification after the renderer change.

## 11. Explicit audit boundary

This was a read-only investigation and planning task. It did **not**:

- edit university/Library question text, options, explanations or answer keys;
- generate, replace, crop, compress or modify any image;
- modify QuestionFigures/QuestionCard, overlay code, schema, package format or online services;
- rebuild the seed/APK, install anything on Android, or claim device verification.

The next implementation should begin with **Stage 0 (shared width/fit guard)**, then **Stage 1 (RU Chemistry and Physics in source-paper-sized batches)**. Continue JU → CU → HSTU, and only after all University queues close, start the separate RU Question Bank Library pass.
