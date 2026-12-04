# BD Admission agent instructions

## Product goal
Build a polished, fully usable offline-first Bangladesh admission preparation app using Expo/React Native and local SQLite. The initial content areas are Varsity Questions, specific universities, Medical and Engineering Coming Soon. Flash Question has a 30-second default timer with custom duration and unlimited cycles. General all-catalogue Standard Exam defaults to 100 eligible questions and 60 minutes; exact-paper sessions use only that paper's source-backed pattern. Scoring rules must be data-driven and carry verification status.

## Workspace boundaries
- Work in /home/kali/gpt-workspace/bd-admission-app for application code. Production content is owned by the sibling repository /home/kali/gpt-workspace/bd-admission-content and is reached only through `CONTENT_ROOT` / the signed Store; never copy it back into this repository.
- All selected reusable code is already copied/adapted into this repository. Implementation, install and build must work entirely here; do not require opening the original source checkout. Do not add source-path imports, symlinks, workspace links or runtime/build dependencies on it. The source is historical provenance only in docs/REUSE_INVENTORY.md.
- This is a standalone repository. Do not add @scholarhub/shared, Clerk, ScholarHub API calls, cloud database requirements or ScholarHub EAS/app identity.
- Reuse the adapted components already present in src/components/ui and the local design system. Check each component's imports and behavior before adding similar dependencies.

## Workflow
1. Inspect Git status and current documentation before substantial changes.
2. Read PROJECT_CONTEXT.md, CURRENT_STATE.md, ARCHITECTURE.md, DECISIONS.md, TASK_STATE.md and HANDOFF.md.
3. Implement in focused, coherent checkpoints and update documentation while working.
4. Run focused lint/typecheck/build and tests applicable to the changed code. Do not run Chromium or large browser E2E suites; prefer small targeted verification.
5. Never claim unrun checks passed. Record environment limitations and unresolved issues.
6. Review the full Git diff before committing verified changes. Commit when verification gates pass; do not push or deploy.

## Architecture
- Expo Router route files belong under app/. Reusable non-route code belongs under src/.
- SQLite is intended to be the offline source of truth. Avoid network dependencies on core journeys.
- Keep SQL in repositories/database modules, not route components. Use parameterized SQL and ordered migrations.
- Keep timer, exam state transitions, scoring and question-pack validation testable independently of React UI.
- Keep official source provenance and answer/scoring verification status.
- Do not merge visually similar question records automatically.
- Do not mix synthetic demo fixtures into genuine question packs.
- Preserve attempts, bookmarks and profile data when importing content updates.

## Question correctness
- Preserve original question text and option ordering when importing.
- Retain institution, year, paper/unit, question number and source page whenever known.
- Unknown correct answers remain unknown; do not guess.
- Never present illustrative negative marking as an official rule.
- General all-catalogue Standard Exam cannot start unless 100 eligible questions are available. Exact-paper Standard Exam requires that paper's own verified count and duration. An explicit Custom Practice path may be offered when no exact paper pattern is usable, but it must be marked unscored and not official.

## Dependencies and device environment
- Use the Node version in .nvmrc and SDK-compatible dependencies.
- Preserve the verified Android/Termux-oriented pnpm settings nodeLinker=hoisted and packageImportMethod=copy unless testing provides a reason to change them.
- Avoid broad dependency upgrades and unnecessary libraries.

## Partial official-rule data and source verification
- `totalMarks` is the sourced total for an MCQ component; it does not imply the correct-answer value or unanswered-answer value.
- Calculate numeric scores only when `correctMarks`, `incorrectPenalty`, and `unansweredMarks` are all present and valid. Never coerce missing values to zero or one.
- A partially verified rule may display only sourced facts and must suppress numerical score calculation.
- Keep official source references in the question pack and `docs/EXAM_RULE_RESEARCH.md`. Do not attach a rule to aggregate/unverified data that does not match the exact paper.

## Math and audit safety
- Math/scientific notation formatting is display-only. Never rewrite source pack or SQLite text; leave unsupported/ambiguous notation intact.
- The question-quality audit is read-only. Duplicate options and text flags require matching original source-page review; do not auto-correct or promote question content/answer-key status.

## Verification and release handoff
- Run tests in focused groups where possible. The complete suite is already tested for this implementation; do not repeat it needlessly after documentation-only edits.
- Use Node 22.23.1. Run typecheck, lint, pack validation and `git diff --check` for meaningful code/data changes.
- Record Android/device QA honestly. A JS test or bundle check is not physical-device verification. Commit only after the final diff review; never push or deploy unless explicitly asked.

## Publication answer-verification mapping

- Never assign a publication-wide `answerVerificationStatus` by default merely because the source interchange format lacks that field. Inspect the source README, review ledger, confidence metadata and per-question flags first.
- Keep **answer verification**, **content/text verification**, **confidence**, **practice gate**, and **distribution rights** distinct. A rights attestation does not verify content; a high-confidence value is not automatically a verified status; `practiceGate: open` is not verification.
- When a source documents a review method but omits per-question status values, implement and document a deterministic per-question mapping. Preserve raw evidence and report counts by status/reason. Never use a blanket publication-wide assignment.
- For ASPECT Master QB, Muse is the source of truth. The current mapping treats valid high/medium-confidence A–E keys as verified by default and keeps evidence-backed exceptions (low confidence, missing/no-correct key, conflicting/ambiguous/unreadable badge or other answer-critical signals) unverified. Explanation-only/content-only issues remain on their own axes. Figure metadata never downgrades answer verification. Current v3 counts and the reviewed 16-record `possible_book_error` disposition are in `docs/audits/ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md`.
- Library package downloads use `src/services/downloadResume.ts`, app-private document storage and the singleton AppState checkpoint. In SDK 57.0.7, `DownloadTask.savable()` must only be called after a confirmed pause. Do not reintroduce the legacy errored-task save path. Android partial-file recovery and iOS opaque native pause data are different; no OS process-kill checkpoint guarantee or device QA should be claimed without evidence.


## ASPECT visual integration notes (historical, 2026-11-30; superseded by the Store overlay delivery below)
- Read `docs/audits/ASPECT_MASTER_QB_VISUAL_INTEGRATION_2026-11-30.md` before changing the ASPECT visual pipeline.
- Runtime visuals come from the Store-installed overlay rows and figure objects (source: `<CONTENT_ROOT>/data/asset-overlays/aspect-master-qb-2026.json` and `<CONTENT_ROOT>/data/question-packs/assets/aspect-master-qb-2026/`); there is no static Metro registry. Do not merge visual presence with answer/content verification or practice eligibility.
- Six suspicious placements remain held; do not attach them to option rows. Other dossier mappings are provisional, not scientific/pedagogical approvals.
- Host checks and Metro export passed, but physical-device Browse/offline QA remains pending. Review current git status and ask for owner/device acceptance before committing; never push without explicit instruction.

## Telegram report delivery
- Relay code is in `backend/telegram-reports/` (own package/lockfile, excluded from the root tsconfig and ESLint). Never put the bot token in the app; the app only knows `EXPO_PUBLIC_TELEGRAM_REPORT_URL`.
- Telegram delivery state lives in `telegram_report_deliveries`; never reuse `exportedAt` for it. Keep `src/services/telegramReports/*` and `telegramLabels.ts` free of React Native imports. Guide: `docs/backend/TELEGRAM_REPORT_DELIVERY.md`.


## Online/Offline Store
- Keep SQLite as the offline source of truth. App startup, Home, Browse, practice, exam, Library reading and learner data must not require a Store endpoint.
- The Store is optional. Build-time client config is EXPO_PUBLIC_STORE_BASE_URL plus EXPO_PUBLIC_STORE_PUBLIC_KEYS; production requires HTTPS and trusted Ed25519 public keys. Never put private signing keys or service credentials in the app or Git.
- Reuse the shared Store runtime (storeJobs), pure offer model, repositories and existing QuestionPack/LibraryPack installers. Do not duplicate install-state logic in route components or introduce a second job controller.
- Preserve installed content and learner references during install/update/remove/adoption. Existing-user adoption is metadata-only. Shared figure objects remain while any installed offer owns them.
- Store-open catalogue refresh is user-screen driven; never add mandatory startup network fetches. Keep cached catalogue and installed content visible offline.
- Object staging/consumption is SHA-256 verified. Installed-figure background auditing is bounded/rotating per ADR-069; do not hash files on every render or bypass the audit resource budget/ownership semantics.
- Update docs/store/RUNTIME.md, BACKEND.md, PUBLISHING.md and Store phase/task/handoff docs when changing the format, runtime, hosting contract or navigation. Run relevant Store tests and the full suite only at planned integration checkpoints. Physical-device behaviour and live hosting must be reported separately from host checks.


## Content repository, Store delivery and secrets (current, 2026-12-04)
- `bd-admission-content` is the canonical content source; this repository has no production packs/books/figures/overlays. Allowed here: code, publisher/validators, synthetic fixtures (`tests/fixtures`, temporary per-test fixtures). Tooling resolves content as `--content-root`, `CONTENT_ROOT`, then the sibling checkout (`docs/store/CONTENT_ROOT.md`).
- Delivery is the signed Store → SQLite + app-private figures; installed content works offline after restart. Add packs/books in the content repo (`bdc`, see its `docs/PUBLISHING.md`); do not change app code for routine content.
- The publisher core (`scripts/store/*`) stays here and is reused by `bdc` via `APP_ROOT`. Publication is Neon-development only; never republish or push without explicit owner instruction.
- Secrets: the app needs only public `EXPO_PUBLIC_STORE_BASE_URL` / `EXPO_PUBLIC_STORE_PUBLIC_KEYS`. Do not create `.env.local` links to the content repo's secrets, and never print or commit keys, `DATABASE_URL` or `AWS_*`.
- Older documents mentioning app-local `data/` as canonical or the static ASPECT registry are historical (ADR-070, ADR-072).
