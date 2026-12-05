// Publisher library for the Store: builds and verifies the static, signed, content-addressed tree. Node-only (fs, crypto).
// Used by scripts/store/{build,verify,serve,keygen}.ts and by tests. See docs/store/PUBLISHING.md.
import { legacyRemapSignature } from "../../src/content/seedFormat.ts";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { validateQuestionPack } from "../../src/services/questionPackValidator.mjs";
import { validateLibraryPack } from "../../src/services/libraryPackValidator.ts";
import { collectQuestionAssetRefs } from "../../src/services/assetRefs.mjs";
import { packSignature } from "../../src/services/importer.ts";
import { signPayload, unsignedEnvelope, verifyEnvelope } from "../../src/services/store/signature.ts";
import { CATALOGUE_PATH, computeFingerprint, manifestPath, objectPath } from "../../src/services/store/paths.ts";
import { validateManifest } from "../../src/services/store/validators.ts";
import { BRAND_FORMAT, MAX_BRAND_LOGO_BYTES, serializeBrandDocument, svgProblem, validateBrandDocument, validateBrandReferences, type BrandDocument, type BrandLogoRecord, type BrandRegistryRef } from "../../src/services/store/brand.ts";
import { countPlacements, OVERLAY_FORMAT, validateOverlay, type OverlayAssetRecord, type OverlayDocument, type OverlayQuestionEntry } from "../../src/services/store/overlay.ts";
import {
  MAX_BOOK_FILES, MAX_BOOK_STRUCTURED_BYTES, MAX_STRUCTURED_OBJECT_BYTES,
  STORE_FORMAT, type AssetPart, type BookPart, type CatalogueOffer, type OverlayPart, type ObjectExt, type ObjectRef, type PackPart, type StoreCatalogue, type StoreManifest, type TrustedKey
} from "../../src/services/store/types.ts";

export interface OfferConfig {
  offerId: string;
  offerKind: "university_collection" | "publisher_book";
  category: CatalogueOffer["category"];
  sortOrder: number;
  status?: "available" | "coming_soon" | "unavailable";
  title: { en: string; bn: string };
  subtitle?: { en: string; bn: string };
  description?: { en: string; bn: string };
  institutionIds: string[];
  /** Brand-registry publisher key (required for a publisher book; the registry owns the publisher's name and logo). */
  publisherId?: string;
  source?: { filePrefix?: string; excludePrefixes?: string[]; libraryPack?: string; /** Repo-relative Format-2 book package directory (manifest.json, book.json, units.json, questions/part-NNNN.json). */ bookPackage?: string; /** Repo-relative source overlay JSON (figure placements for the book package). */ overlay?: string; /** Repo-relative directory that overlay/asset keys are relative to (default data/question-packs). */ assetRoot?: string; /** Repo-relative path of a legacy question-id remap set ({ id, rows }) applied after the packs are installed. */ legacyRemap?: string };
  minAppVersion?: string;
}
export interface StoreConfig {
  format: 1;
  /** Repo-relative path of the university/publisher identity registry source (data/branding/registry.json). See docs/store/BRANDING.md. */
  brandRegistry?: string;
  excluded?: { filePrefix: string; reason: string }[];
  offers: OfferConfig[];
}

export const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

export function loadConfig(path: string): StoreConfig {
  const cfg = JSON.parse(readFileSync(path, "utf8")) as StoreConfig;
  if (cfg.format !== 1 || !Array.isArray(cfg.offers)) throw new Error(`${path}: unsupported collections config`);
  return cfg;
}

const EXT_MAP: Record<string, ObjectExt> = { webp: "webp", png: "png", jpg: "jpg", jpeg: "jpg", svg: "svg" };

function writeObject(outDir: string, ref: ObjectRef, bytes: Uint8Array): void {
  const target = join(outDir, objectPath(ref));
  if (existsSync(target) && statSync(target).size === ref.bytes) return;
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes);
}

function assetParts(packDir: string, keys: Iterable<string>, outDir: string, problems: string[]): AssetPart[] {
  const parts: AssetPart[] = [];
  for (const key of [...new Set(keys)].sort()) {
    const file = join(packDir, key);
    const ext = EXT_MAP[key.split(".").pop()!.toLowerCase()];
    if (!existsSync(file) || !ext) { problems.push(`asset ${key}: file missing or unsupported type`); continue; }
    const bytes = readFileSync(file);
    const object: ObjectRef = { sha256: sha256(bytes), bytes: bytes.length, ext };
    writeObject(outDir, object, bytes);
    parts.push({ key, object });
  }
  return parts;
}

function refsOf(questions: unknown[]): string[] {
  return questions.flatMap((q) => collectQuestionAssetRefs(q).map((r) => r.path));
}

const BOOK_FILE_RE = /^(book|units)\.json$|^questions\/part-\d{4}\.json$/;

/** Reads, verifies and describes a Format-2 book package directory as independently hashed content parts. Pure aside from reads/object writes. */
function bookParts(dir: string, outDir: string, problems: string[]): { part: BookPart; questionIds: Set<string>; licence: Record<string, unknown> | null } | null {
  const label = dir;
  const mfile = join(dir, "manifest.json");
  if (!existsSync(mfile)) { problems.push(`${label}: manifest.json is missing`); return null; }
  const mbytes = readFileSync(mfile);
  const m = JSON.parse(mbytes.toString("utf8")) as { packageFormat?: number; packageId?: string; bookId?: string; contentVersion?: number; counts?: { questions?: number; units?: number; parts?: number }; rights?: Record<string, unknown>; files?: { path: string; kind: "book" | "units" | "questions"; bytes: number; sha256: string }[] };
  if (m.packageFormat !== 2 || typeof m.packageId !== "string" || typeof m.bookId !== "string" || !Number.isInteger(m.contentVersion) || !Array.isArray(m.files) || !m.counts) { problems.push(`${label}: not a Format-2 package manifest`); return null; }
  if (mbytes.length > MAX_STRUCTURED_OBJECT_BYTES) { problems.push(`${label}: manifest.json exceeds the structured-object limit`); return null; }
  if (m.files.length > MAX_BOOK_FILES) { problems.push(`${label}: ${m.files.length} files exceeds the limit of ${MAX_BOOK_FILES}`); return null; }
  const seen = new Set<string>();
  const files: BookPart["files"] = [];
  const questionIds = new Set<string>();
  let total = mbytes.length;
  let qSum = 0, unitSum = 0, parts = 0;
  let bookJson: { book?: { id?: string; contentVersion?: number; licenseStatus?: string } } | null = null;
  for (const f of [...m.files].sort((a, b) => a.path.localeCompare(b.path))) {
    if (!BOOK_FILE_RE.test(f.path) || seen.has(f.path)) { problems.push(`${label}: invalid or duplicate file path ${String(f.path)}`); continue; }
    seen.add(f.path);
    const file = join(dir, f.path);
    if (!existsSync(file)) { problems.push(`${label}/${f.path}: file is missing`); continue; }
    const bytes = readFileSync(file);
    if (bytes.length !== f.bytes || sha256(bytes) !== f.sha256) { problems.push(`${label}/${f.path}: size/checksum differs from the package manifest`); continue; }
    if (bytes.length > MAX_STRUCTURED_OBJECT_BYTES) { problems.push(`${label}/${f.path}: ${bytes.length} bytes exceeds the structured-object limit of ${MAX_STRUCTURED_OBJECT_BYTES}`); continue; }
    total += bytes.length;
    const json = JSON.parse(bytes.toString("utf8"));
    if (f.kind === "questions") { parts++; for (const q of json.questions as { id: string }[]) { if (questionIds.has(q.id)) problems.push(`${label}: duplicate question id ${q.id}`); questionIds.add(q.id); } qSum += json.questions.length; }
    if (f.kind === "units") unitSum = json.units.length;
    if (f.kind === "book") bookJson = json;
    const object: ObjectRef = { sha256: f.sha256, bytes: bytes.length, ext: "json" };
    writeObject(outDir, object, bytes);
    files.push({ path: f.path, kind: f.kind, object });
  }
  if (total > MAX_BOOK_STRUCTURED_BYTES) problems.push(`${label}: structured parts total ${total} bytes, above the limit of ${MAX_BOOK_STRUCTURED_BYTES}`);
  if (!seen.has("book.json") || !seen.has("units.json")) problems.push(`${label}: book.json and units.json are required`);
  if (bookJson?.book?.id !== m.bookId || bookJson?.book?.contentVersion !== m.contentVersion) problems.push(`${label}: book.json disagrees with the manifest on book id / contentVersion`);
  if (qSum !== m.counts.questions) problems.push(`${label}: manifest counts.questions=${m.counts.questions} but the parts hold ${qSum}`);
  if (unitSum !== m.counts.units) problems.push(`${label}: manifest counts.units=${m.counts.units} but units.json holds ${unitSum}`);
  if (parts !== m.counts.parts) problems.push(`${label}: manifest counts.parts=${m.counts.parts} but ${parts} question parts exist`);
  const manifestRef: ObjectRef = { sha256: sha256(mbytes), bytes: mbytes.length, ext: "json" };
  writeObject(outDir, manifestRef, mbytes);
  return { part: { bookId: m.bookId!, packageId: m.packageId!, contentVersion: m.contentVersion!, questionCount: qSum, unitCount: unitSum, manifest: manifestRef, files }, questionIds, licence: m.rights ?? null };
}

/** Converts the source overlay (data/asset-overlays/*.json) to the Store overlay document; verifies every figure file and every question id. */
function overlayFromSource(srcFile: string, book: BookPart, questionIds: Set<string>, assetRoot: string, problems: string[]): { doc: OverlayDocument; keys: string[] } | null {
  const label = srcFile;
  const src = JSON.parse(readFileSync(srcFile, "utf8")) as { collection?: string; bookId?: string; placementStatus?: string; statusPolicy?: string; sourcePackage?: unknown; sidecar?: unknown; assets?: Record<string, Record<string, unknown>>; questions?: Record<string, Record<string, unknown>> };
  if (!src.assets || !src.questions || typeof src.collection !== "string") { problems.push(`${label}: not a source overlay`); return null; }
  if (src.bookId !== book.bookId) { problems.push(`${label}: overlay is for ${String(src.bookId)} but the book is ${book.bookId}`); return null; }
  const META = ["placement", "mapping", "placementConfidence", "sidecarDisposition", "scientificReview", "reviewFinding", "holdReason", "optionId", "questionId", "width", "height"];
  const assets: OverlayAssetRecord[] = [];
  for (const key of Object.keys(src.assets).sort()) {
    const a = src.assets[key];
    const file = join(assetRoot, key);
    const ext = EXT_MAP[key.split(".").pop()!.toLowerCase()];
    if (!existsSync(file) || !ext) { problems.push(`${label}: figure ${key} is missing or unsupported`); continue; }
    const bytes = readFileSync(file);
    if (sha256(bytes) !== a.sha256 || bytes.length !== a.bytes) { problems.push(`${label}: figure ${key} differs from its recorded hash/size`); continue; }
    if (a.status !== "placed" && a.status !== "held") { problems.push(`${label}: figure ${key} has status ${String(a.status)}`); continue; }
    const meta: Record<string, unknown> = {};
    for (const k of META) if (a[k] !== undefined && a[k] !== null) meta[k] = a[k];
    assets.push({ key, assetId: String(a.assetId), sha256: sha256(bytes), bytes: bytes.length, ext, status: a.status, meta });
  }
  const questions: Record<string, OverlayQuestionEntry & { sourceRecordSha256?: string }> = {};
  for (const qid of Object.keys(src.questions).sort()) {
    if (!questionIds.has(qid)) { problems.push(`${label}: overlay question ${qid} does not exist in the book`); continue; }
    const e = src.questions[qid];
    const out: OverlayQuestionEntry & { sourceRecordSha256?: string } = {};
    if (e.assetPaths) out.assetPaths = e.assetPaths as string[];
    if (e.explanationAssetPaths) out.explanationAssetPaths = e.explanationAssetPaths as string[];
    if (e.optionAssetPaths) { const o: Record<string, string[]> = {}; for (const k of Object.keys(e.optionAssetPaths as object).sort()) o[k] = (e.optionAssetPaths as Record<string, string[]>)[k]; out.optionAssetPaths = o; }
    if (typeof e.sourceRecordSha256 === "string") out.sourceRecordSha256 = e.sourceRecordSha256;
    questions[qid] = out;
  }
  const placed = assets.filter((a) => a.status === "placed").length;
  const doc: OverlayDocument = {
    format: OVERLAY_FORMAT, type: "asset-overlay", overlayId: src.collection, bookId: book.bookId, contentVersion: book.contentVersion, packageId: book.packageId,
    provenance: { placementStatus: src.placementStatus, statusPolicy: src.statusPolicy, sourcePackage: src.sourcePackage, sidecar: src.sidecar },
    assets, questions,
    counts: { assets: assets.length, placed, held: assets.length - placed, questions: Object.keys(questions).length, ...countPlacements(questions) }
  };
  return { doc, keys: assets.map((a) => a.key) };
}

/** Source registry (content repository): identities plus logo files with provenance; `file` is relative to the registry's directory. */
interface BrandSource { format?: number; registryVersion?: number; variantSuffixes?: string[]; institutions?: unknown[]; publishers?: unknown[]; logos?: { key?: string; file?: string; source?: string; licence?: string; permission?: string; note?: string }[] }

/**
 * Turns data/branding/registry.json + its logo files into the hash-pinned brand document object and logo objects (ADR-075). Deterministic:
 * entries are sorted by key, so unchanged inputs give byte-identical output. Every logo's bytes are verified here (size, type, SVG safety).
 */
function buildBrand(root: string, rel: string, outDir: string, problems: string[], prev: StoreCatalogue | null): { ref: BrandRegistryRef; doc: BrandDocument } | null {
  const file = resolve(root, rel);
  if (rel.startsWith("/") || rel.split("/").includes("..")) { problems.push(`brandRegistry ${rel} must be a safe repo-relative path`); return null; }
  if (!existsSync(file)) { problems.push(`brand registry ${rel} is missing`); return null; }
  const src = JSON.parse(readFileSync(file, "utf8")) as BrandSource;
  const dir = dirname(file);
  const logos: BrandLogoRecord[] = [];
  const logoErrors: string[] = [];
  for (const l of src.logos ?? []) {
    const label = `brand logo ${String(l.key)}`;
    if (typeof l.file !== "string" || l.file.startsWith("/") || l.file.split("/").includes("..")) { logoErrors.push(`${label}: file must be a safe path relative to the registry`); continue; }
    const path = join(dir, l.file);
    const ext = EXT_MAP[l.file.split(".").pop()!.toLowerCase()];
    if (!existsSync(path) || !ext || ext === undefined) { logoErrors.push(`${label}: ${l.file} is missing or not svg/png/webp/jpg`); continue; }
    const bytes = readFileSync(path);
    if (bytes.length > MAX_BRAND_LOGO_BYTES) { logoErrors.push(`${label}: ${bytes.length} bytes exceeds ${MAX_BRAND_LOGO_BYTES}`); continue; }
    if (ext === "svg") { const bad = svgProblem(bytes.toString("utf8")); if (bad) { logoErrors.push(`${label}: ${bad}`); continue; } }
    const object: ObjectRef = { sha256: sha256(bytes), bytes: bytes.length, ext };
    writeObject(outDir, object, bytes);
    logos.push({ key: l.key as string, object, ...(l.source ? { source: l.source } : {}), ...(l.licence ? { licence: l.licence } : {}), ...(l.permission ? { permission: l.permission } : {}), ...(l.note ? { note: l.note } : {}) });
  }
  problems.push(...logoErrors);
  const byKey = <T extends { key: string }>(a: T[]) => [...a].sort((x, y) => x.key.localeCompare(y.key));
  const candidate = {
    format: BRAND_FORMAT, type: "brand-registry", registryVersion: src.registryVersion, variantSuffixes: src.variantSuffixes ?? [],
    institutions: byKey((src.institutions ?? []) as { key: string }[]), publishers: byKey((src.publishers ?? []) as { key: string }[]), logos: byKey(logos)
  };
  const checked = validateBrandDocument(candidate);
  if (!checked.ok || !checked.value) { problems.push(...checked.errors.slice(0, 8).map((e) => `brand registry: ${e}`)); return null; }
  if (problems.length > 0) return null;
  const doc = checked.value;
  const text = Buffer.from(serializeBrandDocument(doc), "utf8");
  if (text.length > MAX_STRUCTURED_OBJECT_BYTES) { problems.push("brand registry exceeds the structured-object limit"); return null; }
  const object: ObjectRef = { sha256: sha256(text), bytes: text.length, ext: "json" };
  if (prev?.brand) {
    if (doc.registryVersion < prev.brand.version) problems.push(`brand registry version ${doc.registryVersion} is lower than the published ${prev.brand.version} (devices refuse a lower version)`);
    else if (doc.registryVersion === prev.brand.version && object.sha256 !== prev.brand.object.sha256) problems.push(`brand registry changed but registryVersion is still ${doc.registryVersion}: bump registryVersion in ${rel}`);
  }
  writeObject(outDir, object, text);
  return { ref: { version: doc.registryVersion, object: { sha256: object.sha256, bytes: object.bytes, ext: "json" } }, doc };
}

export interface BuildOptions {
  root: string;
  outDir: string;
  config: StoreConfig;
  /** ISO timestamp stamped on newly generated manifests/catalogue. Unchanged content keeps its previous files byte-for-byte. */
  now: string;
  signing?: { keyId: string; secretKey: string };
  packDir?: string;
}

export interface BuiltOffer { offerId: string; version: number; changed: boolean; questions: number; packs: number; assets: number; totalBytes: number }
export interface BuildResult { ok: boolean; problems: string[]; catalogueVersion: number; offers: BuiltOffer[]; signed: boolean; legacy: { offerId: string; fingerprint: string; batches: { batchId: string; signature: string }[]; bookId?: string; bookVersion?: number; bookQuestions?: number }[] }

function readPrev(outDir: string): { catalogue: StoreCatalogue | null } {
  const file = join(outDir, CATALOGUE_PATH);
  if (!existsSync(file)) return { catalogue: null };
  try {
    const env = JSON.parse(readFileSync(file, "utf8")) as { payload: string };
    return { catalogue: JSON.parse(env.payload) as StoreCatalogue };
  } catch { return { catalogue: null }; }
}

export function buildStore(opts: BuildOptions): BuildResult {
  const packDir = opts.packDir ?? resolve(opts.root, "data/question-packs");
  const problems: string[] = [];
  const prev = readPrev(opts.outDir).catalogue;
  const files = readdirSync(packDir).filter((f) => f.endsWith(".json")).sort();
  const claimed = new Map<string, string>();
  const excluded = (f: string) => (opts.config.excluded ?? []).some((e) => f.startsWith(e.filePrefix));
  for (const o of opts.config.offers) {
    const s = o.source;
    if (!s?.filePrefix) continue;
    for (const f of files) {
      if (!f.startsWith(s.filePrefix) || (s.excludePrefixes ?? []).some((x) => f.startsWith(x)) || excluded(f)) continue;
      if (claimed.has(f)) problems.push(`${f} is claimed by both ${claimed.get(f)} and ${o.offerId}`);
      claimed.set(f, o.offerId);
    }
  }
  for (const f of files) if (!claimed.has(f) && !excluded(f)) problems.push(`${f} is not assigned to any offer (add it to data/store/collections.json or exclude it)`);

  const built: { cfg: OfferConfig; manifest?: StoreManifest }[] = [];
  const legacy: BuildResult["legacy"] = [];
  for (const cfg of opts.config.offers) {
    const status = cfg.status ?? "available";
    if (status !== "available") { built.push({ cfg }); continue; }
    const packs: PackPart[] = [];
    const keys: string[] = [];
    let archive: StoreManifest["libraryPack"];
    let book: BookPart | undefined;
    let overlay: OverlayPart | undefined;
    let legacyRemap: StoreManifest["legacyRemap"];
    if (cfg.offerKind === "university_collection") {
      for (const f of files.filter((x) => claimed.get(x) === cfg.offerId)) {
        const bytes = readFileSync(join(packDir, f));
        const json = JSON.parse(bytes.toString("utf8"));
        const v = validateQuestionPack(json);
        if (!v.valid) { problems.push(`${f}: invalid pack (${v.errors.slice(0, 2).join("; ")})`); continue; }
        const object: ObjectRef = { sha256: sha256(bytes), bytes: bytes.length, ext: "json" };
        writeObject(opts.outDir, object, bytes);
        packs.push({ batchId: json.batch.id, signature: packSignature(json), questionCount: json.questions.length, paperIds: json.papers.map((p: { id: string }) => p.id).sort(), object });
        keys.push(...refsOf(json.questions));
      }
      packs.sort((a, b) => a.batchId.localeCompare(b.batchId));
      if (cfg.source?.legacyRemap) {
        const rel = cfg.source.legacyRemap;
        const bytes = readFileSync(resolve(opts.root, rel));
        const doc = JSON.parse(bytes.toString("utf8")) as { id?: unknown; rows?: unknown };
        const rows = doc.rows as [string, string][];
        if (typeof doc.id !== "string" || !Array.isArray(rows) || rows.length === 0 || rows.some((r) => !Array.isArray(r) || r.length !== 2 || typeof r[0] !== "string" || typeof r[1] !== "string")) problems.push(`${rel}: expected { id, rows: [[old, new], ...] }`);
        else {
          const object: ObjectRef = { sha256: sha256(bytes), bytes: bytes.length, ext: "json" };
          writeObject(opts.outDir, object, bytes);
          legacyRemap = { id: doc.id, rows: rows.length, signature: legacyRemapSignature(rows), object };
        }
      }
    } else if (cfg.source?.bookPackage) {
      const found = bookParts(resolve(opts.root, cfg.source.bookPackage), opts.outDir, problems);
      if (!found) continue;
      book = found.part;
      if (cfg.source.overlay) {
        const o = overlayFromSource(resolve(opts.root, cfg.source.overlay), book, found.questionIds, resolve(opts.root, cfg.source.assetRoot ?? "data/question-packs"), problems);
        if (!o) continue;
        const text = Buffer.from(JSON.stringify(o.doc), "utf8");
        const object: ObjectRef = { sha256: sha256(text), bytes: text.length, ext: "json" };
        if (text.length > MAX_STRUCTURED_OBJECT_BYTES) { problems.push(`${cfg.offerId}: overlay exceeds the structured-object limit`); continue; }
        writeObject(opts.outDir, object, text);
        overlay = { overlayId: o.doc.overlayId, bookId: book.bookId, contentVersion: book.contentVersion, assetCount: o.doc.counts.assets, placedAssetCount: o.doc.counts.placed, heldAssetCount: o.doc.counts.held, questionCount: o.doc.counts.questions, object };
        keys.push(...o.keys);
      }
    } else {
      const rel = cfg.source?.libraryPack;
      if (!rel) { problems.push(`${cfg.offerId}: a publisher book needs source.bookPackage or source.libraryPack`); continue; }
      const bytes = readFileSync(resolve(opts.root, rel));
      const json = JSON.parse(bytes.toString("utf8"));
      const v = validateLibraryPack(json);
      if (!v.valid) { problems.push(`${rel}: invalid library pack (${v.errors.slice(0, 2).join("; ")})`); continue; }
      const object: ObjectRef = { sha256: sha256(bytes), bytes: bytes.length, ext: "json" };
      writeObject(opts.outDir, object, bytes);
      archive = { bookId: json.book.id, contentVersion: json.book.contentVersion, questionCount: json.questions.length, object };
      keys.push(...refsOf(json.questions));
    }
    const assets = assetParts(cfg.source?.assetRoot ? resolve(opts.root, cfg.source.assetRoot) : packDir, keys, opts.outDir, problems);
    const assetBytes = assets.reduce((a, x) => a + x.object.bytes, 0);
    const prevOffer = prev?.offers.find((o) => o.offerId === cfg.offerId);
    const draft = {
      format: STORE_FORMAT, type: "store-manifest" as const, offerId: cfg.offerId, offerKind: cfg.offerKind, version: 1, fingerprint: "", generatedAt: opts.now,
      ...(cfg.minAppVersion ? { minAppVersion: cfg.minAppVersion } : {}), packs, ...(archive ? { libraryPack: archive } : {}), ...(book ? { book } : {}), ...(overlay ? { overlay } : {}), ...(legacyRemap ? { legacyRemap } : {}), assets,
      counts: {
        packs: packs.length, questions: book ? book.questionCount : archive ? archive.questionCount : packs.reduce((a, p) => a + p.questionCount, 0), papers: new Set(packs.flatMap((p) => p.paperIds)).size,
        assets: assets.length, assetBytes, totalBytes: assetBytes + packs.reduce((a, p) => a + p.object.bytes, 0) + (archive?.object.bytes ?? 0) + (book ? book.manifest.bytes + book.files.reduce((a, f) => a + f.object.bytes, 0) : 0) + (overlay?.object.bytes ?? 0) + (legacyRemap?.object.bytes ?? 0)
      }
    } as StoreManifest;
    draft.fingerprint = computeFingerprint(draft);
    // Unchanged content keeps its version and its previous manifest file byte-for-byte (idempotent, deterministic output).
    let reused: StoreManifest | null = null;
    if (prevOffer?.version) {
      const prevFile = join(opts.outDir, manifestPath(cfg.offerId, prevOffer.version));
      if (existsSync(prevFile)) {
        const prevManifest = JSON.parse(readFileSync(prevFile, "utf8")) as StoreManifest;
        if (prevManifest.fingerprint === draft.fingerprint && sha256(readFileSync(prevFile)) === prevOffer.manifest?.sha256) reused = prevManifest;
      }
    }
    draft.version = reused ? reused.version : (prevOffer?.version ?? 0) + 1;
    built.push({ cfg, manifest: reused ?? draft });
    legacy.push({ offerId: cfg.offerId, fingerprint: draft.fingerprint, batches: packs.map((p) => ({ batchId: p.batchId, signature: p.signature })), ...(archive ? { bookId: archive.bookId, bookVersion: archive.contentVersion, bookQuestions: archive.questionCount } : {}), ...(book ? { bookId: book.bookId, bookVersion: book.contentVersion, bookQuestions: book.questionCount } : {}) });
  }
  const brand = opts.config.brandRegistry ? buildBrand(opts.root, opts.config.brandRegistry, opts.outDir, problems, prev) : null;
  if (brand) {
    problems.push(...validateBrandReferences(brand.doc, opts.config.offers.map((o) => ({ offerId: o.offerId, offerKind: o.offerKind, institutionIds: o.institutionIds, ...(o.publisherId ? { publisherId: o.publisherId } : {}) }))));
  } else if (!opts.config.brandRegistry && opts.config.offers.some((o) => o.publisherId)) problems.push("an offer names a publisherId but the config has no brandRegistry");
  if (problems.length > 0) return { ok: false, problems, catalogueVersion: prev?.catalogueVersion ?? 0, offers: [], signed: false, legacy };

  const offers: CatalogueOffer[] = [];
  const summary: BuiltOffer[] = [];
  for (const { cfg, manifest } of built) {
    const base = { offerId: cfg.offerId, offerKind: cfg.offerKind, category: cfg.category, title: cfg.title, ...(cfg.subtitle ? { subtitle: cfg.subtitle } : {}), ...(cfg.description ? { description: cfg.description } : {}), sortOrder: cfg.sortOrder, institutionIds: cfg.institutionIds, ...(cfg.publisherId ? { publisherId: cfg.publisherId } : {}), access: "public" as const };
    if (!manifest) {
      offers.push({ ...base, status: cfg.status ?? "coming_soon", questionCount: 0, packCount: 0, totalBytes: 0, assetCount: 0 });
      continue;
    }
    const text = JSON.stringify(manifest);
    const bytes = Buffer.from(text, "utf8");
    const target = join(opts.outDir, manifestPath(manifest.offerId, manifest.version));
    const changed = !(existsSync(target) && sha256(readFileSync(target)) === sha256(bytes));
    if (changed) { mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, bytes); }
    offers.push({
      ...base, status: "available", version: manifest.version, manifest: { sha256: sha256(bytes), bytes: bytes.length }, fingerprint: manifest.fingerprint, questionCount: manifest.counts.questions,
      packCount: manifest.counts.packs, totalBytes: manifest.counts.totalBytes, assetCount: manifest.counts.assets
    });
    summary.push({ offerId: manifest.offerId, version: manifest.version, changed, questions: manifest.counts.questions, packs: manifest.counts.packs, assets: manifest.counts.assets, totalBytes: manifest.counts.totalBytes });
  }
  const comparable = JSON.stringify({ offers, brand: brand?.ref ?? null });
  const prevComparable = prev ? JSON.stringify({ offers: prev.offers, brand: prev.brand ?? null }) : null;
  const unchanged = prev !== null && comparable === prevComparable;
  const catalogue: StoreCatalogue = unchanged
    ? prev
    : { format: STORE_FORMAT, type: "store-catalogue", catalogueVersion: (prev?.catalogueVersion ?? 0) + 1, generatedAt: opts.now, ...(brand ? { brand: brand.ref } : {}), offers };
  const payload = JSON.stringify(catalogue);
  const envelope = opts.signing ? signPayload(payload, opts.signing.keyId, opts.signing.secretKey) : unsignedEnvelope(payload);
  const out = join(opts.outDir, CATALOGUE_PATH);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(envelope));
  return { ok: true, problems: [], catalogueVersion: catalogue.catalogueVersion, offers: summary, signed: Boolean(opts.signing), legacy };
}

export interface VerifyOptions { dir: string; trustedKeys: TrustedKey[]; requireSignature?: boolean; packDir?: string }
export interface VerifyResult { ok: boolean; errors: string[]; warnings: string[]; offers: number; objects: number; signed: boolean; catalogueVersion: number | null }

/** Independent re-verification of a published tree, using only the files in `dir` and the trusted public key(s). */
export function verifyStore(opts: VerifyOptions): VerifyResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const res: VerifyResult = { ok: false, errors, warnings, offers: 0, objects: 0, signed: false, catalogueVersion: null };
  const file = join(opts.dir, CATALOGUE_PATH);
  if (!existsSync(file)) { errors.push(`${CATALOGUE_PATH} is missing`); return res; }
  const env = verifyEnvelope(readFileSync(file, "utf8"), { trustedKeys: opts.trustedKeys, allowUnsignedWithoutKeys: !opts.requireSignature && opts.trustedKeys.length === 0 });
  if (!env.ok || !env.catalogue) { errors.push(`catalogue rejected (${env.failure}): ${env.errors.join("; ")}`); return res; }
  res.signed = env.verified;
  if (!env.verified) warnings.push("catalogue is UNSIGNED (development only)");
  const catalogue = env.catalogue;
  res.catalogueVersion = catalogue.catalogueVersion;
  const referenced = new Set<string>();
  const readObject = (ref: ObjectRef, label: string): Buffer | null => {
    const p = join(opts.dir, objectPath(ref));
    referenced.add(objectPath(ref));
    if (!existsSync(p)) { errors.push(`${label}: object ${ref.sha256} is missing`); return null; }
    const b = readFileSync(p);
    if (b.length !== ref.bytes) errors.push(`${label}: size ${b.length} != ${ref.bytes}`);
    if (sha256(b) !== ref.sha256) { errors.push(`${label}: hash mismatch`); return null; }
    res.objects++;
    return b;
  };
  if (catalogue.brand) {
    const bb = readObject(catalogue.brand.object, "brand registry");
    if (bb) {
      const parsed = validateBrandDocument(JSON.parse(bb.toString("utf8")), { registryVersion: catalogue.brand.version });
      if (!parsed.ok || !parsed.value) errors.push(`brand registry invalid: ${parsed.errors.slice(0, 3).join("; ")}`);
      else {
        for (const logo of parsed.value.logos) {
          const lb = readObject(logo.object, `brand logo ${logo.key}`);
          if (lb && logo.object.ext === "svg") { const bad = svgProblem(lb.toString("utf8")); if (bad) errors.push(`brand logo ${logo.key}: ${bad}`); }
        }
        errors.push(...validateBrandReferences(parsed.value, catalogue.offers.map((o) => ({ offerId: o.offerId, offerKind: o.offerKind, institutionIds: o.institutionIds, ...(o.publisherId ? { publisherId: o.publisherId } : {}) }))).map((e) => `brand: ${e}`));
      }
    }
  } else if (catalogue.offers.some((o) => o.publisherId)) errors.push("catalogue offers name a publisherId but the catalogue carries no brand registry");
  for (const offer of catalogue.offers) {
    res.offers++;
    if (offer.status !== "available") continue;
    const mp = join(opts.dir, manifestPath(offer.offerId, offer.version!));
    if (!existsSync(mp)) { errors.push(`${offer.offerId}: manifest file missing`); continue; }
    const mb = readFileSync(mp);
    if (sha256(mb) !== offer.manifest!.sha256 || mb.length !== offer.manifest!.bytes) { errors.push(`${offer.offerId}: manifest hash/size differs from the catalogue`); continue; }
    const mv = validateManifest(JSON.parse(mb.toString("utf8")), { offerId: offer.offerId, version: offer.version });
    if (!mv.ok || !mv.value) { errors.push(`${offer.offerId}: manifest invalid: ${mv.errors.slice(0, 3).join("; ")}`); continue; }
    const m = mv.value;
    if (offer.fingerprint !== undefined && offer.fingerprint !== m.fingerprint) errors.push(`${offer.offerId}: catalogue fingerprint differs from the manifest`);
    if (offer.questionCount !== m.counts.questions || offer.packCount !== m.counts.packs || offer.totalBytes !== m.counts.totalBytes || offer.assetCount !== m.counts.assets) errors.push(`${offer.offerId}: catalogue counts differ from the manifest`);
    const have = new Set(m.assets.map((a) => a.key));
    const need = new Set<string>();
    for (const part of m.packs) {
      const b = readObject(part.object, `${offer.offerId}/${part.batchId}`);
      if (!b) continue;
      const json = JSON.parse(b.toString("utf8"));
      const v = validateQuestionPack(json);
      if (!v.valid) { errors.push(`${part.batchId}: pack invalid: ${v.errors.slice(0, 2).join("; ")}`); continue; }
      if (json.batch.id !== part.batchId) errors.push(`${part.batchId}: batch id differs from the pack`);
      if (packSignature(json) !== part.signature) errors.push(`${part.batchId}: pack signature differs from the manifest`);
      if (json.questions.length !== part.questionCount) errors.push(`${part.batchId}: question count differs`);
      const ids = json.papers.map((p: { id: string }) => p.id).sort();
      if (JSON.stringify(ids) !== JSON.stringify([...part.paperIds].sort())) errors.push(`${part.batchId}: paper ids differ`);
      refsOf(json.questions).forEach((k) => need.add(k));
    }
    if (m.libraryPack) {
      const b = readObject(m.libraryPack.object, `${offer.offerId}/library-pack`);
      if (b) {
        const json = JSON.parse(b.toString("utf8"));
        const v = validateLibraryPack(json);
        if (!v.valid) errors.push(`${offer.offerId}: library pack invalid: ${v.errors.slice(0, 2).join("; ")}`);
        if (json.book?.id !== m.libraryPack.bookId || json.book?.contentVersion !== m.libraryPack.contentVersion || json.questions?.length !== m.libraryPack.questionCount) errors.push(`${offer.offerId}: library pack identity/count differs from the manifest`);
        refsOf(json.questions ?? []).forEach((k) => need.add(k));
      }
    }
    if (m.archive) readObject(m.archive.object, `${offer.offerId}/archive`);
    if (m.book) {
      const pm = readObject(m.book.manifest, `${offer.offerId}/book-manifest`);
      let listed: { path: string; kind: string; bytes: number; sha256: string }[] = [];
      let pkg: { bookId?: string; packageId?: string; contentVersion?: number; counts?: { questions?: number; units?: number; parts?: number } } = {};
      if (pm) { pkg = JSON.parse(pm.toString("utf8")); listed = (pkg as { files?: typeof listed }).files ?? []; }
      if (pm && (pkg.bookId !== m.book.bookId || pkg.packageId !== m.book.packageId || pkg.contentVersion !== m.book.contentVersion)) errors.push(`${offer.offerId}: package manifest identity differs from the Store manifest`);
      let q = 0, u = 0;
      for (const f of m.book.files) {
        const b = readObject(f.object, `${offer.offerId}/${f.path}`);
        const entry = listed.find((x) => x.path === f.path);
        if (pm && (!entry || entry.sha256 !== f.object.sha256 || entry.bytes !== f.object.bytes || entry.kind !== f.kind)) errors.push(`${offer.offerId}/${f.path}: differs from the package manifest entry`);
        if (!b) continue;
        const json = JSON.parse(b.toString("utf8"));
        if (f.kind === "questions") q += json.questions.length;
        if (f.kind === "units") u = json.units.length;
      }
      if (pm && listed.length !== m.book.files.length) errors.push(`${offer.offerId}: package manifest lists ${listed.length} files, the Store manifest ${m.book.files.length}`);
      if (q !== m.book.questionCount || u !== m.book.unitCount) errors.push(`${offer.offerId}: book parts hold ${q} questions / ${u} units, the Store manifest says ${m.book.questionCount} / ${m.book.unitCount}`);
      if (pm && (pkg.counts?.questions !== q || pkg.counts?.units !== u)) errors.push(`${offer.offerId}: package manifest counts differ from the parts`);
    }
    if (m.overlay) {
      const ob = readObject(m.overlay.object, `${offer.offerId}/overlay`);
      if (ob) {
        const checked = validateOverlay(JSON.parse(ob.toString("utf8")), m.overlay, m.assets);
        if (!checked.ok) errors.push(`${offer.offerId}: overlay invalid: ${checked.errors.slice(0, 3).join("; ")}`);
        else for (const rec of checked.value!.assets) need.add(rec.key); // held assets are delivered on purpose; they are never placed
      }
    }
    if (m.legacyRemap) {
      const b = readObject(m.legacyRemap.object, `${offer.offerId}/legacy-remap`);
      if (b) {
        const doc = JSON.parse(b.toString("utf8")) as { id?: string; rows?: [string, string][] };
        if (doc.id !== m.legacyRemap.id || !Array.isArray(doc.rows) || doc.rows.length !== m.legacyRemap.rows || legacyRemapSignature(doc.rows) !== m.legacyRemap.signature) errors.push(`${offer.offerId}: legacy remap differs from the manifest`);
      }
    }
    for (const a of m.assets) readObject(a.object, `${offer.offerId}/${a.key}`);
    for (const k of need) if (!have.has(k)) errors.push(`${offer.offerId}: question references ${k} but the manifest has no such asset`);
    for (const k of have) if (!need.has(k) && !m.archive) warnings.push(`${offer.offerId}: asset ${k} is not referenced by any question`);
  }
  const objRoot = join(opts.dir, "v1/objects");
  if (existsSync(objRoot)) {
    for (const d of readdirSync(objRoot)) for (const f of readdirSync(join(objRoot, d))) if (!referenced.has(`v1/objects/${d}/${f}`)) warnings.push(`orphan object ${d}/${f}`);
  }
  res.ok = errors.length === 0;
  return res;
}
