# Store backend and static hosting

**Status (2026-12-13):** Client contract, publishing format and the content repository's `bdc` publisher are implemented. The **development** Store (Neon `development` branch + matching bucket, signed catalogue v4, key id `bd-admission-dev-2026`) is published: 11 offers (9 versioned/available, 2 coming soon), 968 current content objects, 9 offer manifests + 1 catalogue. Brand registry v2 is included. Agri GST is available as `gst-agri@1` (7 packs / 698 questions). Content-side deep reconciliation is clean. No production bucket, CDN, signing key or catalogue exists or is approved.

## Hosting model

The app consumes a static, immutable, signed content tree. A custom application API is not required for the v1 public catalogue. Any host that can serve the exact files over HTTPS can be used, including S3-compatible object storage, Neon Object Storage, Cloudflare R2 or a CDN.

Expected paths below the configured base URL:

```text
v1/catalogue.json
v1/manifests/<offerId>@<version>.json
v1/objects/<first-two-hash-chars>/<sha256>.<ext>
```

The catalogue carries an Ed25519 detached signature and pins each manifest by SHA-256. Manifests pin every immutable object by SHA-256 and expected size. The client verifies this chain before importing or registering objects. Do not rewrite, recompress, rename or otherwise transform a published object after hashing/signing it.

## Publishing order

Follow `docs/store/PUBLISHING.md` for collection assignment and the exact `store:build`, `store:verify`, `store:serve` and key-generation commands.

1. Build and independently verify the complete tree locally.
2. Upload immutable objects first.
3. Upload manifests after all referenced objects exist.
4. Upload the signed `v1/catalogue.json` last. It is the publication pointer and rollback version.
5. Configure the app with the matching HTTPS base URL and public verification key.

Keep previous immutable manifests and objects available while older app installations may still request them. The host should preserve URL paths and exact object bytes and return ordinary HTTP GET responses with sensible status codes and content lengths.

## App build configuration

Set these Expo public build-time variables:

- `EXPO_PUBLIC_STORE_BASE_URL`: HTTPS base URL whose root contains `v1/`.
- `EXPO_PUBLIC_STORE_PUBLIC_KEYS`: JSON array of trusted public keys, for example `[{"keyId":"prod-2026","publicKey":"<base64 Ed25519 public key>"}]`.

Only public keys belong in the app. The Ed25519 private signing key must stay in the publisher/CI secret store, never in source control, the APK, or public hosting. Production refuses a configured Store without a usable trusted key. Development may use HTTP and an unsigned catalogue only when no trusted key is configured.

V1 catalogue entries are public. The client has an optional request-header injection point for a later entitlement flow, but authenticated/private delivery is not wired or deployed; do not treat it as supported today. Cross-device learner sync and account auth are separate roadmap items (ADR-054).

## Current boundary

The repo contains the publisher, verifier, local reference server and mobile client. It does not contain a production host URL, bucket credentials, signed production tree, production key material, deployment workflow or operational monitoring. A local `store:serve` run is development-only and does not prove remote deployment. Configure and publish only after the owner supplies/approves hosting and signing credentials.


## S7 development publisher verification

A temporary local development tree was built under /tmp/store-dev/out using an ephemeral development signing key (not a production secret). It contained 8 catalogue offers, 6 manifests and 160 immutable objects. The project verifier accepted the signed tree; a rebuild was byte-deterministic; a deliberately incorrect public key was rejected. A separate Node crypto verifier validated the Ed25519 catalogue envelope, rejected a tampered payload, checked all 6 manifest hashes and all 160 object references/files (including the JU legacyRemap and LibraryPack payload), and found zero orphan objects or hash failures.

This rehearsal validates the local publisher format and client trust chain only. The temporary key/tree are not production artifacts; no bucket, CDN, production key, URL or live catalogue was provisioned or deployed.
