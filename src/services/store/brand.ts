// Brand registry document: the single contract shared by the publisher (scripts/store/lib.ts), the offline verifier and the app (ADR-075).
// Pure: no React Native, no I/O. See docs/store/BRANDING.md.
//
// University and publisher identity (names, short names, aliases, logo) is CONTENT, not application code. The content repository's
// `data/branding/registry.json` is turned into one content-addressed JSON object that the signed catalogue points at (`catalogue.brand`);
// each logo is an ordinary immutable object (svg/png/webp/jpg) referenced by hash from the document. A new university is therefore a
// content-repository change plus a publish, never an app release.
import { SHA256_RE } from "./paths.ts";
import { MAX_STRUCTURED_OBJECT_BYTES, type LocalizedText, type ObjectExt, type ObjectRef, type Validation } from "./types.ts";

export const BRAND_FORMAT = 1;
export const BRAND_KEY_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const BRAND_LOGO_EXTS: readonly ObjectExt[] = ["svg", "png", "webp", "jpg"];
/** Original artwork is delivered unmodified; this bound keeps a logo from becoming a download problem (largest current logo is ~130 KB). */
export const MAX_BRAND_LOGO_BYTES = 2 * 1024 * 1024;
export const MAX_BRAND_ENTRIES = 500;

/** Provenance recorded exactly as sourced; the app never interprets it (it is for audits and the Neon registry). */
export interface BrandLogoProvenance {
  source?: string;
  licence?: string;
  permission?: string;
  note?: string;
}

export interface BrandLogoRecord extends BrandLogoProvenance {
  key: string;
  object: ObjectRef;
}

export interface BrandIdentityRecord {
  key: string;
  shortName: string;
  name: LocalizedText;
  sortOrder: number;
  /** Other lowercase codes/ids/slugs that mean this identity (e.g. a stored institution id such as "hstu-unverified-bank"). */
  aliases: string[];
  /** Key of an entry in `logos`; absent = no artwork (the app shows a monogram). */
  logo?: string;
}

export interface BrandDocument {
  format: typeof BRAND_FORMAT;
  type: "brand-registry";
  /** Monotonic; the device never applies a lower version than the one it holds. */
  registryVersion: number;
  /**
   * Internal content-quality decorations on an institution code ("RU-V" verified bank, "JU-U" unverified bank). A code that is an
   * identity key/alias plus one of these suffixes belongs to that identity and never becomes a separate university.
   */
  variantSuffixes: string[];
  institutions: BrandIdentityRecord[];
  publishers: BrandIdentityRecord[];
  logos: BrandLogoRecord[];
}

/** What the catalogue carries: the version (cheap change detection) and the hash-pinned document object. */
export interface BrandRegistryRef {
  version: number;
  object: ObjectRef;
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => v !== null && typeof v === "object" && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const str = (v: unknown, max: number): v is string => typeof v === "string" && v.trim() !== "" && v.length <= max;
const optStr = (v: unknown): v is string | undefined => v === undefined || (typeof v === "string" && v.length <= 600);

function validateIdentities(input: unknown, kind: "institutions" | "publishers", logoKeys: ReadonlySet<string>, errors: string[]): BrandIdentityRecord[] {
  if (!Array.isArray(input)) { errors.push(`${kind}: expected an array`); return []; }
  if (input.length > MAX_BRAND_ENTRIES) errors.push(`${kind}: more than ${MAX_BRAND_ENTRIES} entries`);
  const out: BrandIdentityRecord[] = [];
  const seen = new Set<string>();
  const claimedAlias = new Map<string, string>();
  input.forEach((raw, i) => {
    const p = `${kind}[${i}]`;
    if (!isRec(raw)) { errors.push(`${p}: expected an object`); return; }
    const before = errors.length;
    if (typeof raw.key !== "string" || !BRAND_KEY_RE.test(raw.key)) errors.push(`${p}.key: expected lowercase letters, digits and dashes`);
    else if (seen.has(raw.key)) errors.push(`${p}.key: duplicate ${raw.key}`);
    else seen.add(raw.key);
    if (!str(raw.shortName, 24)) errors.push(`${p}.shortName: expected a short non-empty string`);
    if (!isRec(raw.name) || !str(raw.name.en, 200) || !str(raw.name.bn, 200)) errors.push(`${p}.name: expected { en, bn } non-empty strings`);
    if (!isInt(raw.sortOrder, 0, 1_000_000)) errors.push(`${p}.sortOrder: expected a non-negative integer`);
    const aliases = raw.aliases === undefined ? [] : raw.aliases;
    if (!Array.isArray(aliases) || !aliases.every((a) => typeof a === "string" && /^[a-z0-9][a-z0-9._-]{0,79}$/.test(a))) errors.push(`${p}.aliases: expected lowercase code strings`);
    else for (const a of aliases as string[]) {
      const owner = claimedAlias.get(a);
      if (owner && owner !== raw.key) errors.push(`${p}.aliases: "${a}" already belongs to ${owner}`);
      else if (typeof raw.key === "string") claimedAlias.set(a, raw.key);
    }
    if (raw.logo !== undefined && (typeof raw.logo !== "string" || !logoKeys.has(raw.logo))) errors.push(`${p}.logo: unknown logo key`);
    if (errors.length === before) {
      const name = raw.name as Rec;
      out.push({
        key: raw.key as string, shortName: raw.shortName as string, name: { en: name.en as string, bn: name.bn as string }, sortOrder: raw.sortOrder as number,
        aliases: [...(aliases as string[])], ...(typeof raw.logo === "string" ? { logo: raw.logo } : {})
      });
    }
  });
  return out;
}

export function validateBrandDocument(input: unknown, expect: { registryVersion?: number } = {}): Validation<BrandDocument> {
  const errors: string[] = [];
  if (!isRec(input)) return { ok: false, value: null, errors: ["brand registry: expected an object"] };
  if (input.format !== BRAND_FORMAT) errors.push(`format: unsupported (expected ${BRAND_FORMAT})`);
  if (input.type !== "brand-registry") errors.push("type: expected 'brand-registry'");
  if (!isInt(input.registryVersion, 1, 1_000_000)) errors.push("registryVersion: expected a positive integer");
  else if (expect.registryVersion !== undefined && input.registryVersion !== expect.registryVersion) errors.push(`registryVersion: ${input.registryVersion} differs from the catalogue's ${expect.registryVersion}`);
  const suffixes = input.variantSuffixes;
  if (!Array.isArray(suffixes) || suffixes.length > 16 || !suffixes.every((s) => typeof s === "string" && /^[a-z]{1,8}$/.test(s))) errors.push("variantSuffixes: expected up to 16 lowercase letter tokens");

  const logos: BrandLogoRecord[] = [];
  const logoKeys = new Set<string>();
  if (!Array.isArray(input.logos)) errors.push("logos: expected an array");
  else {
    if (input.logos.length > MAX_BRAND_ENTRIES) errors.push(`logos: more than ${MAX_BRAND_ENTRIES} entries`);
    input.logos.forEach((raw, i) => {
      const p = `logos[${i}]`;
      if (!isRec(raw)) { errors.push(`${p}: expected an object`); return; }
      const before = errors.length;
      if (typeof raw.key !== "string" || !BRAND_KEY_RE.test(raw.key)) errors.push(`${p}.key: expected lowercase letters, digits and dashes`);
      else if (logoKeys.has(raw.key)) errors.push(`${p}.key: duplicate ${raw.key}`);
      const o = raw.object;
      if (!isRec(o) || typeof o.sha256 !== "string" || !SHA256_RE.test(o.sha256) || !isInt(o.bytes, 1, MAX_BRAND_LOGO_BYTES) || typeof o.ext !== "string" || !(BRAND_LOGO_EXTS as readonly string[]).includes(o.ext)) {
        errors.push(`${p}.object: expected { sha256, bytes (1..${MAX_BRAND_LOGO_BYTES}), ext (${BRAND_LOGO_EXTS.join("/")}) }`);
      }
      for (const f of ["source", "licence", "permission", "note"] as const) if (!optStr(raw[f])) errors.push(`${p}.${f}: expected a string`);
      if (errors.length === before) {
        const obj = o as Rec;
        logoKeys.add(raw.key as string);
        logos.push({
          key: raw.key as string, object: { sha256: obj.sha256 as string, bytes: obj.bytes as number, ext: obj.ext as ObjectExt },
          ...(typeof raw.source === "string" ? { source: raw.source } : {}), ...(typeof raw.licence === "string" ? { licence: raw.licence } : {}),
          ...(typeof raw.permission === "string" ? { permission: raw.permission } : {}), ...(typeof raw.note === "string" ? { note: raw.note } : {})
        });
      }
    });
  }
  const institutions = validateIdentities(input.institutions, "institutions", logoKeys, errors);
  const publishers = validateIdentities(input.publishers, "publishers", logoKeys, errors);
  if (errors.length > 0) return { ok: false, value: null, errors };
  return {
    ok: true, errors,
    value: { format: BRAND_FORMAT, type: "brand-registry", registryVersion: input.registryVersion as number, variantSuffixes: [...(suffixes as string[])], institutions, publishers, logos }
  };
}

/** Validates the catalogue's brand pointer (used by validators.validateCatalogue). */
export function validateBrandRef(input: unknown, errors: string[]): BrandRegistryRef | undefined {
  if (input === undefined) return undefined;
  if (!isRec(input) || !isInt(input.version, 1, 1_000_000) || !isRec(input.object)) { errors.push("catalogue.brand: expected { version, object }"); return undefined; }
  const o = input.object;
  if (typeof o.sha256 !== "string" || !SHA256_RE.test(o.sha256) || !isInt(o.bytes, 1, MAX_STRUCTURED_OBJECT_BYTES) || o.ext !== "json") {
    errors.push("catalogue.brand.object: expected a JSON object reference within the structured-object limit");
    return undefined;
  }
  return { version: input.version, object: { sha256: o.sha256, bytes: o.bytes as number, ext: "json" } };
}

/** Deterministic bytes of a brand document (stable key order is the caller's responsibility: the publisher builds it in sorted order). */
export function serializeBrandDocument(doc: BrandDocument): string {
  return JSON.stringify(doc);
}

/**
 * Cross-checks the registry against what the catalogue publishes: every university offer's institution id must resolve to a registry
 * institution, every `publisherId` must be a registry publisher, and no two identities may share a key or alias. Pure; used by the
 * publisher (build) and the offline verifier so a catalogue that points at an unknown identity can never be signed.
 */
export function validateBrandReferences(doc: BrandDocument, offers: readonly { offerId: string; offerKind: string; institutionIds: readonly string[]; publisherId?: string }[]): string[] {
  const problems: string[] = [];
  const resolver = createBrandResolver(doc);
  const publisherKeys = new Set(doc.publishers.map((p) => p.key));
  const owners = new Map<string, string>();
  for (const [kind, list] of [["institution", doc.institutions], ["publisher", doc.publishers]] as const) {
    for (const rec of list) for (const token of [rec.key, ...rec.aliases]) {
      const scoped = `${kind}:${token}`;
      const prev = owners.get(scoped);
      if (prev && prev !== rec.key) problems.push(`${kind} alias "${token}" is claimed by both ${prev} and ${rec.key}`);
      owners.set(scoped, rec.key);
    }
  }
  for (const o of offers) {
    if (o.offerKind === "university_collection") {
      for (const id of o.institutionIds) if (!resolver.institution(id)) problems.push(`offer ${o.offerId}: institution "${id}" is not in the brand registry (add it to data/branding/registry.json)`);
    }
    if (o.publisherId !== undefined && !publisherKeys.has(o.publisherId)) problems.push(`offer ${o.offerId}: publisherId "${o.publisherId}" is not in the brand registry`);
    if (o.offerKind === "publisher_book" && o.publisherId === undefined) problems.push(`offer ${o.offerId}: a publisher book must name its publisherId`);
  }
  return problems;
}

export interface BrandResolver {
  readonly registryVersion: number;
  /** Sorted by sortOrder then key. */
  readonly institutions: readonly BrandIdentityRecord[];
  readonly publishers: readonly BrandIdentityRecord[];
  /** Parent institution key for any stored code/id/slug ("RU-V" -> "ru"); unknown codes keep their own suffix-stripped lowercase form. */
  institutionKeyOf(code: string): string;
  /** The registry institution a code belongs to, or null when the registry does not know it. */
  institution(code: string): BrandIdentityRecord | null;
  /** The registry publisher for a key, alias, slug or logo key (case-insensitive), or null. */
  publisher(token: string | null | undefined): BrandIdentityRecord | null;
  logo(key: string | undefined): BrandLogoRecord | undefined;
  /** Order index of an institution key (unknown keys sort after known ones). */
  orderOf(key: string): number;
}

const byOrder = (a: BrandIdentityRecord, b: BrandIdentityRecord): number => a.sortOrder - b.sortOrder || a.key.localeCompare(b.key);

/** Builds the lookup tables once; every query afterwards is O(1). Pure. */
export function createBrandResolver(doc: BrandDocument): BrandResolver {
  const institutions = [...doc.institutions].sort(byOrder);
  const publishers = [...doc.publishers].sort(byOrder);
  const logos = new Map(doc.logos.map((l) => [l.key, l] as const));
  const index = (list: readonly BrandIdentityRecord[]) => {
    const m = new Map<string, BrandIdentityRecord>();
    for (const rec of list) { m.set(rec.key, rec); for (const a of rec.aliases) if (!m.has(a)) m.set(a, rec); }
    return m;
  };
  const instIndex = index(institutions);
  const pubIndex = index(publishers);
  const suffixes = doc.variantSuffixes.length > 0 ? new RegExp(`^(.+)-(?:${doc.variantSuffixes.map((s) => s.replace(/[^a-z]/gi, "")).join("|")})$`, "i") : null;
  const order = new Map(institutions.map((r, i) => [r.key, i] as const));

  const keyOf = (code: string): string => {
    const token = code.trim().toLowerCase();
    const direct = instIndex.get(token);
    if (direct) return direct.key;
    const m = suffixes?.exec(token);
    const stripped = m ? m[1] : token;
    return instIndex.get(stripped)?.key ?? stripped;
  };
  return {
    registryVersion: doc.registryVersion, institutions, publishers,
    institutionKeyOf: keyOf,
    institution: (code) => instIndex.get(keyOf(code)) ?? null,
    publisher: (token) => (token ? pubIndex.get(token.trim().toLowerCase()) ?? null : null),
    logo: (key) => (key ? logos.get(key) : undefined),
    orderOf: (key) => order.get(key) ?? institutions.length
  };
}

/**
 * Logos are third-party artwork delivered as data, so an SVG is treated as untrusted: it must be a plain self-contained vector file with a
 * viewBox. Active content, external references and entity tricks are refused by the publisher AND again on the device before drawing.
 * Returns a problem description, or null when the text is acceptable.
 */
export function svgProblem(text: string): string | null {
  const body = text.replace(/^\uFEFF/, "").trimStart();
  if (!/^(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(body)) return "not an SVG document";
  if (!/<\/svg>\s*$/i.test(body)) return "SVG is not closed";
  if (!/\sviewBox\s*=/.test(body)) return "SVG needs a viewBox to scale";
  if (/<script|<foreignObject|javascript:|<!ENTITY|<!DOCTYPE|<iframe|<audio|<video|\son[a-z]+\s*=/i.test(body)) return "SVG contains active content or entity declarations";
  if (/(?:xlink:)?href\s*=\s*["'](?!#|data:image\/(?:png|jpeg|webp);base64,)/i.test(body)) return "SVG references an external resource";
  if (/url\(\s*["']?(?!#)/i.test(body)) return "SVG references an external resource";
  return null;
}
