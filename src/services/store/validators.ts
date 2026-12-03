import {
  MAX_ASSETS_PER_OFFER, MAX_OBJECT_BYTES, MAX_OFFERS, MAX_PACKS_PER_OFFER, OBJECT_EXTS, OFFER_CATEGORIES, OFFER_KINDS, OFFER_STATUSES, STORE_FORMAT,
  type CatalogueOffer, type LocalizedText, type ObjectExt, type ObjectRef, type StoreCatalogue, type StoreManifest, type Validation
} from "./types.ts";
import { ASSET_KEY_RE, OFFER_ID_RE, SHA256_RE, computeFingerprint, isSafeAssetKey } from "./paths.ts";

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => v !== null && typeof v === "object" && !Array.isArray(v);
const isInt = (v: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const IMAGE_EXTS: readonly ObjectExt[] = ["webp", "png", "jpg", "svg"];

function localized(v: unknown, path: string, errors: string[], required: boolean): LocalizedText | undefined {
  if (v === undefined && !required) return undefined;
  if (!isRec(v) || typeof v.en !== "string" || typeof v.bn !== "string" || (required && (v.en.trim() === "" || v.bn.trim() === "")) || v.en.length > 600 || v.bn.length > 600) {
    errors.push(`${path}: expected { en, bn } non-empty strings (max 600 chars)`);
    return undefined;
  }
  return { en: v.en, bn: v.bn };
}

function objectRef(v: unknown, path: string, errors: string[], allowed: readonly ObjectExt[]): ObjectRef | null {
  if (!isRec(v)) { errors.push(`${path}: expected an object reference`); return null; }
  let ok = true;
  if (typeof v.sha256 !== "string" || !SHA256_RE.test(v.sha256)) { errors.push(`${path}.sha256: expected 64 lowercase hex characters`); ok = false; }
  if (!isInt(v.bytes, 0, MAX_OBJECT_BYTES)) { errors.push(`${path}.bytes: expected an integer 0..${MAX_OBJECT_BYTES}`); ok = false; }
  if (typeof v.ext !== "string" || !(OBJECT_EXTS as readonly string[]).includes(v.ext) || !(allowed as readonly string[]).includes(v.ext)) {
    errors.push(`${path}.ext: expected one of ${allowed.join(", ")}`); ok = false;
  }
  return ok ? { sha256: v.sha256 as string, bytes: v.bytes as number, ext: v.ext as ObjectExt } : null;
}

export function validateCatalogue(input: unknown): Validation<StoreCatalogue> {
  const errors: string[] = [];
  if (!isRec(input)) return { ok: false, value: null, errors: ["catalogue: expected an object"] };
  if (input.format !== STORE_FORMAT) errors.push(`catalogue.format: unsupported (expected ${STORE_FORMAT})`);
  if (input.type !== "store-catalogue") errors.push("catalogue.type: expected 'store-catalogue'");
  if (!isInt(input.catalogueVersion, 1)) errors.push("catalogue.catalogueVersion: expected a positive integer");
  if (typeof input.generatedAt !== "string" || Number.isNaN(Date.parse(input.generatedAt))) errors.push("catalogue.generatedAt: expected an ISO date");
  if (!Array.isArray(input.offers)) { errors.push("catalogue.offers: expected an array"); return { ok: false, value: null, errors }; }
  if (input.offers.length > MAX_OFFERS) errors.push(`catalogue.offers: more than ${MAX_OFFERS} offers`);

  const offers: CatalogueOffer[] = [];
  const seen = new Set<string>();
  input.offers.forEach((raw, i) => {
    const p = `offers[${i}]`;
    if (!isRec(raw)) { errors.push(`${p}: expected an object`); return; }
    const before = errors.length;
    if (typeof raw.offerId !== "string" || !OFFER_ID_RE.test(raw.offerId)) errors.push(`${p}.offerId: expected lowercase letters, digits and dashes`);
    else if (seen.has(raw.offerId)) errors.push(`${p}.offerId: duplicate ${raw.offerId}`);
    else seen.add(raw.offerId);
    if (!(OFFER_KINDS as readonly unknown[]).includes(raw.offerKind)) errors.push(`${p}.offerKind: unknown`);
    if (!(OFFER_STATUSES as readonly unknown[]).includes(raw.status)) errors.push(`${p}.status: unknown`);
    if (!(OFFER_CATEGORIES as readonly unknown[]).includes(raw.category)) errors.push(`${p}.category: unknown`);
    if (raw.access !== "public") errors.push(`${p}.access: only 'public' is supported by this app version`);
    const title = localized(raw.title, `${p}.title`, errors, true);
    const subtitle = localized(raw.subtitle, `${p}.subtitle`, errors, false);
    const description = localized(raw.description, `${p}.description`, errors, false);
    if (!isInt(raw.sortOrder, 0, 1_000_000)) errors.push(`${p}.sortOrder: expected a non-negative integer`);
    for (const f of ["questionCount", "packCount", "totalBytes", "assetCount"] as const) if (!isInt(raw[f])) errors.push(`${p}.${f}: expected a non-negative integer`);
    if (!Array.isArray(raw.institutionIds) || !raw.institutionIds.every((x) => typeof x === "string" && x.length > 0 && x.length <= 80)) errors.push(`${p}.institutionIds: expected an array of strings`);
    const installable = raw.status === "available";
    let manifest: CatalogueOffer["manifest"];
    if (installable) {
      if (!isInt(raw.version, 1)) errors.push(`${p}.version: required (positive integer) for an available offer`);
      if (!isRec(raw.manifest) || typeof raw.manifest.sha256 !== "string" || !SHA256_RE.test(raw.manifest.sha256) || !isInt(raw.manifest.bytes, 1, 64 * 1024 * 1024)) errors.push(`${p}.manifest: required { sha256, bytes } for an available offer`);
      else manifest = { sha256: raw.manifest.sha256, bytes: raw.manifest.bytes as number };
    } else if (raw.manifest !== undefined && !isRec(raw.manifest)) errors.push(`${p}.manifest: malformed`);
    if (raw.fingerprint !== undefined && (typeof raw.fingerprint !== "string" || !SHA256_RE.test(raw.fingerprint))) errors.push(`${p}.fingerprint: expected sha256 hex`);
    if (raw.updatedAt !== undefined && (typeof raw.updatedAt !== "string" || Number.isNaN(Date.parse(raw.updatedAt)))) errors.push(`${p}.updatedAt: expected an ISO date`);
    if (errors.length === before && title) {
      offers.push({
        offerId: raw.offerId as string, offerKind: raw.offerKind as CatalogueOffer["offerKind"], status: raw.status as CatalogueOffer["status"], category: raw.category as CatalogueOffer["category"],
        title, ...(subtitle ? { subtitle } : {}), ...(description ? { description } : {}), sortOrder: raw.sortOrder as number,
        ...(isInt(raw.version, 1) ? { version: raw.version } : {}), ...(manifest ? { manifest } : {}), ...(typeof raw.fingerprint === "string" ? { fingerprint: raw.fingerprint } : {}),
        questionCount: raw.questionCount as number, packCount: raw.packCount as number, totalBytes: raw.totalBytes as number, assetCount: raw.assetCount as number,
        institutionIds: raw.institutionIds as string[], access: "public", ...(typeof raw.updatedAt === "string" ? { updatedAt: raw.updatedAt } : {})
      });
    }
  });
  if (errors.length > 0) return { ok: false, value: null, errors };
  return { ok: true, value: { format: STORE_FORMAT, type: "store-catalogue", catalogueVersion: input.catalogueVersion as number, generatedAt: input.generatedAt as string, offers }, errors };
}

export interface ManifestExpectations {
  offerId?: string;
  version?: number;
}

export function validateManifest(input: unknown, expect: ManifestExpectations = {}): Validation<StoreManifest> {
  const errors: string[] = [];
  if (!isRec(input)) return { ok: false, value: null, errors: ["manifest: expected an object"] };
  if (input.format !== STORE_FORMAT) errors.push(`manifest.format: unsupported (expected ${STORE_FORMAT})`);
  if (input.type !== "store-manifest") errors.push("manifest.type: expected 'store-manifest'");
  if (typeof input.offerId !== "string" || !OFFER_ID_RE.test(input.offerId)) errors.push("manifest.offerId: invalid");
  if (expect.offerId !== undefined && input.offerId !== expect.offerId) errors.push(`manifest.offerId: expected ${expect.offerId}`);
  if (!(OFFER_KINDS as readonly unknown[]).includes(input.offerKind)) errors.push("manifest.offerKind: unknown");
  if (!isInt(input.version, 1)) errors.push("manifest.version: expected a positive integer");
  if (expect.version !== undefined && input.version !== expect.version) errors.push(`manifest.version: expected ${expect.version}`);
  if (typeof input.fingerprint !== "string" || !SHA256_RE.test(input.fingerprint)) errors.push("manifest.fingerprint: expected sha256 hex");
  if (typeof input.generatedAt !== "string" || Number.isNaN(Date.parse(input.generatedAt))) errors.push("manifest.generatedAt: expected an ISO date");
  if (input.minAppVersion !== undefined && (typeof input.minAppVersion !== "string" || !/^\d+(\.\d+){0,2}$/.test(input.minAppVersion))) errors.push("manifest.minAppVersion: expected dotted numbers");
  if (!Array.isArray(input.packs) || !Array.isArray(input.assets)) { errors.push("manifest.packs/assets: expected arrays"); return { ok: false, value: null, errors }; }
  if (input.packs.length > MAX_PACKS_PER_OFFER) errors.push(`manifest.packs: more than ${MAX_PACKS_PER_OFFER}`);
  if (input.assets.length > MAX_ASSETS_PER_OFFER) errors.push(`manifest.assets: more than ${MAX_ASSETS_PER_OFFER}`);

  const packs: StoreManifest["packs"] = [];
  const batchIds = new Set<string>();
  const paperIds = new Set<string>();
  input.packs.forEach((raw, i) => {
    const p = `packs[${i}]`;
    if (!isRec(raw)) { errors.push(`${p}: expected an object`); return; }
    const before = errors.length;
    if (typeof raw.batchId !== "string" || raw.batchId.length === 0 || raw.batchId.length > 120) errors.push(`${p}.batchId: invalid`);
    else if (batchIds.has(raw.batchId)) errors.push(`${p}.batchId: duplicate ${raw.batchId}`);
    else batchIds.add(raw.batchId);
    if (typeof raw.signature !== "string" || raw.signature.length === 0 || raw.signature.length > 80) errors.push(`${p}.signature: invalid`);
    if (!isInt(raw.questionCount)) errors.push(`${p}.questionCount: invalid`);
    if (!Array.isArray(raw.paperIds) || !raw.paperIds.every((x) => typeof x === "string" && x.length > 0 && x.length <= 120)) errors.push(`${p}.paperIds: expected strings`);
    else for (const id of raw.paperIds as string[]) { if (paperIds.has(id)) errors.push(`${p}.paperIds: paper ${id} appears in two packs`); paperIds.add(id); }
    const object = objectRef(raw.object, `${p}.object`, errors, ["json"]);
    if (errors.length === before && object) packs.push({ batchId: raw.batchId as string, signature: raw.signature as string, questionCount: raw.questionCount as number, paperIds: raw.paperIds as string[], object });
  });

  const assets: StoreManifest["assets"] = [];
  const keys = new Set<string>();
  input.assets.forEach((raw, i) => {
    const p = `assets[${i}]`;
    if (!isRec(raw)) { errors.push(`${p}: expected an object`); return; }
    const before = errors.length;
    if (!isSafeAssetKey(raw.key)) errors.push(`${p}.key: unsafe or malformed asset key`);
    else if (keys.has(raw.key)) errors.push(`${p}.key: duplicate ${raw.key}`);
    else keys.add(raw.key);
    const object = objectRef(raw.object, `${p}.object`, errors, IMAGE_EXTS);
    if (errors.length === before && object) assets.push({ key: raw.key as string, object });
  });

  let archive: StoreManifest["archive"];
  if (input.archive !== undefined) {
    const a = input.archive;
    if (!isRec(a)) errors.push("manifest.archive: expected an object");
    else {
      const object = objectRef(a.object, "archive.object", errors, ["zip"]);
      if (typeof a.bookId !== "string" || a.bookId.length === 0 || a.bookId.length > 120) errors.push("archive.bookId: invalid");
      if (typeof a.packageId !== "string" || a.packageId.length === 0 || a.packageId.length > 160) errors.push("archive.packageId: invalid");
      if (!isInt(a.contentVersion, 1)) errors.push("archive.contentVersion: invalid");
      if (object) archive = { bookId: a.bookId as string, packageId: a.packageId as string, contentVersion: a.contentVersion as number, object };
    }
  }
  let libraryPack: StoreManifest["libraryPack"];
  if (input.libraryPack !== undefined) {
    const l = input.libraryPack;
    if (!isRec(l)) errors.push("manifest.libraryPack: expected an object");
    else {
      const object = objectRef(l.object, "libraryPack.object", errors, ["json"]);
      if (typeof l.bookId !== "string" || l.bookId.length === 0 || l.bookId.length > 120) errors.push("libraryPack.bookId: invalid");
      if (!isInt(l.contentVersion, 1)) errors.push("libraryPack.contentVersion: invalid");
      if (!isInt(l.questionCount)) errors.push("libraryPack.questionCount: invalid");
      if (object) libraryPack = { bookId: l.bookId as string, contentVersion: l.contentVersion as number, questionCount: l.questionCount as number, object };
    }
  }
  let legacyRemap: StoreManifest["legacyRemap"];
  if (input.legacyRemap !== undefined) {
    const r = input.legacyRemap;
    if (!isRec(r)) errors.push("manifest.legacyRemap: expected an object");
    else {
      const object = objectRef(r.object, "legacyRemap.object", errors, ["json"]);
      if (typeof r.id !== "string" || !OFFER_ID_RE.test(r.id)) errors.push("legacyRemap.id: invalid");
      if (!isInt(r.rows, 1)) errors.push("legacyRemap.rows: invalid");
      if (typeof r.signature !== "string" || r.signature.length === 0 || r.signature.length > 80) errors.push("legacyRemap.signature: invalid");
      if (object) legacyRemap = { id: r.id as string, rows: r.rows as number, signature: r.signature as string, object };
    }
    if (input.offerKind !== "university_collection") errors.push("manifest.legacyRemap: only a university collection may carry one");
  }
  if (input.offerKind === "university_collection" && (packs.length === 0 || archive || libraryPack)) errors.push("manifest: a university collection needs at least one pack and no book payload");
  if (input.offerKind === "publisher_book" && (packs.length > 0 || (archive ? 1 : 0) + (libraryPack ? 1 : 0) !== 1)) errors.push("manifest: a publisher book needs exactly one of archive or libraryPack and no packs");

  const c = input.counts;
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  if (!isRec(c)) errors.push("manifest.counts: expected an object");
  else {
    const assetBytes = sum(assets.map((a) => a.object.bytes));
    const totalBytes = assetBytes + sum(packs.map((p) => p.object.bytes)) + (archive?.object.bytes ?? 0) + (libraryPack?.object.bytes ?? 0) + (legacyRemap?.object.bytes ?? 0);
    if (c.packs !== packs.length) errors.push("counts.packs does not match packs");
    if (c.questions !== sum(packs.map((p) => p.questionCount)) && input.offerKind === "university_collection") errors.push("counts.questions does not match the packs");
    if (c.papers !== paperIds.size) errors.push("counts.papers does not match the packs");
    if (c.assets !== assets.length) errors.push("counts.assets does not match assets");
    if (c.assetBytes !== assetBytes) errors.push("counts.assetBytes does not match assets");
    if (c.totalBytes !== totalBytes) errors.push("counts.totalBytes does not match the objects");
    if (!isInt(c.questions)) errors.push("counts.questions: invalid");
  }
  if (errors.length > 0) return { ok: false, value: null, errors };
  const manifest: StoreManifest = {
    format: STORE_FORMAT, type: "store-manifest", offerId: input.offerId as string, offerKind: input.offerKind as StoreManifest["offerKind"], version: input.version as number,
    fingerprint: input.fingerprint as string, generatedAt: input.generatedAt as string, ...(typeof input.minAppVersion === "string" ? { minAppVersion: input.minAppVersion } : {}),
    packs, ...(archive ? { archive } : {}), ...(libraryPack ? { libraryPack } : {}), ...(legacyRemap ? { legacyRemap } : {}), assets, counts: c as unknown as StoreManifest["counts"]
  };
  if (computeFingerprint(manifest) !== manifest.fingerprint) return { ok: false, value: null, errors: ["manifest.fingerprint does not match its content"] };
  return { ok: true, value: manifest, errors };
}

export { ASSET_KEY_RE };
