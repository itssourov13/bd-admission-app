// Brand registry synchronisation (ADR-075). Pure and dependency-injected like installer.ts: no React Native, no fs.
//
// The signed catalogue pins the registry document by hash; the document pins every logo by hash. Therefore a device that trusts the catalogue
// signature trusts exactly those bytes and no others. Nothing here can fail a catalogue sync or touch questions, attempts or profile data:
// a missing, oversized, unreadable or unsafe logo only leaves that identity on its monogram until a later sync repairs it.
import type { SqlDb } from "../../db/types.ts";
import * as brand from "../../repositories/brand.ts";
import { MAX_BRAND_LOGO_BYTES, svgProblem, validateBrandDocument, type BrandDocument } from "./brand.ts";
import { objectPath } from "./paths.ts";
import { MAX_STRUCTURED_OBJECT_BYTES, type ObjectRef, type StoreCatalogue } from "./types.ts";
import type { StoreDeps } from "./installer.ts";

export type BrandSyncStatus = "none" | "unchanged" | "updated" | "healed" | "stale" | "failed";
export interface BrandSyncResult {
  status: BrandSyncStatus;
  version?: number;
  logosFetched: number;
  /** Logo keys that could not be delivered this time (kept out of the persisted set; retried on the next sync). */
  logosMissing: string[];
  error?: string;
}

const decode = (d: StoreDeps, b: Uint8Array) => (d.decodeUtf8 ?? ((x: Uint8Array) => new TextDecoder().decode(x)))(b);
const hex = async (d: StoreDeps, b: Uint8Array) => d.sha256Bytes(b);

async function fetchVerified(ref: ObjectRef, maxBytes: number, deps: StoreDeps): Promise<Uint8Array> {
  if (ref.bytes > maxBytes) throw new Error(`object ${ref.sha256.slice(0, 8)} exceeds ${maxBytes} bytes`);
  const bytes = await deps.fetchBytes(objectPath(ref), deps.signal);
  if (bytes.length !== ref.bytes || (await hex(deps, bytes)) !== ref.sha256) throw new Error(`object ${ref.sha256.slice(0, 8)} failed hash/size verification`);
  return bytes;
}

/** Makes one logo present and verified in storage. Throws on any problem; the caller treats a throw as "this logo is missing for now". */
async function ensureLogo(ref: ObjectRef, deps: StoreDeps): Promise<boolean> {
  if (await deps.storage.has(ref)) return false;
  const bytes = await fetchVerified(ref, MAX_BRAND_LOGO_BYTES, deps);
  if (ref.ext === "svg") { const problem = svgProblem(decode(deps, bytes)); if (problem) throw new Error(`logo ${ref.sha256.slice(0, 8)}: ${problem}`); }
  await deps.storage.write(ref, bytes);
  return true;
}

async function deliverLogos(doc: BrandDocument, deps: StoreDeps): Promise<{ present: brand.StoredBrandLogo[]; fetched: number; missing: string[] }> {
  const present: brand.StoredBrandLogo[] = [];
  const missing: string[] = [];
  let fetched = 0;
  for (const logo of doc.logos) {
    try {
      if (await ensureLogo(logo.object, deps)) fetched++;
      present.push({ key: logo.key, sha256: logo.object.sha256, ext: logo.object.ext, bytes: logo.object.bytes });
    } catch { missing.push(logo.key); }
  }
  return { present, fetched, missing };
}

/**
 * Applies the catalogue's brand registry when it is newer than the one the device holds (monotonic: a lower or equal version never replaces it),
 * and repairs missing logo files of the held registry. Returns what happened; never throws for content problems.
 */
export async function syncBrand(db: SqlDb, catalogue: Pick<StoreCatalogue, "brand">, deps: StoreDeps): Promise<BrandSyncResult> {
  const ref = catalogue.brand;
  if (!ref) return { status: "none", logosFetched: 0, logosMissing: [] };
  const now = (deps.now ?? Date.now)();
  const held = await brand.getBrandRegistry(db);
  try {
    if (held && held.version > ref.version) return { status: "stale", version: held.version, logosFetched: 0, logosMissing: [] };
    if (held && held.version === ref.version) {
      if (held.sha256 !== ref.object.sha256) return { status: "failed", version: held.version, logosFetched: 0, logosMissing: [], error: "registry version is already held with different content (versions are immutable)" };
      // Same registry: only repair logos whose file is gone or that never arrived.
      const heldKeys = new Set(held.logos.map((l) => l.key));
      const gone: string[] = [];
      for (const l of held.logos) if (!(await deps.storage.has({ sha256: l.sha256, ext: l.ext, bytes: l.bytes }))) gone.push(l.key);
      const lacking = held.document.logos.filter((l) => !heldKeys.has(l.key) || gone.includes(l.key));
      if (lacking.length === 0) return { status: "unchanged", version: held.version, logosFetched: 0, logosMissing: [] };
      const out = await deliverLogos(held.document, deps);
      const json = JSON.stringify(held.document);
      await brand.replaceBrandRegistry(db, { version: held.version, sha256: held.sha256, json, logos: out.present }, now);
      return { status: "healed", version: held.version, logosFetched: out.fetched, logosMissing: out.missing };
    }
    const bytes = await fetchVerified(ref.object, MAX_STRUCTURED_OBJECT_BYTES, deps);
    const text = decode(deps, bytes);
    const checked = validateBrandDocument(JSON.parse(text), { registryVersion: ref.version });
    if (!checked.ok || !checked.value) return { status: "failed", logosFetched: 0, logosMissing: [], error: `registry invalid: ${checked.errors.slice(0, 2).join("; ")}` };
    const out = await deliverLogos(checked.value, deps);
    await brand.replaceBrandRegistry(db, { version: ref.version, sha256: ref.object.sha256, json: text, logos: out.present }, now);
    return { status: "updated", version: ref.version, logosFetched: out.fetched, logosMissing: out.missing };
  } catch (e) {
    return { status: "failed", ...(held ? { version: held.version } : {}), logosFetched: 0, logosMissing: [], error: e instanceof Error ? e.message : "brand sync failed" };
  }
}
