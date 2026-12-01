
> **Verification-status correction (2026-11-29):** the current package's all-unverified answer/content fields were hard-coded by the converter and do not prove that Muse did not review answers. Muse's source README documents triple-checking answer badges against the book explanation and option text. The raw JSONL has confidence/flags but no explicit per-question status. See `ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md`; do not mass-promote or mass-demote records without the per-question mapping.

---

# ASPECT Master QB 2026 — original figure recreation policy

> **Update 2026-11-29 (owner attestation).** The owner confirmed permission to digitise, transcribe, structure, store, bundle and distribute the ASPECT Master QB publication inside BD Admission App. The package now records `licenseStatus: licensed`, manifest `rights.distributable: true`, `rightsReviewedOn: 2026-11-29`, with the attestation in `licenseNote`/`rightsReference`. No named rights holder is recorded because the source does not identify one. This confirms **distribution rights only**: the 14,564 answer keys and the book content remain `unverified` (`practice_gate=open` is not verification), and the rights-blocker, `permission_pending` and `distributable:false` statements below are historical findings superseded by this note. The importer provenance/flag findings were addressed by the v2 package format (verified by `tests/master-qb-package.test.ts`). Open items: unverified answers, visual-dependent questions (the 499 supplied crops are PAUSED), and the unavailable source PDF.

**Owner decision: accepted, 2026-11-29. Applies to the 2026 ASPECT Master QB only.**

## Decision

Do **not** import, bundle, redistribute or use the 499 extracted source PNG crops as app assets. They are page-region screenshots rather than clean, isolated educational figures; many include neighbouring question text, clipped lines and a third-party watermark. Most clearly classified figures are explanation-related.

Instead, create new, app-native visual assets independently from the educational concepts and verified information needed by each question/explanation. The target is an original, clean, student-readable diagram that serves the same learning purpose—not a copy, trace, watermark removal or cosmetic cleanup of the source crop.

This scoped decision supersedes the source-bitmap/crop approach in ADR-036 **for this ASPECT Master QB collection only**. It does not change the shared renderer requirement or the existing RU-V ASPECT Library media decisions.

## Evidence from the re-audit

The independent audit found:

- 500 question records set `figure=true`; 499 crop files exist and one referenced crop is missing.
- 34 additional records contain a figure note but no linked crop.
- Heuristic role classification: 174 explanation-only; 10 explanation+stem; 4 explanation+option; 10 option-only; 9 stem-only; 293 unclassified/ambiguous.
- Many source images are whole page/region crops with neighbouring material and a diagonal third-party watermark. In the 358 px mobile-width montage, 179 crops fell below 0.45 scale; 40 images were under 200 px wide.
- The original PNGs total 91,501,334 bytes. Lossy WebP estimates are much smaller, but no formula-quality review was performed.
- Exact counts, IDs, dimensions and montages remain in the external audit workspace:
  `/home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026/reaudit-2026-11-29/v2/out/`

The heuristic role counts are triage signals, not final editorial classification. In particular, the 293 unclassified items must not automatically be treated as stem figures.

## Creation approach

1. **Understand first.** Read the question stem, options, explanation, figure notes and relevant source metadata. Determine what information the visual communicates and whether it belongs to the stem, a specific option or the explanation.
2. **Reconstruct independently.** Build a new diagram from the underlying concept and explicit facts. Do not trace, crop, recolour, erase the watermark from, or reuse the pixels/layout of the supplied source image.
3. **Prefer structured/vector output.** Use SVG or app-native vector/layout components for graphs, geometry, circuits, ray diagrams, labelled processes, molecular structures and other diagrams where exact labels/geometry matter. Use text/math rendering for equations and formula notation instead of rasterizing text. Use generated raster illustration only where the visual is conceptual and does not encode exact data or geometry.
4. **Preserve correctness.** Recreate all necessary labels, units, signs, axes, ratios, direction, connectivity, molecular bonds, dimensions and relationships. Never invent missing values or silently infer an ambiguous diagram.
5. **Keep placement explicit.** A new visual must be classified as `stem`, `option:<key>` or `explanation` (or an explicitly documented combination). Do not attach an option/explanation diagram to the whole question just because the current importer supports only question-level images.
6. **Prioritise explanation visuals.** Start with the 174 explanation-only items and the mixed explanation roles, then review stem/option visuals. This order reflects the current role audit and owner direction; it does not imply that every candidate must become an image.
7. **Use a safe fallback.** When the question's meaning depends on exact source geometry/labels that cannot be recovered from the text/explanation, do not fabricate a substitute. Mark that item as needing the source PDF/manual review and keep it out of any practice-ready release until resolved.

## Acceptance criteria for every recreated figure

- Original app-created artwork; no source crop, third-party watermark, neighbouring question, page number or unrelated text.
- Clear at 358 logical-pixel content width on a typical Android phone; zoom may supplement but must not be required for essential labels.
- Bengali and English labels render without clipping; adequate contrast in light and dark themes.
- Mathematically/scientifically accurate labels, units, proportions, axes, arrows, connectivity and geometry, checked against the question/explanation.
- Correct association with the question, option or explanation; no cross-question leakage.
- Source/derivation note and reviewer status recorded so later edits are auditable.
- Visual QA on a physical Android device for text-heavy, formula-heavy and diagram-heavy examples.

## Rights and source boundary

Recreating a diagram independently does **not** establish permission to redistribute the underlying book, question text, explanations, logos, publisher identity or compilation. The audit's rights/edition blocker remains open. No production release/import of the book is approved until rights and source-fidelity requirements are separately resolved.

The source PNGs may remain in the external audit archive as evidence for internal assessment where permitted. They must not be copied into the app repository, app seed, downloadable package or release artifact.

## Implementation boundary

This is a design/data decision, not an instruction to start generating assets in this documentation task. The later implementation phase must create a reproducible figure manifest and asset pipeline with stable IDs, explicit placement and verification metadata. The original PNG collection remains excluded even if a future package supports image downloads.
