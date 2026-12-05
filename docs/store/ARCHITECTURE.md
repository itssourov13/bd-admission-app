# Store architecture (summary)

Overview of the offline-first Store referenced from code comments. Deeper guides: `BACKEND.md` (static signed tree), `PUBLISHING.md` (publisher), `RUNTIME.md` (device runtime), `PACKAGE_DELIVERY.md` (large books/parts), `OVERLAYS.md` (figure placements), `ADOPTION_AND_BUNDLE_POLICY.md` (existing users, empty bundle), `CONTENT_ROOT.md` (where content lives). Decisions: ADR-053..069 and later in `docs/DECISIONS.md`.

- **Static, signed, content-addressed tree.** `v1/catalogue.json` (Ed25519 envelope, monotonic version, rollback-protected), `v1/manifests/<offer>@<version>.json` (hash pinned by the catalogue), `v1/objects/<aa>/<sha256>.<ext>` (immutable). The app reads it over HTTPS; there is no app-facing API and no database access from devices.
- **Content source is external.** The canonical packs, books, figures, overlays and offer configuration live in the private `bd-admission-content` repository, which builds, signs, uploads and registers the tree with its `bdc` CLI (Neon Object Storage + Neon PostgreSQL registry, development environment). The app repository owns the format contract, validators, importer, installer and runtime.
- **Install into local storage.** The job controller (one FIFO queue) downloads and verifies objects (size + SHA-256, ranged/resumable for large ones), then installs question packs, LibraryPacks or Format-2 book parts into SQLite and figures into app-private content-addressed files; installs are staged so a freshly imported paper is hidden until complete.
- **Offline.** Installed content, practice, books and figures work with no network and survive app restarts; the Store tab is optional. A bounded rotating SHA-256 audit detects and repairs corrupted installed figures (ADR-069).
- **No bundled content.** Shipped builds use bundle policy `none`: a fresh install starts empty and content arrives through the Store. Existing users' previously bundled content is adopted once without re-download (`ADOPTION_AND_BUNDLE_POLICY.md`).
- **Shared ownership.** Figures are shared objects with explicit ownership; removing one offer never deletes a figure another installed offer still uses.

## University and publisher branding

The app includes no university/publisher logo artwork. Its metadata seed preserves bilingual names, aliases and grouping offline; signed Store registry/logo objects are downloaded into app-private content-addressed storage and verified before display. Missing or broken logos use monogram/category fallback. The canonical data, provenance and release procedure are documented in [`BRANDING.md`](BRANDING.md) and ADR-075.
