// Active brand registry: one module-level, observable holder (pure: no React Native). The app renders from this; the Store runtime replaces it
// when a newer registry has been verified and persisted, and startup restores it from SQLite. It always holds *something* (the seed), so
// every screen can resolve a university or publisher synchronously, online or offline.
import { createBrandResolver, type BrandDocument, type BrandIdentityRecord, type BrandResolver } from "../../services/store/brand.ts";
import type { ObjectExt } from "../../services/store/types.ts";
import type { LogoAsset } from "./logoAsset.ts";
import { SEED_BRAND_DOCUMENT } from "./seedRegistry.ts";

type Listener = () => void;
let resolver: BrandResolver = createBrandResolver(SEED_BRAND_DOCUMENT);
let revision = 0;
const listeners = new Set<Listener>();
const broken = new Set<string>();
let fileUri: ((ref: { sha256: string; ext: ObjectExt; bytes: number }) => string | null) | null = null;

const bump = () => { revision++; for (const l of [...listeners]) { try { l(); } catch { /* a faulty subscriber must not break rendering */ } } };

export const getBrand = (): BrandResolver => resolver;
export const getBrandRevision = (): number => revision;
export function subscribeBrand(l: Listener): () => void { listeners.add(l); return () => { listeners.delete(l); }; }

/** Replaces the active registry (null restores the seed). Clears "broken logo" marks: a new registry may carry a repaired file. */
export function setBrandDocument(doc: BrandDocument | null): void {
  resolver = createBrandResolver(doc ?? SEED_BRAND_DOCUMENT);
  broken.clear();
  bump();
}

/** The device installs this (deviceObjectStorage.uriOf); tests inject their own. */
export function setBrandFileUriResolver(fn: typeof fileUri): void { fileUri = fn; bump(); }

/** A logo file failed to render (corrupt / undecodable): fall back to the identity monogram until a valid registry/file is loaded. */
export function markBrandLogoBroken(sha256: string): void { if (!broken.has(sha256)) { broken.add(sha256); bump(); } }

const FILE_EXTS: readonly string[] = ["png", "webp", "jpg", "svg"];

/**
 * Artwork for an identity: only a hash-verified Store-delivered file is rendered. A missing, unavailable or broken logo returns undefined;
 * the caller displays a monogram. No university/publisher artwork is bundled in the APK. Never throws.
 */
export function resolveLogoAsset(identity: BrandIdentityRecord | null, brand: BrandResolver = resolver): LogoAsset | undefined {
  if (!identity) return undefined;
  const rec = brand.logo(identity.logo);
  if (!rec || !fileUri || !FILE_EXTS.includes(rec.object.ext) || broken.has(rec.object.sha256)) return undefined;
  try {
    const uri = fileUri(rec.object);
    return uri ? { kind: "file", uri, ext: rec.object.ext as "png" | "webp" | "jpg" | "svg", sha256: rec.object.sha256 } : undefined;
  } catch { return undefined; }
}
