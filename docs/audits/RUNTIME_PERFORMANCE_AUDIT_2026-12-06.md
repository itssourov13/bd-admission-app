# Runtime Performance Audit — 2026-12-06

## Status and scope

- Branch: `feat/runtime-benchmark-issue-fixes`
- Baseline commit: `f182bb142f1a2e6db3280f878f8b410bf357b535`
- Toolchain: Node 22.23.1, pnpm 11.10.0
- This change adds runtime caching and Store figure-index optimizations. It does not add a SQLite migration, persist pool classifications, or modify production question/answer content.
- Measurements in this report are host-only. No Android device or emulator timing is claimed.

## Implementation

### Catalogue query cache and pool index

- The SQL adapter tracks writes to catalogue-defining tables with a per-connection content epoch. A write invalidates memoized aggregates before the write and again when it settles; content transactions invalidate at the transaction boundary. Failed writes may evict caches, which is safe.
- User-owned writes (bookmarks, profiles, sessions, answers) do not invalidate the catalogue cache.
- Query memoization shares in-flight loads, drops failed loads, and bounds the cache (trim above 400 entries to 300).
- The in-memory pool index classifies active questions using the same ELIGIBLE_SQL and REVIEW_CANDIDATE_SQL predicates as the SQL fallback. It also stores active paper/institution appearances for scope aggregation.
- Book, unit and retry scopes remain on their SQL paths. Narrow paper scopes do not initiate an index build by themselves. Tests compare indexed results with the SQL oracle.
- The eligibility classification is deliberately not persisted in SQLite. Rebuilding it in memory after launch/content changes avoids durable derived-state staleness across all content write paths.

### Home and warm-up

- Home first paint uses lightweight catalogue size, active exam and profile data. The eligible count is queried separately after interactions; the same-height catalogue count placeholder avoids layout movement.
- Startup and Store changes schedule a debounced warm-up. It builds the shared pool index first, waits for UI interactions to finish between steps, and stops while a Store transfer is active.
- useQuery avoids replacing state when refreshed JSON-like data is structurally unchanged.

### Store asset-index refresh

- The previous after-change path checked every installed offer and then re-statted the full asset index, even for catalogue-only metadata syncs.
- The new path scopes a check to the operated offer and offers sharing its figures; shared figure existence is checked once. The resolver index reuses previously verified figure files and adds/removes keys based on the current installed-offer map.
- Catalogue-only syncs do not run file checks or rebuild the asset index.
- A correctness regression was reproduced: an already-incomplete offer could lose another figure without an assetsState transition, leaving a stale URI in the resolver. inspectAssets now reports missing SHA-256 values separately from status transitions; a missing file triggers a fresh full index rebuild even when the offer was already incomplete.
- Startup performs a full index rebuild. The delayed startup housekeeping also runs the bounded integrity audit and a complete missing-file inspection.

## Sequential navigation benchmark

The sequential benchmark uses one SQLite connection for Home → Varsity → University → Paper → Flash. It uses the realistic host database at /tmp/bd-bench/realistic.db. The final run used five repetitions.

| Journey step | Original baseline | Current cold | Current warmed | Current revisit |
|---|---:|---:|---:|---:|
| Home first paint | 120.2 ms | 19.8 ms | 21.8 ms | 0.8 ms |
| Home eligible count (now deferred) | Included in Home first paint | 234.5 ms | 0.2 ms | 0.1 ms |
| Varsity list | 957.2 ms | 7.8 ms | 1.0 ms | 0.7 ms |
| University papers + patterns | 77.4 ms | 10.9 ms | 11.6 ms | 2.1 ms |
| Paper open | 7.5 ms | 7.9 ms | 8.7 ms | 6.3 ms |
| Flash setup (paper scope) | 3.5 ms | 2.3 ms | 2.3 ms | 1.8 ms |
| Flash setup (university scope) | 488.9 ms | 4.8 ms | 5.2 ms | 2.5 ms |
| **Whole journey** | **1,660.6 ms** | **293.3 ms** | **52.1 ms** | **14.6 ms** |

Additional current measurements: background warm-up 243.6 ms; Varsity + University revisit after a bookmark write 3.2 ms; after a content write 255.0 ms. The baseline Home call included the eligibility pass; current Home first paint is split from the deferred eligible-count pass.

## Store after-change benchmark

The v3 benchmark extracts the actual original installer and housekeeping sources from the baseline Git commit, builds twin in-memory SQLite worlds, checks starting/final index equivalence, and counts file primitives separately. It covers a four-offer dense ring with 10% sharing and a sparse 20-offer topology. Five repetitions were used. Totals below are size + exists + URI operations.

| 15,000 base assets | Scenario | Legacy operations | Current operations |
|---|---|---:|---:|
| Dense ring | Install | 50,160 | 8,475 |
| Dense ring | Catalogue sync | 50,160 | 0 |
| Dense ring | Remove | 49,500 | 0 |
| Dense ring | Integrity-triggered rebuild | 41,252 | 37,125 |
| Sparse (20 offers) | Install | 45,660 | 1,350 |
| Sparse (20 offers) | Catalogue sync | 45,660 | 0 |
| Sparse (20 offers) | Remove | 45,000 | 0 |
| Sparse (20 offers) | Integrity-triggered rebuild | 44,251 | 30,001 |

Operation counts demonstrate the intended reduction for installs, removals and metadata-only catalogue syncs. Integrity-triggered full rebuilds intentionally retain a larger share of the original work to refresh all entries after a file-integrity finding.

The regular-yield mode uses the production setTimeout(0) yield and showed worse host wall time in some dense scenarios (for example, 15,000-asset dense install: 260.1 → 516.5 ms; integrity path: 216.9 → 736.1 ms). A benchmark-only immediate-yield comparison reduced those host times (253.1 → 214.3 ms and 214.6 → 206.0 ms respectively). This is a Node host timer-clamping result, not proof that immediate yielding is safe or faster on Android; the production yield strategy was not changed without device evidence.

## Screen review findings

Read-only review covered Library, Store, Profile, History, Bookmarks, Reader and Exam.

- Library landing loads publishers and books as two aggregate repository calls. The Book Reader groups independent metadata reads with Promise.all.
- History loads one history list and batches scope labels. Bookmarks loads the selected question IDs and then hydrates them through the shared question loader.
- Profile uses separate profile/activity and issue-report queries. Store refreshes its state on focus; no new high-confidence N+1 issue was found in this pass.
- **Deferred finding (not a release blocker):** Exam Setup resolves rules for a multi-paper scope with Promise.all over getPaperRule, issuing one query per paper. This is bounded by the selected pattern but is still an N+1-shaped lookup. It was not changed in this task to avoid expanding the code scope; a batch rule repository method can be considered separately.

## Verification

Toolchain: Node 22.23.1 / pnpm 11.10.0.

Focused verification:
- Pool/runtime/Store-after-change tests: 36/36 pass.
- Store runtime/installer/adoption/overlay tests: 82/82 pass.
- Importer tests: 8/8 pass.

Full suite and local CI-equivalent workflow:
- Full pnpm test: **787 total / 786 passed / 0 failed / 1 skipped / 0 cancelled**, exit 0. The single skip is the RU-V ASPECT staging dry-run because the external staging pack is not present.
- Content build: 183 packs validated, 0 bundled, exit 0.
- Content check: up to date, 183 packs validated, exit 0.
- Generated bundled manifest check: exit 0 (no generated manifest drift).
- Question asset check: 737 assets scanned; 730 references / 729 unique; 6 held; overlay and university-figure integrity checks pass.
- TypeScript: exit 0.
- ESLint: exit 0.
- Expo public config: exit 0.
- Android no-bytecode JavaScript export: exit 0; Android bundle 4.4 MiB. This is not an APK/AAB build.
- git diff --check: exit 0.

The repository's GitHub Actions workflow was not dispatched against this working tree: the code and documentation are local, uncommitted changes and the current remote branch still points to the baseline commit. No push was performed. The local run above executed the workflow's verification gates against the current checkout; it should not be described as a hosted GitHub Actions run.

## Limitations and follow-up

1. No Android device/emulator benchmark was available. Host timings are comparative only.
2. The Exam Setup multi-paper rule lookup remains a deferred N+1 candidate.
3. Scoped Store operations do not stat every unrelated offer on every operation. Unrelated missing files are discovered by startup-wide completeness inspection / integrity housekeeping, not by every scoped install/remove.
4. Full integrity-triggered rebuilds remain materially more expensive than no-change operations; device profiling is needed before altering yield frequency/strategy.
5. Hosted GitHub Actions was not triggered because that would validate the remote baseline rather than this unpushed local tree.

No large refactor was added during finalization. No production content or answer data was changed. No push or merge was performed.
