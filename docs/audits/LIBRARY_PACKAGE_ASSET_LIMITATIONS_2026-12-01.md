# Library package and book-asset limitations — 2026-12-01

**Scope:** source-level snapshot of the Library package importer, Format 2 archive contract, current question-image runtime and existing catalogue/download paths. This document records observed capabilities and limits only. No future implementation choice, architecture change or delivery direction is made here; those decisions remain deferred.

## Confirmed generic book import behavior

- The Library Packages screen opens the generic import route `/library/install/any`. That route starts `startImport(null)`, so it does not require a pre-existing catalogue entry or a preselected book ID. `startImport(expectedBookId)` applies a book-ID match only when an expected ID is supplied by a specific book page.
- A new publisher/book can therefore be imported locally when its ZIP is a valid supported Book Package Format 2 package and passes the existing schema, integrity and distribution-rights checks. A catalogue card is not a prerequisite for the generic local-file route.
- “Generic” describes the publisher/book metadata and current LibraryPack package contract. It does not mean every conceivable question format or arbitrary embedded file type is supported. Question records still have to conform to the existing LibraryPack schema and reader/runtime behavior.

## Confirmed Format 2 archive boundary

- The current archive contract includes `manifest.json`, `book.json`, `units.json` and `questions/part-NNNN.json` payloads.
- The package installer allowlist is limited to `book.json`, `units.json` and `questions/part-NNNN.json` payload paths. A package cannot currently include an installable `assets/**` directory under this Format 2 contract.
- Question/option/explanation records can carry asset-path metadata, and the LibraryPack validator validates those references. That metadata does not add the referenced binary files to the ZIP or create a per-book image store.
- The existing question model and reader are the supported content boundary. A publisher's materially different question/answer representation is not made compatible merely by changing the publisher or book metadata.

## Confirmed ASPECT image delivery and rendering state

- The ASPECT Master QB v3 book ZIP is structured question/book data only. It contains no PNG, JPEG, WebP or SVG question visuals. The 499 extracted original page crops remain excluded under the documented visual policy.
- Separately, 668 regenerated WebP files are committed under `data/question-packs/assets/aspect-master-qb-2026/`. The placement metadata is stored in `data/asset-overlays/aspect-master-qb-2026.json`; the generated overlay module applies question-ID keyed stem, option-ID keyed option, and explanation references to loaded question views.
- The runtime image registry in `src/content/questionAssets.ts` contains Metro-visible static `require()` entries generated from the repository asset tree. `QuestionFigures` resolves those registry keys. These image bytes are part of the app's static bundle, not files delivered by the ASPECT book ZIP.
- The current ASPECT overlay records 668 files, 662 active placements and 6 held/unassigned option images, with placements across 543 question IDs. The 232 medium/low-confidence dossier mappings remain provisional; the six held mappings remain intentionally unattached. See `ASPECT_MASTER_QB_VISUAL_INTEGRATION_2026-11-30.md` and `ASPECT_MASTER_QB_2026_FIGURE_RECREATION_POLICY_2026-11-29.md`.
- As a result, importing another generic Format 2 book does not, by itself, install that book's new image binaries or register them with the static Metro image map. The present package and image paths are separate mechanisms.
- `QuestionFigures` resolves each supplied path through `resolveQuestionAssets`, which looks up the generated static registry. A novel image file selected from an external book ZIP is not dynamically discovered as an app-private file by this current renderer.

## Existing online/offline boundary and compatibility evidence

- The Library already has optional remote catalogue metadata refresh and an optional HTTPS package-download path. Package acquisition, integrity verification and the retained ZIP archive are separate from the question-image registry.
- The ASPECT Master QB v3 catalogue entry currently has no remote `downloadUrl`; its acquisition route is local ZIP selection. Its 668 question visuals remain APK-bundled.
- The current repository does not contain a per-book remote image-asset delivery/synchronization path corresponding to the generic ZIP package importer. No online image synchronization behavior is described or verified by the current ASPECT package.
- Therefore, the repository establishes the current boundaries above but does **not** establish whether a future online account/sync/catalogue system will be conflict-free with a future dynamic book-asset model. That compatibility remains untested and unresolved; no assumption of conflict or conflict-free behavior is recorded.

## Device QA evidence boundary — v0.1.15

The owner reports that the v0.1.15 APK was built, installed and the app checks performed are working. This is an owner-reported overall device smoke pass. The exact handset/Android version, question-by-question image inventory, full 668-file visual matrix and explicit airplane-mode test cases were not supplied, so those narrower claims are not inferred. See `../QA_CHECKLIST.md` and `../ANDROID_RELEASE.md`.

## Source locations checked

`app/library/packages.tsx`; `app/library/install/[id].tsx`; `src/services/packageJobs.ts`; `src/services/bookPackage.ts`; `src/services/libraryPackValidator.ts`; `src/services/packageManager.ts`; `src/services/catalogueRefresh.ts`; `src/content/questionAssets.ts`; `src/content/questionAssetOverlays.ts`; `src/services/assetOverlay.ts`; `src/components/common/QuestionFigures.tsx`; `docs/library/BOOK_PACKAGE_FORMAT.md`; `docs/library/PACKAGE_MANAGEMENT.md`.


## Migration addendum — 2026-12-04

The 2026-12-01 source findings above describe the pre-migration implementation. The app/content split changed ASPECT Master QB's figure delivery: its 668 WebP assets now arrive as independent signed Store content objects, while placement metadata is written to SQLite overlay rows and resolved from app-private installed files. They are no longer shipped through a static Metro registry inside the APK. The generic Format-2 ZIP allowlist remains unchanged and still does not accept arbitrary package-contained assets. Therefore, the generic per-book media limitation remains valid, but the earlier description of ASPECT's current static-bundle delivery is historical and superseded.

Current architecture: `docs/ARCHITECTURE.md` (2026-12-04 update) and `docs/library/BOOK_PACKAGE_FORMAT.md`. The content migration checkpoint is in `docs/CURRENT_STATE.md`.
