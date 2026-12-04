# Figure overlays

An **overlay** places figures onto the stem, options and explanation of questions that live in a delivered book whose records carry no asset references (the ASPECT Master QB 2026 Format-2 package). It replaces the former static Metro registry: no figure is bundled in the APK.

- **Source of truth:** `bd-admission-content/data/asset-overlays/<book>.json` (placed/held state, SHA-256 and metadata per asset, per-question placements). Validated by `bdc validate` and by `pnpm question-assets:check` (paths, references, held-never-referenced, one use per reference, checksums).
- **Delivery:** the publisher turns it into a content-addressed overlay document (`OverlayPart`, `OVERLAY_FORMAT = 1`, `src/services/store/overlay.ts`) in the offer's manifest. The figures it places are ordinary manifest `assets` (hash-verified, shared between offers, stored content-addressed in app-private storage).
- **Document shape:** asset records `{ key, assetId, sha256, bytes, ext, status: "placed" | "held", meta? }` and question entries `{ assetPaths?, optionAssetPaths? (keyed by option id, never position), explanationAssetPaths? }`. `meta` (provisional status/review notes) is copied verbatim and never interpreted by the app.
- **Held assets** are listed and delivered but never referenced by a placement. ASPECT Master QB: 668 asset records, 662 placed, 6 held.
- **Install/runtime:** the installer stores placements in SQLite; the UI resolves an asset path to the installed file through `src/content/assetSources.ts` → `services/store/assetResolver.ts`. A path that is not installed renders a visible placeholder, never a silent drop.
- **Shared ownership:** a figure used by several placements/offers stays installed until its last owner is removed.
