# Question Formatting Audit — 2026-12-03

**Scope:** Read-only scan of all 182 university question packs (15,295 questions), the bundled RU-V Library pack (1,828 questions), the 58-question-report intake archive, and the active display-rendering path. The external ASPECT Master QB (14,564 records) was inspected separately as a secondary source corpus, not as part of the installed app seed.

**Result:** Formatting remediation is **not complete**. The renderer hardening in commit `a717e93` fixed selected image-layout and math-display issues, but this audit confirms more visible cases remain. No question pack, Library pack, answer key, option, explanation, asset mapping, or database seed was changed during this scan.

## 1. Confirmed visible issues

| Issue | Confirmed scope | Example / evidence |
|---|---:|---|
| Lowercase `[image: ...]` placeholders in option text | 15 option occurrences across 4 CU questions; every affected option has no `assetPaths` | CU 2012–13 Chemistry Q22; CU 2024–25 Physics Q25; CU 2025–26 Chemistry Q14 and Q15. `QuestionCard` strips only uppercase stem markers and renders option text directly, so these descriptions remain visible as text rather than figures. |
| Broken isotope subscript display | At least 4 directly sampled questions/options | RU 2025–26 C Unit Q027 options use `\\(_{\\text{29}}^{\\text{68}}\\text{Cu}\\)`; current `formatMathText` output is `_{29}⁶⁸Cu`, leaving the atomic number un-subscripted. Similar forms occur in RU 2011–12 Q020, RU 2024–25 Q038 and RU 2020–21 Q058. |
| Unsupported vector macros shown literally | 32 question records contain `\\vec`; 2 also contain `\\imath` / `\\jmath` in the selected-macro scan | RU 2024–25 C Unit Q009 stem displays literal `\\vec{F}`, `\\hat{\\imath}`, and `\\hat{\\jmath}` commands. |
| Unsupported overline / logic notation | 13 questions contain `\\overline`; one question contains `\\bullet` | RU 2025–26 C Unit ICT Q002 option B displays literal `\\bullet`; options C/D use `\\overline` and remain unsupported by the current symbol normalizer. |
| Unsupported structured / chemistry / algebra macros | Examples include `\\cfrac`, `\\mathbb`, `\\emptyset`, `\\xrightarrow`, `\\stackrel`, `\\overset`, `\\bar`, `\\rm`, `\\lg`, `\\diagup` | RU 2012–13 Higher Mathematics Q049 uses `\\cfrac` and binomial coefficient placement which currently renders with literal commands / malformed weak scripts. |
| Plain-text scientific notation is not normalized | 55 candidate questions: RU 48, JU 5, CU 1, HSTU 1 | RU 2025–26 Chemistry Q042 options include `1.69×10 -3`, `1.31×10 -2`, and `2.5710 -3`; these have no supported math markup and remain exactly as stored/displayed. |
| Plain-text chemical formula spacing | 109 candidate questions after filtering decimal numeric tokens: RU 107, JU 1, CU 1 | Examples include `Al 2 O 3`, `H 2 SO 4`, `C 6 H 5 -CO-CH 3`, and `Fe 2+`. Many are clearly split formula tokens, although each must be distinguished from ordinary prose, units, and valid spacing before a display rule is applied. |
| Bangla OCR caret artefacts | 4 university questions and 14 RU-V Library questions | Examples such as `শ^সন`, `শে^ত`, and `পাশ^র্ীয়` appear in explanation, stem or option fields. The renderer deliberately preserves carets inside Bangla words; these are source-text defects, not safe math notation. |

The macro counts overlap; they are not additive. A curated scan found **68 unique university question records** containing at least one selected unsupported macro within explicit math delimiters. The broader list includes `vec` (32 questions), `overline` (13), `xrightarrow` (5), `bar` (4), `overset` (4), `mathbb` (3), `imath` (2), `jmath` (2), `stackrel` (2), and single-question occurrences of `bullet`, `cfrac`, `emptyset`, `lg`, `mid`, `rm`, `tilde`, `diagup`, `vert`, `AA`, and `underset`.

## 2. User-reported examples checked against the current renderer

| Question ID | Report / notation | Current finding |
|---|---|---|
| `ru-sci-c-2025-2026-ruc-group1-mcq-q027-111444-ch` | Cu isotope options / option formatting | **Still broken:** output leaves `_{29}` literal instead of rendering ₂₉. |
| `ru-sci-c-2024-2025-ruc-group1-mcq-q009-111129-ch` | Vector question / explanation formatting | **Still broken:** `\\vec`, `\\hat{\\imath}`, and `\\hat{\\jmath}` are not normalized by the active plain renderer. |
| `ru-sci-c-2025-2026-ruc-group1-mcq-q002-111463-ch` | Logic-gate question / option formatting | **Still broken:** option B contains literal `\\bullet`; the same question's `\\overline` options also need renderer support. |
| `ru-sci-c-2025-2026-ruc-group2-mcq-q042-112156-ch` | Scientific-notation options | **Still broken:** spaced exponent strings are plain text; option C also appears to lack a multiplication sign (`2.5710 -3`). |
| `ru-sci-c-2025-2026-ruc-group2-mcq-q055-112172-ch` | Chemical-formula option formatting | **Still broken:** options use split plain-text tokens such as `C 6 H 5 -CO-CH 3`; no math markup exists for the renderer to normalize. |
| `ru-sci-c-2024-2025-ruc-group1-mcq-q017-112099-ch` | Delta / explanation formatting | **The specific Delta symbol is now correct:** `\\Delta` displays as `Δ`. This does not prove every part of the question or explanation is otherwise correct. |
| `ru-sci-c-2024-2025-ruc-group1-mcq-q006-111115-ch` | Explanation formatting | Not flagged as a confirmed renderer failure by this scan; its displayed values are mostly already Unicode/superscript. The original report still requires a separate semantic/explanation review. |

## 3. Image marker handling: what is and is not broken

- **44 university stem fields** contain uppercase `[IMAGE:...]` capture markers. All 44 have non-empty `assetPaths`, and all referenced files exist in the pack asset directory. `QuestionCard` strips these uppercase markers from the stem while rendering the figure separately. These are not current visible placeholder defects.
- **15 lowercase option markers** across the four CU questions in section 1 have no option assets. The current option rendering path does not strip or interpret these markers. This is a confirmed issue.
- The two new RU redraw assets for q024/q052 remain held and unreferenced by packs; they do not resolve the unrelated CU option placeholders.

## 4. Candidate findings that need cautious review

- Six university option fields have an unmatched inline math opener. The scanner catches these syntactically, but their short contents are mostly literal numeric options (for example `\\(0` or `\\(1`). Confirm the intended visible form before editing.
- The spaced-formula scan is a heuristic. The 109-question set is a review queue, not 109 confirmed formula errors; some contexts can include element symbols, counts, units, or ordinary wording.
- The 55-question scientific-exponent pattern is also a review signal. A hyphen can sometimes mean subtraction or a range, not an exponent.
- HTML tags in two university explanations and one RU-V Library explanation are used in questions teaching HTML itself; those are intentional examples, not HTML leakage.
- The external ASPECT Master QB contains its own independent secondary-transcription artefacts (including one replacement character and figure/table notes). It is not the same as the app's installed university question data; these were not counted as current app defects.

## 5. Why the earlier formatting request was not fully completed

The previous stage completed shared image sizing and selected math-renderer fixes plus the guarded figure pipeline. It did **not** implement a question-by-question formatting correction pass across all packs. The earlier audit therefore should not be read as “all formatting issues fixed.” This scan confirms that additional renderer support and source-backed cleanup are still required.

## 6. Recommended repair order (not executed in this audit)

1. Fix option placeholder handling for the four CU questions: create real assets and map them to option `assetPaths`, or replace the placeholder with an explicitly supported text fallback after source/owner review. Do not merely hide the text if the missing figure is required to answer the question.
2. Extend display-only math rendering for isotope notation, `\\vec` / `\\imath` / `\\jmath`, overline/logic symbols, binomial notation and the common missing macros. Add regression tests from the listed question IDs.
3. Add a conservative display-only normalization path for clearly structured scientific notation and chemical formula tokens. Do not globally rewrite pack strings and do not infer ambiguous exponents or chemical subscripts.
4. Review Bangla caret artefacts against source pages; if correction is not independently evidenced, keep the pack unchanged and report the limitation.
5. Re-run question-format audit, unit/integration tests, pack validation, content build/check and Android visual QA.

**Audit disposition:** Read-only complete. No question data or renderer code was modified in this step.
