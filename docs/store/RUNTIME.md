# Store runtime — S5–S7

**Status:** Implemented and host-verified (2026-12-03; streaming installer, overlay rows and static-registry removal 2026-12-04). A development Store host is published; physical Android/iOS verification is still pending (owner task, see `docs/HANDOFF.md`). The source repository remains offline-first: no Store request is required to open the app, browse already-installed content, or use downloaded figures.

## Runtime composition

- `src/config/store.ts` reads `EXPO_PUBLIC_STORE_BASE_URL` and `EXPO_PUBLIC_STORE_PUBLIC_KEYS`, then delegates validation to the pure `parseStoreConfig()`.
- `src/services/store/deviceStorage.ts` adapts the Expo SDK 57 `File`/`Directory` API to the injectable object store. Persistent data is under the app-private document directory, not the purgeable cache directory.
- `httpClient.ts` performs bounded, retrying GET requests. `deviceSha256.ts` provides the native SHA-256 implementation with the existing JS implementation as fallback.
- `runtime.ts` wires the database, installer, object storage, network adapter, hashing and cleanup into one module-level `storeJobs` controller.
- `provider.tsx` attaches this runtime after the database and existing package runtime are ready.

## Build-time configuration

| Variable | Value | Behaviour |
|---|---|---|
| `EXPO_PUBLIC_STORE_BASE_URL` | Base URL of the published static tree, for example `https://cdn.example.com/bd-admission` | Unset means Store is not configured. Trailing slashes are removed. |
| `EXPO_PUBLIC_STORE_PUBLIC_KEYS` | JSON array: `[{"keyId":"prod-2026","publicKey":"<base64 Ed25519 public key>"}]` | Trusted verification keys embedded in the app; public keys only. |

Production builds accept HTTPS only. A configured production URL without a valid trusted public key is refused by the signature-verification path. Development builds may use HTTP; an unsigned catalogue is accepted only in development when no trusted key is configured, and remains marked unverified. Never embed the private signing key in the app or commit it to Git.

With no base URL the runtime reports `unconfigured`. It does not make a network request during startup. The Store screen calls `storeJobs.refreshCatalogue()` when opened; the jobs API supports a minimum-age throttle to avoid unnecessary refreshes.

## Object downloads and persistence

Objects are stored by content hash:

```text
<documentDirectory>/store/objects/<first-two-hash-chars>/<sha256>.<ext>
```

The object-store adapter writes to a temporary path, checks the expected byte length and then moves the file into its final content-addressed location. The installer verifies SHA-256 before consuming downloaded or cached content. Existing verified objects are reused; interrupted installs retain staged objects so a retry can resume without downloading already-present objects again.

The HTTP client:
- rejects unsafe relative paths and traversal;
- defaults to a 30-second request timeout and three attempts;
- retries network/timeout errors, HTTP 5xx and 429 with linear backoff;
- does not retry ordinary 4xx responses;
- checks declared and actual response size against the object-size limit;
- propagates cancellation through `AbortSignal`.

The current fetch adapter buffers one complete object with `arrayBuffer()`; it is not a streaming file download. Progress therefore advances when an object finishes, not continuously as bytes arrive within that object. The device runtime uses four concurrent object downloads per offer (the installer default remains one for deterministic callers/tests; the concurrency is capped at eight).

## Job and catalogue lifecycle

`jobs.ts` owns one module-level controller so a transfer continues when the student navigates away and another screen can subscribe to the same state. Offer operations use a FIFO queue and one active operation at a time. Within an install, independent object downloads may run concurrently.

- Install/update/resume/reinstall all use the existing installer decision path.
- Cancelling an active install aborts its HTTP work and leaves a resumable offer; verified staged objects are retained.
- Cancelling a queued operation removes it from the queue.
- Remove operations use the same queue and are not interrupted midway through their short database transaction.
- A completed operation re-checks assets and rebuilds the dynamic asset index before notifying subscribers.
- Catalogue refresh is single-flight and records `unconfigured`, `syncing`, `ok`, `offline` or `rejected` state while retaining a previously cached catalogue on network failure.

The Store screen triggers catalogue refresh on focus through a five-minute minimum-age policy and a 30-second retry gap. Startup still does not fetch the catalogue.

## Figure resolution

Resolution order (current):

1. *(Removed 2026-12-04, ADR-072.)* There is no static Metro registry; no figure is bundled in the APK.
2. The Store resolver maps an installed question asset key through SQLite's asset-link rows to its content hash and verified app-private file URI.
3. If neither source resolves the path, or a dynamic file fails to load, `QuestionFigures` shows the existing missing-figure placeholder instead of a blank image.

Dynamic file dimensions are read with `Image.getSize()`. Components subscribe to the resolver revision so figures appear after installation, disappear after removal, and re-resolve after repair. The current React Native `Image` path renders WebP, PNG and JPG; SVG objects are deliberately not treated as renderable figures by this resolver.

Shared figure files are retained while another installed offer still references them. The startup housekeeping pass rebuilds the asset index, sweeps partial/orphan files while retaining objects staged by resumable installs, and performs the bounded integrity audit below. It runs after the initial resolver index is attached, outside the critical database-ready path. Disk accounting separates installed figures, staged files and reclaimable orphans; S6 exposes measured usage and safe cleanup through the Store StorageCard.

**Integrity boundary (resolved in S7, ADR-069):** the installer verifies SHA-256 before consuming downloaded or staged objects, but the hot-path availability checks (`uriOf()`, `has()`, `checkAssets()`) only compare file size, so a same-size post-install alteration is invisible to them. This is intentional: hashing on every render or launch would cost startup time, battery and memory. Instead `auditObjects()` (`housekeeping.ts`) re-hashes installed figure files in a bounded, rotating slice during the delayed (4 s) housekeeping pass:

- Budget per run: 8 MiB read, at most 40 objects; least-recently-verified first; a verified object is not re-read for 30 days (`audit:<sha256>` rows in store meta hold the timestamp), so once covered later launches read nothing. The first object is always allowed so an oversized figure is still audited. The audit stops between objects if a Store job becomes active.
- On mismatch only the corrupt file is deleted. `store_assets` rows and offer links are kept (shared figures keep every owner); the following `checkAssets` marks all owning offers `assets_incomplete`, the figure index is rebuilt (placeholder shown), and "Download figures" re-fetches the object through the normal installer path.
- An unreadable file is skipped, never deleted. Stale `audit:` rows for removed assets are pruned.
- Limits: corruption is detected on the next audit pass (up to one 30-day cycle plus the per-launch budget), not instantly; a corrupt file can render or fail to decode until then. Real device file-system behaviour is not verified.

## S7 verification and remaining device work

Verified on Node 22.23.1 / pnpm 11.10.0:

- S5 focused coverage: runtime 12/12; Store/ASPECT compatibility group 74/74.
- S6 focused coverage: offer model 14/14; i18n parity 5/5; navigation 5/5; Home hero structure 5/5 (29/29 combined).
- Full repository suite: `pnpm test` — 683 total / 682 passed / 0 failed / 1 skipped / 0 cancelled. The one skip is the optional external RU-V ASPECT staging-pack test, unavailable in this workspace.
- `pnpm typecheck` and `pnpm lint` — pass; lint 0 errors / 0 warnings.
- `pnpm packs:validate` — 182 packs / 15,295 questions / 0 errors / 709 warnings.
- `pnpm content:check` — 183 source packs validated, production `bundle=none`, 0 bundled packs / 0 bundled questions, seed ≈0.50 MiB.
- `pnpm question-assets:check` — 737 assets / 730 references / 729 unique / 6 held; 668 ASPECT overlay records checksum-verified.
- Temporary publisher rehearsal — 8 offers / 6 manifests / 160 objects; project verifier, deterministic rebuild and wrong-key rejection pass. Independent Node crypto verification validated the Ed25519 signature, rejected a tampered payload and matched all 160 manifest object references/files (including JU legacyRemap) with zero orphan objects.
- Android export: `pnpm exec expo export --platform android --no-bytecode` — exit 0; 750 assets, one 4.9 MiB Android JS bundle and `metadata.json`; output ≈27 MiB in `/tmp/expo-export`. This is an Expo JS/assets export, not a native APK/AAB build.

Still not certified by host checks: physical Android/iOS Store interactions, app-private file persistence, offline file-URI figure rendering, background/process-kill transfer recovery and low-storage behaviour. No production signing key, object-storage bucket/CDN, live catalogue or deployment was provisioned. No device or live-service verification is claimed.
