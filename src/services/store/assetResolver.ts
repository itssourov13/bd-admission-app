// Dynamic figure resolution for Store-installed content (docs/store/RUNTIME.md). Pure: the device supplies `uriOf`.
// Question text references figures by asset path ("assets/lokkho/<id>.png"). Bundled overlay figures resolve through the static Metro
// registry (content/questionAssets.ts); everything the Store installed resolves here, from the SQLite key -> sha256 map to the
// content-addressed file in app-private storage. Shared figures are one file referenced by several offers: the map is rebuilt from the
// remaining installed offers' links, so removing/updating one offer can never drop a file another offer still references.
import type { ObjectExt } from "./types.ts";

export interface DynamicAssetEntry { key: string; sha256: string; ext: ObjectExt; bytes?: number }
export interface DynamicAssetSource { uri: string }

/** Formats React Native's <Image> can decode from a file URI. SVG figures are not renderable that way and stay "missing" (never blank). */
const RENDERABLE: ReadonlySet<ObjectExt> = new Set<ObjectExt>(["webp", "png", "jpg"]);

export interface AssetResolver {
  /** Replaces the whole map (atomically, one revision bump). */
  setIndex(entries: readonly DynamicAssetEntry[]): void;
  /** Source for an asset path, or null when it is not installed, not renderable or its file is gone. */
  resolve(key: string): DynamicAssetSource | null;
  has(key: string): boolean;
  /** An <Image> failed to load this key's file: treat it as missing until the index is rebuilt (after a re-download). */
  markBroken(key: string): void;
  subscribe(listener: () => void): () => void;
  /** Changes whenever the visible resolution could change (index replaced or a file marked broken). */
  getRevision(): number;
  size(): number;
}

export function createAssetResolver(deps: { uriOf(entry: { sha256: string; ext: ObjectExt; bytes?: number }): string | null }): AssetResolver {
  let index = new Map<string, DynamicAssetEntry>();
  const broken = new Set<string>();
  const listeners = new Set<() => void>();
  let revision = 0;
  const bump = () => { revision++; for (const l of [...listeners]) { try { l(); } catch { /* a faulty subscriber must not break rendering */ } } };
  return {
    setIndex(entries) {
      const next = new Map<string, DynamicAssetEntry>();
      for (const e of entries) next.set(e.key, e);
      index = next;
      broken.clear();
      bump();
    },
    resolve(key) {
      const e = index.get(key);
      if (!e || broken.has(key) || !RENDERABLE.has(e.ext)) return null;
      const uri = deps.uriOf(e);
      return uri ? { uri } : null;
    },
    has(key) { return this.resolve(key) !== null; },
    markBroken(key) { if (index.has(key) && !broken.has(key)) { broken.add(key); bump(); } },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getRevision: () => revision,
    size: () => index.size
  };
}
