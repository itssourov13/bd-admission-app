# External content root

Production content is **not** stored in this repository. The canonical source is the private repository `bd-admission-content` (question packs, LibraryPacks, Format-2 book packages, figures, overlays, figure manifests, legacy remaps, Store offer configuration, publishing CLI `bdc`, Neon migrations). The app consumes the signed Store catalogue and installs content into local SQLite and app-private storage; installed content stays usable offline across restarts.

## What lives where

| Concern | Location |
|---|---|
| Canonical packs, books, figures, overlays, `collections.json` | `bd-admission-content/data/**` |
| Store publisher core (build/verify/sign/serve), validators, importer, installer, runtime | this repository (`scripts/store/*`, `src/services/*`) — the app owns the format contract |
| Release workflow, uploader, Neon registration/reconcile | `bd-admission-content` (`bdc`), reusing the publisher core through `APP_ROOT` |
| Small synthetic fixtures | this repository (`tests/fixtures`, temp trees created inside tests) |
| Generated app module derived from content | `src/content/bundledManifest.ts` (small, committed; lists zero bundled packs). There is no generated figure registry any more. |

## Resolution order (`scripts/lib/content-root.mjs`)

1. `--content-root <dir>` / `--content-root=<dir>`
2. `CONTENT_ROOT` environment variable
3. a sibling checkout `../bd-admission-content` (developer convenience)

The root must contain `data/question-packs`. Tools that need production content fail with a clear message when none is found; nothing is ever copied into this repository (`/data/` is git-ignored).

## Commands that need the content root

`pnpm content:build|content:check|content:ensure` (with no content they validate and bundle nothing), `pnpm packs:validate`, `pnpm question-assets:check` (validation only), `pnpm store:build|store:verify`, `pnpm audit:questions`, `node scripts/apply-question-edits.mjs`, `node scripts/scan-question-formatting.mjs`, `node scripts/bench-startup.mjs`, `node scripts/stage-aspect-master-qb-visuals.mjs`. A normal app build/export (`bundle=none`) needs no content root.

Retired/historical one-off tools (`ju-collection-swap`, `ju-cutover-rehearsal`, `archive-ruv`, `archive-lokkho`, `ruv-count-reconciliation.py`) are marked in their headers; the Python authoring tools `figure-masters` and `quality-triage` moved to `bd-admission-content/tools/authoring/`.

## GitHub Actions content pin

`.github/workflows/ci.yml` checks out this repository at the exact 40-character `CONTENT_REF` commit, then verifies `git rev-parse HEAD` before any content-dependent test. The current pin is `deb8343273c471e593407d2d9e89c0523ae41515` (`bd-admission-content` commit `fix(store): publish curated RU university collection`), which includes the curated RU university offer (`ru-sci-*`, 46 packs / 4,249 questions).

When an app CI test depends on a newer content change, advance `CONTENT_REF` to the exact tested content commit in the same app change and keep this note current. Do not pin a moving branch such as `main`; do not update the pin merely because an unrelated content commit exists.

## Bundle policy

Shipped builds use bundle policy `none`: no question pack, LibraryPack or figure is bundled. The ASPECT Master QB visuals (668 records: 662 placed, 6 held) arrive as Store figure objects with their placements in the offer's overlay document (`OVERLAYS.md`), stored in SQLite and resolved from app-private storage (`src/content/assetSources.ts`, `src/services/store/assetResolver.ts`). `build-content --bundle all` (development, tests, benchmarks) still bundles packs from the content root into a local seed; it is never used for a release.
