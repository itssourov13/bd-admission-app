# JU Science Full Collection — Import Readiness Audit

**Audit date:** 2026-11-27
**Status:** Audit complete — direct import is **NO-GO** pending reconciliation and answer/content QA.
**Scope:** Read-only audit of the Muse package, its internal metadata, and compatibility with the existing BD Admission App Varsity question-bank pipeline. No application code, source pack, database, seed, APK, or user data was changed.

## 1. Target package and integrity

- Input: `/home/kali/gpt-workspace/bd-admission-app-data/ju/JU_Science_Full_Collection_FINAL_2026-11-22.zip`
- ZIP size: 2,562,996 bytes.
- SHA-256: `013cf622e691f6084684139a279084775fa2f91ba7718404ac4cc315376194f6`
- ZIP CRC test: PASS.
- Archive entries: 88 (86 JSON packs, one build report, and the JU directory entry).
- Uncompressed size: 17,744,896 bytes.
- All 86 JSON files parsed successfully. Question IDs, paper IDs and batch IDs are unique within the package.
- Extracted for audit only to `/tmp/ju-full-collection-audit-2026-11-27`; the supplied ZIP and external source directory were not modified.

The package contains JU Science A, D and H material across sessions 2010–11 through 2025–26. It has 86 pack files representing 94 paper records and 7,253 question records. The package is a question-bank export plus a build report; it does not include the original PDF/HTML/TSV source captures or question-image assets referenced by its metadata.

## 2. Package data profile

| Metric | Count / state |
|---|---:|
| Packs | 86 |
| Paper records | 94 |
| Questions | 7,253 |
| Options | 29,012 (four per question) |
| Source metadata references | 153 |
| Unique source-document IDs | 112 |
| AI-written explanations | 7,253 / 7,253 |
| Question-level figure/asset paths | 0 |
| Exam rules | 94, all `unconfigured` |

### Verification state

The build report's cross-tab is consistent with the JSON data:

| Content status | Answer verified | Answer unverified | Answer unknown | Total |
|---|---:|---:|---:|---:|
| Verified | 3,457 | 123 | 21 | 3,601 |
| Unverified | 18 | 3,465 | 169 | 3,652 |
| **Total** | **3,475** | **3,588** | **190** | **7,253** |

Important interpretation:

- The package reports **zero questions verified against an original JU question paper**. Its `verified` state means the stated secondary-source text/key comparison criteria were met; it does not establish official-paper authenticity.
- Content and answer status are separate. AI-solving an answer cannot, by itself, verify that the stem/options were transcribed from the correct paper.
- The build report records 496 key-dispute notes. These must not be automatically promoted.
- The build report records 193 keyless items. The JSON separately contains 190 `unknown` answer states; keyless and answer-status counts are not interchangeable.
- There are 18 multiple-choice questions. The package also preserves 16 verified `no_correct_option` dispositions; those remain browse-only under the current scoring predicate.
- All 7,253 explanations are marked `explanationSource: ai_generated` and `explanationVerification: unverified`. Their presence is not evidence that either the answer or the explanation has been independently checked. The aggregate explanation text is approximately 487,422 words.

### Content/answer QA risk

- 3,601 validator warnings are expected from mapped answer IDs whose answer state is not verified.
- 41 further warnings identify questions with identical option text.
- The app's current eligibility rules, replayed against the package, yield an estimated **3,439 scored-practice-eligible questions** and **3,586 structurally safe review candidates**. These are not 7,253 practice-ready questions.
- A further 42 questions have option text duplicates under a case-insensitive check; the app's exact eligibility predicates exclude records where a correct option is text-identical to another option.
- 2013–14 is the largest weak-coverage block: 780 questions, with 133 content-verified, 128 answer-verified and 42 keyless according to the build report.
- The build report describes a 180-question conflict group in the older source-key comparison and flags a systemic concern around the folded A5 Statistics paper's printed answer table. This group requires evidence-led review, not bulk AI promotion.

### Known source-coverage exceptions

- JU D Unit 2025–26 Set R Q6 (image-only “which figure is different?” options) was omitted because neither web source exposed readable option text.
- JU A Unit 2025–26 Set Q position 58 has no stem rendered by either comparison source. The placeholder remains in the pack; the answer was matched by position, while content remains unverified.
- No question-level figure assets are included in this ZIP. This is not proof that the source book contains no figures.

## 3. Structural validation against the app

The existing app validator was run directly against every extracted package file:

- **86/86 valid**, zero validation errors.
- 3,642 warnings in total: 3,601 answer-status warnings and 41 identical-option warnings.
- No broken question-to-option, source-document, institution, paper or appearance references were found by the structural checks.
- All records use institution `ju` / code `JU` and category `varsity`.
- All 94 paper rules are deliberately `unconfigured`; no official question count, duration, total marks or per-answer scoring values are supplied.
- The package does not set `replaceExistingPaperContent` on any pack. A normal import would therefore be additive unless a conversion step adds explicit replacement instructions.

**Conclusion:** JSON shape is compatible with the existing version-1 QuestionPack contract. This does **not** mean the package is currently safe to import. App-level ID ownership and replacement semantics are material blockers.

## 4. Existing app inventory and replacement mapping

Audit baseline read from the current repository:

- Existing Varsity source: 230 packs / 14,579 questions.
- Existing JU records: 134 pack files / 6,537 questions:
  - Normal `ju` bank: 50 packs / 1,526 questions.
  - Separate `ju-unverified-bank` (JU-U): 84 packs / 5,011 questions.
- The new package contains the same 1,526 question IDs as the normal JU bank, plus 5,727 IDs not currently present in the app.
- None of the 5,011 old JU-U question IDs appears in the new collection.
- All 84 legacy `ju-unverified-*` paper identities have a matching new canonical `ju-*` paper identity after removing the old `ju-unverified-` prefix.
- 50 new paper IDs already exist in the normal JU bank; 44 are new paper IDs.
- The new package therefore represents a real cutover of both existing JU and JU-U content, not a simple addition to the normal JU catalogue.

If the current JU scope is fully replaced by this package, the arithmetic source inventory would become approximately **182 Varsity packs / 15,295 questions** (remove 134 JU/JU-U packs and 6,537 questions, add 86 packs and 7,253 questions), before any unrelated future content changes.

## 5. Hard import blockers

### 5.1 Existing question ownership conflicts

The importer refuses to update a question ID if that ID is already owned by a different batch.

- Existing question-ID overlap: 1,526.
- Same existing batch owner: 194.
- Different existing batch owner: **1,332**.

The raw package will therefore hit the importer's cross-batch ownership guard. Do not bypass that guard globally. A one-time migration must explicitly reconcile these 1,332 existing rows while preserving the stable question IDs wherever possible, so old bookmarks and attempts continue to resolve to the same questions.

### 5.2 Source-document ID collisions

- The package has 153 source-document references but only 112 unique IDs.
- `udvash-ju-abswer-combined` is reused by 40 packs; `pathshala-ju-a-2021-2022-compilation` is reused by three packs.
- 92 package source IDs already occur in the current app's JU packs.
- Of those, 66 have an existing batch owner that conflicts with the incoming pack owner; only 26 overlap with an owner-compatible batch.
- The reused source metadata itself was consistent within the ZIP, but the app database requires globally unique source-document ownership.

The conversion must assign collision-safe source IDs (normally batch-scoped), then update every reference atomically: batch source list, question source, appearance source and exam-rule source list. Keep original filename/hash/title/notes unchanged as provenance.

### 5.3 Batch IDs already exist

Thirteen incoming batch IDs already exist in app source. They need an explicit ownership/merge decision; do not assume that changing the batch description is equivalent to replacing the full content.

### 5.4 Replacement and legacy retirement

The current importer clears appearances only for explicitly declared replacement paper IDs. The incoming ZIP sets no replacement flag. In addition:

- The 84 legacy JU-U paper IDs are not the canonical IDs in the new archive, so they will not be cleared by simply enabling replacement on the new packs.
- The app already has a soft-retirement mechanism (`exam_papers.retired_at` and `question_batches.retired_at`, migration v11) that can remove legacy content from the active catalogue while retaining source/question rows for historical attempts and bookmarks.
- A safe cutover needs to replace the 94 canonical paper contents and retire all 84 superseded JU-U paper identities and their legacy batches. Do not delete historical questions or user-owned data.

### 5.5 App data model currently drops some Muse QA metadata

The current QuestionPack type/importer persists question text, options, key/content verification statuses, explanation, source/page/question references and appearances. It does not persist the package's per-question `extractionNote`, `explanationSource` or `explanationVerification` fields. Those notes contain important key-dispute, duplicate-option and transcription evidence.

Before displaying these explanations as student-facing reviewed solutions, either extend the stored content model/UI to preserve and disclose their AI-generated/unverified state and QA notes, or keep them out of the trusted explanation display until reviewed. Do not silently discard 496 key-dispute notes.

## 6. Recommended verification work before import

The owner's proposed approach—cross-check content, then solve unresolved answers—is appropriate, with separate gates:

1. **Content gate:** reconcile stem, every option, order, subject and paper/session identity against the original source where available, or at least the documented independent sources. Promote only records meeting the declared evidence threshold. AI answer solving is not content verification.
2. **Answer gate:** for unverified/unknown keys, solve from the exact transcribed stem/options using independent derivations, preferably with two blind passes and a subject-reference check. Record derivation/evidence and compare against the printed key and secondary-source keys. Promote only when the result is unambiguous and the option text maps to one unique option.
3. **Priority review queues:** first isolate the 496 key-dispute records, the 193 reported keyless records, the 41 duplicate-option warnings, the stem-less A Set Q record, the omitted D Set R figure question and the 2013–14/A5 low-coverage block.
4. **Multiple-answer handling:** preserve all 18 multiple-choice records as such; verify the full correct set, not only one option. Keep the 16 source-declared no-correct-option questions browse-only.
5. **Explanation gate:** independently verify calculations/reasoning, notation, and Bangla/English wording. Keep `explanationVerification: unverified` until that pass is complete.
6. **Evidence ledger:** record old/new question ID, source evidence, content decision, answer derivation, conflicts, reviewer outcome and final status. Never promote a whole batch just because one sample passes.

Do not automatically mark every unverified record as verified after a single AI solve. A question with a corrupted stem, missing visual, ambiguous/duplicated options, multiple defensible answers or disputed source keys must remain unresolved until the source defect is addressed.

## 7. Import and cutover plan (proposal only)

1. Keep the supplied ZIP immutable. Prepare a separate deterministic staging output with a manifest and hashes.
2. Normalize/namespace repeated source IDs and reconcile the 13 existing batch IDs.
3. Build an explicit old-to-new paper/question/source mapping. Preserve the 1,526 stable question IDs and user history where identity is genuinely the same; resolve the 1,332 batch-owner conflicts through a dedicated transactional migration, not by weakening the generic importer guard.
4. Add explicit replacement semantics for each of the 94 canonical papers. Retire the 84 obsolete JU-U paper records and legacy batches with the existing tombstone mechanism; retain old question/source rows for history.
5. Preserve all per-question QA metadata needed for student disclosure and future review. Map the existing 12 subject labels deliberately; the app has labels for the extra subjects, but `Mathematics`, `General Mathematics` and `Higher Mathematics` should not be merged without content review.
6. Keep all 94 exam rules unconfigured unless exact paper/session/unit rules are established from reliable sources. The generic Standard Exam fallback must not be presented as an official JU-paper simulation.
7. Validate the converted packs, run an isolated SQLite transaction/import dry-run, check FK integrity and idempotency, verify old bookmarks/active and completed sessions/results still resolve, then run focused JU regression tests and the full content build checks.
8. Update the JU-specific tests and expected counts. Current assertions explicitly expect the old 50-pack/1,526-question JU bank and 84-pack/5,011-question JU-U bank (notably `tests/ju-hstu-question-packs.test.ts`, `tests/ju-hstu-unverified-import.test.ts` and `tests/universities.test.ts`).
9. Measure the rebuilt SQLite seed and Android package size, then perform physical-device QA before release.

## 8. Rights and source provenance

The ZIP describes source material from publisher question-bank scans and secondary question platforms, but contains no rights/permission document for this exact collection. Existing ASPECT/RU source attestations do not automatically cover this JU package. Confirm the right to distribute the transcribed question content and any future source figures before shipping it in the APK.

Also note: original source documents referenced by metadata are not present in the `ju/` folder or ZIP. Their hashes/filenames provide traceability, but the ZIP alone is insufficient to repeat a full visual/source-page audit. Obtain the exact matching source edition/captures before final adjudication of disputed or visually dependent records.

## 9. Final verdict

| Area | Result |
|---|---|
| ZIP integrity and JSON parse | PASS |
| Internal IDs and references | PASS |
| Existing app QuestionPack schema validation | PASS (86/86; warnings retained) |
| Answer/content verification coverage | PARTIAL; not all practice-ready |
| Explanation verification | NOT DONE (all unverified) |
| Existing app direct importer compatibility | **BLOCKED** (batch/source/question ownership collisions) |
| Safe replacement/cutover mapping | MAPPED, implementation pending |
| Exam rules | All 94 unconfigured |
| Visual-question completeness | Incomplete; no bundled assets and one known omitted figure question |
| Rights confirmation | Not included in package |
| App code/data/database/seed/APK changes | None |

**Recommendation:** Do not import the raw ZIP directly or mark all records verified. The package is structurally valid and is a strong replacement candidate, but it needs the answer/content QA pass, collision-safe transactional cutover, explicit retirement of the JU-U legacy bank, and preservation of its question-level QA metadata first.

## 10. Audit method and repository state

Checks performed: ZIP CRC/SHA-256, archive manifest, all JSON parsing, unique-ID/reference checks, package-level app validator, question/answer status reconciliation, app eligibility-predicate replay, existing JU/JU-U source inventory, paper alias mapping, source/batch/question ownership collision analysis, and inspection of the current importer/schema/docs/tests.

The application repository was already on branch `feat/import-hstu-verified-answers-2026-11-12` with unrelated pre-existing modifications in app/release configuration and documentation. Those changes were left untouched. This audit added no application code or content changes.
