# Book package format 2

```
manifest.json            packageFormat 2, packageId, bookId, contentVersion, schemaTarget{libraryPack,minDbVersion}, counts, rights{licenseStatus,distributable,reviewedOn?,reference?}, files[{path,kind,bytes,sha256}]. `rights` is checked against book.json on install (`distributable` is true only for `licensed`); it records distribution permission and never implies answer/content verification
book.json                publisher, book metadata, sourceDocuments, tests
units.json               { units: [...] }
questions/part-NNNN.json { questions: [...] }
reports/                 conversion reports (not installed)
```
Allowed paths are only `book.json`, `units.json`, `questions/part-NNNN.json`. The installer reads through a `PackageReader`, so a bundled folder, an archive or a future download share one implementation. Built by `scripts/build-book-package.mjs` with `scripts/aspect-master-qb-rules.json`; a real-package check lives in `scripts/dev/install-package-check.ts`.

## Current visual-asset boundary (updated 2026-12-04)

Format 2's allowed payload paths do not include package-contained image/media files. Although question records and the validator understand asset-path metadata, the ZIP contract does not deliver the referenced binaries or provide a generic per-book asset directory. After the 2026-12-04 content-repository migration, ASPECT Master QB v3 keeps structured question data in its ZIP while its 668 WebP visuals are delivered as independent signed Store content objects and connected through SQLite overlay rows. They are no longer APK-bundled through a static Metro registry, and they are not included in the book ZIP. This ASPECT-specific Store/overlay path does not make arbitrary local Format-2 ZIP images installable. Generic per-book remote asset delivery and compatibility with future learner-state/cloud sync remain unverified. The original 2026-12-01 investigation and migration addendum are recorded in [`../audits/LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md`](../audits/LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md).

## Verification and lifecycle semantics

`answerVerificationStatus` and `contentVerificationStatus` are separate per-question source fields. `answerConfidence` is informational and is not a substitute for a verification status. `practiceGate` is a separate exclusion decision: `open` means no gate reason was generated, not that the answer/content is verified. Scored eligibility still requires both answer and content status to be `verified` plus the normal structural and gate predicates.

The `rights` object describes distribution permission only. It never promotes answer/content fields.

For the app's catalogue, local archive storage, download/install/update/remove/reinstall lifecycle, migration v17, and known native limitations, see [`PACKAGE_MANAGEMENT.md`](PACKAGE_MANAGEMENT.md). For the ASPECT Master QB converter's blanket-status defect and the Muse/source-evidence reconciliation, see `../audits/ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md`.


## ASPECT Master QB v3 publication snapshot (2026-11-29)

- Package ID: `aspect-varsity-solution-master-qb-science-2026@3`
- ZIP: 2,347,198 bytes; SHA-256: `80ba08aa3653058abc75caf8a968f2c58142c82dd07e9901bb55144ffc8728e5`
- 14,564 questions / 58,917 options / 744 units / 30 parts.
- Muse-derived answer status: 14,165 verified / 399 answer exceptions; content status: 14,104 verified / 460 content exceptions; practice gate: 13,230 open / 1,334 blocked.
- Explanation metadata is independent: 10,418 verified / 223 unverified / 3,923 absent.
- Exception reason counts overlap. They are detailed in the package's `reports/conversion-report.json` and the ASPECT reconciliation audit.
- v1/v2 archives remain preserved; v3 is the current Format-2 package version recorded in this publication snapshot. The ZIP is text/structured content; no figure crops are included. The 499 source crops remain paused. The app's post-migration Store delivery path for ASPECT's independent figure objects is documented above.
