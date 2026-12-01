
## Superseding correction — Muse answer review vs converter status (2026-11-29)

The earlier blanket statement in this report that all 14,564 answer keys “remain unverified” is **not an authoritative statement of Muse's review outcome**. The Muse source archive README says the circled answer badges were triple-checked against the ASPECT Explanation and option text. The raw source JSONL contains per-question answer-confidence values and flags, but no explicit per-question verification-status field. Our package builder then hard-coded both answer and content status to `unverified` for every row (`scripts/build-book-package.mjs`, `convertQuestion()`), rather than mapping Muse's review evidence. Thus the current package's all-unverified status is conversion-induced.

This does not mean all 14,564 rows can be mass-promoted: the source includes 124 `none` dispositions, 74 missing keys, 54 medium- and 46 low-answer-confidence records, answer-blocking flags, conflicts and other content/visual risks. The 14,212 E0 tier is an eligibility candidate (explicit A–E key + high answer confidence + no five answer-blocking flags), not a Muse status field. The E1/E2/E3 tiers are progressively stricter eligibility candidates. A deterministic per-question status map and package rebuild are still required.

The detailed source evidence, exact field counts, hard-coded root cause and required correction are documented in `docs/audits/ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md`. That document supersedes this report's blanket-answer-status assertions. Existing answer/content statuses and package bytes were not changed in this documentation-only update.

---

# ASPECT Master QB 2026 — independent re-audit, FINAL (2026-11-29)

> **Update 2026-11-29 (owner attestation).** The owner confirmed permission to digitise, transcribe, structure, store, bundle and distribute the ASPECT Master QB publication inside BD Admission App. The package now records `licenseStatus: licensed`, manifest `rights.distributable: true`, `rightsReviewedOn: 2026-11-29`, with the attestation in `licenseNote`/`rightsReference`. No named rights holder is recorded because the source does not identify one. This confirms **distribution rights only**: the 14,564 answer keys and the book content remain `unverified` (`practice_gate=open` is not verification), and the rights-blocker, `permission_pending` and `distributable:false` statements below are historical findings superseded by this note. The importer provenance/flag findings were addressed by the v2 package format (verified by `tests/master-qb-package.test.ts`). Open items: unverified answers, visual-dependent questions (the 499 supplied crops are PAUSED), and the unavailable source PDF.

**Disposition: NOT import-ready.** The dataset parses and installs mechanically, but several blockers (rights, figure presentation, provenance loss, answer gating) must be resolved first. This report supersedes `ASPECT_MASTER_QB_2026_REAUDIT_CHECKPOINT_2026-11-29.md`; both it and `ASPECT_MASTER_QB_2026_IMPORT_READINESS_AUDIT.md` (2026-11-23) are kept as historical evidence.

Evidence labels: **[P]** proven by a run/measurement in this audit, **[E]** estimate, **[I]** inferred from code or docs, **[U]** unknown.

No app source, pack, seed, version, build metadata or question content was changed. Nothing was pushed or released. All scripts/outputs are in the external workspace `/home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026/reaudit-2026-11-29/` (`v2/` = this continuation; `v2/out/` = results). Paths below are relative to it.

## 1. Executive summary

- The 14,564-question dataset is structurally sound and passes the real Library validator and importer [P]. It is **not** ready to publish because: rights for this edition are unevidenced [U]; the 499 figure crops are raw page screenshots with watermarks and neighbouring-question text [P]; the current importer silently drops every provenance/flag field [P]; and without those flags the app would treat 14,281 questions as practice candidates, including answer-blocked ones [P].
- A duplicate copy of the 43.9 MB content seed is packaged in the v0.1.14 APK (15.7 MB compressed combined) [P]. Removal is a likely win but unmeasured [E].
- Recommended path: keep SQLite on device; ship books as versioned downloadable packages from a static catalogue (architecture B); add PostgreSQL only if/when an editorial or account backend is needed. PostgreSQL does not reduce APK size.

## 2. Scope, hashes, reproducibility

| Item | Value |
|---|---|
| Repo | branch `feat/ju-final-import-readiness-2026-11-29`, code baseline `70d60a2`, docs checkpoint `adf3ab9` |
| Source ZIP SHA-256 | `54480df5847015b4cd8eeca7c79a17d03be9a84b7d7ccb24fbe22a99653f2849` |
| `extracted/aspect_questions.jsonl` SHA-256 | `b044e70820385f834368cad624c984a7e3f527ae5e54635a961f9ccd89480ff3` |
| v0.1.14 APK | 132,243,069 bytes, SHA-256 `16e80f1f0e211acecb9ae3c6d69a1704a5c54b36e842be53729856b452cf56d8` |
| Repo seed `assets/content/content_seed.db` | 43,917,312 bytes, SHA-256 `db7d5044a80a03a8a813699eaffea36b2f7af4946cdfd38867bff3b158786798` |

Scripts (`v2/`): `figure_audit.py`, `montage.py`, `dataset_recon.py`, `build_pack.py`, `harness.mjs`, `rollback_fts.mjs`. Run Node scripts with Node 22 (`~/.nvm/versions/node/v22.23.1/bin/node harness.mjs fresh_fig|seedcopy_fig`); the system Node 24 on this machine has no TypeScript support, and the repo pins Node 22 (`.nvmrc`). Script SHA-256 values: build_pack `97512482…`, dataset_recon `e549747b…`, figure_audit `b96a9a23…`, montage `3d52d1b3…`, harness `8a353be1…`, rollback_fts `50f04dec…`.

Tooling note: the earlier figure job (PID 13484) was not stuck; it finished at 09:46 (exit 0). The long run was an image re-encoding size sweep (about 16 minutes). The Android export attempt (`out/06_export.log`) failed with a Hermes compiler `SIGILL` on this CPU, so there is **no new APK/AAB measurement** [U].

## 3. Previous-audit reconciliation

Source: `v2/out/dataset_recon.json`; ID lists in `v2/out/ids/*.txt`.

| Claim | Status | Evidence |
|---|---|---|
| 14,564 questions / 58,917 options / 499 PNGs | Confirmed | pack build, importer counts |
| 1,065 no-explanation records lacking the flag (3,923 total) | Confirmed | `ids/no_expl_missing_flag.txt` |
| 230 high-confidence records with answer-blocking flags | Confirmed | `ids/N2_high_conf_blocking_flag.txt` |
| 10 same-stem/options conflicting-key groups | Confirmed (24 records) | `ids/N3_conflicting_key_ids.txt` |
| 14 same-source duplicate groups | Confirmed (28 records; 61 exact-duplicate groups overall) | `ids/same_source_dup_ids.txt` |
| 1,572 stems overlapping seed | Confirmed for exact match; 1,839 under NFC/whitespace/case normalisation | `ids/seed_stem_overlap.txt` (normalised) |
| 34 figure notes without a crop | Confirmed | `ids/figure_note_no_figure.txt` |
| 52 non-contiguous topic runs | Confirmed (703 runs) | recon json |
| Two page-order regressions | **Corrected: three** (pdf 114→90, 658→656, 1014→990) | recon json |
| `pdf_page − printed_page` 13–41 | Confirmed (28 distinct offsets) | recon json |
| 686 suffixed IDs | Confirmed | `ids/id_with_suffix.txt` |
| 484 repeated page/sequence pairs | **Unresolved definition**: I get 403 pairs (printed page+seq or pdf page+seq) | recon json |
| 6,539 stems with sub/superscripts | **Unresolved definition**: 3,100 stems; 6,436 across stem+options+explanation (U+2070–209F, ², ³, ¹) | `ids/stem_unicode_sub_sup.txt` |
| 77 identical-option questions | Confirmed | `ids/identical_option_text.txt` |
| 19 extra continuation keys | Confirmed (`continued_from_pdf_page`, `explanation_continues_to_pdf_page`) | |
| 1 U+FFFD, 1 illegible, 31 unclear | Confirmed | `ids/u_fffd.txt`, `illegible.txt`, `unclear.txt` |
| 263 audit-only IDs absent from final | Confirmed; **260 have a same book/chapter/page/seq record in the final data** (remap), 3 do not | `ids/ledger_ids_absent_from_final.txt`, `absent_ids_unmapped.txt` |
| JSONL max pdf_page 1,023 vs ledger 1,027 | Confirmed; ledger pages 1024–1027 carry no questions (45 ledger pages have none) | recon json; cause [U] without the source PDF |
| 63 ledger-vs-final flag mismatches | Confirmed; 1 final flagged ID not in ledger | |
| Preliminary 14,212 eligible | Reproduced as the *loosest* tier only; see §4 | |
| README "7,997 flagged records" | **New: stale** — data has 8,261 | |
| Subject totals | **New: `subject` field has mixed labels** — `BIO` on 3,215 and `MATH` on 1,696 records alongside `Biology`/`Mathematics` | |
| Units | 736 in my hierarchy (earlier 734; difference is subsection handling) | `out/pack_fig.json` |

## 4. Dataset quality and answer readiness

Answer values: A–E keys on 14,366 records; `none` (no correct option) on 124; null on 74. No multi-answer keys.

Eligibility tiers (my definitions; a decision is still needed):

| Tier | Rule | Count |
|---|---|---:|
| E0 | explicit A–E key, answer confidence high, none of the five blocking flags | 14,212 |
| E1 | E0 minus N3 conflicts and N12 identical options (94 overlap) | 14,118 |
| E2 | E1 minus `possible_book_error`, `option_text_uncertain`, `option_text_possible_misprint`, `explanation_reasoning_error` | 13,998 |
| E3 | E2 minus any record with a figure or figure note | 13,492 |

Recommended practice-ready number once reviewed: **E2 at most**; E3 for a first text-only release. Nothing is "verified": all keys are printed source keys and stay `unverified`.

## 5. Figure and media audit

Sources: `v2/out/figure_audit.json`, `figure_metrics.json`, `figure_roles.json`, `figure_problem_ids.txt`, montages `sheet1…sheet4*.jpg`.

- 500 records have `figure=true`; 499 crops exist; **missing: `ASP-PHY2-C02-P131-SUST-02`** (flag `figure_not_visible_in_scan`) [P]. No extra or orphan files [P].
- 34 records carry a figure note with `figure=false` and no crop [P] (list in `figure_problem_ids.txt`, mostly Mathematics ch. 10 and similar).
- Two notes cite crops under old IDs not in the ZIP: `ASP-PHY1-C04-P038-PUST-04`→`…JUST-04.png`, `ASP-PHY1-C08-P082-PSTU-01`→`…GST-01.png` (stale after university remapping) [P].
- One byte-identical duplicate pair: `…P379-RU-02-T05.png` = `…P379-RU-02.png` [P].
- Format: 499 PNG, RGB, no alpha. Width min 60 / median 575 / p95 1,248 / max 1,920 px; median file 123,095 bytes; total **91,501,334 bytes** (gzip-9 90,472,201) [P]. Subject share: Chemistry 47.8 MB (158), Physics 21.1 MB (170), Mathematics 6.9 MB (69), Biology 6.3 MB (12).
- Roles (heuristic from note text and flags; defaults flagged `stem?`): explanation 174, explanation+stem 10, explanation+option 4, option 10, stem 9, **unclassified 293**. These need human review before placement [E].
- Visual inspection [P] (four montages rendered at 358 px mobile content width):
  - crops are page screenshots, not clean figures: they include adjacent question text, question numbers, clipped half-lines and banner artefacts;
  - a diagonal red third-party "ADMISSION STUFFS" watermark overlays many crops (the data itself carries `watermark_over_explanation` ×41 and `watermark_over_stem` ×16);
  - 179 crops render below 0.45 scale and 57 more at 0.45–0.6, so Bengali body text is unreadable without zoom; 40 crops are under 200 px wide (soft/upscaled; simple triangles remain readable);
  - 52 crops have low sharpness by my Laplacian proxy; my edge-contact clip heuristic (384 hits) is too noisy to trust and is not used.
- Option figures: the crops are whole-question regions, so they cannot be assigned to individual options without re-cropping [I].
- Size scenarios (measured sums, quality not visually validated): PNG optimise 88.1 MB; PNG 64-colour palette 38.2 MB; WebP lossless 52.1 MB; WebP q85 10.3 MB; WebP q85 max-width 1,280 9.9 MB; WebP q80 max-width 1,080 7.8 MB. Lossy WebP on formulas must be eye-checked first.
- **Needing crop correction/regeneration:** effectively all crops containing neighbouring text or watermark (not exactly enumerated; sample shown in montages). Exact IDs of the machine-detected problem classes are in `figure_problem_ids.txt`.

## 6. Current app architecture and importer compatibility

Real code, run with the real validator/importer (`src/services/libraryPackValidator.ts`, `libraryImporter.ts`) on fresh `node:sqlite` files through the app's own `createSqlDb` adapter [P]. The ASPECT data was mapped to LibraryPack v1 by an audit-only builder (`v2/build_pack.py`) preserving IDs and order, `unverified` statuses, licence `permission_pending`.

| Test | Result |
|---|---|
| Validate | valid, 0 errors, 102 warnings (rights + duplicate option text) |
| Install into fresh DB | 14,564 questions, 58,917 options, 736 units, 14,564 memberships, 14,564 source rows |
| `PRAGMA integrity_check` / FK violations | ok / 0 |
| Second identical install | 0 inserted, 14,564 skipped |
| Version bump with one edited question | 1 updated, 14,563 skipped; downgrade refused |
| Rollback (foreign-batch ID collision on the last question) | install refused; books/units/questions/publishers/batches/sources unchanged |
| Eligible (`ELIGIBLE_SQL`) | 0 (all unverified, as intended) |
| Review candidates (`REVIEW_CANDIDATE_SQL`) | **14,281**, because flags are not stored |

Field retention:
- **Lost:** `extraction_note` is non-null on **0/14,564** rows. The importer's `INSERT INTO questions` writes 13 columns and never sets `extraction_note`, `explanation_source` or `explanation_verification`, though the columns exist. The validator accepts unknown fields silently. Therefore flags, confidence, `pdf_page`, `seq`, `source_tag`, university, subsection and continuation keys are all dropped.
- **Kept:** ID, stem, options, key, explanation, topic/subject, printed page (as `page_number`), question number (parsed integer from `seq`), asset paths, unit membership with a position.
- **Transformed:** `seq` like `JU-01-2` becomes one integer; `subject` must be normalised (mixed `BIO`/`MATH` labels).
- Hierarchy is stored recursively with `sortOrder`; membership is leaf-only in my build. Navigation is depth-indented, not a collapsible TOC [I].
- Search is `q.text LIKE ?` only (no FTS in the schema) [P]. The app config already enables FTS in expo-sqlite (`enableFTS: true`).
- Figures: validator requires `assets/<namespace>/<file>.png|jpg|jpeg|webp`, at most 8 per item; a runtime path for downloaded file-URI images does not exist [I].
- Updates/versioning: monotonic `contentVersion`, idempotent, downgrade refused, user tables untouched [P]. Not tested: removal flow and bookmark/progress relationships on device [U].
- Not present: remote catalogue, downloader, reader progress/resume, text-size controls, page navigation [I].

## 7. APK, database and book size

| # | Scenario | Raw DB | Raw media | Compressed | APK/AAB | Basis |
|---|---|---:|---:|---:|---|---|
| 1 | Current app | 43,917,312 | — | seed ×2 in APK: 7,984,301 + 7,705,272 | **132,243,069 APK [P]** | measured |
| 2 | Master QB text in main seed, no figures | 68,915,200 (+24,997,888) | — | 12,180,789 gzip-9 per copy | about +4.2 MB per seed copy; about +8.5 MB with duplicate retained, about −3.5 MB vs today if duplicate removed | DB measured via real importer [P]; APK delta [E] |
| 3 | + original figures | same | 91,501,334 | about 90.5 MB | about +90 MB (PNG barely compresses) | media measured; APK [E] |
| 4 | + optimised figures | same | 7.8–10.3 MB (WebP) | about same | about +8–10 MB | media measured; quality unchecked; APK [E] |
| 5 | Standalone book DB, with FTS | 25,165,824 (no FTS) → 27,512,832 with contentless FTS5 (+2,347,008) | — | 4,364,787 gzip-9 (no FTS) | n/a | measured [P] |
| 6 | Standalone package with figures | 25–27.5 MB | 7.8–91.5 MB | about 12–95 MB | n/a | [E] from measured parts |
| 7 | Remote catalogue, thin APK | seed only (about 12.2 MB gz seed + RU-V) | — | — | APK about 116–124 MB if duplicate removed [E] | [E] |

Notes:
- Earlier direct-SQL candidates (B1 75.1 MB, B2 69.6 MB, B3 84.2 MB, standalone 31.5/33.9 MB) carry extra metadata and remain modelling only; the real importer produced the smaller figures above.
- Installed storage ≈ raw DB + raw media. Offline storage after download is the package size. Install timings on a Node 22 laptop: 1.3–1.4 s (not representative of phones); on-device first-install cost [U].
- Google Play limits (support.google.com/googleplay/android-developer/answer/9859372, fetched 2026-11-29): base module 500 MB, asset packs 1.5 GB each, 4 GB install-time total, 30 GB on-demand/fast-follow; one page also says apps above 200 MB show a non-blocking data warning and APK-format publishing keeps a legacy 100 MB APK limit. The current 132 MB APK is distributed as an EAS APK; whether Play/AAB is planned is [U]. Google's games guidance states that a 6 MB APK increase cut installs by about 1% (developer.android.com/games/optimize/apk-size) — a directional, not app-specific, figure.

### Duplicate seed packaging (proven chain)

1. `app.config.js` line `["expo-asset", { assets: ["./assets/content/content_seed.db"] }]`; the plugin's `withAssetsAndroid` copies any non-image/font/media extension into native `assets/`, giving `assets/content_seed.db` [P, plugin source read].
2. `src/content/bundledSeed.ts` loads `require("../../assets/content/content_seed.db")` through `Asset.fromModule(...).downloadAsync()` and `copyAsync`; Metro packages that as a resource, which appears as `res/wr.db` [P].
3. Both APK entries have the identical SHA-256 as the repo seed (`db7d5044…`) [P].
4. Expo's SQLite docs describe the `require()`/asset-ID route as the way to open an existing database (docs.expo.dev SQLite page, "Import an existing database"), supporting that the plugin copy is redundant [I]. Runtime non-use of the `assets/` copy is inferred, not device-tested [I]. Fix and measure in the implementation phase.

## 8. PostgreSQL and online/offline architecture

Facts from code [P/I]: about 220 SQL call sites; SQLite-specific `?` placeholders, `INSERT OR IGNORE`, `ATTACH`, `PRAGMA`, `IFNULL`, `strftime`, autoincrement, epoch-millisecond integers; the seed sync uses `ATTACH` of a bundled file. The `SqlDb` interface hides the driver, not the dialect.

References (fetched 2026-11-29):
- PostgreSQL row security docs (postgresql.org/docs/current/ddl-rowsecurity.html; site banner shows PostgreSQL 19 released 2026-11-19, supported 19/18/17/16/15): RLS is default-deny once enabled with no policy, policies combine with OR (permissive) or AND (restrictive), and owners/superusers/BYPASSRLS roles bypass it unless `FORCE ROW LEVEL SECURITY`. Supports per-user isolation of progress data in a server DB, and shows a privileged connection must never be exposed.
- PostgreSQL CREATE POLICY (postgresql.org/docs/19/sql-createpolicy.html): `USING` vs `WITH CHECK` semantics for read vs write isolation.
- Expo SQLite (docs.expo.dev/versions/latest/sdk/sqlite/): SQLite runs on device; existing DBs import through `assetSource`. There is no PostgreSQL client for the app; Postgres is reached only through a server.
- Expo FileSystem legacy (docs.expo.dev/versions/v58.0.0/sdk/filesystem-legacy/): `createDownloadResumable` with `pauseAsync`/`resumeAsync` and a savable snapshot support pause/resume across restarts; files live under `documentDirectory`/`cacheDirectory`.
- SQLite FTS5 (sqlite.org/fts5.html): included in the amalgamation since 3.9.0; `unicode61` is the default tokenizer. My run found Bengali tokens searchable (602 hits for `ভর`, 2 for `অ্যানথ্রাসিন`) with a contentless index [P]; stemming and conjunct-letter edge cases still need real-device queries [U].
- Google Play size limits page, as in §7.

Separation of concepts:
- **PostgreSQL content store** (server): editorial source of truth, publication workflow.
- **On-device SQLite**: offline storage and the practice engine. Never removed.
- **Remote content delivery**: immutable versioned book packages and figure assets over HTTPS (object storage/CDN).
- **User account/progress sync**: separate; only needed for multi-device continuity.

| Option | APK impact | Offline | Complexity | Verdict |
|---|---|---|---|---|
| A. Bundled SQLite only | grows with each book | yes | none | stops scaling; do only the duplicate-packaging fix |
| B. SQLite + downloadable versioned packages + static catalogue | smallest base | yes | moderate: package format, downloader, integrity hash, importer upgrade | **recommended first** |
| C. PostgreSQL publishing + HTTPS API + device SQLite packages | same as B | yes | high: server, auth, publish pipeline, ops | adopt when an editorial workflow or rights/entitlement checks need a backend |
| D. C + user-data sync | same | yes | highest: conflict rules, migrations, RLS, privacy | only for cross-device progress; define merge rules first |

Quantification [E]: moving the content store to Postgres means rewriting or isolating about 220 call sites for dialect (placeholders `$1`, `ON CONFLICT` rather than `INSERT OR IGNORE`, no `ATTACH`/`PRAGMA`, `COALESCE`, timestamps), converting types (epoch ms to `timestamptz` or `bigint`, integer booleans) and adding a service boundary. This is a multi-week effort and is **not required** for downloadable books. PostgreSQL does **not** shrink the APK; removing bundled content does.

Security boundary: never ship database credentials or service-role secrets in the APK; the app talks only to an API that enforces authorisation; user-data tables get RLS keyed on the authenticated user, with the API role not owning the tables.

## 9. Rights and source fidelity

- **Edition and rights: unresolved at audit time [U]; distribution permission since confirmed by the owner (2026-11-29). The scan-watermark observation below is kept as a provenance note, not a contradiction of that attestation.** The source PDF is not on this machine, the existing RU-V ASPECT attestation covers a different publication, and the data's own flags and my montages show a third-party "ADMISSION STUFFS" watermark on scans, suggesting the scan came from a redistributed copy. A rights holder, written permission or licence for this Science Master QB edition is required before distribution. The prototype pack is therefore `permission_pending`, which the validator treats as informational; **the gating decision must be explicit, not left to that warning**.
- Source fidelity: IDs, order, tags, printed/PDF pages are intact in the JSONL but not in the app database (§6). 11 printed pages are missing in the scan itself and printed page 417 was not extracted (per README).

## 10. Risk register

| ID | Risk | Severity | Student impact | Blocks import? |
|---|---|---|---|---|
| R1 | Rights/edition unverified; third-party watermark | Critical | legal/takedown; whole book | Yes (distribution) |
| R2 | Importer drops flags/provenance; 14,281 candidates ungated | High | wrong or disputed keys in scored practice | Yes (scored practice) |
| R3 | 230 high-confidence+blocking, 10 conflict groups, 77 identical-option items | High | incorrect keys | Yes for those items |
| R4 | Figure crops contain neighbouring text/watermark; unreadable at mobile width; 293 roles unknown; option crops not per-option | High | confusing/leaking content | Yes for figure questions |
| R5 | 1,065 missing no-explanation flags; 3,923 with no explanation | Medium | silent empty explanations | No (flag/derive) |
| R6 | Duplicate seed in APK (about 15.7 MB compressed) | Medium | download/storage | No |
| R7 | Mixed `subject` labels; 52 non-contiguous topics; 3 page regressions | Medium | wrong grouping/order | Fix in mapping |
| R8 | 1,572 exact (1,839 normalised) overlaps with seed | Medium | duplicate questions across books | No; dedupe policy |
| R9 | 263 ledger IDs missing (260 remappable) | Low | audit trail only | No |
| R10 | Unicode subscript/superscript rendering | Low–Medium | formula display | Device test |
| R11 | No downloader/reader/TOC/FTS | n/a | feature gap | Implementation phase |
| R12 | Missing printed pages (11) and 417 | Medium | incomplete coverage | Disclose |

## 11. Final import-readiness disposition

**Not import-ready.** Safe now: nothing to import. Ready for the implementation phase to start: schema/importer design, packaging fix, figure pipeline, downloader. Gates before any import: R1, R2, R3, R4 closed.

## 12. Independent implementation roadmap (next, separate phase)

1. **Rights and source gate** — obtain the source PDF and written rights; decide watermark-free sourcing. Output: signed rights record.
2. **Data fixes** — normalise `subject` in the mapping (keep raw), add the missing explanation flag by derivation (not by editing questions), resolve N2/N3/N12 and the 260/3 ID remap; fix stale figure-note crop paths; produce a reviewed eligibility tier.
3. **Schema/importer v15** — persist provenance (a `question_provenance` table or JSON column: pdf_page, printed_page, seq, source_tag, university, flags, confidence, extraction_note, subsection, continuation keys) and gate practice from flags; make the validator reject unknown or lost fields; per-option figure support.
4. **Packaging** — drop the redundant expo-asset entry, rebuild, measure APK delta and cold start on a device.
5. **Figures** — re-crop without watermark/neighbours, classify roles by review, convert (WebP, ≥1,200 px for text-heavy), render file-URI assets, zoom/pinch.
6. **Book package + catalogue (architecture B)** — immutable versioned package (DB + media + manifest with SHA-256), static JSON catalogue, resumable download, verify-then-import, update/remove/rollback.
7. **Reader/TOC/search** — collapsible TOC for 736 units, FTS5 index, printed-page navigation, progress/resume, text size.
8. **Optional** — Postgres publishing backend (C), then sync (D) if needed.

## 13. Acceptance criteria and gates

- P1: signed rights evidence; no watermark in shipped crops.
- P2: every audit list in `v2/out/ids/` dispositioned; E2 count reproducible by script; no key-blocked item in scored practice.
- P3: round-trip test proves every provenance field survives import and export; existing tests pass; migration idempotent.
- P4: new APK size measured and compared with 132,243,069; seed present once; app starts and Library opens on a device.
- P5: visual check on a phone: formulas/graphs legible at 358 px logical width; each figure shows only its own question.
- P6: package hash mismatch refused; interrupted download resumes; update keeps bookmarks/progress; removal frees storage.
- P7: Bengali FTS queries return expected hits; TOC and page jump verified on a device.
- Each phase: `npm run typecheck`, relevant node tests, `git diff --check`. The long full suite was **not** run in this audit; the owner asked to be asked first.

## 14. Unresolved items and evidence

| Item | Evidence path |
|---|---|
| Rights/edition; source PDF absent | none on disk; §9 |
| Page 1024–1027 and 45 ledger pages without questions | `v2/out/dataset_recon.json` |
| 484 / 6,539 earlier counts not reproduced | `v2/out/dataset_recon.json` |
| 293 unclassified figure roles; option-figure placement | `v2/out/figure_roles.json` |
| Lossy WebP quality on formulas | not tested |
| On-device import time, APK delta, Bengali FTS quality | not measured (Hermes `SIGILL`, no device run) |
| Whether Play/AAB distribution is planned | owner |
| Eligibility tier choice (E1/E2/E3) | `v2/out/dataset_recon.json` |

Evidence index: `v2/out/figure_audit.json`, `figure_problem_ids.txt`, `figure_metrics.json`, `figure_roles.json`, `sheet1…4*.jpg`, `dataset_recon.json`, `ids/`, `importer_run_fresh_fig.json`, `importer_run_seedcopy_fig.json`, `rollback_fts.json`, `pack_fig.json`, `pack_nofig.json`; earlier: `out/02_apk.txt`, `out/dataset_audit.json`, `report_s3_s5.md`, `report_s4_s7.md`, `report_s9_s11.md`.


## Owner decision addendum — original figure recreation (2026-11-29)

After reviewing this audit, the owner decided that the supplied 499 extracted PNG crops must **not** be imported into the app, bundled seed or downloadable book package. The owner prefers independently created, app-native visuals based on the educational concepts and required information, especially because the audit identifies 174 explanation-only figures plus additional mixed explanation roles.

This decision supersedes roadmap item 5's earlier suggestion to re-crop/correct the supplied images for this ASPECT Master QB edition. The implementation direction is now:

- Exclude all original extracted PNG crops from app/package assets. Keep them only in the external audit evidence archive where permitted.
- Recreate needed diagrams independently; do not trace, reuse, recolour, crop or remove watermarks from the source images.
- Prioritise explanation-only and mixed explanation visuals. Classify the 293 heuristic `stem?` records before deciding whether a visual is needed.
- Prefer clean vector/app-native diagrams and structured math for graphs, geometry, circuits, chemistry structures and formula-heavy content. Any generated visual must be checked for scientific accuracy and rendered at mobile width.
- Do not fabricate a diagram where essential labels, dimensions or geometry cannot be established from the question/explanation; require source-PDF/manual review and keep the item unresolved.

The full creation rules and acceptance criteria are recorded in `docs/audits/ASPECT_MASTER_QB_2026_FIGURE_RECREATION_POLICY_2026-11-29.md`.

**This does not clear the book's rights blocker.** Independently recreating figures does not grant redistribution rights for the question text, explanations, underlying publication or compilation. The final disposition remains **NOT IMPORT-READY** until rights, provenance/flag retention, answer-key blockers and visual correctness gates are addressed.

No figures were generated or imported in this documentation update; no app code, pack, seed, version or build was changed.
