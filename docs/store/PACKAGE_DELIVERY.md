# Package delivery: parts, limits and streaming

Large books are delivered as **independently hashed parts**, not as one archive. A publisher book offer's manifest carries (see `src/services/store/types.ts`):

- `book` (BookPart): the Format-2 package `manifest.json` object plus one object per package file (`book.json`, `units.json`, `questions/part-NNNN.json`). The package manifest lists every file with its own SHA-256 and size; `installBookPackage` verifies those again after the Store has verified each object.
- `overlay` (OverlayPart): the figure-placement document (`OVERLAYS.md`); the figures are ordinary `assets` of the same manifest.
- `libraryPack`, `archive` (small ZIP, legacy / small books), `packs`, `legacyRemap` for the other offer shapes.

Parts are fetched, verified and consumed **one at a time**; the installer streams validation and does not assemble the whole book in memory. The ZIP reader/writer used for archives was hardened (the reader rejects ZIP64, the builder refuses any value that would need ZIP64 with a `ZipOverflowError`, timestamps are fixed for deterministic builds; see `tests/package-archive.test.ts` for the exact checks).

## Limits (one set shared by the publisher and the app: `types.ts`)

| Limit | Value |
|---|---|
| `MAX_OBJECT_BYTES` | 1 GiB (below the provider's single-request limit, so no multipart upload is needed) |
| `STREAM_THRESHOLD_BYTES` | 4 MiB — larger objects are downloaded to a file and hashed with a streaming SHA-256, never buffered |
| `MAX_STRUCTURED_OBJECT_BYTES` | 8 MiB per JSON part / overlay / remap document |
| `MAX_BOOK_STRUCTURED_BYTES` | 128 MiB total structured bytes per book; `MAX_BOOK_FILES` 2000 |
| `MAX_ARCHIVE_OBJECT_BYTES` | 32 MiB — an archive part is held whole in memory by the reader; large books use `book` parts |
| `MAX_ASSETS_PER_OFFER` / `MAX_PACKS_PER_OFFER` / `MAX_OFFERS` | 20000 / 2000 / 500 |

## Transfer and resume

`partTransfer.ts` fetches one large object in 4 MiB HTTP `Range` slices appended to a `.part` file. Resume is structural: the next attempt starts at the part file's real length, so a crash, kill or network drop loses at most one slice and no resume record can go stale. Integrity is never decided by the transfer: the installer proves size and streaming SHA-256 afterwards and discards a bad part.
