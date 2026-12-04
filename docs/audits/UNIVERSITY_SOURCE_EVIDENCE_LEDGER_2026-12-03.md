# University Question Source-Evidence Ledger

**Date:** 2026-12-03
**Status:** Investigation complete for the evidence that exists on this machine. **No question pack, answer key, option, explanation, ID, provenance, verification state or practice gate was changed.** Display formatting stays in the renderer (AGENTS.md: math/scientific notation is display-only).

## 1. Decision applied

A pack-text correction needs independent original-paper or source-page evidence. The Lokkho/Chorcha capture that supplied the current RU text is not independent of itself. Where no such evidence exists, the candidate and the evidence gap are recorded here and the pack is preserved.

## 2. Source availability (searched 2026-12-03)

| Source | Available locally? | Use |
|---|---|---|
| Original RU/JU/CU/HSTU paper PDFs or page images | **No.** No PDF or page image for these universities exists under `/home/kali/gpt-workspace` (only ASPECT contact sheets and 2 issue screenshots). | none |
| RU Lokkho/Chorcha capture | Only as the pack text itself | not independent |
| JU verification workspace (`bd-admission-app-data/ju/`) | Yes: JSON/CSV ledgers | JU policy states its content baseline is *operational acceptance only, not original-paper authentication*; duplicate-option questions are already a deferral category |
| CU / HSTU upgrade workspaces | Yes: JSONL staging and reports | derived work, not originals |
| ASPECT Master QB 2026 (`extracted/aspect_questions.jsonl`, 14,564 records, printed page numbers) | Yes | **Independent secondary transcription.** It corroborates; it is not an original paper and has its own OCR errors (e.g. `Eerophytes` for Xerophytes in the match for `ru-sci-vq-2018-2019-d1-01-p113-q039`). |

Source locators: only 45 of the 130 scanner findings at review severity or above carry a page (`@p?` otherwise). 39 of those 45 are JU duplicate-option findings. RU and CU findings carry no page at all, so a page-level re-check is impossible even with the originals.

## 3. Scanner candidates by queue (130 at review severity or above; 154 total)

Reproduce: `node scripts/audit-question-quality.mjs --dir data/question-packs --min review --json /tmp/qaudit.json`, then `python3 tools/quality-triage/triage_candidates.py /tmp/qaudit.json`.

| Queue | Findings | Duplicate-option | Other |
|---|---:|---:|---|
| RU (Chemistry 5, Physics 6, Higher Math 6, Biology 13) | 30 | 21 | 4 Bangla caret, 3 option-label prefix, 2 explanation extraction note |
| JU | 49 | 48 | 1 explanation extraction note |
| CU | 29 | 28 | 1 explanation extraction note |
| HSTU | 22 | 21 | 1 explanation extraction note |

Duplicate-option structure (118): the stored correct key is **one of the two duplicated options in 29** (RU 6, JU 11, CU 3, HSTU 9): the highest-priority review set, because the question then shows two identical-looking options with one marked correct. The key is unknown for 22 (JU 12, CU 9, HSTU 1) and those stay unknown.

## 4. ASPECT cross-check of 125 candidates (same university + subject; true stem ratio >= 0.90)

Reproduce: `python3 tools/quality-triage/aspect_crosscheck.py /tmp/qaudit.json --aspect <aspect_questions.jsonl>` (read-only; filters to the same university and subject and enforces a final SequenceMatcher ratio of at least 0.90). ASPECT remains a secondary transcription, not an original paper.

| Duplicate-option result | Count | University split | Meaning |
|---|---:|---|---|
| ASPECT also prints the duplicated options identically | 11 | JU 5, HSTU 4, CU 1, RU 1 | corroborates an authentic repeat; not a pack defect by itself |
| ASPECT prints those option positions differently | 8 | JU 4, HSTU 2, RU 2 | possible transcription discrepancy; low confidence because similar stems can still be different paper variants |
| No qualifying ASPECT record | 99 | RU 18, JU 39, CU 27, HSTU 15 | unresolved; no corroboration |

The remaining 7 text-format candidates in the 125-row cross-check are 4 RU Bangla-caret findings with no qualifying ASPECT match, and 3 RU option-label-prefix findings (one same-subject/same-university stem match needing manual comparison, two without a match).

The eight duplicate-option differences are: HSTU 2016–17 Biology q05 (Roman-numeral option text); HSTU 2024–25 B Shift-2 Mathematics q07 (e^2x vs e^{2x}/e^x); JU 2016–17 A Set-12 Physics q07 and A Set-5 Physics q05 (numeric/units differ); JU 2024–25 A Set-02 Chemistry q05 (Roman-numeral option combinations); JU D 2025–26 Set-R Chemistry q22 (OCR-like chemical notation); RU 2014–15 F q052 (100 mL vs 100/110 mL); RU 2019–20 C Group-1 q027 (Biot–Savart expression exponent/formula differs). These are leads only; none authorises changing the pack or answer key.

The full per-record output is regenerable with the command above; it is intentionally not committed (derived data, 125 records). The matcher requires university + subject agreement and checks the final similarity ratio, not only SequenceMatcher's upper-bound shortcuts.

## 5. Per-queue decision record

### 5.1 RU Chemistry / Physics (first queue)

| Lead | Evidence available | Decision | Confidence |
|---|---|---|---|
| q058 `ru-sci-c-2025-2026-ruc-group2-mcq-q058-112196-ch`: option b `[CI-]`, option d `KCI` (likely Cl⁻, KCl) | In-record only: option a and the explanation use `Cl⁻` / `KCl`. No original page. | High-priority pending correction candidate. **Pack unchanged.** | high that it is an OCR slip; no independent source |
| q054 (Faraday / CaCl₂ / gram), q055 option digit, q042 missing multiplication sign, Physics q006/q009 explanations, length symbol, stray labels, ICT bullet | none beyond the capture | unverified leads, pack unchanged; no explanation fabricated | unknown |
| Physics group-2 q010 walking/friction key | none | separate key review; **key not touched** | unknown |
| RU option-label prefix (3): Physics `ru-sci-c-2011-2012-ruh-mcq-q006` options B, C (`(B) ...`, `(C) ...`), Chemistry `ru-sci-c-2022-2023-ruc-group2-mcq-q043` (`B. ...`) | ASPECT stem matches only for the Chemistry one | pack unchanged (stored text is never rewritten; any display handling belongs in the renderer) | medium |
| Spacing / OCR-style notation (`H 2 SO 4`, `N 2`, `10 -19`, `K p`, `Cu₂Cl 2`, `gL - ¹`) | display-layer matter | stays in the renderer, not in pack JSON | n/a |

### 5.2 RU Biology (caret artefacts, 4)

Affected fields are **explanations**, not stems or options: `ru-sci-c-2022-2023-ruc-group1-mcq-q120-111282-ch`, `ru-sci-c-2024-2025-ruc-group2-mcq-q101-111712-ch`, `ru-sci-vq-2018-2019-d1-01-p113-q008-p117-n0058-bk`, `...q039-p119-n0089-bk` (patterns such as `শ^সন` for `শ্বসন`). ASPECT carries the same stems, options and keys, but not these pack explanations, so it is no evidence for the explanation text. The repair is obvious orthography, yet it was not applied (no independent source for the explanation). Candidate for a future ledger once the owner accepts an evidence standard for explanations.

Side finding: for `...q008-p117-n0058-bk` the pack and ASPECT list options b and d in swapped positions (`কোষে পানির পরিমাণ কম থাকলে` / `কোষে খাদ্য ঘাটতি থাকলে`). The key is `c` in both, so nothing is affected; option order is preserved by rule.

### 5.3 JU, CU, HSTU

Duplicate-option candidates are classified, not changed: 11 corroborated authentic repeats, 8 low-confidence "differs" candidates and 99 unresolved under the stricter same-university/subject matcher. JU already defers these under its own policy. Keep all verified/unresolved states unchanged. CU's five native figure references and HSTU's lack of any: no new figures were generated.

### 5.4 RU-V Library (separate, last)

Not started. 27 candidates (15 Bangla caret, 11 duplicate-option, 1 options-in-stem) remain scheduled after the university queues; the package version and ZIP must not change until a complete validated batch exists.

## 6. What would unlock edits

1. The original paper page (image or PDF) for any queued question, recorded with its source page.
2. Or an owner decision that the ASPECT transcription is an acceptable second source for specific, listed fields (then the 8 "differs" candidates and the 4 caret explanations can be reconsidered as reviewed ledger entries in `data/question-edits/`).

Until then the correct state is "candidate recorded, pack unchanged".
