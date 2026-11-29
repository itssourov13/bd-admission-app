# Book package format 2

```
manifest.json            packageFormat 2, packageId, bookId, contentVersion, schemaTarget{libraryPack,minDbVersion}, counts, rights{licenseStatus,distributable,reviewedOn?,reference?}, files[{path,kind,bytes,sha256}]. `rights` is checked against book.json on install (`distributable` is true only for `licensed`); it records distribution permission and never implies answer/content verification
book.json                publisher, book metadata, sourceDocuments, tests
units.json               { units: [...] }
questions/part-NNNN.json { questions: [...] }
reports/                 conversion reports (not installed)
```
Allowed paths are only `book.json`, `units.json`, `questions/part-NNNN.json`. The installer reads through a `PackageReader`, so a bundled folder, an archive or a future download share one implementation. Built by `scripts/build-book-package.mjs` with `scripts/aspect-master-qb-rules.json`; a real-package check lives in `scripts/dev/install-package-check.ts`.
