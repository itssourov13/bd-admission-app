## 2026-12-05 — Dynamic branding registry and Neon development migration

University/publisher identity is now content-managed through `bd-admission-content/data/branding/registry.json`; university/publisher image assets and static logo maps have been removed from the app bundle. App-owned icons and `assets/brand/*` remain. The app keeps offline identity metadata and uses a monogram/category fallback until signed Store logo objects are present locally. See `docs/store/BRANDING.md` and ADR-075.

Neon migration 004 (`d546a62439cdd46a07eacc2a2a6f04723437cddaf03609f01ca62c10bda6c7a2`) is applied to `bd-admission` / `development` (`br-wandering-queen-bidiwu5f`) / `bd_admission`. Registry tables are empty until a subsequent signed catalogue is registered; no content catalogue or logo objects were published in this task. Production was not modified. Store → Varsity navigation is documented by ADR-076. Issue 4 performance work is explicitly deferred.

Post-cleanup verification and commits are recorded in `docs/CURRENT_STATE.md` and the task handoff.

---

## 2026-12-03 — Online/Offline Store S0–S7 implementation completed (host verified)

> **Current (2026-12-04):** production content is owned by the sibling `bd-admission-content` repository and delivered through the signed Store into local SQLite (offline after restart). See `docs/CURRENT_STATE.md` and `docs/store/ARCHITECTURE.md`. Statements below that place content in app-local `data/` or bundle ASPECT assets statically are historical.


The Store implementation is complete through S7 and committed locally. The app remains offline-first: the Store does not require a network connection for startup, already-installed content or offline practice. A signed static catalogue can be configured at build time, but no production endpoint, bucket, signing key or catalogue is provisioned in this repository.

- S0–S7 commits: dce9e45, b768064, d656b8a, f2fdd7c, ac243b0, 0a97e31, e33bfc4 and e457699.
- Full suite: 683 total / 682 passed / 0 failed / 1 skipped. The only skip is the optional external RU-V ASPECT staging-pack test.
- Typecheck, lint (0 errors / 0 warnings), pack validation (182 packs / 15,295 questions / 0 errors / 709 warnings), content check (183 source packs validated / 0 bundled), and asset checks (737 assets / 730 refs / 729 unique / 6 held / 668 overlay records verified) pass.
- Temporary development publisher validation: signed tree with 8 offers, 6 manifests and 160 objects; deterministic rebuild, normal verifier pass, wrong-key rejection, independent Ed25519/tamper verification and 160/160 object hash matches with zero orphans.
- Android Expo export: successful no-bytecode export to /tmp/expo-export (750 assets, 4.9 MiB Android JS bundle, ≈27 MiB output). This is not an APK/AAB build.
- S7 adds bounded same-size corruption detection (ADR-069). Physical-device QA, live hosting, production key provisioning and deployment remain outstanding.
- Guides: docs/store/RUNTIME.md, docs/store/BACKEND.md and docs/store/PUBLISHING.md.

---

## 2026-12-03 — University remediation checkpoint (pipeline implemented; content held)

BD Admission is still offline-first. Current work is university question quality and visual formatting remediation. Renderer hardening and safe figure-pipeline tooling are in place, but many question-level candidates remain uncorrected pending evidence. The 58 reported issues have been inventoried; the full read-only source-evidence ledger and test results are in docs/audits/UNIVERSITY_SOURCE_EVIDENCE_LEDGER_2026-12-03.md.

- The 2026-12-03 issue intake contains 58 unique reports: RU Varsity 54, JU 1, DU 1, ASPECT Master QB Library 1, RU-V Library 1. The university source scan covers 182 packs / 15,295 questions / 154 candidate findings (130 at review severity or higher); these are review candidates, not confirmed defects.
- Shared renderer hardening is implemented and committed in the existing baseline a717e93: measured image fit/shrink constraints for stem, option and explanation figures; display-only capture-marker removal; display-only LaTeX/math symbol fixes. These improve rendering but do not correct all source question formatting/content.
- The committed university figure pipeline (commit `3b2a3fa`) includes manifest validation, deterministic SVG/master-to-WebP build, guarded edit ledgers, collision checks, and read-only quality triage. RU Physics q024 and RU Chemistry q052 redraws remain held with technical + subject review pending; their pending ledger is dry-run only and neither WebP is referenced by a question pack.
- Source evidence: no original RU/JU/CU/HSTU paper PDFs/page images were found locally. ASPECT Master QB is a secondary transcription only. Cross-check of 125 candidates: 11 duplicate-option candidates corroborated as identical in ASPECT; 8 differed under same-university/subject matching (low-confidence candidates); 99 had no qualifying match. No source pack question, option, answer key, explanation, ID, provenance, verification status or practice gate was changed. See docs/audits/UNIVERSITY_SOURCE_EVIDENCE_LEDGER_2026-12-03.md.
- Pipeline tests: 52 JS tests passed; Python figure-manifest tests: 8 passed. Figure build output is byte-deterministic; manifest sync is byte-idempotent; pending q024/q052 ledger dry-run passes its two identity-guarded edits without writing.
- Full verification on Node 22.23.1 / pnpm 11.10.0: pnpm test = 555 total / 554 passed / 0 failed / 1 skipped (expected: optional RU-V staging pack not present); typecheck, lint, packs:validate, question-assets:index, question-assets:check, and git diff --check pass. Pack validator: 182 packs / 15,295 questions / 0 errors / 709 warnings. Asset check: 737 assets / 730 refs (729 unique) / 6 held; 668 ASPECT records checksum-verified; 2 university figure manifest records, 0 placed, both held.
- pnpm content:build and pnpm content:check pass: 183 packs / 17,123 questions / 42.14 MiB local SQLite seed; check reports up to date. Non-fatal Node warnings: experimental SQLite API and module-type reparse for src/services/libraryPackValidator.ts.
- Not performed: Android export/build or physical-device visual QA. No remote push/deploy. The current remediation work is committed locally in `3b2a3fa`; review later formatting fixes separately before any additional commit.

---

## 2026-12-02 — Recommended future cloud backend direction

A read-only comparison of the current app roadmap and official Neon/Supabase documentation recommends **Neon PostgreSQL + Neon Functions + Managed Better Auth + Neon Object Storage** as BD Admission's preferred future cloud backend. This is an architecture recommendation, not a provisioned project or an online migration. Keep the existing Expo SQLite database as the offline operational store for question practice, learner state and installed books. Use Neon PostgreSQL for account-linked cloud state, sync metadata and catalogue/publication metadata, Functions for API/Telegram operations, and Object Storage for versioned ZIP packages and assets. Supabase remains a strong alternative if mature integrated Realtime/turnkey BaaS becomes more important; Neon Realtime is currently Beta. See `docs/audits/NEON_VS_SUPABASE_FUTURE_BACKEND_AUDIT_2026-12-02.md` and proposed ADR-052.

---

## Current release context — v0.1.15 Android preview built, installed and owner-checked (2026-12-01)

The source release is committed at app/package/brand `0.1.15`, Android `versionCode 15` (commits `4d02468` and `8079a3f`). EAS accepted Android `preview` / `INTERNAL` build `367d7ea0-2553-4edf-b4c5-1c8275484294`; the initial `build:view` snapshot confirmed `IN_PROGRESS` at 2026-12-01 11:30:10 Asia/Dhaka. The owner subsequently confirmed that the v0.1.15 APK was built and installed and that the app checks performed are working. Record this as an overall owner-reported manual device smoke PASS. No later `build:view` payload or APK artifact URL, handset details or exhaustive test matrix were captured. The 49.1 MB archive uploaded in 1m 56s; existing keystore retained; no billing or credential changes. No production AAB or Play submission. See `docs/ANDROID_BUILD_GUIDE.md`, `docs/ANDROID_RELEASE.md`, `docs/HANDOFF.md` and `docs/QA_CHECKLIST.md`.

---

## Historical quota-blocked release context — v0.1.15 (2026-12-01 earlier attempt)

---

## Historical checkpoint — ASPECT Master QB visual asset integration (2026-11-30; superseded by v0.1.15 owner QA)

ASPECT Master QB v3 now has 668 regenerated lossless WebP runtime assets in the app. The overlay is applied by question ID when loading question views; it changes only asset path lists and leaves question text, options, answers and verification/practice metadata untouched. Blocked and unverified questions can display their mapped visuals in Browse, while practice/exam gates remain authoritative. 662 placements are active and 6 suspect option placements remain held. The 232 medium/low-confidence mapping dossier was not manually re-reviewed; mappings remain provisional. Host tests and Android Metro asset export passed at this checkpoint. The owner later reported an overall v0.1.15 device smoke pass; individual image-placement and airplane-mode coverage are not exhaustively recorded. Detailed record: `docs/audits/ASPECT_MASTER_QB_VISUAL_INTEGRATION_2026-11-30.md`.

---

## Current project context — ASPECT Master QB and downloadable Library packages (2026-11-29)

The Library package-management layer is implemented in source with schema v17, package-format 2 archive validation, preview/confirm/install/update/remove/reinstall, offline ZIP retention, catalogue sync, bilingual screens and a module-level job. The current ASPECT Master QB catalogue points to v3; question content is not in the built-in SQLite seed.

Muse's documented answer-review workflow is the source of truth. The converter now derives separate per-question answer, content, explanation and practice-gate dispositions. Current v3: 14,165 answer verified / 399 answer exceptions; 14,104 content verified / 460 content exceptions; 13,230 gate-open / 1,334 blocked. The 16 reviewed `possible_book_error` records retain the relevant content/explanation warning and closed practice gate while their printed keys remain verified. Rights permission remains separate from content verification.

V3 identity: `aspect-varsity-solution-master-qb-science-2026@3`; 14,564 questions, 58,917 options, 744 units, 30 parts; 2,347,198 bytes; SHA-256 `80ba08aa3653058abc75caf8a968f2c58142c82dd07e9901bb55144ffc8728e5`. It is retained in the external package workspace; v1/v2 are not overwritten.

The package download runtime now uses the SDK 57.0.7-aware resumable state machine. It persists to app-private document storage, checkpoints on app background through one module-level AppState listener, and verifies SHA-256 before preview. Android can recover from a validated on-disk offset; iOS requires real saved native resume data and otherwise restarts. Host tests are not physical-device QA.

The original 499 ASPECT image crops remain paused and excluded. No APK/EAS build is part of this phase. The next phase is independent original app-native visual/asset work, followed by APK build and device verification.


## Historical checkpoint (superseded by current project context above) — Library packages and ASPECT answer-status reconciliation

The Library now has source-level package-management integration on branch `feat/ju-final-import-readiness-2026-11-29`: schema v17, ZIP preview/install/update/remove/offline reinstall, local archive management, catalogue sync, install/manage routes and module-level job state. The current Master QB offer is discoverable through bundled catalogue metadata and uses local ZIP import. The 499 original source crops remain paused/excluded. See `docs/library/PACKAGE_MANAGEMENT.md`.

A critical verification metadata issue was found: Muse's extraction README says answer badges were triple-checked against the ASPECT Explanation and option text, but the raw JSONL has no explicit per-question verification-status property. Our package builder hard-coded every answer/content status to `unverified`. The package's all-unverified count therefore does not represent Muse's actual review outcome. The raw source's answer confidence distribution is high 14,464 / medium 54 / low 46; keys are A–E 14,366 / no-correct 124 / missing 74. A per-question status mapping must be reconstructed from evidence/flags and validated before regenerating the ZIP. Do not mass-promote. Full evidence and E0–E3 eligibility tiers are in `docs/audits/ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md`.

Host checks at this checkpoint: TypeScript, lint and content check pass; targeted package/catalogue/startup/migration tests 38/38 pass; diff check pass. EAS build, APK inspection and Android device QA have not been done.

---

## 2026-11-22 — Local implementation: CU localization, Profile actions and question issue reporting

The CU catalogue card now uses the bilingual university-name map. Profile actions are ordered Bookmarks → Practice history → Marking rules → Settings, with a separate Reported questions entry.

Question issue reporting is a local/offline feature, separate from bookmarks and the Standard Exam review flag. Browse, Bookmarks, Flash, Exam and Result pass the report handler to the shared QuestionCard. The alert-circle icon action appears directly below Bookmark in a fixed-width vertical action stack; A/B/C/D options stay in their own full-width section. The report sheet tells timed-session users that the timer continues.

SQLite v13 adds question_issue_reports (unique canonical question, issue types, details, origin surface, first-report snapshot, timestamps and last share-sheet hand-off time). Profile report screens provide count/list/detail/edit/delete and share. JSON uses bd-admission-question-issues schema v1 and excludes profile identity, chosen answers and attempt history. Native sharing uses Expo SDK 57 expo-sharing ~57.0.26 with expo-file-system/legacy.

Final checks under Node 22.23.1: typecheck/lint/Expo install check pass, targeted 54/54, full suite 318/318, diff check pass, Expo Doctor 21/21. The current v0.1.11 APK does not include these local changes. Physical Android UI and actual file-share target testing remain outstanding; no push or EAS build has been done.

---

## Historical 2026-11-22 audit baseline — Existing Exam review flag and new issue-report separation

The Standard Exam already has a complete **Flag for review** workflow. SQLite migration v7 adds `session_answers.flagged`, scoped to `(session_id, question_id)`. It appears in the active Exam question marker/palette/progress/submission summary and is preserved for the completed Result's Flagged filter. It is a learner's per-attempt revision reminder, independent of answer selection/scoring; finalization prevents further flag writes. Follow-up audit and 7/7 regression result are saved in `docs/audits/PROFILE_CU_LOCALIZATION_AND_QUESTION_ISSUE_REPORTING_AUDIT_2026-11-22.md`.

Any new content issue report is a separate global question-level record. It must have its own repository/table, explicit “Report question issue / প্রশ্নে সমস্যা জানান” label, non-flag issue icon and separate visual placement—not beside the exam review flag and never stored in `session_answers.flagged`. While reporting during an active exam, the UI must state that the exam timer continues. No app code has changed.

---

## Historical pre-implementation audit baseline — Profile / CU localization / question issue reporting — 2026-11-22

A read-only baseline audit was recorded before implementation. At that checkpoint, CU's bilingual metadata entry and the issue-report flow were still missing, and Profile's last two shortcuts were Settings then Marking rules. Those findings are historical; see the implemented state at the top of this file.

Historical recommendation (subsequently implemented): issue reports are offline-first and separate from bookmarks, stored with a question/source snapshot, shown in Profile, and exported as a versioned JSON file via the Android system Sharesheet. Additive schema migration v13 is now present. The current source and final verification are summarized at the top of this file.

---

## CU A Unit Science — integrated Varsity catalogue — 2026-11-19

The owner-approved package is imported as 26 schema-v1 Varsity packs / 26 papers / 2,558 questions / 11,397 options / 68 sources for institution `cu` / `CU`, under `data/question-packs/`. No incoming filenames or batch/paper/question/source IDs collided with existing data. The original external archive and extracted source snapshot remain unchanged. None of this content was placed in the Library/ASPECT tree.

Answer verification remains 2,185 verified / 373 unverified; all 2,558 content records retain the owner-confirmed Muse AI content verification. Existing app predicates return 2,185 normal practice-eligible and 307 structurally safe review candidates. All 26 papers have an eligible question; the provisional-only fallback is not invoked. CU's 2025–26 partial rule remains unavailable for official scored Standard Exam; the other 25 rules are unconfigured.

The original official-site CU PNG is bundled at `assets/universities/cu.png` and registered in `src/features/catalog/universityLogos.ts`; the file is unchanged (429×581 RGBA, SHA-256 `9cc7ef6e5577c21aa8d6a1f6dea1298a35c032b63abf7388c4dc38c5361d8829`). The university website publishes this mark as PNG.

Current source catalogue: **230 Varsity packs / 14,579 questions / 59,481 options / 7 institutions / 240 papers / 385 source documents**. Generated manifest/seed: **231 entries / 16,407 question rows / 66,793 options**, including one separate ASPECT Library publication with 1,828 questions / 26 units. Schema v12; seed 28.05 MiB. The app's generated manifest is tracked; SQLite seed is ignored/local.

No importer/scoring/practice/runtime/database schema logic changed. Only CU pack data, the single university logo registry entry and logo asset, generated manifest, three stale expected-count/CU regression test updates, and focused docs changed. No APK was built or device tested; existing installed APKs need a new build to contain CU. No push.

---

# RU Science question-pack integration — current state — 2026-11-18

The owner-approved curated RU Science package is now included in the active Varsity question-pack source. It contains 46 schema-v1 packs / 46 papers / 4,249 questions / 16,996 options / 90 sources / 45 local PNGs under institution `ru` / code `RU`, using the non-retired `ru-sci-*` ID namespace. The units remain source-labelled: 44 C Unit — Science, one D1 Unit and one F Unit. The separate 197-question non-science D1 Group-1 pack is excluded.

4,144 questions have both answer and content status `verified`; 105 remain unverified in both fields and browseable only by default. The app's eligible practice pool contains 4,144 RU questions; the explicit review predicate admits 86 unresolved candidates. All imported packs keep `examRules: []`; paper-specific RU Standard Exam patterns remain unavailable until exact paper/session evidence supports them. The built-in RU 2024–25 Marking Profile is not treated as a substitute exam pattern.

At the pre-CU checkpoint on 2026-11-18, the source held 204 Varsity packs / 12,021 university questions; its combined seed held 205 entries / 13,849 rows and 55,396 options. The newer current totals are recorded in the CU integration section above. Schema v12 is unchanged. Legacy `ru-c-*`/`ru-vq-*` papers and batches remain retired; the new `ru-sci-*` IDs are active without changing the retirement migration.

The original Lokkho and RU-V archives remain preserved outside the repository. This new Varsity package is a separate curated import and does not merge or relocate the RU-V ASPECT Library publication. At the 2026-11-18 RU checkpoint, automated verification included a 2,043-module / 146-asset Android no-bytecode Metro export. The v0.1.10 EAS preview APK (build `64584a92-b1c7-4353-86ef-894152c94550`) includes RU content but predates CU; the owner installed and ran it on Android and reports normal operation in the checks performed. Some answer explanations have formatting issues to collect and fix together in a later focused pass.

---

# ASPECT Library — owner-verified, session-organised — 2026-11-18

The RU-V ASPECT Library book is now owner-verified: the owner reviewed the imported questions and their source-printed answers and designated them the source of truth (not an independent solve, not a university-certified key). 1,826 of 1,828 questions are verified; 2 questions whose printed key contradicts the printed working stay unverified and unscored. The book is shown under the ASPECT card (stored publisher remains the unidentified row, ADR-038/040) with the owner-supplied ASPECT logo, and its 17 source sets are organised into 9 session drawers with Flash / Timed practice / Browse. Details: `docs/ASPECT_OWNER_VERIFICATION.md`. The paragraphs below that call RU-V unverified are historical.

---

# Current RU-V ASPECT Library integration — 2026-11-17

The RU-V material is now bundled as one separate offline Library publication in the ASPECT collection; it is not reintroduced as a RU university question-pack batch. The app seed contains 158 university packs / 7,772 university questions plus one Library publication with 26 units, 1,828 questions, 7,312 options, 1,828 source explanations and 20 figure assets (159 bundled manifest entries / 9,600 question rows overall).

All RU-V question answer/content statuses are stored as `unverified`. The 1,797 single-choice records with source-printed keys are provisional candidates, not independently solved or university-certified answers. The 31 source-disposition records (22 no-correct-option, 6 multiple-answer and 3 unresolved source contradictions) remain browse-only. Eleven additional duplicate-option records are excluded by the existing provisional-practice query, leaving 1,786 structurally safe provisional practice candidates. All 1,828 questions remain browsable.

The LibraryPack is built from the external staging workspace and bundled through `data/library-packs/`, the generated content manifest and SQLite seed. Startup sync copies its publisher/book/unit/membership data into the user's SQLite database. The seed-sync path now checks an already-installed Library `content_version` before writing shared question/source/option rows; a newer installed edition is preserved and the older bundled entry is checkpointed as unchanged. Rights metadata remains lightweight and informational: ASPECT is the collection, publisher/rights holder unidentified, licence not verified, `permission_pending` non-blocking.

The current seed is schema v12, 159 bundled entries, 9,600 question rows and 38,400 option rows. Metro Android export and focused fresh-install/existing-v10-upgrade sync tests pass. No new native APK has been built or installed and no physical-device UI QA has been performed. Exact scope, caveats and verification evidence: `docs/RUV_ASPECT_IMPORT.md`.

---

## Correctness and exam-rule boundaries — 2026-11-05

The profile display name is stored locally and read back after writes; a pending text draft is saved on blur/submit and when leaving the profile screen. Internal import-batch diagnostics are not student-facing profile content. The question renderer formats only recognized mathematical/scientific notation at presentation time; the underlying JSON text is never rewritten and ambiguous notation remains unchanged.

Exam-rule facts are exact paper/session-specific. The 2024–2025 verified-source JU/HSTU collection retains 8 partial verified records (3 JU, 5 HSTU) and 44 rules still unconfigured after removal of five duplicate unconfigured HSTU alias rules. Partial facts do not enable numeric score calculation. RU's official 2024–2025 rules have been researched but not attached to the current third-party aggregate C-unit captures because those data do not represent an exact official 80-question paper. The complete evidence boundary is recorded in `docs/EXAM_RULE_RESEARCH.md`.

# Project context

## Historical RU pack archive and retirement checkpoint — 2026-11-17 (superseded narrowly by the curated RU Science import)

The ADR-035 decision is implemented. Both RU datasets are retained as separate external archives and removed from active app source and bundle:

- Lokkho: 44 packs / 4,009 answer-unverified questions / 45 PNG assets / 46 references at /home/kali/gpt-workspace/bd-admission-app-data/ru/lokkho-archive/.
- RU-V: 15 packs / 1,828 verified questions / 17 printed source sets / 20 source-figure crops at /home/kali/gpt-workspace/bd-admission-app-data/ru/verified-pack-archive/.

Both archive verifiers pass; all 90 Lokkho and 36 RU-V SHA-256 entries match. The app no longer bundles RU packs or Lokkho question images. Schema v11 retires those rows on existing installations without deleting historical questions, sources, bookmarks, answers, sessions or results. Current generated content contains 158 non-RU packs / 7,772 questions. The assets/universities/ru.svg university branding asset remains.

Lokkho remains unverified and is not part of ASPECT. RU-V is now present as a separate LibraryPack under the ASPECT collection; the original RU-V question-pack archives remain preserved outside the repository. JU/HSTU/DU university packs and other non-RU content remain in the university catalogue. See ADR-035, ADR-037, ADR-039 and `docs/RUV_ASPECT_IMPORT.md`.

## Current university-bank state — 2026-11-16

The normal HSTU catalogue contains 17 logical papers / 950 questions / 939 verified practice-ready questions after the 2026-11-16 merge of five duplicate paper IDs. Claude's accepted HSTU ledger supplied 664 verified IDs: 657 were moved from HSTU-U appearances into 15 HSTU papers, and 7 existing HSTU questions had their accepted answer mappings/status updated. All 664 now have both verification fields set to verified; HSTU has 939 verified single-choice questions in its practice pool. HSTU-U retains 105 pending records (102 answer-unverified, 3 answer-unknown; content-unverified); the 116 baseline pending questions were left untouched. JU and JU-U remain unchanged. The candidate-bank paper rules remain unconfigured. Of the 15 HSTU paper records added by the verified ledger import, ten older-session rules remain unconfigured; the five 2024–25 duplicate aliases were removed and their existing canonical papers retain the partial verified totalMarks=100 fact. Full details and verification evidence are in docs/QUESTION_IMPORT_WORKFLOW.md.

## Product
BD Admission is a Bangladesh-focused preparation app for university and Medical admission questions. Students will practice historical multiple-choice questions with the institution, year, unit/paper and source reference retained. Engineering is visible in the initial product as Coming Soon; Engineering question content is a later batch.

## Primary users
Bangladeshi admission candidates using Android phones, potentially with unreliable or unavailable internet. Bangla is the default interface language; English is supported.

## Core modes
- Flash Question: one question at a time; 30-second default with configurable time; continuously cycles through the eligible pool without repeats until a cycle is exhausted; skip and exit; local performance summary.
- Standard Exam: an exact selected paper uses its configured question count, duration and supported subject-selection rule; general all-catalogue practice retains a 100-question/60-minute fallback. This is not a universal Bangladesh admission-exam pattern. RU patterns differ by unit, B commerce/non-commerce, C stream/subject choice and year; configure each exact paper only from its matching official source.
- Result review: local answers, correct/incorrect/unanswered counts, accuracy and scoring provenance.

## Product boundaries
The initial release is single-device and local-first. A sign-in service, hosted backend and cloud sync are not prerequisites. Historical question data will be supplied in PDF batches after the application foundation is built. Never assume a common question count, duration, subject distribution or marking scheme across institutions; store and apply the verified pattern for the relevant paper/session. Do not invent or prefill factual historical content. Synthetic fixtures belong only in development/test locations and must be labelled.

## Success criteria
Fast, readable, offline question practice; accurate source/year metadata; reliable local persistence; deterministic timer/scoring; repeatable and safe question imports; UI components reused from the author's ScholarHub app where appropriate.

## Startup experience
The branded Bangla/English five-stage setup UI is reserved for a first-run local question-library setup or an actionable startup failure. Returning cold launches keep the native splash visible while SQLite initialization, migrations and bundled-content reconciliation run; the splash is hidden only after Home's first data-backed (or actionable error) view has laid out. The first-run overlay also waits for Home readiness before fading out, avoiding a second Home loading surface underneath the transition. Five completed stage ticks use a short staggered core Animated opacity/scale transition with the native driver and Reduce Motion support. The production content path uses a generated SQLite seed, a compact committed manifest and bounded set-based copy transactions; unchanged packs are skipped and interrupted work resumes from committed checkpoints. The single-flight coordinator observes AppState but does not promise uninterrupted execution while Android backgrounds or kills the process. Database-dependent routes remain gated until startup completes. Existing profile, bookmarks, exam attempts and practice history must remain intact. See docs/STARTUP_PERFORMANCE.md for the runtime contract and verification boundary.

## Current bundled university question banks — 2026-11-01

The Varsity catalogue now has four separate JU/HSTU entries: verified `JU` (50 packs / 1,526 questions) and `HSTU` (7 / 293), plus candidate-only `JU-U` (84 / 5,011) and `HSTU-U` (15 / 762). The verified banks and their practice eligibility remain unchanged by the follow-up import. All 5,773 newly added candidates keep `contentVerificationStatus: unverified`; answer states remain 5,563 unverified and 210 unknown. The explicit provisional pools contain 4,780 JU-U and 722 HSTU-U candidates after repeated-option filtering. All 99 JU-U/HSTU-U rules stay unconfigured. The verified-source JU/HSTU rule set now has 52 logical rules: 8 partial verified 2024–2025 rules and 44 unconfigured rules after the five duplicate HSTU aliases were removed (see docs/EXAM_RULE_RESEARCH.md). The 3 separate GST_CLUSTER packs / 287 questions were excluded for a later import. Do not infer exam rules from source notes.

## RU question-data research and provenance

The separate historical RU Unit A research snapshot remains external at `/home/kali/gpt-workspace/bd-admission-app-data/ru/`: eight research-only sample packs (21 questions), a coverage ledger and restricted/untranscribed source leads. The user-supplied `RU Question Bank.pdf` was historically reconstructed as 15 RU-V source packs / 1,828 records representing 17 printed sets and is preserved in the external RU-V archive. The current ASPECT Library conversion deliberately stores all 1,828 answer/content statuses as `unverified`; printed answer markers remain provisional source keys, not independently solved or university-certified answers. The older RU C Science/Lokkho candidate bank remains a separate unverified archive and is not part of ASPECT. See `docs/RUV_ASPECT_IMPORT.md` for the current Library representation and exclusions.

## Shared question interaction and visual content — owner clarification — 2026-11-17

Multiple-select interaction and diagram/visual-question support are app-wide requirements, not RU-specific features. The shared QuestionCard, Flash/Standard Exam/Custom Practice controllers, answer persistence, scoring and result-review paths must behave according to the question type for every university/paper pack, bundled content source, LibraryPack and future import. Multiple-choice questions need toggleable checkbox semantics, explicit submission where appropriate, persisted answer arrays/resume and source-backed scoring; exact-set comparison is the default unless a verified marking profile specifies another method.

Question diagrams/images and structured mathematics must use a shared renderer and a validated, offline-capable asset pipeline. Source extraction remains bank-specific, but the rendering, Metro indexing, missing-reference checks and UI behavior are reusable across all content origins. Preserve existing single-choice behavior. See ADR-033 in docs/DECISIONS.md.

## Historical RU source audit and initial ASPECT proposal — superseded by ADR-035

The original 2026-11-17 source audit reconciled 15 RU-V JSON batches / 1,828 questions to 17 printed source sets, identified 22 no-correct-option and six multiple-answer records, and found the source PDF prints Unit A on the 2024–25 মহানন্দা and পদ্মা pages. The audit remains useful as source evidence.

Historical checkpoint only: at the time of this initial audit, the owner had deferred the RU-V Library import while ADR-035 removed both RU university question-pack families. That later decision has since been superseded by the current RU-V ASPECT Library integration at the top of this file: RU-V is now bundled as one separate LibraryPack; the legacy RU/Lokkho university packs remain retired, and Lokkho never enters ASPECT. The original source audit remains provenance. See ADR-035, ADR-037, ADR-039 and `docs/RUV_ASPECT_IMPORT.md`.


## Current Android delivery — v0.1.10 — 2026-11-18

The v0.1.10 / Android `versionCode 10` EAS `preview` APK includes the RU Science bank, completed its cloud build, and was installed/run by the owner on a physical Android device. The owner reports normal operation in the checks performed. Answer-explanation formatting defects are the current known follow-up; no further source change is requested until the owner has collected examples. Build details and device-test scope are recorded in [ANDROID_RELEASE.md](ANDROID_RELEASE.md) and [QA_CHECKLIST.md](QA_CHECKLIST.md).

## CU A Unit Science — external staging / third-pass checkpoint (pre-import) — 2026-11-19

Historical pre-import checkpoint: at the time this staging note was written, the package remained external-only and active app source was unchanged. The subsequent Varsity import is complete and documented in the current CU integration section at the top of this file. The staging package recorded 708/721 third-pass Tier-A candidates as PASS and 13 HOLD; final answer state is 2,185 verified / 373 unverified, with 2,558 content-verified under the owner-confirmed prior Muse AI review. See `docs/QUESTION_IMPORT_WORKFLOW.md` and package `reports/THIRD_PASS_AI_KEY_REVIEW.md`.

## JU collection replacement — implemented state — 2026-11-29

The active Varsity source now contains 86 JU packs / 7,253 questions. Answer states are unchanged: 7,150 verified, 96 unverified, 7 unknown. The former 84-pack / 5,011-question JU-U bank is removed from the incoming source. A 5,011-row one-to-one legacy mapping is bundled with seed format v2. Schema v14 stores explanation/extraction provenance and remap/conflict/cutover audit records.

Existing-install startup imports all new JU packs before running the transactional legacy cutover. Question/source ownership adoption is restricted to the exact 37 old JU batch IDs plus the batch-ju-unverified-% prefix; arbitrary retired university batches cannot be adopted. Bookmarks, session questions/answers, issue reports, Library memberships and practice-session filters are remapped or archived on conflicts before JU-U content is removed. Details: docs/JU_COLLECTION_MIGRATION.md.

Verification on Node 22.23.1: 334 tests / 333 pass / 0 fail / 1 skipped; typecheck, lint, pack validation, content check, diff check and real-data V13-to-V14 rehearsal all pass. The rehearsal uses a disposable SQLite database populated from the old packs at Git HEAD and synthetic student rows; it is not a production-device database test. No APK/build, version bump, production DB modification or push was performed.


## ASPECT Master QB 2026 — final audit and media policy (2026-11-29)

The independent re-audit (2026-11-29) concluded NOT IMPORT-READY. Since then: the owner confirmed distribution permission (package `licensed`, `distributable: true`, no named rights holder invented), and the v2 package format/importer retains provenance, flags and gate metadata (real-package round trip tested). Still open: all answer keys are unverified (provisional practice only), visual-dependent questions await reconstruction (the 499 supplied crops are PAUSED), and the source PDF is unavailable. See `docs/audits/ASPECT_MASTER_QB_2026_REAUDIT_FINAL_2026-11-29.md`.

Owner decision ADR-043: do not import the 499 supplied extracted figure PNGs into the app or downloadable package. Recreate only required visuals independently from the educational concepts and explicit facts, particularly the explanation diagrams. Prefer original vector/app-native diagrams, use explicit stem/option/explanation placement, review all unknown roles, and do not fabricate source-dependent geometry or labels. This does not clear the separate rights status of question text, explanations or the book itself. Policy: `docs/audits/ASPECT_MASTER_QB_2026_FIGURE_RECREATION_POLICY_2026-11-29.md`.

## Telegram report delivery

Students can send saved question reports directly to the BD Admission Telegram community in addition to manual JSON share. Optional online feature via a Neon Function relay; the app stays offline-first. See `docs/backend/TELEGRAM_REPORT_DELIVERY.md`.


## 2026-12-03 — Store / online-offline architecture audit (read-only)

The audit confirms that the current app still auto-installs bundled university QuestionPacks from the generated SQLite seed, while the existing ZIP package manager is book-only. University QuestionPacks carry institution/paper/appearance/exam-rule semantics not represented by the existing LibraryPack format. Package-contained assets are unsupported by Book Package Format 2 and the renderer uses a static Metro asset registry; 737 current image files also exceed the ZIP reader's 200-entry limit when laid out one entry per asset. No general Neon content backend or learner account sync exists. Full severity matrix, data inventory, official provider research and implementation-agent acceptance gates: `docs/audits/STORE_ONLINE_OFFLINE_ARCHITECTURE_AUDIT_2026-12-03.md`. Audit-only: no app code, schema, data, seed, Neon project or build changed.
