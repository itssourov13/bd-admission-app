
> **Verification-status correction (2026-11-29):** the current package's all-unverified answer/content fields were hard-coded by the converter and do not prove that Muse did not review answers. Muse's source README documents triple-checking answer badges against the book explanation and option text. The raw JSONL has confidence/flags but no explicit per-question status. See `ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md`; do not mass-promote or mass-demote records without the per-question mapping.

---

# ASPECT Varsity Solution Master QB (Science) — Import Readiness Audit

> **Update 2026-11-29 (owner attestation).** The owner confirmed permission to digitise, transcribe, structure, store, bundle and distribute the ASPECT Master QB publication inside BD Admission App. The package now records `licenseStatus: licensed`, manifest `rights.distributable: true`, `rightsReviewedOn: 2026-11-29`, with the attestation in `licenseNote`/`rightsReference`. No named rights holder is recorded because the source does not identify one. This confirms **distribution rights only**: the 14,564 answer keys and the book content remain `unverified` (`practice_gate=open` is not verification), and the rights-blocker, `permission_pending` and `distributable:false` statements below are historical findings superseded by this note. The importer provenance/flag findings were addressed by the v2 package format (verified by `tests/master-qb-package.test.ts`). Open items: unverified answers, visual-dependent questions (the 499 supplied crops are PAUSED), and the unavailable source PDF.

**Audit date:** 2026-11-23
**Status:** Audit complete; content is staged externally, not imported or published
**Repository:** bd-admission-app
**Branch / audited HEAD:** feat/import-hstu-verified-answers-2026-11-12 / d180e50
**Source workspace:** /home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026

## 1. Executive decision

**The dataset is structurally sound enough to convert, but the ZIP is not directly importable into the app.** It is a custom JSONL + image export, while the app expects a validated LibraryPack JSON document and assets registered through its offline asset pipeline.

The correct destination is the existing **Publications Library** as a new ASPECT collection publication, kept separate from the existing RU-only ASPECT source-set book and from university question packs. Do not merge these 14,564 records into the RU/CU/HSTU university-paper pools.

A safe import is feasible after these gates:
1. Reconcile question/source/answer flags and the incomplete explanation coverage.
2. Confirm publication and image reuse rights for this specific Science Master QB edition.
3. Convert records to LibraryPack, while preserving source tags and both printed/PDF page references.
4. Optimise and register the 499 image assets.
5. Extend Library navigation to support a deep subject → book part → chapter → topic tree, then add a reflowable reader view.
6. Run pack validation, isolated SQLite dry-run, content-seed checks, full automated tests and Android device QA.

**No app code, question pack, SQLite seed or release configuration was changed by this audit.** The archive was extracted to a separate external working directory. Documentation updates are limited to this report and a correction to the stale multiple-choice eligibility paragraph in docs/QUESTION_DATA_SCHEMA.md.

## 2. Archive and extraction integrity

### Archive

| Item | Result |
|---|---:|
| Archive | Aspect_Varsity_Solution_Master_QB_FINAL_2026-11-22.zip |
| Compressed size | about 89 MB |
| SHA-256 | 54480df5847015b4cd8eeca7c79a17d03be9a84b7d7ccb24fbe22a99653f2849 |
| ZIP entries | 502 |
| ZIP integrity test | Passed |
| Extracted directory | .../aspect-master-qb-2026/extracted/ |
| Extracted files | 502 |

The original ZIP was left untouched. The extracted directory contains:
- aspect_questions.jsonl
- batch_audit.jsonl
- README.txt
- figures/ with 499 PNG files

The ZIP does **not** include the referenced EXTRACTION_SPEC.md, CHECKPOINT.json or a source PDF. The spec/checkpoint files were not found under the searched data workspace locations; two likely related PDFs were found elsewhere under the master-qb workspace and are listed below.

### Adjacent source PDFs

Two likely related PDFs exist outside the ZIP. Their relationship to each other and to every exported record has not been fully reconciled.

| File | Pages | Size | Metadata / access |
|---|---:|---:|---|
| @AdmissionStuffs_Aspect Varsity Solution Master QB - Science.pdf | 1,027 | 464,316,608 bytes | CamScanner; AES-256 encrypted; print allowed, copy disabled; SHA-256 b88b45ed5863385d98a3a43f8232562d51628208d06c0c7a6898bb7f203c83fa |
| aspect-master-qb.pdf | 986 | 377,307,373 bytes | students.bd metadata; not encrypted; SHA-256 01aa222e860b1f6fb9906ec1408e32c83232bc65520d8b72c61f864a777cfee9 |

The first PDF's 1,027-page count matches the JSONL's maximum pdf_page value. The second PDF has a different page count and different metadata; do not assume it is an identical source or use it to resolve page-level ambiguities without reconciliation. The ZIP README also reports printed-page gaps at 254–255, 260–261, 382–383, 582, 593, 853 and 954–955, page 417 not extracted (blocked), and some bare statement questions without options omitted from the JSONL.

## 3. Question-data audit

### Structural checks

| Check | Result |
|---|---:|
| JSONL lines | 14,564 |
| Successfully parsed JSON objects | 14,564 |
| Malformed JSON lines | 0 |
| Unique question IDs | 14,564 |
| Duplicate IDs inside this dataset | 0 |
| Collisions with existing app question IDs | 0 |
| Questions with at least 2 options | 14,564 |
| Four-option questions | 13,903 |
| Five-option questions | 661 |
| Total option rows | 58,917 |

All question records have non-empty stems, option dictionaries, sequence values and printed/PDF page numbers. IDs are unique and have no collision with the current app's 16,407 question records. Importing all 14,564 rows would bring the combined question count to 30,971 (+88.8%) before any future content additions.

Exact repeated stems do exist: 220 records repeat a stem used elsewhere. They must **not** be deduplicated by text. A repeated stem can represent a different university, year, set or source occurrence; preserve each stable source ID.

### Subject and explanation coverage

The source uses inconsistent labels (BIO/Biology and MATH/Mathematics), so these need canonical subject mapping.

| Subject | Questions | Explanation present | Missing explanation | Coverage |
|---|---:|---:|---:|---:|
| Physics | 3,298 | 2,818 | 480 | 85.4% |
| Chemistry | 3,456 | 3,066 | 390 | 88.7% |
| Mathematics | 3,034 | 2,949 | 85 | 97.2% |
| Biology | 4,776 | 1,808 | 2,968 | 37.9% |
| **Total** | **14,564** | **10,641** | **3,923** | **73.1%** |

Biology is the largest content-quality gap. Do not market every record as a fully solved question. Keep answer-only rows usable as source-question material only when their key is safe, and show a clear “ব্যাখ্যা নেই / Answer only” state where no explanation exists. Do not invent missing explanations during conversion.

### Answer and disposition signals

| Source state / flag | Count |
|---|---:|
| Explicit A key | 3,589 |
| Explicit B key | 3,924 |
| Explicit C key | 3,799 |
| Explicit D key | 2,982 |
| Explicit E key | 72 |
| answer = none | 124 |
| answer = null | 74 |
| badge_explanation_mismatch | 118 |
| possible_badge_error | 16 |
| answer_unreadable | 17 |
| multiple_correct_options | 10 |
| Multi/double/triple-badge review group (combined pattern search) | 45 |

The 124 none values all carry the no_correct_option flag. These are source dispositions, not missing data: map them to answerDisposition: no_correct_option with an empty correct-option list and keep them out of scored practice.

The 74 null answer values must remain unverified/unknown until reconciled. The 45-record multi/double/triple badge review group includes 42 null-key rows; the badge text may indicate several correct options, but it must be reviewed before assigning a verified multiple_choice key. Do not coerce such rows into single-choice questions.

The mismatch/unreadable flags are overlapping review signals, not additive counts. In particular, a printed answer badge that conflicts with the book's own explanation should not automatically become a verified scored key.

answer_only_no_explanation appears on 2,858 records. That means explanation absence, not automatically that the answer key is wrong. Preserve the distinction between answer confidence and explanation completeness.

### Audit-ledger reconciliation

The README says 7,997 records carry flags. This value matches the **7,997 unique question IDs in the 41 batch-level audit records**, not the final JSONL snapshot.

The final JSONL has 8,261 questions with at least one flag. The batch + final_audit union contains 8,523 IDs:
- 263 IDs in the audit union no longer have flags in the final question JSONL.
- One final flagged question (ASP-CHEM1-C04-P330-HSTU-01, source_tag_prints_HUST_for_HSTU) is absent from the audit union.
- 63 overlapping IDs have a difference between their final JSONL flag set and the accumulated audit flag set.

Treat the final JSONL as the current content snapshot, but reconcile this stale audit ledger before using it as the permanent review checklist. Also distinguish benign metadata/normalisation flags (for example, coordinator-confirmed topic or university remap) from true answer/content blockers. “Flagged” must not be treated as synonymous with “bad question.”

### University and source-tag fidelity

- 37 distinct raw university labels appear in the JSONL.
- 517 records carry university_remapped_tag_wins_final_audit.
- 441 carry banner_tag_university_differs.
- 176 records have a non-empty university_block that differs from the final university value.
- Four records have a missing source_tag.

The raw tag is often multi-source: it can include several universities, academic sessions, sets and board labels in one string. The final university value is a normalised first/source-tag choice, not a complete list of every appearance. Do not create 37 institution records or make a student's university filter depend only on that one field. Preserve the raw source_tag verbatim, then derive searchable source references through a separately reviewable normalisation step. Do not silently normalise ambiguous abbreviations such as JaU, JhU, D, BRU, BMRSTU or the several BSMR* spellings.

Session strings are not in one standard format: examples range from 89-90 and 2016-17 to 2025-26, sometimes with Bengali labels and multiple sources in one tag. Parse them only into optional structured filters after mapping review; the raw tag remains authoritative provenance.

## 4. Figures and image assets

| Check | Result |
|---|---:|
| Questions with figure: true | 500 |
| PNG assets supplied | 499 |
| Asset IDs matching figure-dependent questions | 499 |
| Missing crop | 1 |
| Extra/unmatched PNG files | 0 |
| Corrupt/unreadable PNGs | 0 |
| Total PNG bytes | 91,501,334 bytes (~87.3 MiB) |
| Non-empty figure_note fields | 534 |
| Figure-dependent questions with a note | 500 |

The single missing figure is ASP-PHY2-C02-P131-SUST-02, which the README says was not visible in the source scan. Do not generate a replacement diagram or silently point it at a different crop. Keep it marked as a source limitation until reviewed.

Image dimensions range from 60×55 to 1,920×1,420 pixels; the largest PNG is about 1.59 MB. The app's asset validator accepts PNG/JPG/JPEG/WebP. The existing QuestionFigures renderer already supports offline images for question stems, options and explanations, so a new renderer is not required. The current asset index, however, statically includes registered local assets in the React Native bundle. Adding 87.3 MiB of raw PNGs as-is is a major APK size risk. Optimise diagrams losslessly where possible, preserve text/formula legibility, and compare visual quality before shipping; otherwise consider a separately downloadable content package (the present app does not yet have a complete end-user remote book downloader).

## 5. Compatibility with the current app

### Existing supported path

The app already has a Publications Library and LibraryPack pipeline:
- data/library-packs/*.json is discovered and validated by scripts/build-content.mjs.
- src/types/library-pack.ts models a publisher, book, source documents, nested units and ordered questions.
- src/services/libraryPackValidator.ts checks the book, units, source references, question structure and asset paths.
- src/services/libraryImporter.ts installs a LibraryPack in one transaction, batches SQLite writes and preserves user-owned history.
- Library questions reuse the same question/option/explanation/figure model as university questions.
- app/library/index.tsx lists publishers/books; app/library/book/[id].tsx exposes book practice, custom timed practice, browse and unit navigation.

This is the right integration route. A new book ID should be created for the Science Master QB; it must not overwrite aspect-ru-question-bank-verified-sets. Keep ASPECT as a collection label and do not infer a publisher/imprint merely from the collection name.

### Required data conversion

The source JSONL is not a LibraryPack. A conversion step must create, at minimum:
- publisher and new book metadata, rights status and provenance.
- sourceDocuments with stable IDs, source filenames and source hashes.
- units and parent links.
- questions with stable IDs, question text, ordered options, subject/topic, question type, verification statuses, source references and unit memberships.
- question-level assetPaths for the 499 real figures.

Suggested base hierarchy:
- 4 subject roots: Physics, Chemistry, Mathematics, Biology.
- 8 subject/paper branches: Part/Paper 1 and Part/Paper 2 under each subject.
- 75 chapter nodes.
- 647 topic nodes when topic identity is scoped to subject + book part + chapter.
- 310 question records carry an additional subsection value; decide whether to represent those as deeper nodes after reviewing their chapter-specific meaning.

The base tree therefore has 734 units before optional subsection nodes. The current unit database supports parent/child relationships, but the present groupUnitsByRoot + SessionDrawer UI flattens every descendant below a root into a single child list and labels those entries like source sets. It is not a recursive chapter/topic navigator. A deeper ASPECT hierarchy needs a recursive tree/TOC UI.

Map printed_page to the book's displayed page number. The app source model currently stores only one page number; the dataset also has pdf_page. Preserve both. Likewise, preserve source_tag, seq and cleaned figure_note (use as figure alt/description where appropriate). Without a schema/database change, those details are lost on import or cannot be shown accurately. Do not overload topic or another unrelated field to hide them.

### Multiple-choice and answer handling

The app engine already supports multiple-choice selection and exact-set scoring. ELIGIBLE_SQL admits verified single-choice questions with one correct option and verified multiple-choice questions with two or more correct options. answerSelection.ts, scoring.ts and tests/multi-select-flow.test.ts cover selection, exact-set scoring and persistence.

The paragraph in docs/QUESTION_DATA_SCHEMA.md claiming multiple-choice questions are not yet eligible was stale; it has been corrected as part of this documentation update.

Mapping rules for this dataset:
- A–E keys: resolve to stable option IDs in the existing option order.
- none: use the explicit no_correct_option disposition; browse only, never scored.
- null/unreadable/contradictory key: keep unknown or unverified; never guess.
- multiple badges: use multiple_choice only after the complete set is confirmed; exact-set scoring is already supported.
- repeated stems: keep their source IDs and separate source occurrences.
- missing explanations: preserve null; do not fabricate.

contentVerificationStatus and answerVerificationStatus are separate. A readable source question with an uncertain key may be retained as unverified/browse-only; an answer-only item must not be represented as a fully explained solution.

### Rights gate

The existing RU ASPECT book's 2026-11-18 owner attestation applies to that RU Question Bank source publication. It is not evidence for this separate Science Master QB edition. The new ZIP contains no rights document/attestation.

The current Library validator requires a content-bearing book to use a content-shipping licence state (licensed, public_domain or owner_created). permission_pending is not a way to ship the question records: a content-bearing pack with that state fails validation. Before bundling/publishing this book, record explicit rights confirmation for this publication and its figures. Until then, keep the new pack in external staging only.

### Scoring and official exam rules

A Library book is not a university exam paper. The current scoring resolver returns an **unconfigured** rule for a bookId scope; it does not borrow an official RU/CU/JU/GST rule just because the source tags contain those names. This is correct and should remain so unless an official, edition/session-specific rule is independently sourced.

Students can still do Flash/custom self-tests, but the UI must not present an unconfigured result as an official university score or invent negative marking/time/marks.

## 6. Student experience required for a book-like product

The current Book screen supports book metadata, unit listing, browse, Flash practice and custom timed practice. It is **not** yet a complete book reader. For this publication, implement the following layers:

1. **Book home and table of contents:** cover/title, source/edition, total questions, explanation coverage, figure coverage, four subject sections, progress and “Continue reading”.
2. **Recursive subject navigation:** Subject → Part 1/Part 2 → Chapter → Topic → question list, with chapter/topic counts and direct jump.
3. **Reflowable reader:** preserve source order; render question stem, figures, options, source tag and printed-page locator as readable content. Avoid embedding the entire scan as the only reading mode.
4. **Page navigation:** show printed page labels and let students jump to a page or chapter. Also preserve internal PDF page for source audit. Page navigation matters when print and digital users need to locate the same material.
5. **Answer and solution controls:** keep answers and explanations collapsed until requested; distinguish “answer available”, “explanation available” and “answer only”. Render multi-answer prompts clearly and support exact-set interaction.
6. **Source and issue reporting:** show the raw/corrected university-session source tag, provide report actions for wrong question, option, key, explanation or missing figure, and keep editorial extraction flags out of the normal student UI.
7. **Study tools:** bookmark question/chapter, personal notes, read progress, resume last position, search stem/explanation, font-size and line-spacing controls, light/dark theme and offline availability.
8. **Practice bridges:** “Practice this topic/chapter”, Flash, mixed-subject practice and self-test. Keep the score label explicitly unconfigured/non-official until a real rule exists.
9. **Accessible controls:** interactive touch areas should meet Android's 48×48dp recommendation; figures need meaningful alternative descriptions, not only “Question figure”.

A structured, reflowable reader with a TOC and printed-page navigation is the best fit. A plain PDF viewer alone would not provide the question-level search, answer reveal, explanation states, adaptive text or progress features that this dataset can support.

## 7. Recommended staged import workflow

### Stage A — editorial/source reconciliation
- Obtain the missing extraction spec/checkpoint and confirm which of the adjacent PDFs is the exact source edition.
- Resolve the 263 stale audit-only records, the single missing audit ID and the 63 flag-set mismatches.
- Review key-critical flags (badge_explanation_mismatch, possible_badge_error, answer_unreadable, multi/double/triple badges).
- Decide which source-page gaps and omitted non-option statements need explicit book coverage notes.
- Confirm permission/owner attestation for this Science Master QB edition, logo and every reused figure.

### Stage B — deterministic conversion in external staging
- Build a reproducible converter from JSONL to one LibraryPack with stable unit IDs and question order.
- Normalise BIO/MATH, but retain original subject values in the conversion manifest.
- Preserve raw source_tag, seq, printed_page, pdf_page, extraction flags and cleaned figure descriptions.
- Generate explicit answer/content verification statuses. Never turn missing, contradictory or unreadable keys into verified answers.
- Copy only matched figures; use assets/aspect-master-qb/<question-id>.<ext> paths. Keep the one missing figure out of assetPaths.
- Optimise images and verify formula/text readability at mobile width before copying them into the app.

### Stage C — validation and isolated SQLite dry-run
- Run validateLibraryPack and pnpm packs:validate.
- Run pnpm question-assets:index followed by pnpm question-assets:check.
- Run pnpm content:build and pnpm content:check.
- Install the pack into a fresh temporary SQLite database using the existing Library importer; verify 14,564 IDs, 58,917 options, unit memberships, source metadata, no foreign-key failures, expected eligible/review counts, and idempotent second install.
- Add regression tests for null answers, no_correct_option, multi-answer exact-set keys, missing figure, source page/tag persistence and repeated stems.
- Run the full test suite, TypeScript, lint and git diff --check.

### Stage D — app experience and release
- Implement recursive TOC + reader + source filters/progress.
- Install on a physical Android device and verify Bangla/English, formulas, all figure classes, long stems, five-option questions, multi-select, missing explanation, page jumps, bookmark/resume and offline behaviour.
- Measure actual APK size and cold-start impact before release. Do not combine this content expansion with an unrelated version bump or release task until the build is measured and approved.

## 8. Final verification record

| Verification | Result |
|---|---|
| ZIP integrity | Pass |
| Extraction | 502/502 entries |
| JSONL parse | 14,564/14,564 |
| Duplicate IDs within dataset | 0 |
| Collision against current app IDs | 0 |
| PNG decode | 499/499 |
| Figure references matched | 499/500; one source-confirmed missing crop |
| Current app baseline content count | 16,407 |
| Project code/data import performed | No |
| Seed rebuilt / APK created | No |
| Physical device QA of this book | Not performed |

**Working-tree protection:** At the start of this audit, the app repo already had uncommitted release/configuration/documentation edits in app.config.js, brand.config.json, package.json and several release docs. Those changes were pre-existing and have been left untouched. Only this audit report and the directly related stale schema paragraph are intended for the audit commit. No push is performed.

## 9. References

- Android Developers, Make apps more accessible: https://developer.android.com/guide/topics/ui/accessibility/apps
- W3C, EPUB Accessibility 1.2 (page navigation, TOC and reflowable publication guidance): https://www.w3.org/TR/2026/CRD-epub-a11y-12-20261111/
- React Native, Images (static resources and bundled image handling): https://reactnative.dev/docs/images
