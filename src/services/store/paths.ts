import { sha256Hex } from "../sha256.ts";
import { STORE_API_PREFIX, type ObjectRef, type StoreManifest } from "./types.ts";

export const SHA256_RE = /^[0-9a-f]{64}$/;
export const OFFER_ID_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;
/** Asset keys are relative POSIX-style paths: no traversal, no absolute paths, no odd characters. */
export const ASSET_KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/;

export function isSafeAssetKey(key: unknown): key is string {
  return typeof key === "string" && key.length <= 240 && ASSET_KEY_RE.test(key) && !key.split("/").some((part) => part === "." || part === "..");
}

/** Relative URL path of an object; derived only from the hash and extension so a catalogue cannot point elsewhere. */
export function objectPath(ref: Pick<ObjectRef, "sha256" | "ext">): string {
  return `${STORE_API_PREFIX}/objects/${ref.sha256.slice(0, 2)}/${ref.sha256}.${ref.ext}`;
}

export function manifestPath(offerId: string, version: number): string {
  return `${STORE_API_PREFIX}/manifests/${offerId}@${version}.json`;
}

export const CATALOGUE_PATH = `${STORE_API_PREFIX}/catalogue.json`;

/** Stable content identity of a manifest's payload: equal fingerprints mean the installed content is identical. */
export function computeFingerprint(manifest: Pick<StoreManifest, "offerKind" | "packs" | "archive" | "libraryPack" | "assets"> & { book?: StoreManifest["book"] } & { legacyRemap?: StoreManifest["legacyRemap"]; overlay?: StoreManifest["overlay"] }): string {
  const lines: string[] = [];
  for (const p of manifest.packs) lines.push(`pack|${p.batchId}|${p.signature}|${p.object.sha256}`);
  if (manifest.archive) lines.push(`book|${manifest.archive.bookId}|${manifest.archive.contentVersion}|${manifest.archive.object.sha256}`);
  if (manifest.book) lines.push(`bookparts|${manifest.book.bookId}|${manifest.book.contentVersion}|${manifest.book.manifest.sha256}`);
  if (manifest.libraryPack) lines.push(`lib|${manifest.libraryPack.bookId}|${manifest.libraryPack.contentVersion}|${manifest.libraryPack.object.sha256}`);
  if (manifest.legacyRemap) lines.push(`remap|${manifest.legacyRemap.id}|${manifest.legacyRemap.signature}|${manifest.legacyRemap.object.sha256}`);
  if (manifest.overlay) lines.push(`overlay|${manifest.overlay.overlayId}|${manifest.overlay.bookId}|${manifest.overlay.contentVersion}|${manifest.overlay.object.sha256}`);
  for (const a of manifest.assets) lines.push(`asset|${a.key}|${a.object.sha256}`);
  lines.sort();
  return sha256Hex(`${manifest.offerKind}\n${lines.join("\n")}`);
}

/** Compares dotted numeric versions ("0.1.15" vs "0.2.0"). Non-numeric parts compare as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}
