/**
 * Shared contract between the build-time seed generator (scripts/build-content.mjs) and the runtime sync
 * (src/services/seedSync.ts). No React Native imports.
 *
 * The seed database is a SQLite file produced by running the real migrations and the real importer over all bundled
 * question packs, plus three small metadata tables. It is shipped as an app asset and materialized as a disposable
 * sidecar; runtime SQL reads from it and copies content rows into the user's database. It is never copied over or merged
 * file-wise into the user's primary database, and runtime code never writes to the seed sidecar.
 */

/**
 * Compatibility policy: the format number changes whenever the seed's table layout (SEED_META_DDL / the content schema it is built
 * with) or the way the runtime reads it changes. The runtime (seedSync.verifySeed) and the build tool (build-content --check/--ensure)
 * both compare it exactly, so a stale seed is never silently accepted: the app refuses it with a clear error and the build
 * regenerates it. The format is part of seedId, so a bump also changes the manifest fingerprint.
 *   1 = packs + replace-papers metadata.
 *   2 = adds the seed_legacy_remap table, manifest.legacyRemaps and the v14 question provenance columns (JU collection replacement).
 */
export const SEED_FORMAT = 2;

/** Metadata tables added to the seed database. User-owned tables exist in the seed (same schema) but stay empty and are never read. */
export const SEED_META_DDL = `
CREATE TABLE seed_meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
CREATE TABLE seed_packs (
  batch_id TEXT PRIMARY KEY NOT NULL,
  ordinal INTEGER NOT NULL,
  pack_signature TEXT NOT NULL,
  question_count INTEGER NOT NULL
);
CREATE TABLE seed_replace_papers (
  batch_id TEXT NOT NULL,
  paper_id TEXT NOT NULL,
  PRIMARY KEY (batch_id, paper_id)
);
-- Legacy question-id replacement maps bundled with the app (see services/legacyCutover.ts). Empty when none is bundled.
CREATE TABLE seed_legacy_remap (
  remap_set TEXT NOT NULL,
  old_question_id TEXT NOT NULL,
  new_question_id TEXT NOT NULL,
  PRIMARY KEY (remap_set, old_question_id)
);
`;

export interface BundledPackEntry {
  batchId: string;
  /** `packSignature()` of the pack file; identical to what the importer stores in `question_batches.pack_signature`. */
  signature: string;
  questions: number;
  /**
   * Set only for a bundled LibraryPack (a publisher book / question bank). Its batch id is `lib-<bookId>`; besides the shared
   * question rows, startup sync also copies the publisher, book, unit tree and unit membership. University packs omit this.
   */
  libraryBookId?: string;
}

/** Small, JS-bundled description of the seed. Lets startup decide what is pending without touching the seed file. */
export interface ContentManifest {
  seedFormat: number;
  /** Fingerprint of the format + ordered pack signatures. Stored inside the seed so a mismatched asset is detected. */
  seedId: string;
  /**
   * Bundle policy this build was generated with. "none" (shipped): the APK carries no university collection or book, a fresh install
   * starts empty and content arrives through the Store (docs/store/ARCHITECTURE.md). "all": everything is bundled (development, tests,
   * benchmarks). Absent = "all" (manifests generated before the Store existed).
   */
  bundle?: "none" | "all";
  packs: readonly BundledPackEntry[];
  /** Legacy question-id replacement maps carried by the seed: set id, row count and a content fingerprint. Verified at sync time. */
  legacyRemaps?: readonly LegacyRemapEntry[];
}

export interface LegacyRemapEntry {
  id: string;
  rows: number;
  /** Fingerprint of the ordered (old,new) pairs. */
  signature: string;
}

/** Fingerprint of an ordered list of (old, new) question-id pairs. */
export function legacyRemapSignature(rows: readonly (readonly [string, string])[]): string {
  const payload = rows.map((r) => r[0] + ">" + r[1]).join("\n");
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < payload.length; i++) {
    const c = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0") + payload.length.toString(16);
}

/** Stable, dependency-free fingerprint (FNV-1a style, two lanes) of the seed's logical content. */
export function computeSeedId(packs: readonly BundledPackEntry[], format: number = SEED_FORMAT, legacyRemaps: readonly LegacyRemapEntry[] = []): string {
  // Remap sets are appended only when present, so a seed without them keeps its existing id.
  const payload = `${format}\n` + packs.map((p) => `${p.batchId}|${p.signature}|${p.questions}`).join("\n")
    + legacyRemaps.map((r) => `\nremap|${r.id}|${r.rows}|${r.signature}`).join("");
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < payload.length; i++) {
    const c = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0") + payload.length.toString(16);
}
