# ASPECT Master QB 2026 — independent re-audit checkpoint (2026-11-29)

> **Update 2026-11-29 (owner attestation).** The owner confirmed permission to digitise, transcribe, structure, store, bundle and distribute the ASPECT Master QB publication inside BD Admission App. The package now records `licenseStatus: licensed`, manifest `rights.distributable: true`, `rightsReviewedOn: 2026-11-29`, with the attestation in `licenseNote`/`rightsReference`. No named rights holder is recorded because the source does not identify one. This confirms **distribution rights only**: the 14,564 answer keys and the book content remain `unverified` (`practice_gate=open` is not verification), and the rights-blocker, `permission_pending` and `distributable:false` statements below are historical findings superseded by this note. The importer provenance/flag findings were addressed by the v2 package format (verified by `tests/master-qb-package.test.ts`). Open items: unverified answers, visual-dependent questions (the 499 supplied crops are PAUSED), and the unavailable source PDF.

**Status: IN PROGRESS — this is not the final audit or an import approval.**

This checkpoint records the evidence produced by the independent re-audit started on 2026-11-29 after the 2026-11-23 import-readiness audit. It deliberately keeps partial findings separate from the earlier report. The working audit output is outside the application repository:

`/home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026/reaudit-2026-11-29/`

Repository snapshot at this checkpoint: branch `feat/ju-final-import-readiness-2026-11-29`, HEAD `70d60a26003a1aec0cb059506accfbaf3f52d50f`; working tree was clean before this documentation update. No app source, database schema, question pack, seed, version, APK or build was changed by the re-audit.

## 1. Work completed so far

- Rechecked the source archive and prior audit outputs. ZIP SHA-256 remains `54480df5847015b4cd8eeca7c79a17d03be9a84b7d7ccb24fbe22a99653f2849`; extraction is 502/502 entries.
- Parsed the final JSONL: 14,564 questions, 58,917 options, 499 PNG figures, no malformed JSONL rows and no duplicate question IDs within the final dataset.
- Rechecked the application at HEAD `70d60a2`, including the seed build path, Library importer/runtime, Expo asset configuration and SQLite coupling.
- Downloaded and dissected the actual v0.1.14 APK. APK byte length: 132,243,069 (approximately 126.1 MiB).
- Ran direct-SQL candidate database rehearsals for alternative Library membership/metadata layouts and a standalone book database. These are useful size estimates, **not** a successful run of the production TypeScript Library importer or a fresh Android build.
- Prepared draft reports:
  - `report_s3_s5.md`
  - `report_s4_s7.md`
  - `report_s9_s11.md`
- A figure-analysis process was still running at the last check (PID 13484, about 98% CPU, elapsed about 10.5 minutes); `out/05_figures.txt`, `out/figures.json` and the legibility montage were not yet complete. The run status ended at `candidate done 0`. Diagnose whether this process is progressing, pathological or stuck before trusting figure conclusions.

## 2. Dataset findings — preliminary, rechecked

Dataset totals: Physics 3,298; Chemistry 3,456; Mathematics 3,034; Biology 4,776. Explanation coverage is 10,641/14,564 (73.1%); 3,923 rows have no explanation.

Additional data-quality risks surfaced in this re-audit:

- 1,065 questions have no explanation but are missing the `answer_only_no_explanation` flag.
- 230 high-answer-confidence records still carry answer-blocking flags.
- 10 groups share an identical stem/options but have different answer keys; 14 same-source duplicate groups also need disposition.
- 1,572 stems already occur in the current app seed. These are cross-source overlaps, not automatically safe to delete; they may affect mixed-book practice and duplicate presentation.
- 34 records contain figure-related notes while `figure=false` and no crop is linked. Figure roles are not machine-labelled; notes suggest approximately 174 explanation figures and 32 option images, but this needs the unfinished figure audit.
- 52 topic runs are non-contiguous; there are two file-order page regressions. Printed reading order and topic/TOC grouping must be treated separately.
- `pdf_page - printed_page` varies from 13 to 41. Do not derive either locator from one constant offset.
- 686 IDs have suffixes and 484 page/sequence pairs repeat. Preserve stable question IDs and original sequence/provenance rather than assuming page/sequence uniqueness.
- 6,539 stems contain Unicode subscript/superscript characters; Bangla font/rendering coverage needs device testing. There are 77 questions with identical option text, 19 extra continuation/extraction keys, one U+FFFD replacement character, one `illegible` and 31 `unclear` records.
- 263 IDs previously described as audit-only do not occur in the final dataset. Current evidence suggests remapping/normalisation rather than dropped flagged records, but the old ledger-to-final-ID reconciliation must be demonstrated.
- JSONL maximum `pdf_page` is 1,023 while the batch ledger spans through page 1,027. Identify the correct source edition/PDF before declaring complete source fidelity.

Preliminary answer eligibility calculation: 14,212 rows meet the high-confidence-key and no-five-blocking-flags filter before subtracting/reviewing the N3/N12 cases. Do not publish this as a final practice-ready count until the figure/flag reconciliation and explicit key-blocker review are complete. All remaining candidates stay browse/review-only unless individually resolved.

Rights evidence for this Science Master QB edition is still unresolved. The existing RU-V ASPECT attestation must not be assumed to cover this different book/edition.

## 3. Current app and Library findings — code inspected

- Current content check at this snapshot: 183 packs / 17,123 questions; generated seed 43,917,312 bytes (41.88 MiB). Current app version is 0.1.14 / Android versionCode 14.
- The combined seed includes 182 Varsity question packs plus the separate bundled RU-V ASPECT Library entry (1,828 questions / 26 units). The previous statement that the app had no Library content is no longer current.
- Existing Library importer, validator, SQLite tables, local browsing and Flash/custom practice exist. There is no complete student-facing remote catalogue/download workflow and no structured reflowable book reader with printed-page navigation, reader progress/resume or text-size controls.
- The unit hierarchy is stored recursively but current navigation is depth-indented rather than a collapsible hierarchical TOC; a 734-node book TOC would be unwieldy in the current presentation.
- Existing importer does not persist all ASPECT-specific extraction/provenance fields (including the known `extraction_note` storage gap). Source tag, PDF page, printed page, original sequence, extraction flags, figure role/placement and continuation data need an explicit loss audit and schema/importer design before production import.
- Static question figure assets have an index, but runtime handling of dynamically downloaded file-URI figure assets is not implemented.
- SQLite is not connection-string-swappable. The current SQL layer relies on SQLite behaviours such as `?` placeholders, `INSERT OR IGNORE`, `ATTACH`, `PRAGMA`, `IFNULL`, `strftime`, SQLite autoincrement and epoch-millisecond conventions across roughly 220 SQL call sites.

### APK duplicate database packaging finding

The v0.1.14 APK contains the same 43,917,312-byte seed database through two packaged entries:

| APK entry | Compressed payload |
|---|---:|
| `assets/content_seed.db` | 7,984,301 bytes |
| `res/wr.db` | 7,705,272 bytes |
| Combined | 15,689,573 bytes |

Code inspection indicates runtime seed loading uses the `require(.../assets/content/content_seed.db)` copy through `bundledSeed.ts`, while Expo asset configuration also packages the database a second time. This is a high-confidence duplicate-packaging candidate, **not a fix already applied**. The final audit must cite the exact config/code path and distinguish compressed archive-entry bytes from real savings in a newly built APK. Do not edit the packaging configuration in this audit phase.

## 4. SQLite size rehearsal — direct SQL only

The current baseline database copy is 43,917,312 bytes. The candidate rehearsal results are:

| Candidate | DB bytes | gzip-9 bytes | Notes |
|---|---:|---:|---|
| B1 metadata + leaf memberships | 75,108,352 | 12,956,201 | all 14,564 questions; minimal leaf membership |
| B2 no extra metadata + leaf memberships | 69,578,752 | 12,482,237 | compact metadata variant |
| B3 metadata + membership at all hierarchy levels | 84,234,240 | 13,940,855 | expanded hierarchy membership |
| E standalone book, metadata + leaf membership + FTS | 33,918,976 | not measured in the earlier summary | separate database; FTS enabled |

A standalone version before FTS was 31,535,104 bytes raw and 5,291,408 bytes gzip-9. The ASPECT JSONL itself is 16,377,408 bytes and gzip-9 is 1,881,898 bytes. Direct-SQL rehearsal imported all 14,564 questions, 58,917 options and 734 units, with one leaf membership per question; SQLite integrity passed and foreign-key violations were zero. FTS returned 602 matches for the Bengali query `ভর`.

These values are database/export sizing evidence only. They do not establish APK delta, first-install time, actual importer compatibility or Android runtime performance. Re-run the real TypeScript importer into a fresh DB and measure a new EAS/local Android artifact before final sizing claims.

## 5. PostgreSQL feasibility — preliminary

A migration to PostgreSQL is feasible, but it is not a backend URL/configuration swap. It requires a dialect/repository rewrite or a separate API/service layer because of the SQLite-specific SQL and runtime assumptions listed above.

The current practical architecture comparison points toward:
1. Keep SQLite on-device for offline practice, downloaded books and local progress.
2. If/when online publishing is introduced, use PostgreSQL server-side as the canonical catalogue/content-management store, with an authenticated HTTPS API or immutable versioned book-package exports for mobile clients.
3. Deliver optional book packages and figure assets independently, allowing users to select/download/remove books while keeping the base APK lean.
4. Never ship database credentials, service-role secrets or privileged DB access in a mobile binary; enforce server-side authorization and row-level access controls.

PostgreSQL itself does not shrink the APK. Moving bundled content out of the base binary does. The final report still needs a clear phased architecture recommendation and a security/data-sync boundary analysis.

## 6. Required continuation before the audit can be called complete

1. Resume/diagnose the current figure-analysis job; produce a verified figure inventory, role classification, missing/extra references, mobile-legibility montage and reproducible counts. Do not leave an unexplained 98%-CPU process running.
2. Complete the APK/content size section: current APK entry inventory; duplicate packaging proof from config/runtime code; database-only vs all-figures vs optimized-figures vs standalone/downloaded-book scenarios; include raw, compressed and APK-level measurements and label estimates versus measurements.
3. Reconcile prior audit claims against the final package and record confirmed, corrected, superseded and unresolved items with evidence paths.
4. Review all generated scripts/output for reproducibility and safe read-only scope. Resolve the incomplete audit-ledger IDs, edition/page provenance, flag/key contradictions, same-stem answer conflicts, and any data-quality questions necessary to state an import-readiness disposition.
5. Validate candidate DB with the real app LibraryPack schema/validator/importer and a fresh SQLite DB; verify exact row counts, hierarchy, source provenance, all membership relationships, FK/integrity, idempotent second import, representative searches and failure rollback. Direct SQL is not a substitute.
6. Finish the PostgreSQL comparison with source references to current official docs (PostgreSQL, Expo/SQLite/mobile security as relevant), and clearly separate server-side content publishing from user-data sync.
7. Update this report to a final status only when every section is complete or explicitly dispositioned as unresolved. Add a concise decision and phased implementation plan; **do not implement the plan in this audit phase**.
8. Update CURRENT_STATE, TASK_STATE, CHANGELOG, HANDOFF, ARCHITECTURE and DECISIONS as appropriate; run the relevant audit/validation scripts, `git diff --check`, inspect the final diff and repository status. Commit verified documentation/report changes locally only; do not push.

## 7. Owner-directed next phase (after this audit)

The owner intends the next separate phase to address the audit findings, implement the required app/runtime changes for importing and managing books, and prepare/finish an import-ready ASPECT book package. That implementation phase must use the final audit as its baseline and should be planned separately from the current audit. No book import or APK packaging change is approved by this checkpoint.

## 8. Scope and status

This is a documentation checkpoint for incomplete research. It is not a final recommendation, import approval, implementation plan sign-off, legal/rights clearance, production DB migration decision, release approval or build validation. No question statuses were promoted, no app content was imported, and no application source or release metadata was changed.
