# JU Collection Replacement & Legacy Database Cutover

**Status:** Implemented; verification is being finalized on branch `feat/ju-final-import-readiness-2026-11-29`. This document describes the current implementation, not the superseded pre-implementation audit proposal.

## 1. Scope and source of truth

The bundled Varsity source now contains **86 JU packs / 7,253 questions**. Answer states are unchanged from the accepted data package:

| Answer state | Questions |
|---|---:|
| Verified | 7,150 |
| Unverified | 96 |
| Unknown | 7 |
| **Total** | **7,253** |

The 103 unresolved questions are deliberately retained as unresolved; this migration does not attempt to verify or promote them.

The previously installed collection comprised 50 JU packs / 1,526 questions and 84 JU-U packs / 5,011 questions. The incoming JU collection is the replacement source, not an additional JU-U bank. The old JU-U bank must no longer be available in the active Varsity catalogue after cutover.

The 5,011-row JU-U mapping is stored at:

`data/legacy-remap/ju-unverified-to-ju.json`

The mapping is one-to-one: 5,011 unique old IDs, 5,011 unique new IDs, and all targets exist in the new JU collection.

## 2. Schema and seed compatibility

Schema migration **v14** (`ju_collection_replacement_prepare`) is additive. It:

- Adds `extraction_note`, `explanation_source`, and `explanation_verification` to `questions`.
- Creates `legacy_question_remap` to record applied old-to-new question identity mappings.
- Creates `legacy_remap_conflicts` to retain recoverable user-data rows that cannot be moved without a collision.
- Creates `legacy_cutover_runs` to make a successful cutover auditable and idempotent.

Migration v14 deliberately does **not** retire or delete JU/JU-U data. Existing collections stay active until the new content is present and the cutover can complete.

The bundled seed format is **2**. The seed carries the remap rows through `seed_legacy_remap` and includes remap metadata/signatures in the manifest. Both seed inspection and runtime seed sync require an exact supported format; a stale format is rejected. The content builder can regenerate the stale seed.

Current generated bundle verification (Node 22.23.1):

- 183 seed content entries (including the separately bundled Library collection entry).
- 17,123 total seed questions.
- 41.88 MiB seed database.
- `pnpm content:check` confirms the generated manifest and seed are current.

The question-pack-only source contains 182 packs / 15,295 questions; this is a different count from the full seed because the latter also contains the Library content set.

## 3. Ownership adoption policy

A question or source document may change batch owner during JU replacement only when its old owner is explicitly approved by `JU_CUTOVER`:

- The exact 37 old JU batch IDs in `JU_LEGACY_BATCH_IDS`.
- The JU-U legacy batch prefix `batch-ju-unverified-%`.

A retired timestamp by itself is **not** permission to adopt a record. Retired RU, HSTU, CU, DU, or any unrelated owner is rejected. The same policy is used by the generic importer and seed sync so their rules cannot drift apart.

When a pack hands a question or source document to its new owner, the approved old batch is retired in the same transaction as the hand-over. An unrelated owner conflict rejects that pack without partial writes.

## 4. Startup ordering and cutover gate

The replacement is performed through the bundled seed synchronization path:

1. App startup runs schema migrations, including v14.
2. Seed sync checks the current manifest, seed signatures, and pending legacy cutover state.
3. Incoming packs are imported transactionally. Matching records can be adopted only from approved JU legacy owners.
4. A failed pack remains a failed outcome and blocks the final cutover. The previous collection is not prematurely cleaned up.
5. Only after all required incoming packs have succeeded does `runLegacyCutover` execute.
6. The cutover and its user-reference changes run in one database transaction. Any failed precondition or invariant rolls the transaction back.
7. A completed run is recorded in `legacy_cutover_runs`. Subsequent launches do not repeat the operation; if a previous attempt failed, pending state causes a retry on a later launch.

The 37 old JU-only batches whose batch IDs are not reused are included in the approved legacy scope. The 84 JU-U batches are included through the prefix scope.

## 5. Student-data preservation

The old JU-U question identities are remapped to the new JU question identities before obsolete content is removed.

The cutover handles:

- Bookmarks.
- `session_questions`.
- `session_answers`.
- Question issue reports.
- Library membership in `content_unit_questions`.
- Institution and paper references embedded in practice-session filter JSON.

Question/answer payloads and session-result aggregates are not treated as interchangeable. `result_json` is an aggregate result snapshot and does not contain direct question-ID references that need remapping.

When a bookmark, issue report, or Library membership cannot be moved without colliding with a target row, the complete recoverable row is archived in `legacy_remap_conflicts`; it is not silently discarded. Session filters that are rewritten are also retained in the conflict/audit trail before their active filter is updated.

The migration verifies that there are no remaining active references to obsolete JU-U question IDs before deleting the old content.

## 6. Legacy JU-U cleanup

After all student references have been moved or safely archived, the final cutover removes the old JU-U active collection, including its question, option, source, appearance, paper/rule, batch, and institution records where no remaining valid reference requires them.

Setting `retired_at` is not considered sufficient proof of cleanup. Acceptance requires zero JU-U legacy batches, questions, institution/paper rows, options, and appearances remaining in the active database.

Old JU question IDs that are reused by the incoming collection remain valid; the incoming 86 packs become the active JU source.

## 7. Rollback and recovery

- Each pack import is transactional.
- Final ID remapping and JU-U deletion are one all-or-nothing transaction.
- If import or cutover fails, no partial final cutover is committed.
- Startup pending-state detection allows another launch to retry.
- A successfully completed cutover is recorded and subsequent launches are idempotent.

This migration does not create an extra backup automatically. For recovery from a defect discovered **after** a successful cutover, the canonical recovery is restoring the user's pre-upgrade SQLite database using the application's supported backup/restore process. Do not attempt an ad-hoc partial SQL reversal against a live user database.

## 8. Verification commands

Use the repository's required Node 22 runtime:

```sh
export PATH="$HOME/.nvm/versions/node/v22.23.1/bin:$PATH"

pnpm typecheck
pnpm packs:validate
pnpm content:check
pnpm lint
pnpm test
git diff --check

node --test tests/ju-collection-cutover.test.ts
node scripts/ju-cutover-rehearsal.mjs
```

The dedicated SQLite integration suite covers fresh installation, genuine v13-to-v14 migration, student reference remapping, conflicts, allowlist enforcement, rollback/retry, import-failure gating, idempotency, and seed format validation.

The real-data rehearsal creates a disposable SQLite database from the old JU/JU-U packs committed at Git HEAD, applies only migrations v1-v13, inserts the legacy records and synthetic student history, then runs the real v14 migration and current bundled seed/cutover. It never opens or changes a production database.

## 9. Acceptance invariants

A release candidate must demonstrate all of the following:

- 86 incoming JU packs / 7,253 questions and unchanged 7,150 / 96 / 7 answer-state distribution.
- All 5,011 JU-U mapping rows are one-to-one and resolve to existing JU targets.
- All incoming packs succeed before cleanup.
- No JU-U collection remains active after cutover.
- Existing bookmarks, session questions/answers, issue reports, and Library membership are preserved or explicitly archived on a collision.
- No user reference points to a missing question.
- `PRAGMA foreign_key_check` returns zero rows and `PRAGMA quick_check` returns `ok`.
- A failed cutover leaves no partial remap/cleanup and can be retried.
- A second successful launch is an idempotent no-op.
- RU/HSTU/CU/DU and all unrelated retired owners remain isolated from JU adoption.

Do not build or distribute an APK as part of this migration verification task. Device smoke testing and the app release decision remain separate release steps.
