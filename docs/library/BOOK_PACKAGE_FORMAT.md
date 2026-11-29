# Book package format 2

```
manifest.json            packageFormat 2, packageId, bookId, contentVersion, schemaTarget{libraryPack,minDbVersion}, counts, rights{licenseStatus,distributable,reviewedOn?,reference?}, files[{path,kind,bytes,sha256}]. `rights` is checked against book.json on install (`distributable` is true only for `licensed`); it records distribution permission and never implies answer/content verification
book.json                publisher, book metadata, sourceDocuments, tests
units.json               { units: [...] }
questions/part-NNNN.json { questions: [...] }
reports/                 conversion reports (not installed)
```
Allowed paths are only `book.json`, `units.json`, `questions/part-NNNN.json`. The installer reads through a `PackageReader`, so a bundled folder, an archive or a future download share one implementation. Built by `scripts/build-book-package.mjs` with `scripts/aspect-master-qb-rules.json`; a real-package check lives in `scripts/dev/install-package-check.ts`.

## Verification and lifecycle semantics

`answerVerificationStatus` and `contentVerificationStatus` are separate per-question source fields. `answerConfidence` is informational and is not a substitute for a verification status. `practiceGate` is a separate exclusion decision: `open` means no gate reason was generated, not that the answer/content is verified. Scored eligibility still requires both answer and content status to be `verified` plus the normal structural and gate predicates.

The `rights` object describes distribution permission only. It never promotes answer/content fields.

For the app's catalogue, local archive storage, download/install/update/remove/reinstall lifecycle, migration v17, and known native limitations, see [`PACKAGE_MANAGEMENT.md`](PACKAGE_MANAGEMENT.md). For the ASPECT Master QB converter's blanket-status defect and the Muse/source-evidence reconciliation, see `../audits/ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md`.
