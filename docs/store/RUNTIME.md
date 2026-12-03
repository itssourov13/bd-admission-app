# Store runtime — S5

**Status:** Implemented and host-verified on 2026-12-03. Physical Android/iOS verification and a live Store host are still pending. The source repository remains offline-first: no Store request is required to open the app, browse already-installed content, or use downloaded figures.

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

With no base URL the runtime reports `unconfigured`. It does not make a network request during startup. The Store screen (S6) must explicitly call `storeJobs.refreshCatalogue()` when opened; the jobs API supports a minimum-age throttle to avoid unnecessary refreshes.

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

No catalogue refresh is currently started automatically: the Store-open trigger is a required S6 integration.

## Figure resolution

Resolution order is deliberate:

1. The static Metro registry (`getQuestionAssetSource`) supplies the 668 independent ASPECT overlay visuals retained by S4.
2. The Store resolver maps an installed question asset key through SQLite's asset-link rows to its content hash and verified app-private file URI.
3. If neither source resolves the path, or a dynamic file fails to load, `QuestionFigures` shows the existing missing-figure placeholder instead of a blank image.

Dynamic file dimensions are read with `Image.getSize()`. Components subscribe to the resolver revision so figures appear after installation, disappear after removal, and re-resolve after repair. The current React Native `Image` path renders WebP, PNG and JPG; SVG objects are deliberately not treated as renderable figures by this resolver.

Shared figure files are retained while another installed offer still references them. The startup housekeeping pass rebuilds the asset index and sweeps partial/orphan files while retaining objects staged by resumable installs. It runs after the initial resolver index is attached, outside the critical database-ready path. Disk accounting separates installed figures, staged files and reclaimable orphans; the management UI is still a later integration.

**Integrity boundary to revisit in S7:** the installer verifies SHA-256 before consuming downloaded or staged cached objects. However, the current installed-file availability checks (`uriOf()` and `checkAssets()`) compare the stored file size with the expected size; they do not recompute SHA-256 on every startup or image render. A same-size post-install file alteration may therefore remain marked complete until decoding fails or the object is revalidated by a later install/update. Do not describe the current startup sweep as a full hash audit.

## Verification and remaining device work

Verified on Node 22.23.1 / pnpm 11.10.0:

- `node --test tests/store-runtime.test.ts` — 12/12.
- `node --test tests/aspect-visual-integration.test.ts tests/store-adoption.test.ts tests/store-contracts.test.ts tests/store-installer.test.ts` — 74/74.
- `pnpm typecheck` — pass.
- `pnpm lint` — pass.
- `git diff --check` and staged `git diff --cached --check` — final whitespace verification before the S5 commit.

Not certified by these host checks: Expo's actual SDK 57 filesystem behaviour on a handset, offline file URI rendering on Android/iOS, app process death during transfer, app background/resume, low-storage behaviour, or a real CDN/object-storage deployment. These remain S7/owner-device verification items. The full repository suite and Android Expo export are intentionally reserved for S7 after S6 is integrated.
