# Full Project Deep Audit — Remediation Record

- **Date:** 2026-12-04 · **Branch:** feat/external-content-root-2026-12-04
- **Source report (read-only, unchanged):** [FULL_PROJECT_DEEP_AUDIT_2026-12-04.md](FULL_PROJECT_DEEP_AUDIT_2026-12-04.md) — SHA-256 `114d424f6059c171a8e6b7d1ca0d47409ce33637b5a7f39a26bc1e29c9ebdc4d`.
- Scope: only confirmed, justified fixes. No redesign, no new features, no version change, no EAS build, no remote EAS change, no push or deploy.

## Status by finding

| ID | Outcome | What changed | Evidence |
|---|---|---|---|
| AUD-01 | **Fixed in repo; owner action required** | `.github/workflows/ci.yml` checks out `bd-admission-content` at a pinned commit next to the app, sets `CONTENT_ROOT`, fails fast without the token or on a revision mismatch, and runs all steps in the app checkout. | `tests/ci-workflow.test.ts`. The workflow itself has **not been run on GitHub**. |
| AUD-02 | **Verified; repo fixed, remote still empty (owner action)** | `eas.json` preview profile now sets `"environment": "preview"`. `eas env:list preview` (read-only, logged-in CLI) reported **"No variables found for this environment."** | `tests/ci-workflow.test.ts`. Nothing was created remotely. |
| AUD-03 | **Fixed for new-book staging on all three Store delivery paths; update-in-place deferred** | Store `book`, `libraryPack` and (new) `archive` offers import a NEW book hidden (`catalogue_only`) and promote it in the transaction that finalises the offer (`activateStagedBook`). The importer refuses a book id, package id or question count that disagrees with the signed manifest before writing; the in-transaction guard and the finalise checks now require **exact** distinct-question equality (was "fewer than"). Staging preserves an existing `bundled`/`installed` state instead of overwriting it (a bundled book was previously converted to `installed`). | `store-package-delivery`, `library`, `package-manager`, `store-installer` tests. |
| AUD-04 | **Fixed (Exam); Flash intentionally unchanged** | Per-tick state moved into `ExamClock` / `ExamTimeWarning`; the exam screen no longer re-renders from the timer. Guards read the absolute deadline. The `onExpire` ref is refreshed in an effect (not during render, which React Hooks lint rejected) declared before the expiry effect; a `fired` ref keeps one expiration per mount. Unused `feedback` removed from the exam screen. | Source-contract test; **render cost not profiled**. |
| AUD-05 | **Fixed** | `PgStore.admit` counts and inserts in one transaction behind `pg_advisory_xact_lock`. | Concurrency test fails on the old code (23/24) and passes on the new (24/24). |
| AUD-06 | **Fixed** | Book purge and the offer's `removed` state commit in one transaction (`purgeBookContentInTransaction`). | Fault-injection test. |
| AUD-07 | **Fixed in code; device unverified** | Tab bar height = 57 + max(bottom inset, 7); 64 with no inset (unchanged). | `tabBarMetrics` unit test. |
| AUD-08 | **Fixed** | Deadline finalisation uses a bounded retry (3 attempts, 0 / 1.5 s / 3 s) instead of a permanent latch; manual Submit and startup recovery remain. | `examTimeoutPolicy` unit test. |
| AUD-09 | **Deferred** (product limitation) | — | — |
| AUD-10 | **Fixed** | A failed Reader bookmark write shows the existing localized `error.saveFailed` notice; state is not toggled optimistically. | Source-contract test. |
| AUD-11 / AUD-12 | **Deferred, untouched** | — | — |
| AUD-13 | **Fixed in code; device unverified** | Flag/Clear use `fullWidth={false}` with `gap-2`. | Source-contract test. |
| AUD-14 | **Not changed** | No ErrorBoundary added without a demonstrated recovery need. | — |
| RUNTIME-002 | **Deferred by owner, untouched** | — | — |

## Limits and residual risks

- **Archive path (closed in this pass):** `packageManager.installArchive` accepts `stage` and `expect`; the Store runtime passes the signed manifest's `bookId`, `packageId` and `questionCount`, and finalisation promotes the book in the same commit as the offer. Manual ZIP import is unchanged (visible immediately). A manifest without `archive.questionCount` (pre-Format-2 publishing) is checked for identity only.
- **Book updates (deferred, with reason):** an update to an already-available book is visible as soon as the importer transaction commits, before the offer finalises. Hiding it needs either a shadow copy of the book's content/memberships (new schema and migration) or one transaction held across the download, which would block learner-data writes for minutes. Both are architectural changes, so neither was made. Recovery implications: the importer transaction is atomic and count-guarded; if finalisation then fails the new version stays installed and usable, the offer remains resumable, retry is idempotent, and learner data, bookmarks and history are untouched. The only effect is that the update is visible slightly earlier than the Store records it.
- **Non-staged installs** (manual import, bundled seeding) keep their explicit `installState`; only the `stage` path preserves the existing state.
- **UI tests are not device QA.** React Native screens cannot render under node; screen contracts are source assertions. Safe-area, Flag/Clear layout, timer smoothness and TalkBack remain owner device QA.
- **Relay:** not deployed; `pg_advisory_xact_lock` is verified on PGlite only. `installId` is still a client-generated hint, so provider/edge throttling is still recommended before launch.

## Owner actions (external blockers)

1. The read-only repository secret CONTENT_REPO_TOKEN is configured and verified by PR #15 CI run 47532989011: token check, private content checkout, and pinned-revision verification all passed. The old content pin 317934aa00499c6385176c843370c050d44be9e2 predates the branding registry and caused three ENOENT test failures. CI now pins the exact content commit that introduced the registry, 163fa0d9dda3b3d88d2e1f8439bd49dfe1fe57e9. The local origin/main tracking ref is 09e241aede428d85c8ce1e5aa2e25418a34bb58a and confirms the registry commit is an ancestor; that pin contains data/branding/registry.json and all six referenced logo files. GitHub Actions still needs to confirm this exact SHA is fetchable on the private remote after the updated app workflow is pushed; do not rotate the token.
2. In the Expo dashboard or with `eas env:create`, add `EXPO_PUBLIC_STORE_BASE_URL` and `EXPO_PUBLIC_STORE_PUBLIC_KEYS` (public values only) to the **preview** environment, then re-run `eas env:list preview`. No private key, `DATABASE_URL` or `AWS_*` value belongs there.
3. Run a real Android device QA pass (tab bar in gesture and 3-button modes, Flag/Clear layout, countdown across backgrounding and a forced finalisation failure, Reader bookmark failure message).
4. Deploy and test the relay with real sends before exposing it.

## Final verification (this implementation)

Verified on this implementation (Node 22.23.1 / pnpm 11.10.0, final candidate tree based on 76af914; committed locally after verification): full app `pnpm test` **739 total / 738 passed / 0 failed / 1 skipped / 0 cancelled, exit 0** (the one skip is the RU-V ASPECT staging dry-run: external staging pack absent); `pnpm typecheck` exit 0; `pnpm lint` exit 0 with no errors or warnings; `packs:validate` 182 packs / 15,295 questions / 0 errors / 709 warnings; `content:check` 183 source packs validated / 0 bundled; `question-assets:check` exit 0; Telegram relay `pnpm test` 63/63, relay typecheck exit 0, relay `bundle:check` exit 0; `npx expo config --type public` exit 0; `git diff --check` exit 0; `.github/workflows/ci.yml` parses as YAML and `tests/ci-workflow.test.ts` passes (actionlint is not installed). Audit report SHA-256 unchanged (`114d424f6059c171a8e6b7d1ca0d47409ce33637b5a7f39a26bc1e29c9ebdc4d`).

- Android JS export: standard bytecode-enabled `pnpm export:android` failed when the local Hermes bytecode compiler exited non-zero; the documented no-bytecode fallback succeeded to `/tmp/bdv/export-out` (2,108 modules, 82 assets, 4.5 MiB Android JS bundle, 14 MiB output). This is a JS bundle export, not an APK/AAB build.
- Final focused Store/Library/archive/UI/CI remediation regression group: **99/99 passed** after the final AUD-03 changes.
- Regression tests added in this pass: `library` (staged state; bundled state is preserved), `package-manager` (staged archive hidden until promoted, wrong identity/count refused with nothing written, update keeps an installed book available, manual import unchanged), `store-installer` (the archive installer receives the manifest's identity).
- Not run / not claimed: physical Android device QA (AUD-07, AUD-10, AUD-13), the GitHub Actions workflow, relay deployment, EAS build, push.

## Deferred items (unchanged unless stated)

AUD-09 (product decision), AUD-11, AUD-12, AUD-14 (no demonstrated need), RUNTIME-002 (owner-deferred), and **AUD-03 update-in-place visibility** (see Limits: needs a shadow-copy design or a long-held transaction).
