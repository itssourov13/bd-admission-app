# Store publishing runbook

The Store content is a **static, signed, content-addressed tree** produced by `scripts/store/*` from repository data.
Any static HTTPS host can serve it (Neon Object Storage, S3, Cloudflare R2, a CDN). Scripts in this repository only build and verify; uploading, registration and publication are done by the content repository's `bdc` CLI (see `bd-admission-content/docs/PUBLISHING.md`), which reuses this publisher via `APP_ROOT`. Collections, packs and books are read from the content root (`--content-root`, `CONTENT_ROOT`, or the sibling `../bd-admission-content`; see `CONTENT_ROOT.md`).

```
<base>/v1/catalogue.json                       signed envelope (Ed25519) → catalogue of offers
<base>/v1/manifests/<offerId>@<version>.json   one manifest per offer version (hash pinned by the catalogue)
<base>/v1/objects/<aa>/<sha256>.<ext>          immutable objects: QuestionPack JSON, LibraryPack JSON, figures
```

## Scope: `<CONTENT_ROOT>/data/store/collections.json`
- University offers select packs from `<CONTENT_ROOT>/data/question-packs` by **file-name prefix**: `ju-`, `ru-sci-`, `cu-`, `gst-agri-`, `du-`, `hstu- (excluding hstu-unverified-)`, `hstu-unverified-`.
- Only retired Rajshahi `ru-c-` and `ru-vq-` prefixes are excluded; curated `ru-sci-*` packs remain a separate RU university offer. Every other pack file must belong to exactly one offer, otherwise `store:build` fails ("not assigned to any offer").
- `aspect-ru-verified-sets` is a `publisher_book` delivered as a **LibraryPack JSON** (`<CONTENT_ROOT>/data/library-packs/ruv-aspect-library-pack.json`), installed on the device with the existing `installLibraryPack`. No Format-2 ZIP exists for it; see ADR-056.
- `medical` and `engineering` are `coming_soon` catalogue entries (no content).
- Figures are discovered from each pack's asset references and published as separate content-addressed objects.

Current published scope (catalogue v4, 2026-12-13): 189 university QuestionPacks / 15,993 questions across 7 varsity offers, plus the separate ASPECT RU-V LibraryPack and ASPECT Master QB publisher-book offers. The gst-agri addition contributes 7 packs / 698 questions. The development catalogue contains 11 offers / 968 current content objects; details and provenance are maintained in `bd-admission-content/docs/PUBLISHING.md`.

## Commands (Node 22.23.1: `export PATH=$HOME/.nvm/versions/node/v22.23.1/bin:$PATH`)
```bash
pnpm store:keygen --key-id prod-2026 --secret-out ~/.secrets/store-prod.key     # once; secret is mode 0600, never commit (*.key is gitignored)
pnpm store:build  --out dist/store --key-file ~/.secrets/store-prod.key --key-id prod-2026
pnpm store:build  --out dist/store --unsigned                                   # development only
pnpm store:verify --dir dist/store --public-key <base64> --key-id prod-2026     # independent re-verification
pnpm store:verify --dir dist/store --unsigned-ok                                # dev tree
pnpm store:serve  --dir dist/store --port 8787                                  # local reference server (Range, ETag, CORS)
pnpm store:build  ... --legacy-map src/content/legacyBundleMap.ts               # regenerate the existing-user adoption map
```
`STORE_SIGNING_KEY` / `STORE_SIGNING_KEY_ID` / `STORE_PUBLIC_KEY` environment variables are accepted instead of flags (CI).

## Versioning and determinism
- Re-running `store:build` with unchanged content leaves every file byte-identical (versions, manifests, catalogue, signature).
- A changed offer gets `version + 1` and a new manifest; the previous manifest and shared objects stay in the tree so devices on the old version keep working. The catalogue version increases only when an offer changes. Devices refuse a lower catalogue version (rollback protection).
- Publish order: upload `v1/objects/**` first, then manifests, then `v1/catalogue.json` last.
- `store:verify` re-checks the signature, manifest hashes, object hashes/sizes, pack validity/signatures/counts, library-pack identity, figure coverage and warns about orphan objects.

## Publishing checklist
1. `pnpm packs:validate` and `pnpm content:check` pass. 2. `store:build` (signed). 3. `store:verify` with the public key. 4. Upload objects → manifests → catalogue. 5. Point the app at the base URL (`EXPO_PUBLIC_STORE_BASE_URL`) and trusted keys (`EXPO_PUBLIC_STORE_PUBLIC_KEYS`, JSON `[{"keyId","publicKey"}]`).

## Troubleshooting
- *"is not assigned to any offer"*: add the file prefix to an offer or to `excluded` in `collections.json`.
- *"bad_signature"*: the tree was signed with a different key than the one passed to `--public-key`.
- *Hash mismatch / missing object*: re-upload that object; objects are immutable and named by SHA-256.
