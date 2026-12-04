# Store (Online/Offline) — Implementation Plan

> Persistent, resumable plan. Source of truth for *what is planned and its status*. Always read together with `docs/TASK_STATE.md`
> (what is done/ongoing), `docs/HANDOFF.md` (how to continue), `docs/DECISIONS.md` (ADR-053+), and verify against `git status` / `git log`.
> Starting audit: `docs/audits/STORE_ONLINE_OFFLINE_ARCHITECTURE_AUDIT_2026-12-03.md` (treated as a starting point, verified below).

Status legend: `COMPLETED` · `IN PROGRESS` · `PENDING` · `BLOCKED`

## 0. Environment facts (verified 2026-12-03)

- Repo `/home/kali/gpt-workspace/bd-admission-app`, branch `feat/ju-final-import-readiness-2026-11-29`, baseline HEAD `788926b`.
- **Use Node 22.23.1** (`export PATH=$HOME/.nvm/versions/node/v22.23.1/bin:$PATH`). The default `node` on this machine is v24.19 which does not strip `.ts` types, so `node --test tests/*.test.ts` fails with `ERR_UNKNOWN_FILE_EXTENSION` there. This is an environment issue, not a code regression.
- Tests: `node --test tests/*.test.ts scripts/tests/*.test.mjs` (≈ a few minutes). Typecheck `pnpm typecheck`, lint `pnpm lint`. Do not run Chromium/large browser E2E (AGENTS.md).
- Network is available from the owner's terminal (npm registry reachable). No Neon/cloud credentials exist in the repo; nothing is deployed by this work.

## 1. Audit verification (what the repository confirmed)

| Audit finding | Verified against code | Notes |
|---|---|---|
| STORE-001 bundled seed auto-installs content | **Confirmed** (`scripts/build-content.mjs`, `src/content/bundledManifest.ts`, `startup.ts`, `seedSync.ts`) | Seed has 183 packs. Existing installs already hold the rows; they must be *adopted*, never wiped. |
| STORE-002 no university-pack catalogue/lifecycle | **Confirmed** | `book_packages/catalogue_entries` (v17) are book-only. |
| STORE-003 Format 2 cannot carry university semantics | **Confirmed** | Keep `QuestionPack` + `importQuestionPack` as the university installer. |
| STORE-004 no installable assets | **Confirmed** (`questionAssets.ts` static `require` registry, 737 files / 13 MiB, resolver cannot read device files) | Needs a dynamic, content-addressed asset layer + resolver fallback. |
| STORE-005 ZIP 200-entry cap | **Confirmed in docs/code; designed around** | Assets are separate content-addressed objects, not ZIP entries. |
| Schema latest = v18 | **Confirmed at the initial audit**; S1 added schema v19, now the current Store schema. This records the original audit-time baseline; schema v19 is the current Store schema. | S1 migration is additive v18→v19. |
| No auth / learner sync / Neon content backend | **Confirmed** | Out of scope for this phase; see ADR-054. |
| University active/hidden mechanism | **New finding**: `exam_papers.retired_at` / `question_batches.retired_at` (v11/v14) already hide papers from every browse/practice query while keeping rows for history. | Reused (with Store-owned bookkeeping) as the university "removed/hidden" mechanism instead of touching ~12 queries. |
| `db.withTransactionAsync` cannot nest | **New finding** (`src/db/adapter.ts`) | Atomic visibility of a multi-pack install is done with a hide-then-reveal protocol, not one outer transaction. |

## 2. Product model

- **Offer** = what a student sees in the Store. Two kinds:
  1. `university_collection` — one university's question collection (RU, CU, JU, DU, HSTU verified bank, HSTU unverified bank, future). Content = many `QuestionPack` JSON files + figures. Preserves institutions, papers, exam rules, source documents, appearances, provenance exactly (the existing importer).
  2. `publisher_book` — a publisher book/question bank (ASPECT Master QB, RU-V ASPECT). Content = existing Book Package Format 2 ZIP (existing, tested installer) + figures.
  Medical/Engineering offers can be listed as `coming_soon` (no content exists today).
- **Install unit** = the whole offer (v1). Manifest format reserves `groups` for finer selection later.
- **Install states** (per offer, local): `not_installed`, `installing`, `installed`, `update_available`, `assets_incomplete` ("figures not downloaded"), `failed` (resumable), `removed`, plus catalogue-only `coming_soon`/`unavailable`.
- Learner data (bookmarks, sessions, answers, reports, progress) is never deleted by any Store operation; question rows referenced by learner data are retained (hidden) even after removal.

## 3. Architecture

```
publisher machine                         CDN / any static HTTPS host                       phone
data/question-packs ─┐                    <base>/v1/catalogue.json (+ .sig)               Store tab ──► catalogue sync
data/library-packs   ├─ store:build ─►    <base>/v1/manifests/<offer>@<ver>.json  ─►        │          (cached in SQLite; works offline)
data/question-packs/ │  (sign, hash)      <base>/v1/objects/<aa>/<sha256>[.ext]            installer ──► verify hash/sig ► stage ► import
   assets/**  ───────┘                                                                        └──► app-private store/objects + SQLite
                  store:verify / store:serve (local reference server)
```

### 3.1 Content-addressed delivery (no giant ZIP)
- Every deliverable is an **object** named by its SHA-256: gzipped QuestionPack JSON, a Format-2 book ZIP, or an asset file (webp/png/jpg/svg). Objects are immutable, cacheable, resumable at object granularity and shared across versions (dedup, GC by reference).
- **Manifest** (one per offer version) lists: offer identity/version, content fingerprint, `parts` (packs: batchId, signature, question count, object ref; or archive object for books), `assets` (path key → object ref, bytes, mediaType), optional `legacyRemap` object, counts for end-of-install verification.
- **Catalogue** lists offers (display metadata bn/en, size, counts, category, status) and each offer's manifest ref (`manifestSha256`). The catalogue envelope is **Ed25519-signed** (`tweetnacl`, pure JS, RN-safe); the public key is build config. Manifest integrity follows from `manifestSha256` inside the signed catalogue; object integrity from hashes inside the manifest. Unsigned catalogues are accepted only when no public key is configured (dev) and are flagged.
- Public content in v1 (`access: "public"`). Manifest/catalogue carry an `access` field and the client has an optional auth-header hook; entitlement/auth backends are a later phase (ADR-054).

### 3.2 Local storage
- Files: `<documentDirectory>/store/objects/<aa>/<sha256>.<ext>` (packs and assets), written via temp file + verified size + move.
- SQLite (migration **v19**, additive, no FKs to content/learner tables): `store_offers` (cached catalogue), `store_installs`, `store_install_batches`, `store_hidden` (rows the Store hid, so it only ever reveals what it hid), `store_assets`, `store_install_assets`, `store_events`, `store_meta`.
- Asset rendering: new dynamic resolver map (asset path key → file URI) loaded from SQLite, consulted by `resolveQuestionAssets()` after the static registry. Missing required assets stay visibly flagged (existing placeholder) and the offer shows `assets_incomplete`.

### 3.3 Installer (pure, dependency-injected; mirrors `packageManager.ts`)
`installOffer`: fetch manifest → verify (hash, schema, compat) → disk-space check → stage **all** objects with hash verification (skip already-staged: resume) → parse+validate every pack **before** touching the DB → `store_installs.state='installing'` → import packs one transaction each with a new in-transaction hook that *hides* newly created papers (fresh install only) → materialize assets → finalize in one transaction (verify counts vs manifest, reveal hidden papers, state=`installed`, version/fingerprint, asset refs, event). Failure/interrupt: install never reports installed, hidden content stays hidden, state `failed` is resumable; startup recovery turns stale `installing` rows into `failed` and re-hides. **Update** = diff by pack signature/asset hash (old version stays usable until finalize). **Remove** = hide papers/batches no other offer uses, drop Store asset refs, GC unreferenced files, purge unreferenced question rows, keep learner-referenced rows. **Reinstall/restore** = reinstall through the same path (idempotent importer).
Publisher books are delivered as a Format-2 ZIP (`archive`) or a LibraryPack JSON (`libraryPack`, ADR-060); RU-V ASPECT uses the LibraryPack because no Format-2 ZIP exists. Both reuse the existing Library installers (`installArchive` / `installLibraryPack`, `removeBook`) and add figure objects through the same asset layer.

### 3.4 Existing-user adoption & bundle policy (S4 completed)
- Production content builds use `--bundle none` by default. The build still validates all source packs, but the generated seed manifest contains zero university packs and zero publisher books; a fresh database therefore starts with no question collection or publisher book auto-installed. `--bundle all` remains an explicit historical/development/test mode.
- The shipped static Metro question-asset registry follows the same policy: Store-delivered question figures are excluded, while the 668 ASPECT Master QB overlay-owned visuals remain bundled because they decorate Library questions independently of a university offer. The 499 excluded source crops remain excluded. Store-owned figures are fetched into app-private storage and resolved dynamically in S5.
- `src/content/legacyBundleMap.ts` maps each offer to the batches/signatures (and book metadata) bundled by earlier releases, plus the published content fingerprint. Startup runs recovery and then adoption after seed sync and before catalogue sync. Adoption writes only Store bookkeeping (`store_*`); it does not rewrite questions, papers, bookmarks, sessions, answers, reports, or book progress. Existing Store rows are authoritative, so a previously removed offer is not silently re-adopted.
- Exact snapshot matches are adopted with the published fingerprint. Partial/different content is recorded without claiming an exact fingerprint, allowing the normal Store update path to repair it. Legacy content whose figures are no longer in the APK remains `assets_incomplete` until its offer assets are downloaded. Per-offer adoption errors are observable and retry on a later launch without blocking usable existing content.
- JU replacement is Store-driven when the shipped seed is empty. The JU manifest references a content-addressed `legacyRemap` object covered by the signed catalogue → manifest → object hash chain. It is downloaded only when the old collection is present; the app validates the remap ID, row count and signature, then applies the cutover in the same finalisation transaction that reveals replacement papers and records the offer as installed (ADR-062). The legacy seed path remains available for `--bundle all`/older-build compatibility and the shared remap-set ledger prevents a second cutover.

### 3.5 Backend / publishing
- No bespoke server is required for correctness: a **static, signed, content-addressed tree** can be hosted on Neon Object Storage (S3-compatible), Cloudflare R2, S3 or any CDN. Private/entitled content later = presigned URLs from a thin API (ADR-054).
- Reference tooling in this repo: `store:build` (collections config → tree + signature + legacy map), `store:verify` (independent re-verification), `store:serve` (local dev server with Range/ETag), `store:keygen`. Docs: `docs/store/PUBLISHING.md`, `docs/store/BACKEND.md`.

### 3.6 UX
- Bottom tabs: **Home · Store · Profile**. Varsity/Medical become non-tab routes (`href: null`) reached from Home, Store "Installed", and offer detail "Open". Library remains the publisher-book reader; its acquire shelf and "Manage packages" link into the Store.
- Store screen: search + category chips; sections *Updates*, *Installed*, *Available*, *Coming soon*; each card shows kind, question count, size, state badge (`Available` / `Installed · works offline` / `Update` / `Figures needed` / `Failed — retry` / `Removed`), progress, offline notices. Offer detail: contents, version, size, install/update/remove/reinstall, storage use. Home empty state routes to the Store; Home shortcuts reflect installed state. All strings bn + en.

### 3.7 Device runtime and dynamic assets (S5 completed)
- `src/config/store.ts` parses the public build-time settings `EXPO_PUBLIC_STORE_BASE_URL` and `EXPO_PUBLIC_STORE_PUBLIC_KEYS`. Production accepts HTTPS only and refuses a configured backend without a valid trusted key; development may use HTTP and may accept an unsigned catalogue only when no trusted key is configured. With no base URL the Store is unconfigured. Startup does not fetch the catalogue.
- `src/services/store/deviceStorage.ts` binds the pure object store to the Expo SDK 57 `File`/`Directory` API under `Paths.document/store/objects`. Objects are content-addressed by SHA-256, written to a temporary path, size-checked and moved into place. The document directory is used instead of a purgeable cache directory.
- `httpClient.ts` provides bounded GET requests with safe relative paths, a 30-second default timeout, three attempts, linear retry backoff for network/timeout/5xx/429 failures, no retry for ordinary 4xx, cancellation and a maximum object size. Fetch currently buffers each object as an `ArrayBuffer`; progress advances after each object completes, not as a streaming byte counter.
- `jobs.ts` is a module-scoped FIFO controller: one offer operation at a time, with the device installer downloading up to four objects concurrently inside that operation. Screens subscribe to the same state; active transfers can be cancelled and resumed, queued jobs can be removed, and completed operations rebuild the asset index. Catalogue sync is single-flight and supports a minimum-age throttle. S6 calls `refreshCatalogue()` when the Store screen opens through the tested five-minute refresh policy.
- `assetSources.ts` resolves bundled Metro assets first and Store-installed figures second. The dynamic resolver maps path keys through SQLite asset links to verified document-directory file URIs. `QuestionFigures` measures dynamic image dimensions, subscribes to resolver revisions and reports failed files so the existing visible placeholder is shown. React Native `Image` support is limited to WebP/PNG/JPG here; SVG objects are not rendered by this path.
- `attachStoreRuntime()` is called when the database provider reaches ready. It builds the installed-figure index immediately, then runs delayed orphan cleanup, bounded SHA-256 audit and asset-completeness checks. This is local filesystem work only; no catalogue request is made during startup.

### 3.8 Final integrity audit and integrated UI (S6–S7 completed)
- The Store UI uses the shared offer view-model and job controller. The Store tab calls refreshCatalogue() on focus with a five-minute success throttle and a 30-second retry gap; startup still does not fetch. Home/Library entry points link to Store, and Varsity/Medical remain hidden, routable tabs.
- Delayed housekeeping runs auditObjects() after orphan cleanup. It reads at most 8 MiB / 40 installed figure objects per run, least-recently-verified first, with a 30-day recheck interval. The pass stops between objects when a Store job is active. A same-size hash mismatch deletes only the corrupt file, retains SQLite owner rows, then the ordinary checkAssets() + installer repair path marks all owners incomplete and repairs the shared object. Unreadable files are skipped. This is eventual corruption detection, not an immediate or per-render guarantee (ADR-069).
- Full S7 host verification: pnpm test 683 / 682 pass / 0 fail / 1 skip; typecheck/lint; packs:validate (182 / 15,295 / 0 errors / 709 warnings); content:check (183 validated, 0 bundled); question-assets:check (737 assets / 730 refs / 729 unique / 6 held / 668 overlay records verified). The temporary signed publisher tree contains 8 offers, 6 manifests and 160 objects; project verifier, deterministic rebuild, wrong-key rejection and independent Ed25519/object-hash check pass with 0 orphan objects. Android no-bytecode Expo export succeeds to /tmp/expo-export (750 assets, 4.9 MiB Android JS bundle, ≈27 MiB output). See TASK_STATE.
- No physical Android/iOS QA, native APK/AAB build, production bucket/host/key provisioning or live catalogue deployment is claimed.

## 4. Phases

| # | Phase | Status | Exit criteria (verification) |
|---|---|---|---|
| S0 | Investigation, audit verification, plan + doc scaffolding | **COMPLETED** | Plan/TASK_STATE/HANDOFF/DECISIONS updated; baseline test result recorded |
| S1 | Contracts + schema v19 + repositories (types, catalogue/manifest validators, signature verify, hash utils, importer hook) | **COMPLETED** | Unit tests: validators reject malformed/unsafe input, signature verify pass/fail, v18→v19 migration keeps data, importer hook is transactional |
| S2 | Publisher pipeline (`store:build/verify/serve/keygen`, collections config, legacy map generator) | **COMPLETED** | Real publish tree built from repo data; `store:verify` passes; counts = 136 packs / 11,046 q (retired `ru-` 46 packs excluded; the old 182 / 15,295 figure included them) + RU-V LibraryPack 1,828 q; deterministic output |
| S3 | Installer lifecycle (catalogue sync, install/update/remove/reinstall/recover, assets, books) | **COMPLETED** | Tests: fresh install, resume after interruption, hash mismatch, bad signature, low space, update diff, remove keeps learner refs, reinstall, atomic visibility, offline restart |
| S4 | Existing-user adoption + bundle policy (empty seed, legacy map/fingerprints, JU Store remap, overlay-aware asset registry) | **COMPLETED** | 94 focused tests pass; typecheck; scoped ESLint (0 errors/warnings); `content:check` (183 validated, 0 bundled); `question-assets:check` (668 overlay assets verified); diff check. No full suite/device export in this phase. |
| S5 | Device runtime (fetch/file adapters, asset resolver, startup wiring, hooks) | **COMPLETED — host verified; physical-device QA pending** | Runtime tests 12/12; compatibility regressions 74/74; typecheck and lint pass. S7 Android Expo export also passes. Real device verification remains an owner-QA item. See `docs/store/RUNTIME.md`. |
| S6 | UI/UX (Store tab, offer detail, manage, Home/Library/Varsity/Medical coherence, i18n) | **COMPLETED — host verified; device QA pending** | Offer model 14/14, i18n parity 5/5, navigation/route audit 5/5, Home hero structure 5/5; typecheck, lint (0 warnings) and diff check pass. Not exercised: real touch/gesture behaviour on a device. |
| S7 | Docs sync, full verification, final commits | **COMPLETED — host verified; physical-device QA pending** | 683 tests / 682 pass / 0 fail / 1 skip; typecheck/lint; pack/content/assets checks; signed publisher tree verified (160 objects, deterministic, wrong-key rejection, independent hashes); Android no-bytecode Expo export succeeds. ADR-069 bounded integrity audit added. See TASK_STATE and HANDOFF. |

Each phase ends with: tests run (commands + results recorded in TASK_STATE), docs updated, a Git commit (no push).

## 5. Out of scope / explicitly deferred (recorded, not hidden)
- Account auth, entitlement/paid content, cross-device learner sync (ADR-054).
- Physical-device QA (Android/iOS document-directory persistence, process kill/background during download, low-storage and actual offline figure rendering). Host tests cannot certify it; it remains unverified in TASK_STATE and docs/store/RUNTIME.md.
- Provisioning a real Neon/S3 bucket or signing key (needs owner credentials). The tooling and runbook are delivered; nothing is deployed.
- Finer-than-offer install granularity (year/unit). Manifest `groups` is reserved.
