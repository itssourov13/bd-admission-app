## Resolution addendum — Muse status mapping and package v3 (2026-11-29)

The investigation above recorded the original converter defect. It has now been corrected and independently exercised by the status-mapping tests. The dataset-level Muse method statement is treated as authoritative, and the mapping uses the source key, confidence, flags, conflicts and a narrowly evidence-backed review table. The source JSONL was not rewritten and no answer key, option order or stem was changed.

### Final status totals

| Axis | Verified / present | Exception / absent |
|---|---:|---:|
| Answer verification | 14,165 verified | 399 unverified exceptions |
| Content verification | 14,104 verified | 460 unverified exceptions |
| Explanation verification | 10,418 verified | 223 unverified; 3,923 absent |
| Practice gate | 13,230 open | 1,334 blocked |

The source totals are 14,564 questions, 14,366 explicit A–E keys, 124 `none` dispositions and 74 missing keys. Answer confidence remains high 14,464 / medium 54 / low 46. All 46 low-confidence records have no key; therefore low confidence is not being used to demote otherwise valid keyed high/medium records.

### Answer exception reasons (overlapping)

- `badge_explanation_mismatch`: 118
- `no_correct_option`: 124
- `no_key`: 74
- `low_answer_confidence`: 46
- `multiple_badges`: 43
- `possible_book_error`: 32
- `conflicting_key`: 24
- `possible_badge_error`: 21
- `answer_unreadable`: 17
- `multiple_correct_options`: 13
- `explanation_result_conflicts_key`: 13
- `badge_obscured`: 7
- `answer_ambiguous`: 2

The reason counts overlap and must not be summed to obtain the 399 unique exception records.

### `possible_book_error` editorial review

All 39 records for which `possible_book_error` was the sole answer-critical signal were individually reviewed against the printed question and explanation. Sixteen have a key that is correct for the question as printed; their issue was scoped to stem/options (9) or explanation (7), so answer status remains verified while the appropriate content/explanation flag and closed gate remain. The other 23 sole-signal records remain answer exceptions. Other records with an additional answer-critical signal are not rescued by this review. The exact reviewed IDs, evidence strings and scopes live in `scripts/aspect-master-qb-rules.json`; `scripts/tests/master-qb-status.test.mjs` validates those entries against the source.

### Package v3 and importer verification

- Package ID: `aspect-varsity-solution-master-qb-science-2026@3`
- ZIP bytes: 2,347,198
- SHA-256: `80ba08aa3653058abc75caf8a968f2c58142c82dd07e9901bb55144ffc8728e5`
- Two independently generated archives are byte-identical. v1/v2 are preserved; the bundled catalogue and real-package test fixtures target v3.
- Real v3 package-to-SQLite round trip passed, preserving 14,564 questions, 58,917 options, provenance, rights and the expected status/gate totals. The real app `ELIGIBLE_SQL` returns 13,230 and no answer/content exception enters the scored pool.
- Visual-dependent set: 534 records; all 534 retain a visual-pending practice gate; 519 have verified answers and 514 have verified content. The absence of assets does not downgrade answer status.

The package-status tests and the downloader lifecycle tests are host-side checks, not native-device verification. The full final release-gate result is recorded in `docs/CURRENT_STATE.md` and `docs/HANDOFF.md`. The 499 original visual crops remain paused/excluded.

# ASPECT Master QB — answer-status reconciliation and converter defect

**Date:** 2026-11-29
**Scope:** source evidence and conversion of Muse's ASPECT Master QB extraction into Library Package Format 2.
**No question content, answer key, package ZIP or app source was changed while writing this report.**

## Executive finding

The current package's `answerVerificationStatus: "unverified"` on all 14,564 questions is **not a faithful representation of Muse's documented review work**. It comes from an unconditional assignment in our package-conversion script.

The source archive's `extracted/README.txt` says that answers from circled badges were triple-checked against the ASPECT Explanation and option text, and that the book is the source of truth.

The source JSONL also carries a per-question `confidence` object and flags. However, it does **not** include an explicit per-question `answerVerificationStatus`, `contentVerificationStatus` or `verified` boolean. The converter did not map the confidence/flags to a reviewed status; it hard-coded both statuses to `unverified`.

Therefore:

- It is wrong to claim that Muse left every answer unverified.
- It is also wrong to mass-promote all 14,564 records to verified without respecting missing keys, no-correct-option dispositions, confidence levels, answer-blocking flags and conflict groups.
- The current package/app status needs a source-evidence-based per-question reconciliation and deterministic package rebuild. Until that is done, the current `unverified` values are marked **conversion-induced / non-authoritative** rather than a final Muse review outcome.

## Evidence checked

### 1. Muse extraction README

The source archive `/home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026/Aspect_Varsity_Solution_Master_QB_FINAL_2026-11-22.zip` includes `README.txt`. It describes the 14,564-question final master dataset and says answer badges were triple-checked against the ASPECT Explanation and option text.

This is a dataset-level method statement. It is evidence of an answer-review workflow, not a per-question status field.

### 2. Raw JSONL field inventory

Canonical extracted source:

`/home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026/extracted/aspect_questions.jsonl`

It contains 14,564 records. Each record has `answer`, `confidence`, `flags`, and question/options/explanation/source metadata. It does not contain a per-question `answerVerificationStatus`, `contentVerificationStatus`, `answer_verified` or `verified` field.

Answer-key value distribution:

| Source `answer` | Count |
|---|---:|
| A–E key | 14,366 |
| `none` (no correct option disposition) | 124 |
| `null` / absent key | 74 |
| **Total** | **14,564** |

Per-question `confidence.answer` distribution:

| Confidence | Count |
|---|---:|
| `high` | 14,464 |
| `medium` | 54 |
| `low` | 46 |
| **Total** | **14,564** |

Confidence is not itself a verification status. It must be combined with the documented review method, key disposition, flags and conflict analysis.

The extraction README's 7,997 flagged-row count is stale; the current JSONL has 8,261 flagged records. Flags overlap and are not additive.

### 3. Converter assignment (root cause)

File: `scripts/build-book-package.mjs`.

In `convertQuestion()`, the script writes:

```js
answerVerificationStatus: "unverified", contentVerificationStatus: "unverified",
```

for every record. The source values are not read for either field because they are absent from the JSONL. This produces exactly:

| Package field | Package count |
|---|---:|
| `answerVerificationStatus = unverified` | 14,564 |
| `contentVerificationStatus = unverified` | 14,564 |

The script comment above the rights metadata correctly says the 2026-11-29 owner attestation confirms distribution permission only. But the converter then treated the absence of explicit status fields as a reason to blanket-set all answers/content unverified. That discarded the separate Muse evidence instead of deriving an explicit per-question result.

### 4. Existing answer and content risk handling

The package's `practiceGate` is independently calculated from flags, key availability, low-confidence keys, conflicting keys, duplicate options, visual dependencies and text corruption. The conversion report records 1,148 uniquely blocked questions and 13,416 with an open gate. The gate is not an answer-verification status.

The converter reports these gate-reason counts; reasons can overlap:

| Gate reason | Count |
|---|---:|
| visual pending | 534 |
| answer-blocking flag | 283 |
| content-doubt flag | 219 |
| no correct option | 124 |
| identical options | 89 |
| missing key | 74 |
| low answer confidence | 46 |
| conflicting key | 24 |
| corrupt replacement character | 1 |
| **Unique blocked questions** | **1,148** |

The data has 534 visual-dependent records and 499 supplied PNG crops. Those crops remain paused and excluded from the package. No visual-dependent question should be treated as complete merely because it has a text record.

## Eligibility tiers from the independent re-audit

These are **eligibility candidates**, not status fields already present in Muse's JSONL:

| Tier | Rule | Count |
|---|---|---:|
| E0 | explicit A–E key, answer confidence high, none of the five answer-blocking flags | 14,212 |
| E1 | E0 minus conflicting-key groups and identical-option records | 14,118 |
| E2 | E1 minus specified content-doubt flags (`possible_book_error`, option uncertainty/misprint, explanation reasoning error) | 13,998 |
| E3 | E2 minus all figure/figure-note-dependent records | 13,492 |

The E0 set is the first candidate tranche for answer-status reconciliation, not automatic evidence that all E0 rows should be promoted without review. E1/E2/E3 progressively remove additional structural/content risks. Their counts must be reproduced from the authoritative source before any status change.

## What `practiceGate: open` currently means

`practiceGate: open` means the converter did not generate a blocking reason for that record. It does **not** mean verified.

The app's `ELIGIBLE_SQL` requires all of:

- `answer_status = 'verified'`
- `content_status = 'verified'`
- `practice_gate = 'open'`
- structural option checks.

Since the current package hard-coded both verification fields to `unverified`, none of its questions enter the verified scored pool, even if the gate is open. This is a consequence of the converter's blanket assignment, not proof that Muse did not review answers.

## Required correction before publication (historical; completed by the resolution addendum above)

1. Create a deterministic, reviewable per-question status mapping using the Muse extraction method statement, `confidence.answer`, explicit key disposition, answer-related flags, repeated-stem/conflicting-key groups and independent audit ID lists.
2. Separate **answer verification** from **content/text verification**. Do not derive one status from the other.
3. Keep `none`, missing keys, low/medium confidence and answer-blocked/conflicting records in appropriate non-scored/unverified states unless a specific reviewed disposition says otherwise.
4. Retain `practiceGate` as an independent safety exclusion. Do not make `open` imply verified.
5. Add conversion-report totals by status and reason, plus tests that prove the generated package preserves the intended per-question mapping.
6. Regenerate the package ZIP and verify manifest/file hashes, real importer behavior, and final scored/provisional counts before replacing the current ZIP.

No verification statuses, keys, source JSONL records or package artifacts were changed as part of this documentation-only reconciliation.
