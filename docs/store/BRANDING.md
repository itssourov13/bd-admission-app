# University and publisher branding (Store-managed)

Last updated: 2026-12-05. Decision: [ADR-075](../DECISIONS.md#adr-075--university-and-publisher-logos-are-store-delivered-content-2026-12-05).

## Source of truth

The canonical registry is `bd-admission-content/data/branding/registry.json`. It owns institution/publisher keys, bilingual names, short names, display order, aliases, variant suffixes and optional logo references. Each logo record retains its source, licence, permission and any relevant note. The app contains only a small offline metadata seed (`src/features/branding/seedRegistry.ts`); it does not bundle university or publisher artwork.

The content publisher turns the registry document and logo files into ordinary SHA-256-addressed objects and pins the registry reference in the signed Store catalogue. Logo bytes are not stored in Neon PostgreSQL. The signed catalogue, object hash and byte count establish the delivery chain.

## Runtime behavior

1. Store catalogue validation checks the brand reference and all offer-to-registry relationships. University collection IDs resolve through identity keys, aliases and configured `-U` / `-V` suffixes. Publisher-book offers must provide a valid `publisherId`.
2. Store sync downloads the registry and logo objects through the existing content-addressed object store, verifies their hashes and validates SVG content again on device.
3. SQLite schema v21 stores the registry and logo references. Logo file rows use the existing `store_assets` lifecycle, integrity audit and orphan cleanup.
4. The active brand resolver restores the stored registry at startup and switches to it only after a valid update. The runtime does not make a network request at app startup.
5. `UniversityLogo`, `PublisherMark` and Store offer marks render verified app-private files. SVG uses `SvgXml` after the safety check; raster images use `Image`. Missing, not-yet-downloaded, corrupt or undecodable artwork falls back to the identity monogram/category icon. Branding failure never blocks Store, Library or question practice.

Names, ordering and grouping remain available offline from the seed even before a user has refreshed the Store. After a registry and its logos have been downloaded, the local copies work offline. Existing installed users who upgrade before a new brand-bearing catalogue is published may temporarily see monograms; this is expected and does not affect content access.

## Adding or changing an identity

1. Add/update the identity and, when available, a logo file in the content repository's `data/branding/` directory.
2. Record provenance and explicit permission; do not infer redistribution rights from a website or a file being publicly accessible.
3. Update relevant `institutionIds` or `publisherId` in `data/store/collections.json` and validate all references.
4. Increment `registryVersion` whenever registry content changes. Never mutate a previously published version in place.
5. Run `bdc validate`, `bdc build --sign`, and `bdc verify`; review the plan, then follow the development-only register/upload/publish workflow in the content repo's `docs/BRANDING.md` and `docs/PUBLISHING.md`.

No university-specific app code, Metro import, app asset or APK rebuild is required to add a new registry identity. A new renderer capability or change to the registry contract may still require an app release.

## Neon metadata

Migration `004_brand_registry.sql` is applied to the `bd-admission` project's `development` branch (`br-wandering-queen-bidiwu5f`), database `bd_admission`. It adds `content.brand_registries`, `content.brand_logos`, `content.brand_identities`, nullable `content.offers.publisher_id`, and the registry/offer registration functions. The tables hold immutable metadata and hashes only. The registry is registered when the next signed brand-bearing catalogue is registered; the migration itself intentionally inserts no registry rows. Production was not modified.

See the content repo's `docs/BRANDING.md` for the publisher/database runbook.
