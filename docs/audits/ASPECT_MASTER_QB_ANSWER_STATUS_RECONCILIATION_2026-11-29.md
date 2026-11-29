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

## Required correction before a new package is published

1. Create a deterministic, reviewable per-question status mapping using the Muse extraction method statement, `confidence.answer`, explicit key disposition, answer-related flags, repeated-stem/conflicting-key groups and independent audit ID lists.
2. Separate **answer verification** from **content/text verification**. Do not derive one status from the other.
3. Keep `none`, missing keys, low/medium confidence and answer-blocked/conflicting records in appropriate non-scored/unverified states unless a specific reviewed disposition says otherwise.
4. Retain `practiceGate` as an independent safety exclusion. Do not make `open` imply verified.
5. Add conversion-report totals by status and reason, plus tests that prove the generated package preserves the intended per-question mapping.
6. Regenerate the package ZIP and verify manifest/file hashes, real importer behavior, and final scored/provisional counts before replacing the current ZIP.

No verification statuses, keys, source JSONL records or package artifacts were changed as part of this documentation-only reconciliation.
