## ADR-080 — Store progress separates overall installation from download transfer (2026-12-06)

**Status:** Implemented and committed locally (`86f35ac`); host regression tests pass. EAS build and device verification remain pending.

**Decision:**
- Keep the existing weighted `overallFraction` as the progress measure for the complete installation lifecycle (manifest, download, verification, import and finishing).
- Treat transferred bytes and their percentage as download-only measurements. The UI must label them separately from the overall installation percentage.
- Present the current stage independently, with within-stage progress where the runtime exposes a meaningful total.
- For concurrent object downloads, report completed bytes plus the cumulative in-flight byte count per object. A resumed ranged object includes the bytes already present in its part file from the first progress report.
- Clamp per-object progress to the expected object size and avoid reporting a completed object as both in-flight and completed.

**Implementation:** `src/features/store/progressView.ts` maps the job snapshot to explicit overall/stage/download presentation. `src/services/store/installer.ts` aggregates completed and in-flight transfer bytes; the Store UI labels each measure. The implementation is covered by `tests/store-progress-view.test.ts` and the resumed-transfer test in `tests/store-package-delivery.test.ts`.

**Consequences:** no SQLite schema change or new dependency. The byte counter remains download-only; the weighted percentage remains whole-install progress. Host regression tests pass. Local Android export is unavailable on the current ARM64 host because the installed Hermes compiler is x86-64; EAS cloud build and device verification remain pending.

---

## ADR-055 — Evidence-gated formatting findings and learner-view normalization (2026-12-03)

**Status:** Accepted; renderer/UI implementation and host verification complete. Source-content candidates remain open pending evidence.

**Decision:**
- Normalize clearly identifiable mathematical/scientific notation at display time; do not rewrite canonical question-pack or SQLite strings merely to improve visual formatting.
- Show a written source figure description through an accessible, explicitly labelled fallback when no real bundled figure is available. Never infer or draw a missing figure from its caption.
- Treat scanner output as triage, not proof. Confirmed learner-visible renderer defects may be fixed in the shared renderer/UI. Ambiguous chemical-formula spacing, Bangla OCR/caret signals and truncated source math remain review candidates.
- Promote a candidate to a source-content correction only when the exact affected field is supported by the original paper/page or another evidence source explicitly accepted for that field. Keep the raw finding and evidence reference in the audit record until then.
- Preserve question IDs, option IDs/order, answer keys, provenance, verification statuses and practice gates. Use the guarded question-edit ledger for any evidenced content change.
- Technical and subject approval remain separate for held university figures; q024/q052 must not be placed while either review remains pending.

**Implementation commit:** 1cad5d2. **Verification:** 570 test cases / 569 passed / 0 failed / 1 skipped; typecheck and lint pass; pack and asset validation pass; content build/check pass. Full details and candidate queue: docs/audits/QUESTION_FORMATTING_REMEDIATION_BASELINE_2026-12-03.md.

---

## ADR-054 — University question remediation evidence and formatting boundary (2026-12-03)

Status: Accepted workflow constraint; implementation/pack remediation remains in progress.

- Presentation-only math/notation fixes belong in the renderer, not in source question-pack or SQLite text. Existing renderer work covers selected math symbols, wrappers and image layout; it does not establish that every question-formatting defect has been fixed. Do not edit stored strings solely to normalize presentation.
- Semantic/transcription corrections require the original paper/source page or another evidence source explicitly approved by the owner for the exact field. A derived copy of the current capture is not independent evidence. ASPECT Master QB may corroborate a candidate but is not an original university paper.
- Unknown keys remain unknown. Duplicate options, source-page markers, OCR notes, and suspicious text are candidates, not proof of errors.
- Figures must be original, question-mapped and review-gated. The technical and subject reviews are separate. A changed master resets review; a held figure cannot be placed or referenced by a pack.
- All pack edits go through the explicit guarded edit ledger; identities, option order, keys, source provenance, verification statuses and practice gates must remain unchanged unless a separately evidenced and explicitly approved correction requires a particular field change.

Evidence and counts: docs/audits/UNIVERSITY_SOURCE_EVIDENCE_LEDGER_2026-12-03.md.

- The 2026-12-03 issue intake contains 58 unique reports: RU Varsity 54, JU 1, DU 1, ASPECT Master QB Library 1, RU-V Library 1. The university source scan covers 182 packs / 15,295 questions / 154 candidate findings (130 at review severity or higher); these are review candidates, not confirmed defects.
- Shared renderer hardening is implemented and committed in the existing baseline a717e93: measured image fit/shrink constraints for stem, option and explanation figures; display-only capture-marker removal; display-only LaTeX/math symbol fixes. These improve rendering but do not correct all source question formatting/content.
- The committed university figure pipeline (`3b2a3fa`) includes manifest validation, deterministic SVG/master-to-WebP build, guarded edit ledgers, collision checks, and read-only quality triage. RU Physics q024 and RU Chemistry q052 redraws remain held with technical + subject review pending; their pending ledger is dry-run only and neither WebP is referenced by a question pack.
- Source evidence: no original RU/JU/CU/HSTU paper PDFs/page images were found locally. ASPECT Master QB is a secondary transcription only. Cross-check of 125 candidates: 11 duplicate-option candidates corroborated as identical in ASPECT; 8 differed under same-university/subject matching (low-confidence candidates); 99 had no qualifying match. No source pack question, option, answer key, explanation, ID, provenance, verification status or practice gate was changed. See docs/audits/UNIVERSITY_SOURCE_EVIDENCE_LEDGER_2026-12-03.md.
- Pipeline tests: 52 JS tests passed; Python figure-manifest tests: 8 passed. Figure build output is byte-deterministic; manifest sync is byte-idempotent; pending q024/q052 ledger dry-run passes its two identity-guarded edits without writing.
- Full verification on Node 22.23.1 / pnpm 11.10.0: pnpm test = 555 total / 554 passed / 0 failed / 1 skipped (expected: optional RU-V staging pack not present); typecheck, lint, packs:validate, question-assets:index, question-assets:check, and git diff --check pass. Pack validator: 182 packs / 15,295 questions / 0 errors / 709 warnings. Asset check: 737 assets / 730 refs (729 unique) / 6 held; 668 ASPECT records checksum-verified; 2 university figure manifest records, 0 placed, both held.
- pnpm content:build and pnpm content:check pass: 183 packs / 17,123 questions / 42.14 MiB local SQLite seed; check reports up to date. Non-fatal Node warnings: experimental SQLite API and module-type reparse for src/services/libraryPackValidator.ts.
- Not performed: Android export/build or physical-device visual QA. No remote push/deploy. Current uncommitted work must be reviewed before commit.

---

## ADR-053 — Derive answer-key headers at reveal time

**Status:** Accepted; implemented locally 2026-12-03 (device QA pending).

**Decision:** One generic, localised Answer Summary in the shared question renderer. At reveal time the cue is derived from the question's canonical correct-option rows and `answerStatus`; stored explanation text is never edited or prefixed. The summary sits after the options/attempt detail and immediately before the Explanation heading/body, and applies to university Browse, Bookmarks, Flash feedback, Exam result review, issue-report snapshots, Library Browse and Library Reader (RU Question Bank, ASPECT Master QB 2026 and any compatible future pack).

**Implementation boundary:** the decision logic is a pure, React-free module, `src/services/answerSummary.ts` (`deriveAnswerSummary`, `formatAnswerKeys`, `answerSummaryLabel`), rendered by `QuestionCard`. Answer verification is the only axis consulted; content status, explanation text and figures never alter the cue.

**Presentation rules (as implemented):**
- Verified single key: "Correct answer: C" / "সঠিক উত্তর: C" (green, check icon). Verified multiple keys (or a multiple-choice question): "Correct answers: A, C" / "সঠিক উত্তরসমূহ: A, C", in option order.
- Verified record with no correct option (the validator's explicit no-correct disposition): neutral "No listed option is correct" / "কোনো বিকল্প সঠিক নয়"; no letter.
- Unverified source key: amber "Unverified source answer: B" / "উৎসে দেওয়া উত্তর (যাচাই হয়নি): B", only where the existing flags allow it (`showSourceKey`, or `provisionalScoring` with exactly one key), and only when `answerStatus` is `unverified`. Never styled or worded as verified.
- `unknown` status and missing keys with no correct-option mapping: no cue and no placeholder, even if an unknown-status option row carries a flag.
- **Deferred exception — RUNTIME-002:** a mapped key on an `unverified` record is currently eligible for the amber source cue when `showSourceKey` is enabled, even if the persisted Library/Master QB answer-exception metadata includes `conflicting_key` or another answer-critical reason. The renderer does not yet receive that metadata. This does not mean the source answer is safe or correct. The owner deferred exception-aware filtering to a later task; see `docs/RUNTIME_ISSUES.md`.
- The cue is shown when explanation text/figures are absent; no explanation is fabricated. The Library Reader keeps its "source has no explanation" note.
- Generic and publisher-neutral.

**Consolidation:** the multiple-choice panel no longer repeats the correct-key list (it keeps Your/Missing/Incorrect-extras attempt detail); the former above-options source-key line moved into the summary; Flash's separate "Correct answer" line and the `flash.correctAnswer`/`question.correctSet` strings were removed. Per-option green/red feedback is unchanged.

**Consequences:** future imports gain the behaviour automatically from normal answer metadata. No explanation edits, package rewrites, SQLite migration, dependency, version, scoring or practice-gate change.

## ADR-052 — Neon is the preferred future cloud backend; SQLite remains the offline store (2026-12-02)

**Status:** Proposed architecture direction from the 2026-12-02 provider audit; no Neon project or migration has been provisioned. Full comparison: `docs/audits/NEON_VS_SUPABASE_FUTURE_BACKEND_AUDIT_2026-12-02.md`.

**Recommendation:** Use Neon PostgreSQL + Neon Node.js Functions + Managed Better Auth + Neon Object Storage as the preferred BD Admission cloud backend. Do not create a parallel Supabase backend for the same core application data unless future requirements materially favour Supabase's mature integrated Realtime/BaaS capabilities.

**Local/offline boundary:** keep the current Expo SQLite v17 database as the mobile operational store for question practice, installed content, learner state and downloaded books. Cloud PostgreSQL is for cross-device/account-linked state, catalogue/publication metadata, sync cursors and server-side operations. Keep large book archives and media in object storage, not PostgreSQL rows. Existing local ZIP validation, checksum, import and offline retention remain the device content path.

**Online boundary:** use server-side Neon Functions for API/domain operations and Telegram delivery; keep database-owner credentials and Telegram secrets off-device. Use Managed Better Auth when login is introduced, after proving the Expo SDK 57 integration. Add an explicit sync protocol (outbox, cursor, stable IDs, tombstones, idempotency and entity-specific conflict rules) rather than assuming a remote database automatically syncs SQLite.

**Trade-off:** Supabase remains stronger today for an integrated Expo/BaaS experience and mature built-in Realtime. Neon Realtime is currently Beta. Do not depend on Neon Realtime for sync correctness; evaluate pull/push APIs first and PowerSync later if live SQLite sync becomes valuable. Recheck current provider quotas and service maturity before production launch.

**No implementation implied:** this recommendation does not enable sign-in, migrate SQLite, create a Neon project, deploy Functions or provision object storage. The Direct Telegram implementation should use the selected Neon direction if/when that implementation begins.

---

## ADR-051 — ASPECT Master QB visuals are bundled as a status-independent overlay (2026-11-30)

**Decision:** Keep the installed JSON question records and their answer/content/explanation verification fields unchanged. Store generated WebP files in the shared offline asset tree and attach mapped references through a question-ID keyed overlay when question views load. Browse visibility is independent of practice eligibility; existing practice/exam gates remain the eligibility authority.

**Placement:** Option assets are keyed by option ID. Keep the six suspect option placements held (four on RU-09; A/D on CoU-01), while retaining their binary files in the asset bundle. The remaining candidate placements are provisional and must not be represented as scientific/pedagogical sign-off.

**Verification boundary:** Host tests and Metro Android export with bytecode disabled verify import/index/bundle behavior. Physical-device Browse rendering and airplane-mode QA remain pending; do not treat the host export as a release build.

---

## ADR-050 — Muse-derived question status and lifecycle-safe package downloads

**Status:** accepted and implemented in source; host-tested, physical-device QA pending.
**Date:** 2026-11-29
**Supersedes the pending work described by ADR-049.**

### Status derivation
Muse's documented review workflow is authoritative. Derive answer and content status independently from the explicit key, answer confidence, per-question flags, duplicate-key conflicts and review dispositions. Valid high/medium-confidence A–E keys are normally verified; low-confidence, missing/no-correct keys and genuine answer-critical conflicts remain exceptions. The narrowly reviewed 16 `possible_book_error` records keep verified keys while the relevant content/explanation exception remains visible and practice stays gated. Explanation availability/quality is a separate axis. Neither figure metadata, rights nor `practiceGate: open` changes answer verification.

### Download lifecycle
Use the SDK 57.0.7-aware `downloadResume.ts` state machine, persistent app-private document storage and a singleton AppState checkpoint. Save native pause data only after a confirmed paused state. Android may rebuild resume from the actual partial-file length with a bounded tail backoff and resource validator; iOS must use genuine opaque native resume data or safely restart. Check expected bytes and SHA-256 before preview; only a successful installation retains the archive as the offline package copy.

### Current package
ASPECT Master QB v3 is `aspect-varsity-solution-master-qb-science-2026@3`, 2,347,198 bytes, SHA-256 `80ba08aa3653058abc75caf8a968f2c58142c82dd07e9901bb55144ffc8728e5`. Current counts and exception details are in the v3 conversion report and `docs/audits/ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md`.

Consequences: versioned publications can be installed without embedding their question data in the APK; incomplete/corrupt archives do not reach the installer; backgrounding checkpoints cooperatively but OS process death cannot be guaranteed. No visual crops are included. See `docs/library/PACKAGE_MANAGEMENT.md`.


## Historical ADR-049 — initial package architecture and pending evidence mapping (superseded by ADR-050)

**Status:** package-delivery architecture implemented in source; native verification and ASPECT status reconciliation pending.

- Keep the existing on-device SQLite database as the offline store. Deliver additional publications as versioned Package Format 2 ZIP archives described by small catalogue entries.
- Catalogue sync is metadata-only. The book becomes discoverable as `catalogue_only`; questions are imported only after local-file selection or an explicit configured HTTPS download, preview and student confirmation.
- Keep package archives in app-private storage for optional offline reinstall. Updates are monotonic; downgrades are refused. Package tables/history do not FK into question or learner-owned rows. Purge preserves learner references and reading progress.
- The bundled ASPECT Master QB catalogue entry uses local ZIP import (`downloadUrl: null`) until an actual trusted distribution URL is configured.
- **Verification fields must be evidence-derived per question.** Rights metadata, answer confidence, source flags, answer status, content status and `practiceGate` are separate. Neither distribution permission nor `practiceGate=open` can set an answer verified.

The current converter's blanket `unverified` assignment is a known defect: Muse's source README documents triple-checking answer badges, while the raw JSONL lacks explicit per-question status. The reconciliation audit specifies the evidence and next mapping work. No blanket promotion/demotion is accepted.

Consequences: the Library can acquire and manage full books without bundling every question in the APK. Local package storage supports offline reading/reinstall. Native resume, performance and device QA remain release gates. See `docs/library/PACKAGE_MANAGEMENT.md` and `docs/audits/ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md`.

---

## 2026-11-23 — Question artwork replacement policy

- Exact graphs, circuits, logic gates and molecular structures are authored as deterministic SVG masters, then exported to compact PNGs for the current offline image index. SVG sources stay in the external visual-asset workspace; app runtime does not need SVG support.
- Use figure-only artwork when text/options already exist in the question record. Never embed whole question/page crops below structured question text.
- Preserve clean existing assets; replace only source-reviewed low-quality, handwritten, mixed-prompt or whole-question crops. Do not infer HSTU artwork from wording-only keyword hits.
- Physical phone-width QuestionCard QA remains a distinct final display check; simulated previews are not physical-device evidence.
- The implementation does not change question scoring, options, answer keys, explanations, verification statuses, QuestionCard UI or QuestionFigures logic.

## ADR-042 — Keep content issue reports separate from personal bookmarks and exam review flags

Status: accepted and implemented locally, 2026-11-22.

Context: learners need a way to notify the maintainer about a suspect question, while Bookmark remains personal saved content and Standard Exam's existing Flag for review remains a per-attempt reminder stored in session_answers.flagged.

Decision:
- Store content reports in a dedicated SQLite v13 table and repository, one record per canonical question ID. Keep them offline and device-local; do not introduce an account, server or upload requirement.
- Preserve a first-report question snapshot and the report origin surface so later content updates do not erase investigation context.
- Place the distinct alert-circle Report action immediately below Bookmark in QuestionCard's compact vertical action stack; keep the existing Exam Flag action in its separate exam controls below the options. Do not change option layout or flag persistence/behavior.
- Manage reports from Profile and export a privacy-bounded, versioned JSON file through the operating-system Sharesheet. The share hand-off timestamp is not a delivery receipt.

Consequences: no existing bookmark or exam flag data is repurposed. The feature works offline. Native file sharing requires an SDK-compatible native build; WhatsApp/Telegram/Files behavior remains subject to physical-device verification.

---

## ADR-021 — Partial official facts do not imply complete scoring or an exact paper
Status: accepted, 2026-11-05.

Store only what a cited official source establishes. `totalMarks` represents a known exam component total, not per-question positive marks or unanswered marks. Numeric scoring is enabled only when all three scoring components are present. A paper-specific timed session requires that paper's own question count and duration; missing values are not borrowed from another unit/session and are not replaced with the generic 100/60 practice defaults. Where the pattern is unavailable, only an explicitly chosen and unscored Custom Practice mode may be offered. Preserve exact paper provenance; never sample an aggregate third-party bank and label it as a complete official paper.

## ADR-022 — Build bundled question content as a SQLite seed
Status: accepted, 2026-11-05.

Keep data/question-packs/*.json as the canonical, reviewable source. Generate a compact manifest and a SQLite seed using the app's current migrations/importer during local, CI and EAS builds. At runtime, lazily attach the seed only when batch signatures are pending and copy content rows using set-based SQL. Commit batch data and signature checkpoints atomically in bounded groups (maximum 1,500 questions), falling back to one-pack transactions after a group failure. Never replace the user's primary SQLite file or write seed content into profile/bookmark/session tables. Validate the seed database, metadata and row counts before accepting it. The generated .db remains ignored by Git and must be recreated by supported build hooks.

## ADR-023 — Prefer restart-safe foreground sync over background service for initial content import
Status: accepted provisionally, 2026-11-05; reassess after Android device measurements.

The import is a local bundled SQLite copy, optimized and benchmarked on the Node host but not yet measured on a release APK. Use bounded transactions, AppState-aware single-flight retry and next-launch recovery. Do not add WorkManager simply to keep a JavaScript Promise alive: a native worker would be required and scheduling may be deferred. Do not add a foreground service without a user-visible requirement; it requires an ongoing notification and brings Android-version-specific restrictions. Reconsider a native worker/service only if physical-device timings or explicit product requirements justify its added native database/lifecycle complexity. The current implementation does not guarantee that sync continues while Android backgrounds or kills the app.

## ADR-024 — Use core Animated native driver for the startup progress fill
Status: accepted, 2026-11-05.

Animate a transform (translateX) rather than layout width, using React Native Animated with the native driver. This is sufficient for the startup progress fill and avoids introducing Reanimated worklets/plugin wiring solely for one transform. Preserve Reduce Motion and accessibility semantics. Adopt Reanimated only when a broader UI requirement justifies shared values/worklets and after Expo SDK / New Architecture compatibility is rechecked.


## ADR-025 — Reserve branded startup UI for first-run and synchronize Home handoff
Status: accepted, 2026-11-11.

Show the existing branded five-stage setup UI for a first-run library setup and for actionable startup failures/retries. On returning cold launches, keep the native splash visible while SQLite migration and content reconciliation run, release the setup-screen sync gate once returning mode is known, and hide the native splash only after Home's first data-backed or actionable error view has laid out. On first-run, keep the branded overlay until startup and Home are both ready before fading out. Completed stage ticks receive a short staggered native-driver opacity/scale transition; respect Reduce Motion. Use the existing React Native Animated API, keep the current visual design/progress calculation, and add no dependency, artificial work delay, schema change or content change.

# Architecture and product decisions

## ADR-001 — Independent workspace
Status: accepted, 2026-10-28.
The app lives in /home/kali/gpt-workspace/bd-admission-app with its own Git repository. ScholarHub is a read-only source for selective code reuse. Rationale: avoid damaging the source and avoid carrying unrelated scholarship business logic.

## ADR-002 — Reuse source mobile foundations
Status: accepted.
Reuse/adapt compatible typography, Button, Card, Chip, Screen, design tokens, Expo/NativeWind/Babel/Metro setup and language-provider pattern. Build a fresh admission-specific logo and translation dictionary. Rationale: reduce implementation time while keeping the user experience independent.

## ADR-003 — Offline-first single-device initial release
Status: accepted.
Expo SQLite is planned as the authoritative store for question content and practice records. No account, hosted database, API or cloud sync is required for core features. Rationale: reliable practice without a network.

## ADR-004 — Separate question content from source appearances
Status: accepted.
Store the question itself separately from each paper/year/unit/source appearance. Do not automatically merge records based only on similar wording. Rationale: preserve traceability and repeated appearances.

## ADR-005 — Unknown answers and rules stay unknown
Status: accepted.
Answer keys and exam scoring rules have explicit verification status. Unknown answers must not be inferred; illustrative rules cannot be labelled official. Rationale: exam preparation requires trustable correctness and scoring.

## ADR-006 — Idempotent, transaction-based content import
Status: accepted.
Validate packs before import, use stable IDs and transactions, and preserve attempts/bookmarks. Re-importing the same batch must not duplicate records or erase user data. Rationale: repeated PDF updates are expected.

## ADR-007 — Practice logic independent of UI
Status: accepted.
Timer calculations, Flash cycling, answer states, Standard Exam submission and scoring belong in testable services. Rationale: reduce UI race conditions and make business rules verifiable.

## ADR-008 — Node and SDK alignment
Status: accepted.
Keep the source mobile project's compatible Expo SDK 57 / React Native 0.86 baseline initially. Use Node 22.23.1 via .nvmrc. Do not upgrade the stack while establishing the first foundation without a specific reason.

## ADR-009 — Preserve the Android/Termux pnpm configuration
Status: accepted.
Carry forward the source mobile pnpm workspace settings, including hoisted node linking and copied package imports, because they were added to address file metadata behavior in the user's Termux/F2FS environment.

## ADR-010 — Give the app its own visual identity
Status: accepted, 2026-10-28.
The app has its own provisional name, navy/emerald/gold palette, open-book/progress mark, local icon/adaptive/splash assets and central brand.config.json. app.config.js, theme.ts and Tailwind read the same config. Rationale: avoid inherited visual identity and keep future naming changes straightforward.

## ADR-011 — Source reuse is provenance, not a dependency
Status: accepted, 2026-10-28.
Reused files live locally in this repository. App code, app configuration, package.json and pnpm configuration must not import or link to the source checkout. Source details remain only in the reuse inventory for provenance. Rationale: the original source repository must not be needed for future install, build or implementation.

## ADR-012 — Demo data is never historical data
Status: accepted.
Synthetic fixtures are isolated from real question packs and explicitly labelled. No historical questions are bundled until supplied and checked.

## ADR-013 — Exam pattern is institution- and paper-specific
Status: accepted, 2026-10-28.
Question count, duration, subject/section distribution and marking rules must be configured from the verified pattern for the exact institution, academic year/session, unit and paper (and shift where applicable). There is no assumed all-university format: RU may have a 100-question pattern while other exams may contain 80 or 60 questions. These figures are examples, not defaults to copy blindly. The general all-catalogue Standard Exam may use a 100-question/60-minute fallback, but exact-paper sessions must consume their own question count, duration, marking and any section-selection configuration. Unknown pattern fields remain unconfigured, never guessed; scan-derived or mismatched patterns remain illustrative, not official.

## 2026-10-28 application-pass decisions
- **Exactly-once exam finalization** is enforced twice: a ref guard in the screen and a conditional `UPDATE ... WHERE status='active'` inside a transaction in `finalizeExamSession`. Selections are refused in SQL once the deadline has passed, so late taps can never change a result.
- **Deadlines are absolute wall-clock times** (stored in SQLite for exams); `useNow` re-reads the clock on foreground, so backgrounding cannot extend time. Flash restarts a question's timer after the feedback screen so reading feedback is not charged.
- **No score without a rule**: with an unconfigured rule results show counts and accuracy only. Illustrative rules are labelled "not official" everywhere.
- **Practice pools exclude questions without a verified answer** instead of showing them unscored; the UI explains why.
- **Flash finishing**: the unresolved on-screen question is not counted; leaving the screen by any route closes the session (idempotent).
- **State for controllers**: the Flash controller is held in React state (mutated only in event handlers, with a revision counter) to satisfy the React compiler lint rules.
- **Android export**: hermesc crashes with SIGILL on this host, so `expo export --no-bytecode` is used as the bundle validation here; release bytecode export must be built elsewhere.

## 2026-10-28 — Do not present publisher question-bank pattern as official DU exam
- Evidence: the supplied scanned question-bank pages describe a 60-question MCQ practice set, 45 minutes, and choosing four of six 15-question subjects. The official DU 2025–2026 notice ([primary source](https://www.du.ac.bd/du_post_details/news/25400), 13 October 2025) describes 60 marks of MCQ plus 40 marks of written questions, with 45 minutes for each.
- Decision: keep the scan-derived marking/pattern metadata `illustrative`; UI labels this paper-specific mode as question-bank practice. Never treat it as a complete official DU admission simulation.
- General all-catalogue practice retains 100 questions/60 minutes; future university/session packs must store the exact primary-source rules for their paper.

## ADR-014 — Stage RU Unit A research separately before importing
Status: accepted, 2026-10-29; scope clarified 2026-10-29.

RU research is now Unit A only and lives at `/home/kali/gpt-workspace/bd-admission-app-data/ru/`, outside the app bundle. The folder contains a year coverage ledger, source register, answer audit and eight review-only sample packs (21 questions). Secondary question-bank pages and restricted Drive links are discovery leads, not proof of an official, complete paper or correct answer key. The 2010-2012 archives need historical A1-A6 mapping. Keep `answerVerificationStatus` separate from paper authenticity and keep unverified/unknown answers out of scored practice. Do not add an `examRule` until the exact session/paper's official pattern is checked. Rationale: avoid false coverage claims or treating third-party material as official content.

## ADR-008 — Keep verified and provisional practice pools separate
Status: accepted (2026-10-29).

The verified pool continues to require verified question content and answer keys. When a selected scope has no verified-eligible questions, the app may offer a visibly labelled provisional pool for structurally safe third-party candidates (single-choice, 2+ options, one source key, no duplicate normalized option text). Provisional feedback is explicitly tied to the unverified source key, candidate metadata remains `unverified`, and no official score or paper-specific rule is invented. This restores question practice while preserving an honest verification boundary; source review is still required before promotion to verified practice.


## ADR-015 — Keep the old RU candidate bank and new verified-source bank separate
Status: accepted, 2026-10-29.

The existing `ru` institution and its 4,009 candidate questions remain intact and visibly begin with `UNVERIFIED —`. The user-supplied verified-source PDF is imported under a distinct institution ID (`ru-verified-bank`, code `RU-V`) with separate pack/paper/question IDs and page provenance. Do not merge or replace old questions because a source PDF overlaps in year; older questions without matching source coverage must be preserved. Per user instruction, the new source question content is marked verified, but source answer markers that are absent or could not be mapped remain `unknown` rather than being invented. Do not infer RU official scoring/time rules from the question bank.


## ADR-016 — Use EAS cloud builds and GitHub Actions CI for Android delivery
Status: accepted, 2026-10-31.

Use Expo Application Services for native Android builds because the current ARM/NetHunter host has a known Hermes bytecode SIGILL during normal export. The preview profile produces an internal-distribution APK for physical-device QA; the production profile produces an AAB for Google Play. Keep the signing keystore in EAS-managed credentials, not in Git. Use GitHub Actions for deterministic repository checks (tests, types, lint, Expo config and no-bytecode bundle export); CI does not need an Expo token and does not perform native builds. Use GitHub Releases for APK/AAB binary downloads, not GitHub Packages. Rationale: separate source verification, native build, physical-device QA and public distribution gates.

## ADR-017 — Preserve Muse per-question states and scope source IDs per import batch
Status: accepted, 2026-11-01.
Import the user-designated Muse AI archive without repeating question-by-question factual verification. Treat `contentVerificationStatus` and `answerVerificationStatus` on each record as authoritative; a batch-level `verified` label does not promote an individual `unverified` or `unknown` answer. Source-document IDs must be globally unique for the SQLite importer: when a source ID is reused by independent packs, namespace the affected IDs by stable batch ID and update every reference, leaving question text, options, keys, hashes and source metadata unchanged. Exam rules stay `unconfigured` until the exact paper/session pattern is approved; descriptive source notes alone do not activate a rule.

## ADR-018 — Keep JU/HSTU unverified candidate banks separate from verified banks
Status: accepted, 2026-11-01.
The supplied JU/HSTU unverified archive is stored under separate institution IDs (`ju-unverified-bank` / `JU-U`, `hstu-unverified-bank` / `HSTU-U`) and dedicated batch, paper, question and rule IDs. The existing `ju` / `JU` and `hstu` / `HSTU` verified-source entries must remain untouched. Per-question content/answer states are preserved; unknown keys are never guessed; only the existing structural provisional filter may admit safe candidates, and those sessions/results remain explicitly provisional. All incoming rules stay unconfigured. Similar-looking or even exact text/option overlaps are retained as separate source appearances, not auto-merged. The distinct GST_CLUSTER dataset is out of scope for this batch and will be imported separately.

## ADR-019 — Show startup progress before evaluating the bundled question library
Status: accepted, 2026-11-01.
Render a branded Bangla/English setup screen while SQLite initialization and the existing sequential content-sync lifecycle run. Wait until that screen has completed its first layout before dynamically loading/evaluating the generated bundled-pack module. Report real pack/question processing progress, stage-level indicators for work without measured subtasks, a retry state for first-run total failure, and a warning/usable-existing-content path for returning sync failures. Keep database schema, question-pack contract, transactional importer and user-owned data unchanged. The screen may also describe returning-launch synchronization; it is not restricted to a cold install. This decision improves feedback and defers large module evaluation until UI is visible; it does not implement background sync, eliminate the import work, or claim that Android produces separately split JS chunks. Physical-device first-install and upgrade QA is required before release.


## ADR-020 — Increment Android build identity without changing app identity
Status: accepted, 2026-11-01.

For the next internal preview, bump the user-facing app version from `0.1.0` to `0.1.1` and Android `versionCode` from `1` to `2`, while retaining package ID `com.admissionbd.app`, the linked EAS project and the existing EAS-managed signing keystore. The Android version code must increase for an upgrade install; the package/signing identity must remain stable so an existing install can be updated without uninstalling and deleting local app data. Preview delivery remains internal through the EAS build page; do not publish a GitHub or Play Store release implicitly.

## ADR-023 — Promote accepted HSTU verification-ledger IDs into the normal HSTU catalogue
Status: accepted, 2026-11-12.

The initial JU/HSTU candidate-bank separation recorded in ADR-018 described the original import checkpoint, not an immutable prohibition on future promotion. After explicit user authorization, Claude's accepted HSTU verification ledger is the source of truth for 664 unique question IDs. Promote all 664 into the existing HSTU catalogue and set the existing answer/content status fields to verified; move 657 HSTU-U appearances to 15 HSTU papers and update the 7 IDs already attached to HSTU. Preserve stable batch/question IDs, question text, option text/order and source provenance. Leave the 116 baseline pending questions untouched. Do not change JU/RU/DU data, exam rules or runtime logic as part of this data-only import.

## ADR-024 — Startup UI thresholds live in a pure policy module; escalate instead of adding screens
Status: accepted, 2026-11-13.

Returning startups stay behind the native splash but escalate to the existing SetupScreen after `RETURNING_ESCALATION_MS` (1500 ms) when still syncing, because Android's splash cannot fade (`setOptions({fade})` is iOS-only) and a long silent splash looks frozen. The Home-ready gate has a `HOME_READY_TIMEOUT_MS` (4000 ms) fallback because Home is not guaranteed to be the first route. SetupScreen's first frame matches the flat splash colour with the brand mark visible, and the gradient/card fade in over it. Spinners are delayed by `LOADING_INDICATOR_DELAY_MS` (150 ms). Rejected: Reanimated animated splash, in-Home skeleton progress (revisit in Phase 9), splash asset changes (Phase 6, requires native rebuild).

## ADR-026 — Parent-university identity is derived, not stored; institutionIds scope
Status: accepted, 2026-11-13.

Parent universities are derived from institution codes at read time (`-U`/`-V` suffix stripped) rather than added to the schema, because content tables are importer/seed-owned. Practice scopes carry `PoolFilter.institutionIds` (optional, backward compatible with persisted session filters; validated when parsed from routes). Logos are raster-first via a static registry with a monogram fallback; the registry is empty until licensed artwork is supplied. Rejected: parent_code column, react-native-svg (native dep + rebuild) for logos.

## ADR-027 — Subject selection stored on existing PoolFilter fields
Status: accepted, 2026-11-13.

Decision: a single subject keeps using `PoolFilter.subject`; two or more use `PoolFilter.subjects`; the selection module never sets both. Reason: session filters are persisted as JSON and the SQL layer already honours both fields, so existing stored sessions, routes and history keep working with no migration. Rejected: always using `subjects` (changes stored shape). Combined counts are the sum of per-subject counts because each question has exactly one subject.

## ADR-028 — Marking profiles carry per-value provenance and never auto-score unscored practice
Status: accepted, 2026-11-13.

Context: scoring values come from sources of different strength, and AGENTS.md forbids presenting inferred marking as official and requires Custom Practice to be unscored.

Decision: every profile value has its own provenance; a profile's status is the weakest link (verified only if correct, wrong and unanswered values are all official). Sessions store an immutable snapshot. An automatic default fills gaps only: it never overrides a complete stored rule, never scores Custom Practice, and the generic fallback never scores a paper whose official rule is only partly known. Explicit choices and saved preferences are the user's decision and always apply.

Consequences: universities without a researched profile are unscored by default (as before Phase 4) unless the user selects a profile or sets a global default. Upgrading any provenance requires a documented official source.

## ADR-029 — Mark-for-review is persisted separately from answers; retry uses a session-scoped pool filter
Status: accepted, 2026-11-13.

Context: flags must survive crash recovery without risking the serialized selection writes or finalized results.

Decision: store `flagged` on `session_answers` and write it with its own guarded statement (active session, before deadline). Practice-from-missed is a PoolFilter field resolved by a subquery, so it reuses Flash setup/play and needs no copied question lists.

Consequences: flags never affect scoring; retry pools only contain currently eligible catalogue questions.


## ADR-024 — Theme via CSS-variable tokens and a single provider (Phase 6)
Status: accepted, 2026-11-13.

Tailwind colours resolve from `--c-*` variables set once on the root view by `AppearanceProvider`; style-prop colours come from `useTheme()`. Preferences (theme, motion, haptics, text size) live in AsyncStorage JSON because they are needed before SQLite is ready. Rejected: `dark:` variants everywhere (scattered conditionals) and per-row theme subscriptions in large lists.

## ADR-030 — Shared SVG logo pipeline and authentic brand assets (Phase 8)

Owner explicitly authorised authentic university/publisher logos. Decision: react-native-svg (SDK-pinned 15.15.4) + react-native-svg-transformer; one BrandLogo renderer; original files unmodified with source records; raster allowed only when no official vector exists (HSTU); missing assets show a monogram and are never redrawn.

## ADR-031 — Optional content management is injected and additive (Phase 9)

Network access, hashing and sources are injected interfaces; no catalogue endpoint, cloud DB or account is required, and none is faked. Removal is soft. Manifest signatures are reserved, not verified.


## ADR-032 — Publish only the 17 RU-V sets under ASPECT; archive RU Lokkho
Status: accepted, 2026-11-17.

After the full source audit, publish only the 17 distinct source sets from the RU-V verified-source bank as one book under Publications & Books → ASPECT. The current input is 15 JSON batches / 1,828 questions; two batches each combine two printed sets. Preserve the original Unit A labels on 2024–25 মহানন্দা and পদ্মা.

The separate RU Lokkho bank (44 packs / 4,009 unverified candidate questions and its 45 unique referenced assets) must remain in an external archive outside the ASPECT Library. Audit it only to determine whether selected records might be reused later; it may remain unused. The owner has separately tasked Muse with preparing a new pack; compare that output with the archived Lokkho material only when it is available. Do not create a second ASPECT book for Lokkho, merge Lokkho into RU-V, or treat archiving/auditing as verification. Preserve source provenance and the archive.

The current app bundle still contains the Lokkho candidate packs at this decision checkpoint; moving them into the external archive and retiring their active bundled/SQLite state is a separate future task. Do not delete question history or user data. The ASPECT conversion and cutover scope is RU-V only.

RU-V book-specific requirements are deterministic question-pack → LibraryPack conversion, 17 separate test units, source-page provenance, audited RU-V diagrams/assets, math/matrix corrections where required, and a safe RU-V-only catalogue cutover. Multi-select behavior, scoring/persistence, diagram rendering and offline asset indexing are app-wide platform requirements under ADR-033, not RU-V-only enhancements. Shared capability implementation is approved independently of RU-V content conversion; RU-V-specific transcription, pack conversion and catalogue cutover remain governed by the source audit and their own verification gates.

Detailed plan: docs/audits/RU_ASPECT_LIBRARY_INTEGRATION_PLAN_2026-11-17.md.

## ADR-034 — Scored eligibility is derived from correct-option cardinality
Status: accepted, 2026-11-17.

Context: multi-select is now app-wide (ADR-033). The `no_correct_option` disposition exists only in pack JSON; SQLite stores no disposition column.

Decision: `ELIGIBLE_SQL` admits a verified question only when its stored correct-option count matches its type (exactly 1 for single_choice, at least 2 for multiple_choice). This keeps `no_correct_option` records (0 correct options) out of scored pools and rejects structurally inconsistent rows without a schema change, seed-format change or backfill. Selections are always arrays of option keys in option order; scoring is exact-set unless a source-verified rule says otherwise.

Consequences: no migration risk for existing installs. A future need to display the disposition explicitly can be derived from the same data.

## ADR-035 — Externalize legacy RU question packs; defer their Library import to owner
Status: accepted and implemented, 2026-11-17. The archive and retirement mechanics remain in force. Its blanket no-active-RU outcome is superseded narrowly for the separate curated Science set by ADR-041; this does not reactivate legacy RU/RU-V IDs or change the ASPECT Library boundary.

Context: the app currently bundles 44 RU Lokkho candidate packs (4,009 unverified questions) and 15 RU-V verified packs (1,828 questions representing 17 printed source sets). The owner wants the entire RU question-pack section removed from this app project and active bundle now, while retaining both sources for later owner-controlled Library import/review.

Decision:
- Move all 44 `ru-c-*.json` Lokkho packs and their 45 unique image assets to the existing external Lokkho archive at `/home/kali/gpt-workspace/bd-admission-app-data/ru/lokkho-archive/`; verify hashes before deleting app copies.
- Move all 15 `ru-vq-*.json` verified packs to a separate external archive at `/home/kali/gpt-workspace/bd-admission-app-data/ru/verified-pack-archive/`; create its own README, manifest, file sizes and SHA-256 records. Do not mix the two archives.
- Remove both RU pack families from active app source/catalogue/bundle and implement a safe existing-database retirement migration. Preserve historical question/source records and user-owned bookmarks, answers, active/completed sessions and results. The current seed sync is additive; simply removing JSON from the new seed is insufficient.
- Do not create, install or import any RU LibraryPack now. The owner will handle Library import later. The only future ASPECT content target is the 17 RU-V verified source sets. Lokkho remains unverified and must never be merged into RU-V or ASPECT.
- Do not move JU, HSTU, DU or any other university's packs, whether verified or unverified. Do not remove other universities' content. Retain general RU university branding/code; this decision concerns RU question-pack datasets.
- Preserve the existing external RU source PDF and `ruv-work` extraction/reconciliation material. Archive the pack JSON and its provenance; do not unnecessarily relocate external research workspace files.

Consequences: after this task, no RU question pack is active in Varsity or bundled app content. The two external archives remain separately verifiable and ready for future owner-led import/review. The future RU-V Library structure is one ASPECT RU Question Bank with 17 test units; this later import is explicitly outside the current task.

Evidence and current state: `docs/audits/RU_PACK_EXTERNAL_ARCHIVE_AND_APP_REMOVAL_HANDOFF_2026-11-17.md`.

## ADR-033 — Multi-select and visual-question support are app-wide capabilities
Status: accepted, 2026-11-17.

Context: the question model already represents multiple_choice answers and question-level assets, but shared Flash/Standard Exam interactions still behave as single-select, while the generated Metro asset registry is currently tied to one legacy asset directory. Treating these gaps as RU-only work would leave other universities, existing question packs and future Library books with inconsistent capabilities.

Decision: implement multi-select interaction, answer persistence/resume, scoring/review and visual-content rendering/indexing as shared app capabilities. They must work for every supported content origin: existing university/paper packs, all active bundled question packs, Publications & Books LibraryPacks, and future imported content. Question type drives radio vs checkbox semantics. Multi-select must support multiple toggles, explicit submission where needed (especially Flash), array-based persistence/resume, and correct answer comparison; exact-set scoring is the safe default unless a source-backed marking profile explicitly defines another rule. Diagram/image references must resolve through one validated offline-capable asset pipeline and render consistently in question stems, options and explanations wherever the content model places them. Preserve existing single-choice behavior.

Consequences: RU-V can be used as one acceptance-test dataset, but it does not own or delimit this feature. Tests must cover multiple content sources and existing single-choice regression paths. No pack may be enabled for multi-select scoring or depend on an image until its content and referenced assets validate. Content-specific diagrams are audited per source, but renderer and asset infrastructure are shared.

## ADR-036 — Structured math is a pure parser + View renderer; circuits/graphs stay source bitmaps
Status: accepted, 2026-11-17.

Context: surveying all 13,609 questions showed LaTeX markup almost only in RU Lokkho (being retired), while surviving packs contain linearised matrices/determinants, roots and powers; the 20 RU-V circuit/graph/vector questions exist only as PDF vector drawings.

Decision: (1) `mathLayout.ts` parses stored text into a tree and never rewrites it; `MathBlock` renders it with Views/Text (no WebView, bundled font or network). (2) Linearised matrices are detected conservatively (`;` rows, `,` cells, equal counts, >=2 columns, no labelled cells). (3) No bespoke circuit/graph DSL: source figures are cropped from the original PDF and carried as bitmaps through the shared asset pipeline, because redrawing would reinterpret verified questions. (4) RU-V figures live as an overlay in the external archive; archived pack JSON stays byte-identical.

Consequences: no new dependency; matrix layout is not yet device-verified; a figure missed by the stem-keyword scan would not be in the inventory.



## ADR-037 — Retire RU content with paper/batch tombstones, preserve historical records
Status: accepted and implemented, 2026-11-17.

Context: bundled content sync is additive. Removing RU JSON from a new seed cannot remove previously installed records, while deleting questions/appearances would break bookmarks, attempts, result review and source provenance.

Decision: schema v11 adds nullable retired_at columns to exam_papers and question_batches, and stamps only RU (ru) / RU-V (ru-verified-bank) paper identities and ru-c-* / ru-vq-* batches. Active catalogue and practice queries explicitly require non-retired paper/batch records. History-oriented question/source/by-ID queries remain able to resolve retained rows. Seed-sync writes do not modify retired_at; repeated sync or a re-delivered source row therefore does not clear retirement. The new bundled seed contains no RU packs.

Consequences: fresh installs contain only active non-RU content; v10 upgrades keep RU source/history rows but exclude them from new catalogue and practice flows. Validation covers v10 migration, bookmarks, active and completed sessions, multi-select saved answers, result/rule snapshots, history resolution, repeated/re-delivered seed sync, database reopen and fresh install. No destructive question/history cascade is used. Device visual QA remains a separate owner verification step.

Evidence: tests/ru-retirement-migration.test.ts, docs/QA_CHECKLIST.md, and docs/audits/RU_PACK_EXTERNAL_ARCHIVE_AND_APP_REMOVAL_HANDOFF_2026-11-17.md.

## ADR-038 — Rights metadata is informational, never a gate; ASPECT is a collection
Status: accepted, 2026-11-17.

Publication rights are recorded as optional fields (existing `license_status`/`license_note`/`source_note` plus `rights_holder`, `rights_reference`, `rights_reviewed_on`). `permission_pending` is a non-blocking validator warning and does not stop preparation, validation, tests or pack installation; only `metadata_only` means "no content". The owner's explicit Phase 3 approval is the separate import control, and these fields never grant rights. RU-V is staged under collection `ASPECT` with an unidentified publisher, since the source names none. Supersedes the earlier validator rule that rejected question packs with `permission_pending`.


## ADR-039 — Bundled Library seed sync preserves newer installed editions
Status: accepted and implemented, 2026-11-17. This completes the RU-V ASPECT Library integration deferred at the ADR-035 archive checkpoint; it does not revive the legacy RU university question-pack identities.

Context: Library publications may later be installed or updated independently of the app's bundled content. A startup seed update can therefore contain an older copy of a book already installed at a newer `content_version`. Checking the version only while copying book metadata is too late if the sync has already overwritten the shared question, option and source rows.

Decision: when a pending bundled manifest entry has `libraryBookId`, `seedSync` compares the installed and bundled book versions before writing the batch, source documents, questions, options or appearances. If the installed book is newer, the local Library book/content/units are preserved and the bundled batch signature is checkpointed as the current app seed signature; the outcome is `unchanged`. If the bundled version is current or newer, normal transactional copying proceeds. A missing local batch for a supposedly newer installed book is treated as an error rather than silently skipping an incomplete state.

Consequences: an app update cannot downgrade a newer installed Library edition or retry the older bundled pack at every startup. University question-pack sync behavior is unchanged. Regression coverage verifies newer book metadata, unit title, question text and option text remain intact, and that the next startup sees the bundled entry as unchanged.

Evidence: `src/services/seedSync.ts`, `tests/library-bundled-seed.test.ts`, and `tests/seed-startup.test.ts`.


## ADR-040 — Brand attribution is presentation-only; owner attestation drives verification
Status: accepted and implemented, 2026-11-18. Refines ADR-038.

Context: the ASPECT book is stored under the unidentified publisher with collection `ASPECT`, which produced an Unknown card plus an empty ASPECT card. The inspected source still does not name a publisher or rights holder.

Decision: (1) A book whose stored publisher is the `unidentified` row and whose collection equals another catalogue publisher's slug or name is DISPLAYED under that publisher (`presentation.ts`); stored provenance, the Provenance block and history are unchanged, and an unidentified row emptied by this is hidden. No brand name is hard-coded. (2) The owner's attestation (2026-11-18) that imported source answers are the source of truth promotes answer/content status in the pack and seed (content version 2, book `verified`, licence `licensed`), applied by an idempotent script, with no change to option ids, order or text. Records whose printed key conflicts with the printed working (2) stay unverified and unscored; the 22 no-correct-option records are a verified browse-only disposition. (3) `ELIGIBLE_SQL` keeps a durable guard against a correct option duplicating another option. (4) Session/set timed practice is Custom Practice (unscored), never an official RU exam, because source sets do not match any sourced official pattern.

Consequences: no schema migration; upgrades flow through the existing content-version sync (newer installed editions are still protected, ADR-039). Moving the book to `pub-aspect` remains a separate owner decision.

Evidence: `tests/aspect-library-ux.test.ts`, `tests/library-bundled-seed.test.ts`, `docs/ASPECT_OWNER_VERIFICATION.md`.

## ADR-041 — Reintroduce only the curated RU Science varsity package under collision-safe IDs
Status: accepted and implemented, 2026-11-18 (owner-approved import).

Context: ADR-035 archived all legacy RU question-pack families. A separate curated RU Science package was later prepared with source/answer review, a dedicated manifest and a collision-safe ID namespace. The owner then explicitly approved importing this package into University Admission → Varsity Questions → Rajshahi University. The existing v11 retirement migration must continue to protect old RU/RU-V historical rows.

Decision:
- Add only the 46 packs / 46 papers / 4,249 questions from `bd-admission-app-data/ru-science-import-ready/` under category `varsity`, institution `ru` / code `RU`, using only `ru-sci-*` batch, paper and question IDs. Preserve the 44 C Unit — Science, one D1 Unit and one F Unit labels. Keep the separate non-science D1 Group-1 pack (197 questions) excluded.
- Preserve the package's 4,144 answer+content verified states and 105 unresolved states exactly. Do not edit answer keys or promote review candidates during import.
- Keep all package `examRules` empty. An existing RU marking profile does not establish an exact paper's exam count/duration/subject pattern; do not infer a Standard Exam rule.
- Keep the old Lokkho/RU-V source archives unchanged. New `ru-sci-*` records are distinct active source records; `ru-c-*` and `ru-vq-*` remain retired under v11 and continue to resolve for history.
- Use the existing QuestionPack importer, shared offline asset index, combined content builder and seed sync. No schema migration, runtime logic, UI, app identity or LibraryPack change is required.

Consequences: current Varsity source has 204 question-pack files / 12,021 questions. The combined seed includes 205 entries / 13,849 question rows and the separate ASPECT Library. Existing installs receive the new RU Science papers through their next app content-seed sync; this data import itself does not update an already installed APK.

Evidence: `docs/QUESTION_IMPORT_WORKFLOW.md`, `docs/CURRENT_STATE.md`, `tests/ju-hstu-unverified-import.test.ts`, `tests/ju-hstu-question-packs.test.ts`, and `tests/ru-retirement-migration.test.ts`.

## JU collection replacement and legacy cutover — 2026-11-29

Decision:
- Replace the old 50-pack JU / 1,526-question plus 84-pack JU-U / 5,011-question source with the new 86-pack / 7,253-question JU collection. Preserve the accepted 7,150 / 96 / 7 answer-state distribution.
- Use schema v14 as a non-destructive preparation migration. Do not retire or delete the previous JU/JU-U content merely because v14 has been applied.
- Use seed format v2 to carry the bijective 5,011-row mapping and its signature.
- Adopt existing question/source identities only from the approved JU legacy scope: 37 exact old JU batch IDs and the batch-ju-unverified-% prefix. A retired timestamp alone never authorizes adoption from RU/HSTU/CU/DU or any unrelated owner.
- Run final reference remapping, conflict archival and JU-U deletion in one transaction only after all required replacement packs have imported successfully. Keep failure retryable; a completed cutover must be idempotent.
- Preserve unresolved answer states. Do not infer or force answer verification as part of this data migration.

Consequences: the 86 incoming JU packs become the active JU bank; the previous JU-U bank is removed from the active Varsity database after successful cutover. Student references are remapped or explicitly archived on conflicts. The old collection remains active until the import gate is met. See docs/JU_COLLECTION_MIGRATION.md and its real-data rehearsal for implementation and verification.


## ADR-043 — Recreate ASPECT Master QB figures as original app-native visuals
Status: accepted by owner, 2026-11-29. Scope: ASPECT Master QB 2026 only.

Context: the independent re-audit found 499 extracted PNG crops for 500 figure-marked questions, 34 figure-note records without crops, and a heuristic role breakdown dominated by explanation-related visuals (174 explanation-only plus 14 mixed explanation roles). The supplied crops are generally page/region screenshots containing neighbouring question text, clipped content and a third-party watermark; many are not readable at mobile width. The source edition's distribution rights also remain unresolved.

Decision:
- Do not import, bundle, redistribute or use the supplied 499 PNG crops in the app or any downloadable book package.
- Create new, independent, app-native visuals from the underlying educational concepts and the information required by the question/explanation. No tracing, copying, recolouring, crop reuse or watermark removal.
- Prioritise the explanation-only and mixed explanation visuals. Classify the 293 heuristic unclassified items before deciding whether they require a figure.
- Prefer structured math and vector/app-native diagrams for exact graphs, geometry, circuits, ray diagrams, chemical structures and labelled processes. Require subject-level correctness review and mobile device QA.
- Explicitly model each visual's placement (stem, option key, explanation). Never attach option/explanation visuals to the whole question merely due to current importer limitations.
- If exact geometry/data/labels cannot be established, do not invent a replacement; keep the item unresolved pending source/manual review.
- Keep source crops only in the external audit evidence archive where permitted; never place them in app source, seed, download package or release artifact.

Consequences: ADR-036's generic source-bitmap preference remains for its original context, but this decision is a scoped exception for the ASPECT Master QB 2026 collection. The existing shared renderer/asset-pipeline requirement is unchanged. Recreated diagrams do not clear the separate rights status for the book's questions, explanations, publisher compilation or source edition. The Master QB remains NOT IMPORT-READY until rights, provenance, answer gating and figure acceptance gates are closed.

Evidence:
- `docs/audits/ASPECT_MASTER_QB_2026_REAUDIT_FINAL_2026-11-29.md`
- `docs/audits/ASPECT_MASTER_QB_2026_FIGURE_RECREATION_POLICY_2026-11-29.md`
- External evidence: `bd-admission-app-data/aspect-master-qb-2026/reaudit-2026-11-29/v2/out/figure_audit.json`, `figure_roles.json`, `figure_problem_ids.txt`, and four mobile-width montages.

## ADR-044 - Shared SQLite database for books (not one database per book)
Books install into the one content database. Reasons: cross-book search, bookmarks, history and exams join across questions; per-book files would need ATTACH and break foreign keys. Removal is `purgeBookContent` (keeps learner-referenced questions); storage is reclaimed with VACUUM. Revisit only if a single book exceeds practical size. A future PostgreSQL publishing backend only has to emit the same package format.

## ADR-045 - practice_gate is separate from answer verification
A clean source key never becomes `verified`. `practice_gate = 'blocked'` hides a record from every practice/test pool; `open` plus `unverified` is a provisional candidate. Source flags and confidence are stored verbatim.

## ADR-046 - Seed is packaged once
`app.config.js` no longer lists the seed in the `expo-asset` plugin; `bundledSeed.ts` requires it once. Previously an Android APK held it twice (assets/content_seed.db and res/wr.db). Saving is NOT yet measured on a built APK.

## ADR-047 - In-book search uses a lazily created FTS5 index with LIKE fallback
The index is not a migration: FTS5 availability differs by device build and a failed migration would block app start. `ensureBookSearchIndex` builds per-book rows when stale, `searchBooks` falls back to LIKE on any failure. Bengali works with `unicode61` because spacing vowel signs only fragment tokens, and quoted-phrase matching of fragments stays exact; highlights are repaired by `extendHits`. Rejected: trigram tokenizer (index size, not guaranteed in the Android SQLite build).

## ADR-048 - Reader activity is learner state without foreign keys (schema v16)
`book_question_seen` joins `book_reading_progress` as learner-owned state with no FKs so book update/purge/reinstall never loses a learner's place. Reads re-validate against the current hierarchy. v15 was not rewritten; v16 is additive.


## ADR-049 - Formula search folds sub/superscript digits at index time
Source text uses Unicode digits (H₂SO₄) while learners type ASCII. `unicode61` does not keep both spellings in one token, so the index folds them to ASCII when built and queries fold identically; the LIKE fallback searches all spellings over raw text. Index revision is stored in `book_search_state.content_version` (`version*10+rev`) so existing indexes rebuild lazily without a migration. Cost: snippets show ASCII digits. Charge/oxidation superscripts (Fe³⁺) fold to digits and may collide with typed ASCII digits.

## ADR-050 - Test templates are presets over the existing practice pool
A template never holds its own question list. Cards deep-link to the shared exam setup with book/subject scope, so blocked questions, provisional labelling and verification rules cannot be bypassed. Stored question counts/durations are not yet applied by setup (learner chooses).

## 2026-12-03 — Telegram reports go through a server-side relay on Neon, not from the app

- The bot token must not ship in the APK, and the destination must not be chosen by clients, so a Neon Function relays `sendDocument`. Neon Postgres stores only delivery metadata for idempotency; the full report JSON is forwarded, not stored.
- Idempotency unit is a report revision (`updatedAt`); editing a delivered report creates a new revision sent as an update. Local Telegram state is separate from `exportedAt` (share-sheet hand-off only).
- Uncertain delivery: plain retry is safe when the relay deduplicates; only relay-declared ambiguous results (`telegram_ambiguous`, `lease_expired`, `earlier_uncertain`) require the person's explicit "Send anyway", and bulk send never includes them.
- First send requires a persisted privacy confirmation. This relay is an optional backend, not a core-journey cloud requirement; it does not mix with the future question-pack storage work. See `docs/backend/TELEGRAM_REPORT_DELIVERY.md`.


## ADR-053 - Store content is a signed, content-addressed static tree (not a ZIP-with-assets and not a bespoke server)
Context: the Library ZIP format forbids payload binaries and caps entries at 200, while 737 figures exist; a server-side API would add operations the project cannot run yet. Decision: offers are published as `catalogue.json` → per-offer manifests → immutable objects named by SHA-256 (gzipped QuestionPack JSON, Format-2 book ZIP, figure files). Any static HTTPS host (Neon Object Storage, S3/R2, CDN) serves it. Objects are verified individually, so interrupted installs resume at object granularity and unchanged objects are shared between versions. Consequences: no server code is needed for correctness; entitlement later = presigned URLs behind a thin API (ADR-054); the existing Format-2 installer is reused for books unchanged. Status: accepted (2026-12-03).

## ADR-054 - Auth, entitlement and learner-data sync are deferred; v1 content is public
Context: the audit separates content acquisition from account sync. The repo has no auth and AGENTS.md forbids cloud-database requirements for core journeys. Decision: Store v1 serves `access: "public"` offers; the manifest/catalogue carry an `access` field and the client exposes an optional request-header hook so a bearer/presigned flow can be added without a format change. No learner data leaves the device. Status: accepted; revisit when a sign-in provider is chosen.

## ADR-055 - University collections install through QuestionPack + the existing importer, with hide-then-reveal atomic visibility
Context: converting QuestionPacks to Library packs loses papers, exam rules, appearances and provenance; `db.withTransactionAsync` cannot nest, so one outer transaction around many pack imports is impossible. Decision: keep `importQuestionPack`; add an optional in-transaction hook. During a *fresh* install the hook hides newly created papers/batches (`retired_at`, recorded in `store_hidden` so the Store only reveals what it hid); finalize reveals them in one small transaction after counts match the manifest. Updates do not hide (the installed version stays usable). Removal hides papers no other installed offer uses and purges only question rows no learner record references. Legacy-retired papers (RU/JU cutovers) are never un-retired because the Store only reveals rows listed in `store_hidden`. Status: accepted.

## ADR-056 - New builds bundle no question collections/books; existing content is adopted by fingerprint
Decision: `build-content --bundle none` is the default for app builds (`--bundle all` stays for development and historical tests). The generated `legacyBundleMap` records offers already present in a user's database as `origin='legacy_bundle'` installs; an exact published content fingerprint marks a matching snapshot, while partial/different content follows the normal update path. Adoption writes Store bookkeeping only and does not rewrite question rows or learner data. Old bundle figures that are no longer in the APK produce `assets_incomplete` until downloaded. The static registry retains the 668 ASPECT overlay-owned visuals; Store-delivered figures are excluded from the APK. Detailed policy: `docs/store/ADOPTION_AND_BUNDLE_POLICY.md`. Status: accepted; implementation completed in S4.

## ADR-057 - Downloaded figures use a content-addressed file store and a dynamic resolver
Decision: figure objects live at `store/objects/<aa>/<sha256>.<ext>`; `store_assets`/`store_install_assets` map question asset path keys to hashes; `resolveQuestionAssets()` consults the static registry first and then the dynamic map. Shared objects are reference-counted across installed offers and garbage-collected on removal. A required figure that is missing remains a visible placeholder and keeps the offer in `assets_incomplete`. Status: accepted.

## ADR-058 - Navigation: Store tab replaces Varsity and Medical tabs; their routes stay as hidden stack destinations
Decision: tabs are Home / Store / Profile. `app/(tabs)/varsity.tsx` and `medical.tsx` remain routable (`href: null`) so existing deep links, Home shortcuts and "Open" actions keep working; Home and the Store show installed state and route empty states to the Store. Status: accepted.

## ADR-059 - Catalogue authenticity uses Ed25519 detached signatures (tweetnacl)
Context: SHA-256 proves bytes match a hash, not who published the hash (audit §7). Decision: the catalogue envelope is signed with Ed25519; the app verifies with `tweetnacl` (pure JS, no native module) against a build-time public key; manifests and objects are bound by hashes inside the signed catalogue/manifest chain. Key rotation: the catalogue carries a `keyId`; the app may embed several public keys. Dev builds without a key accept unsigned catalogues and mark them unverified. Status: accepted.

## ADR-060 - Publisher books may ship as a LibraryPack JSON; publisher scope excludes retired ru- packs (2026-12-03)
Context: no ASPECT Master QB Format-2 ZIP exists in the repository, but a validated RU-V ASPECT LibraryPack JSON does, and `installLibraryPack` (src/services/libraryImporter.ts) already installs it transactionally with the same book/unit/question model as Format 2. Building a ZIP only to unzip it would add a lossy hop. Decision: the manifest carries `libraryPack` (bookId, contentVersion, questionCount, object) as an alternative to `archive`; a publisher_book has exactly one of them. Validators, fingerprint and `store:verify` cover it; the installer (S3) dispatches to `installLibraryPack` or `installArchive`. Publishing scope: only non-retired packs (JU, CU, DU, HSTU verified, HSTU unverified) plus the RU-V book; `ru-` packs stay excluded and every pack file must be explicitly assigned, so a new pack can never be silently unpublished. Old expected counts (182 packs / 15,295 q) are replaced by the evidenced 136 packs / 11,046 q (+1,828 book q). Rejected: forcing a Format-2 ZIP. The initial preference against a manifest remap was superseded by ADR-062: once production builds stopped bundling packs/remaps, the JU replacement mapping had to travel with the signed Store offer. Status: accepted, with the remap detail superseded by ADR-062.

## ADR-061 - Installer consistency model: per-pack transactions, signature-driven resume, release-after-finalise (2026-12-03)
Context: `db.withTransactionAsync` cannot nest, so a multi-pack offer cannot be one transaction; the first draft also trusted cached objects by size and tracked finished packs only in Store tables. Decision: (1) every object is hash-verified when consumed (download, resume and read); (2) a pack is "done" when `question_batches.pack_signature` (written by the importer in the pack's own transaction) equals the signed manifest signature, which drives resume, update diff and later adoption without re-downloading; (3) papers a pack creates are hidden inside its import transaction, finalisation reveals them in one transaction together with counts verification, asset linking and the install row; (4) an update keeps `state=installed` at the old version and records the failed attempt, a fresh install becomes a resumable `failed`; (5) pack/library/archive objects are deleted after finalisation, only figures persist; (6) removal and dropped-batch handling never hide papers owned by another offer. Consequence: during an update, packs imported so far already show new content (each pack is internally atomic); the state row says which version is complete.

## ADR-062 - JU legacy replacement is atomic with Store offer activation (2026-12-03)
Context: production builds now use an empty question/book seed (`--bundle none`), so the old seed-driven JU cutover cannot perform the migration on a fresh Store install. The first Store draft applied the cutover in a separate transaction before final install activation; a process kill in between could remove the old collection while replacement papers remained hidden.
Decision: the JU offer manifest carries a content-addressed `legacyRemap` object covered by the signed catalogue → manifest → object hash chain. The installer resolves the remap ID against a cutover specification supported by the app, fetches the object only when the obsolete collection is actually present, and validates its ID, row count and `legacyRemapSignature`. It then calls `runLegacyCutoverInTransaction` inside the same finalisation transaction that reveals the new papers and writes the installed offer record/event. Any precondition or finalisation failure rolls back the remap and activation together; the old collection stays usable and the installation remains retryable. The existing seed-driven cutover remains for old/all-bundle compatibility and shares the remap-set ledger, so a completed set is not applied twice. Status: accepted and implemented in S4.

## ADR-063 - Legacy bundle adoption is metadata-only and respects Store removal decisions (2026-12-03)
Context: new installations must start empty, while existing v0.1.15-era users already have question and book rows in local SQLite. Reimporting or rewriting those rows risks learner references and can duplicate content; silently re-adopting a removed offer would also reverse a student decision.
Decision: generate `src/content/legacyBundleMap.ts` from the publisher's offer inventory, including prior batch signatures, book metadata and the offer fingerprint. Startup maintenance runs interrupted-operation recovery and adoption after seed sync and before catalogue sync. Adoption only writes Store install/batch/event bookkeeping and never modifies content or learner-owned tables. It skips every offer with an existing Store install row, skips JU while its legacy cutover is pending, records an exact fingerprint only when the local content matches the mapped snapshot, and leaves partial/different content for the normal update path. Figure-bearing adopted content is `assets_incomplete` when those figures are no longer bundled. Per-offer errors are surfaced to startup metrics and retried on later launches; recovery and adoption are isolated so a failure does not prevent the other step or block already-usable content from opening. Status: accepted and implemented in S4.

## ADR-064 - Empty content bundle keeps independent ASPECT overlay visuals (2026-12-03)
Context: `--bundle none` must remove question collections and publisher book data from fresh APK installs, but the 668 ASPECT Master QB overlay visuals are attached to Library questions and are not owned by any university Store offer. Removing every static asset would break those Library views; bundling all 737 figures would defeat on-demand Store delivery.
Decision: content seed and Metro question-asset registry use the `none` policy for production. The seed validates all source packs but includes zero university packs and zero publisher books. The static Metro registry keeps only overlay-owned ASPECT visuals; Store-owned university/LibraryPack figures are excluded from the registry and delivered as content-addressed offer objects for app-private dynamic resolution in S5. The excluded 499 original source crops remain excluded. `--bundle all` is explicit for legacy/dev/test scenarios. Status: accepted and implemented in S4.


## ADR-065 — Store runtime configuration is public, build-time and fail-closed in production (2026-12-03)
Context: the Store is optional and the app must remain usable offline when no publisher endpoint has been configured. Catalogue authenticity depends on the Ed25519 keys pinned by the signed publishing chain (ADR-059).
Decision: configure the client only through EXPO_PUBLIC_STORE_BASE_URL and EXPO_PUBLIC_STORE_PUBLIC_KEYS. Production accepts HTTPS only and must refuse a configured Store when no usable trusted public key is present. Development may use HTTP and may accept an unsigned catalogue only when no trusted key is configured; such catalogues remain marked unverified. An unset base URL means unconfigured. The runtime performs no catalogue request during app startup; the Store UI initiates catalogue refresh.
Consequences: no private signing material or service credential ships in the app. A missing endpoint or failed network must not block locally installed content or offline question/practice journeys. The owner must provide a real host URL and public key before production Store publishing can be enabled. See docs/store/BACKEND.md and docs/store/RUNTIME.md. Status: accepted and implemented in S5.

## ADR-066 — Store operations use one module-level FIFO job controller (2026-12-03)
Context: navigation must not abandon downloads, multiple screens need the same progress state, and SQLite installation/finalisation must remain serialized. A large offer may contain hundreds of small independent figure objects, so strictly sequential network fetches are unnecessarily slow.
Decision: one module-level storeJobs controller owns offer operations across navigation. It runs one install/remove operation at a time in FIFO order; the device runtime opts into up to four concurrent object downloads inside the active install (the pure installer default remains one and the maximum is capped at eight). Active transfers propagate cancellation via AbortSignal and remain resumable; queued jobs can be removed. Catalogue refresh is single-flight and can be throttled by minimum age. The Store screen is responsible for triggering refresh when opened.
Consequences: progress/outcomes are shared through subscriptions and operation completion refreshes the dynamic asset index before notifying screens. The runtime does not poll or fetch the catalogue at app startup. Current HTTP progress is object-completion based because each response is buffered as one ArrayBuffer, not streamed. Status: accepted and implemented in S5.

## ADR-067 — Installed figures resolve from app-private content-addressed storage after bundled assets (2026-12-03; bundled-asset step superseded by ADR-072)
Context: S4 removed Store-owned question figures from the static Metro asset bundle while retaining the independent 668 ASPECT overlay visuals. Questions continue to reference stable asset path keys and must render downloaded figures offline after restart.
Decision: persist objects under the app-private document directory at store/objects/<aa>/<sha256>.<ext>, using the existing object-store abstraction's temporary write, size check and final move. Rebuild the dynamic asset index from SQLite installed-offer links and files on disk. Resolve figures from the static Metro registry first, then the dynamic hash-to-file-URI map. A missing/unreadable file is treated as unresolved and uses the visible figure placeholder; a successful re-download/index rebuild repairs it. The current React Native Image resolver supports WebP, PNG and JPG, not SVG.
Consequences: already-installed content and figures remain available without a network request while their app-private files remain intact. Shared objects are retained while any installed offer still references them; startup housekeeping reclaims partial/orphan files but protects resumable staged objects. Physical-device filesystem durability and offline image rendering remain owner-QA items. Status: accepted and implemented in S5; refines ADR-057.

## ADR-068 — Store UI is a thin view over the pure offer model and the shared job controller (2026-12-03)
Decision: screens never duplicate installer state logic. `offerModel.ts` derives every offer state/action from SQLite rows plus live controller state; `useOfferActions` maps actions to `storeJobs.install/cancel/remove`; the Store tab refreshes the catalogue on focus through `refreshPolicy.ts` (5-minute minimum age, 30-second retry gap, never when unconfigured/syncing). Home and Library only link to the Store and do not read store tables, so startup cost is unchanged. Varsity/Medical keep their `(tabs)` route files with `href: null` (refines ADR-058). Status: accepted.

## ADR-069 — Installed-figure integrity is audited by a bounded, rotating SHA-256 pass, not on the hot path (2026-12-03)
Context: S5 verifies SHA-256 while staging/consuming objects, but `uriOf()/has()/checkAssets()` compare file size only, so same-size post-install corruption was invisible. Hashing every figure at every launch or render would cost startup time, battery and memory. Decision: `auditObjects()` runs in the delayed housekeeping pass (after the orphan sweep, before `checkAssets`), reads at most 8 MiB / 40 objects per run, goes least-recently-verified first, skips objects verified within 30 days (`audit:<sha256>` meta rows) and stops while a Store job is active. A mismatching file is deleted; asset rows and offer links are kept so shared figures keep all owners, `checkAssets` then marks owners `assets_incomplete` and the normal "Download figures" path repairs it. Unreadable files are skipped, never deleted. Consequences: detection is eventual (not instant) and relies on the app being opened; no schema change; no redesign of storage. Alternatives rejected: hash on every launch (cost), hash on render (jank), store mtimes (no portable FileOps support). Status: accepted and implemented in S7. Tests: `tests/store-runtime.test.ts` (same-size corruption + repair, shared ownership, budget/rotation/stop/read-failure).


## ADR-070 — `bd-admission-content` is the canonical content source; the app holds no production content (2026-12-04)
Question packs, books, figures, overlays, provenance and Store collections live in `bd-admission-content`. The app keeps code, the publisher/validators and synthetic fixtures only. Older documents that call app-local `data/` canonical are historical. Full source history in the old app repository still contains the previously committed content; history cleanup is an owner decision before any public publication.

## ADR-071 — Publisher core stays in the app, driven through a content root (2026-12-04)
The Store format contract (validators, signatures, object paths) is owned by the runtime, so `scripts/store/*` is reused by the content repo's `bdc` CLI via `APP_ROOT` instead of being copied. Tooling resolves content as `--content-root`, `CONTENT_ROOT`, then the sibling checkout. `bdc` owns operator workflow, signing-key handling, S3 upload, registration, publication gates and reconciliation.

## ADR-072 — ASPECT visuals are Store-delivered; the static registry is removed (2026-12-04)
ASPECT Master QB ships as Format-2 book parts, an overlay document persisted as SQLite overlay rows, and 668 content-addressed figure objects resolved from app-private storage. Placement, held status, answer/content verification and practice gates are preserved and independent. Supersedes the bundled-asset step of ADR-067 and the 668-asset static-bundle statements in earlier documents.

## ADR-073 — Development-only Neon publication; secrets stay out of the app and Git (2026-12-04)
Publication targets the Neon `development` branch and matching bucket; remote `bdc` commands refuse any other identity. The signing secret lives in `~/.secrets`, credentials in the content repo's ignored `.env.local`. The app needs only public `EXPO_PUBLIC_STORE_*` build variables; the symlink to the secrets file was removed from the app workspace. No production target is approved.

## ADR-074 — Authoring tools live with the content (2026-12-04)
`figure-masters` and `quality-triage` operate on `data/**` and moved to `bd-admission-content/tools/authoring/`. The app retains runtime and publisher code plus its own validators/tests.

## ADR-075 — University and publisher logos are Store-delivered content (2026-12-05)

Context: static Metro-imported university/publisher logos increased the app bundle and made new identities or logo updates require app-code changes. A content repository and signed, content-addressed Store already exist. Decision: `bd-admission-content/data/branding/registry.json` is the canonical source for institution/publisher identity and artwork; the publisher pins the registry document and logo objects from the signed catalogue. The app keeps an offline metadata seed only, downloads and hash-verifies artwork through the existing Store object system, persists references in SQLite schema v21, and displays monogram/category fallbacks when artwork is absent or invalid. SVG is rechecked before rendering. Remove the app-bundled university/publisher logo files and their static registry; retain app-owned assets under `assets/brand`. Neon migration 004 stores immutable identity/provenance/hash metadata only on development; binary logo objects remain in content-addressed Object Storage. Consequences: a new university/publisher or logo change is a content publication, not an app release; after download, files work offline; before the first brand-bearing catalogue refresh, monograms are expected. Status: implemented and host-verified; physical Android rendering remains an owner QA item.

## ADR-076 — Store university Open deep-links to the Varsity tab (2026-12-05)

Context: the removed `/institution/[id]` screen duplicated the university-scoped Varsity experience and could show a redundant destination after Store installation. Decision: opening an installed university collection navigates directly to `/(tabs)/varsity` with its stored institution id. The Varsity screen resolves that id to the parent identity group, preserving internal `-U` / `-V` variants, then consumes the parameter. The redundant intermediate route stays removed. Status: implemented; regression tests cover the destination and variant grouping, while physical UI navigation remains owner QA.

## ADR-080 — Crop action reads Save; brand name is part of the splash artwork (2026-12-13)

**Status:** Accepted; device verification pending.

**Crop confirmation.** The tap on the cropper's action already saves, so the label is the defect. Override the library string `crop_image_menu_crop` with an app resource through a small config plugin, and confirm success in the Profile header. Rejected: a second in-app Save/preview step (two confirmations for one action), a custom cropper (new gesture surface to maintain), patching node_modules.

**Launch branding.** Draw the name under the mark inside the splash image, within the 96 dp radius Android 12+ keeps visible. Works with the current Expo splash plugin on every Android version, adds no startup time. Rejected: Android `windowSplashScreenBrandingImage` (bottom of screen, API 31+, discouraged by the platform), showing SetupScreen on every launch or delaying the splash (slower returning launches).

**Trade-offs:** the crop label follows device language; the splash name must be regenerated on rename and is smaller than a full-screen lockup would be; both couplings are covered by tests.

---

## ADR-079 — Scoped Store asset checks with integrity-triggered full resolver rebuilds (2026-12-06)

**Status:** Accepted; implementation and host regression tests complete.

**Decision:**
- After an install/remove, inspect only the operated offer and offers sharing at least one of its content-addressed figures. Shared files are checked once per inspection.
- Rebuild the resolver index incrementally by reusing previously verified figure files. Add/remove keys according to the current installed-offer asset map.
- A catalogue metadata sync does not inspect files or rebuild the figure index.
- Keep status transitions (changed) separate from integrity findings (missing). Any missing file, completeness transition or failed inspection forces a full fresh index rebuild. This covers an offer that was already incomplete when another figure disappeared.
- Startup still performs a full resolver rebuild; delayed startup housekeeping performs whole-catalogue completeness inspection and bounded SHA-256 integrity audit.

**Trade-offs and boundaries:**
- Scoped operations do not stat unrelated offers on every operation. Unrelated missing files are discovered by startup-wide inspection/integrity housekeeping rather than every install/remove.
- Integrity-triggered full rebuilds remain the expensive path. Benchmark evidence is host-only; no device timing is claimed.
- Tests cover shared figures, removal, incremental additions, missing files on already-incomplete offers, full rebuild triggers and resolver index equality.

**Verification:** Store after-change regression suite is included in the full suite; full app suite 787 / 786 pass / 0 fail / 1 skip. See docs/audits/RUNTIME_PERFORMANCE_AUDIT_2026-12-06.md.

---

## ADR-078 — In-memory content-epoch pool index and deferred catalogue warm-up (2026-12-06)

**Status:** Accepted; implementation and SQL-equivalence tests complete.

**Decision:**
- Keep catalogue aggregates and the eligibility/provisional pool classification in a per-connection, in-memory cache keyed by a content epoch.
- Increment the epoch around writes to catalogue-defining tables and at content transaction boundaries. Do not invalidate for user-owned writes such as bookmarks, profile fields, session answers or history.
- Share in-flight aggregate/index loads, drop rejected loads, and bound memo storage. Preserve SQL fallback paths for book/retry scopes, test doubles and narrow paper scopes.
- Build one pool snapshot with the existing ELIGIBLE_SQL and REVIEW_CANDIDATE_SQL definitions; retain SQL as the correctness oracle and fallback.
- Do not persist derived eligibility classifications in SQLite. Rebuilding in memory after launch/content changes avoids durable derived-state drift across importer, Store, retirement and migration paths.
- Move Home's expensive eligibility pass out of first paint and schedule an idle-aware warm-up after startup/Store changes.

**Trade-offs:** cold index construction remains a one-time cost after launch/content writes. Host sequential benchmark: original 1,660.6 ms cold journey; current 293.3 ms cold, 52.1 ms warmed, 14.6 ms revisit. These are not Android timings.

**Verification:** SQL/index equivalence and invalidation regressions are included in the full suite (787 total / 786 pass / 1 skip). See docs/audits/RUNTIME_PERFORMANCE_AUDIT_2026-12-06.md.

---

## ADR-077 — Four-tab root navigation and compiler-safe shared values (2026-12-06)

Context: Library was a pushed screen while the bar held Home, Store and Profile, and ad-hoc press/animation code was repeated per screen. Decision: the root bar is Home · Library · Store · Profile, rendered by a custom `AppTabBar` driven by `ROOT_TABS`; Varsity and Medical stay routable tab-group screens with `href: null`, and the Library route moved to `app/(tabs)/library.tsx` with the `/library` URL and sub-routes unchanged. Shared presentation lives in `Tappable`, `IconTile`, `ListRow` and `TabHeader` components. Reanimated shared values are read/written with `.get()`/`.set()` because the React Compiler rule `react-hooks/immutability` rejects `.value =`; motion is skipped under reduced motion. Consequences: new tab screens reuse the shared header/search/filter components; gates must run on Node 22.23.1.
