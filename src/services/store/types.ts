// Store contracts (docs/store/ARCHITECTURE.md). Pure types + constants: no React Native, no I/O.
// A published Store is a static, signed, content-addressed tree:
//   <base>/v1/catalogue.json                      signed envelope -> catalogue (offers)
//   <base>/v1/manifests/<offerId>@<version>.json  manifest of one offer version (verified by manifestSha256 from the catalogue)
//   <base>/v1/objects/<aa>/<sha256>.<ext>         immutable objects: question packs, book archives, figures

export const STORE_FORMAT = 1;
export const STORE_API_PREFIX = "v1";

export type OfferKind = "university_collection" | "publisher_book";
export type OfferStatus = "available" | "coming_soon" | "unavailable";
export type OfferCategory = "varsity" | "medical" | "engineering" | "books";
export type ObjectExt = "json" | "zip" | "webp" | "png" | "jpg" | "svg";

export const OFFER_KINDS: readonly OfferKind[] = ["university_collection", "publisher_book"];
export const OFFER_STATUSES: readonly OfferStatus[] = ["available", "coming_soon", "unavailable"];
export const OFFER_CATEGORIES: readonly OfferCategory[] = ["varsity", "medical", "engineering", "books"];
export const OBJECT_EXTS: readonly ObjectExt[] = ["json", "zip", "webp", "png", "jpg", "svg"];

/** An immutable, content-addressed file. Its URL is derived from sha256 + ext, never taken from the catalogue. */
export interface ObjectRef {
  sha256: string;
  bytes: number;
  ext: ObjectExt;
}

export interface LocalizedText {
  en: string;
  bn: string;
}

export interface ManifestRef {
  sha256: string;
  bytes: number;
}

/** One offer as listed in the catalogue (metadata only; never question content). */
export interface CatalogueOffer {
  offerId: string;
  offerKind: OfferKind;
  status: OfferStatus;
  category: OfferCategory;
  title: LocalizedText;
  subtitle?: LocalizedText;
  description?: LocalizedText;
  /** Ordering hint within a section (ascending). */
  sortOrder: number;
  /** Monotonic integer; a higher number than the installed version means an update. Absent for coming_soon. */
  version?: number;
  /** Hash of the manifest file. Absent for coming_soon / unavailable offers. */
  manifest?: ManifestRef;
  /** Content identity of the manifest (equal fingerprints = identical installed content). Lets the app tell an adopted pre-Store copy from an update. */
  fingerprint?: string;
  questionCount: number;
  packCount: number;
  totalBytes: number;
  assetCount: number;
  institutionIds: string[];
  access: "public";
  updatedAt?: string;
}

export interface StoreCatalogue {
  format: typeof STORE_FORMAT;
  type: "store-catalogue";
  /** Monotonic; the client refuses to go backwards (rollback protection). */
  catalogueVersion: number;
  generatedAt: string;
  offers: CatalogueOffer[];
}

export interface SignatureBlock {
  alg: "ed25519";
  keyId: string;
  /** base64 of the 64-byte detached signature over the UTF-8 bytes of `payload`. */
  sig: string;
}

/** What catalogue.json contains: the exact signed text plus its signature. The text is signed as-is (no re-canonicalisation). */
export interface SignedEnvelope {
  format: typeof STORE_FORMAT;
  type: "store-envelope";
  payload: string;
  signature?: SignatureBlock;
}

export interface PackPart {
  batchId: string;
  /** packSignature() of the pack JSON: how the client detects a changed pack and verifies the import. */
  signature: string;
  questionCount: number;
  paperIds: string[];
  object: ObjectRef;
}

export interface AssetPart {
  /** The asset path key the question text uses (e.g. "aspect-master-qb-2026/fig-001.webp"). */
  key: string;
  object: ObjectRef;
}

export interface BookArchivePart {
  bookId: string;
  packageId: string;
  contentVersion: number;
  object: ObjectRef;
}

/** A publisher book delivered as a LibraryPack JSON (installed with installLibraryPack). Used when no Format-2 ZIP exists for the book. */
export interface LibraryPackPart {
  bookId: string;
  contentVersion: number;
  questionCount: number;
  object: ObjectRef;
}

/** Question-id replacement pairs ([old, new][]) that the installer applies after the offer's packs are in (JU legacy collection cutover). */
export interface LegacyRemapPart {
  /** Remap set id; must match a LegacyCutoverSpec known to the app. */
  id: string;
  rows: number;
  /** legacyRemapSignature() of the ordered pairs. */
  signature: string;
  /** JSON `{ "id": string, "rows": [old, new][] }`. */
  object: ObjectRef;
}

export interface ManifestCounts {
  packs: number;
  questions: number;
  papers: number;
  assets: number;
  assetBytes: number;
  totalBytes: number;
}

export interface StoreManifest {
  format: typeof STORE_FORMAT;
  type: "store-manifest";
  offerId: string;
  offerKind: OfferKind;
  version: number;
  /** sha256 over the sorted (batchId|signature) / archive / asset (key|sha256) lines; equal fingerprints = identical content. */
  fingerprint: string;
  generatedAt: string;
  minAppVersion?: string;
  packs: PackPart[];
  archive?: BookArchivePart;
  libraryPack?: LibraryPackPart;
  legacyRemap?: LegacyRemapPart;
  assets: AssetPart[];
  counts: ManifestCounts;
}

/** Trusted publisher key (public half only). Configured at build time. */
export interface TrustedKey {
  keyId: string;
  /** base64 of the 32-byte Ed25519 public key. */
  publicKey: string;
}

export interface Validation<T> {
  ok: boolean;
  value: T | null;
  errors: string[];
}

export const MAX_OBJECT_BYTES = 256 * 1024 * 1024;
export const MAX_ASSETS_PER_OFFER = 20000;
export const MAX_PACKS_PER_OFFER = 2000;
export const MAX_OFFERS = 500;
