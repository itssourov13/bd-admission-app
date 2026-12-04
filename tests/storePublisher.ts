// Shared in-memory publisher / network / disk for Store tests (SYNTHETIC data only). Extracted from store-installer.test.ts.
import { generateKeyPair, signPayload } from "../src/services/store/signature.ts";
import { sha256Bytes } from "../src/services/sha256.ts";
import { packSignature } from "../src/services/importer.ts";
import { legacyRemapSignature } from "../src/content/seedFormat.ts";
import { manifestPath, objectPath, CATALOGUE_PATH } from "../src/services/store/paths.ts";
import { createRangedPartTransfer } from "../src/services/store/partTransfer.ts";
import type { ObjectStorage, StoreDeps } from "../src/services/store/installer.ts";
import type { ObjectRef, StoreManifest } from "../src/services/store/types.ts";
import { makeCatalogue, makeManifest, makeOffer } from "./storeFixtures.ts";

// ---- in-memory publisher / network / disk (SYNTHETIC data only) ------------------------------------------------------------
export const enc = (v: unknown) => new TextEncoder().encode(typeof v === "string" ? v : JSON.stringify(v));
const ref = (bytes: Uint8Array, ext: ObjectRef["ext"] = "json"): ObjectRef => ({ sha256: sha256Bytes(bytes), bytes: bytes.length, ext });

export function mkPack(batch: string, paper: string, n: number, tag = "v1") {
  const qs = Array.from({ length: n }, (_, i) => ({
    id: `q-${batch}-${i + 1}`, text: `Synthetic ${batch} question ${i + 1} ${tag}`, type: "single_choice" as const, category: "varsity" as const, subject: "Synthetic",
    options: ["a", "b", "c", "d"].map((id, k) => ({ id, text: `Option ${id}`, order: k + 1 })), correctOptionIds: ["b"],
    answerVerificationStatus: "verified" as const, contentVerificationStatus: "verified" as const,
    appearances: [{ paperId: paper, questionNumber: i + 1, pageNumber: 1, sourceDocumentId: `src-${batch}` }], source: { documentId: `src-${batch}`, pageNumber: 1, questionNumber: i + 1 }
  }));
  return {
    schemaVersion: 1, batch: { id: batch, category: "varsity", description: "synthetic", sourceDocumentIds: [`src-${batch}`] },
    sourceDocuments: [{ id: `src-${batch}`, filename: `${batch}.json`, sourceType: "structured-data" }],
    institutions: [{ id: "inst-syn", code: "SYN", name: "Synthetic University" }],
    papers: [{ id: paper, institutionId: "inst-syn", category: "varsity", year: 2025, unit: "A" }],
    examRules: [], questions: qs
  };
}

export interface PackSpec { batch: string; paper: string; n: number; tag?: string; json?: any }
export class Publisher {
  files = new Map<string, Uint8Array>();
  fetched: string[] = [];
  fail = new Set<string>();
  tamper = new Set<string>();
  offline = false;
  rangeFailAfter: number | null = null;
  rangeServed = 0;
  noRange = false;
  kp = generateKeyPair();
  catalogueVersion = 0;
  offers: ReturnType<typeof makeOffer>[] = [];
  put(path: string, bytes: Uint8Array) { this.files.set(path, bytes); }
  offer(opts: { id: string; version: number; packs?: PackSpec[]; assets?: { key: string; seed: string; bytes?: Uint8Array }[]; bookParts?: { bookId: string; packageId: string; contentVersion: number; questionCount: number; unitCount: number; manifest: unknown; files: { path: string; kind: "book" | "units" | "questions"; text: string }[] }; kind?: StoreManifest["offerKind"]; library?: any; overlay?: { overlayId: string; contentVersion?: number; build(assets: { key: string; object: ObjectRef }[]): any }; minAppVersion?: string; remap?: { id: string; rows: [string, string][] } }) {
    const packs = (opts.packs ?? []).map((p) => {
      const json = p.json ?? mkPack(p.batch, p.paper, p.n, p.tag ?? "v1");
      const bytes = enc(json); const object = ref(bytes); this.put(objectPath(object), bytes);
      return { batchId: p.batch, signature: packSignature(json), questionCount: json.questions.length, paperIds: json.papers.map((x: { id: string }) => x.id), object };
    });
    const assets = (opts.assets ?? []).map((a) => { const bytes = a.bytes ?? enc(`image:${a.seed}`); const object = ref(bytes, "webp"); this.put(objectPath(object), bytes); return { key: a.key, object }; });
    const over: Partial<StoreManifest> = { offerId: opts.id, offerKind: opts.kind ?? "university_collection", version: opts.version, packs, assets, ...(opts.minAppVersion ? { minAppVersion: opts.minAppVersion } : {}) };
    if (opts.library) {
      const bytes = enc(opts.library); const object = ref(bytes); this.put(objectPath(object), bytes);
      over.libraryPack = { bookId: opts.library.book.id, contentVersion: opts.library.book.contentVersion, questionCount: opts.library.questions.length, object };
    }
    if (opts.bookParts) {
      const b = opts.bookParts;
      const mb = enc(b.manifest); const mref = ref(mb); this.put(objectPath(mref), mb);
      const files = b.files.map((f) => { const bytes = enc(f.text); const object = ref(bytes); this.put(objectPath(object), bytes); return { path: f.path, kind: f.kind, object }; });
      over.book = { bookId: b.bookId, packageId: b.packageId, contentVersion: b.contentVersion, questionCount: b.questionCount, unitCount: b.unitCount, manifest: mref, files };
    }
    if (opts.remap) {
      const bytes = enc({ id: opts.remap.id, rows: opts.remap.rows }); const object = ref(bytes); this.put(objectPath(object), bytes);
      over.legacyRemap = { id: opts.remap.id, rows: opts.remap.rows.length, signature: legacyRemapSignature(opts.remap.rows), object };
    }
    if (opts.overlay) {
      const doc = opts.overlay.build(assets);
      const bytes = enc(doc); const object = ref(bytes); this.put(objectPath(object), bytes);
      const held = doc.assets.filter((a: { status: string }) => a.status === "held").length;
      over.overlay = { overlayId: opts.overlay.overlayId, bookId: doc.bookId, contentVersion: doc.contentVersion, assetCount: doc.assets.length, placedAssetCount: doc.assets.length - held, heldAssetCount: held, questionCount: Object.keys(doc.questions).length, object };
    }
    const manifest = makeManifest(over);
    const mbytes = enc(manifest); this.put(manifestPath(opts.id, opts.version), mbytes);
    const o = makeOffer({ offerId: opts.id, offerKind: manifest.offerKind, version: opts.version, manifest: { sha256: sha256Bytes(mbytes), bytes: mbytes.length }, questionCount: manifest.counts.questions, packCount: packs.length, totalBytes: manifest.counts.totalBytes, assetCount: assets.length, sortOrder: 10 });
    this.offers = [...this.offers.filter((x) => x.offerId !== opts.id), o];
    return { manifest, offer: o };
  }
  publish(extra: { version?: number } = {}) {
    this.catalogueVersion = extra.version ?? this.catalogueVersion + 1;
    const payload = JSON.stringify(makeCatalogue(this.offers, this.catalogueVersion));
    this.put(CATALOGUE_PATH, enc(JSON.stringify(signPayload(payload, "k", this.kp.secretKey))));
  }
  get trusted() { return [{ keyId: "k", publicKey: this.kp.publicKey }]; }
}

export class Disk implements ObjectStorage {
  files = new Map<string, Uint8Array>();
  parts = new Map<string, Uint8Array>();
  /** Counts whole-object reads: a large object must never be read into memory. */
  bigReads = 0;
  private k = (r: ObjectRef) => `${r.sha256}.${r.ext}`;
  partBytes(r: ObjectRef) { return this.parts.get(this.k(r))?.length ?? 0; }
  appendPart(r: ObjectRef, offset: number, b: Uint8Array) {
    const cur = this.parts.get(this.k(r)) ?? new Uint8Array(0);
    if (cur.length !== offset) throw new Error("gap");
    const next = new Uint8Array(cur.length + b.length); next.set(cur); next.set(b, cur.length); this.parts.set(this.k(r), next);
  }
  async hashPart(r: ObjectRef) { const b = this.parts.get(this.k(r)); return b && b.length === r.bytes ? sha256Bytes(b) : null; }
  async hashStored(r: ObjectRef) { const b = this.files.get(this.k(r)); return b && b.length === r.bytes ? sha256Bytes(b) : null; }
  async commitPart(r: ObjectRef) { const b = this.parts.get(this.k(r)); if (!b || b.length !== r.bytes) throw new Error("incomplete"); this.files.set(this.k(r), b); this.parts.delete(this.k(r)); }
  async discardPart(r: ObjectRef) { this.parts.delete(this.k(r)); }
  async has(r: ObjectRef) { return this.files.get(this.k(r))?.length === r.bytes; }
  async write(r: ObjectRef, b: Uint8Array) { this.files.set(this.k(r), b); }
  async read(r: ObjectRef) { if (r.bytes > 4 * 1024 * 1024) this.bigReads++; const b = this.files.get(this.k(r)); if (!b) throw new Error("ENOENT"); return b; }
  async remove(r: ObjectRef) { this.files.delete(this.k(r)); }
}

export function setup(pub: Publisher, over: Partial<StoreDeps> = {}) {
  // Reusing an injected Disk simulates a fresh app process while preserving app-private files.
  // The ranged-transfer adapter must write to the same storage instance exposed as StoreDeps.storage.
  const disk = over.storage instanceof Disk ? over.storage : new Disk();
  const deps: StoreDeps = {
    fetchBytes: async (path) => {
      pub.fetched.push(path);
      if (pub.offline) throw new Error("offline");
      if (pub.fail.has(path)) throw new Error("connection reset");
      const b = pub.files.get(path);
      if (!b) throw new Error(`404 ${path}`);
      return pub.tamper.has(path) ? Uint8Array.from(b, (x, i) => (i === 0 ? x ^ 1 : x)) : b;
    },
    storage: disk, sha256Bytes, trustedKeys: pub.trusted, appVersion: "1.0.0",
    // Ranged large-object transport over the in-memory publisher (honours Range; `pub.rangeFailAfter` simulates a connection drop mid-object).
    downloadToPart: createRangedPartTransfer({
      sliceBytes: 1024 * 1024,
      fetchRange: async (path, start, end) => {
        pub.fetched.push(`${path}#${start}-${end}`);
        if (pub.offline) throw new Error("offline");
        const b = pub.files.get(path);
        if (!b) throw new Error(`404 ${path}`);
        if (pub.rangeFailAfter !== null && pub.rangeServed >= pub.rangeFailAfter) { pub.rangeFailAfter = null; throw new Error("connection reset"); }
        pub.rangeServed++;
        const body = b.subarray(start, end + 1);
        return { status: pub.noRange ? 200 : 206, bytes: pub.tamper.has(path) ? Uint8Array.from(body, (x, i) => (i === 0 && start === 0 ? x ^ 1 : x)) : Uint8Array.from(body) };
      },
      partBytes: (r) => disk.partBytes(r), appendPart: (r, o, b) => disk.appendPart(r, o, b), discardPart: (r) => disk.discardPart(r), objectPath
    }),
    ...over
  };
  return { disk, deps };
}
