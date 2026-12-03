// Test builders for Store contracts. SYNTHETIC data only.
import { computeFingerprint } from "../src/services/store/paths.ts";
import { payloadQuestionTotal } from "../src/services/store/validators.ts";
import { signPayload, generateKeyPair } from "../src/services/store/signature.ts";
import type { CatalogueOffer, ObjectRef, StoreCatalogue, StoreManifest } from "../src/services/store/types.ts";
import { sha256Hex } from "../src/services/sha256.ts";

export const hex = (seed: string): string => sha256Hex(seed);
export const ref = (seed: string, ext: ObjectRef["ext"] = "json", bytes = 100): ObjectRef => ({ sha256: hex(seed), bytes, ext });

export function makeManifest(over: Partial<StoreManifest> = {}): StoreManifest {
  const packs = over.packs ?? [{ batchId: "batch-a", signature: "sig-a", questionCount: 3, paperIds: ["paper-a"], object: ref("pack-a") }];
  const assets = over.assets ?? [{ key: "demo/fig-1.webp", object: ref("fig-1", "webp", 50) }];
  const base = {
    format: 1 as const, type: "store-manifest" as const, offerId: "demo-uni", offerKind: "university_collection" as const, version: 1,
    generatedAt: "2026-12-03T00:00:00.000Z", packs, assets, ...over
  };
  const assetBytes = assets.reduce((a, x) => a + x.object.bytes, 0);
  const counts = over.counts ?? {
    packs: packs.length, questions: payloadQuestionTotal({ packs, archive: over.archive, book: over.book, libraryPack: over.libraryPack }) ?? 0, papers: new Set(packs.flatMap((p) => p.paperIds)).size,
    assets: assets.length, assetBytes, totalBytes: assetBytes + packs.reduce((a, p) => a + p.object.bytes, 0) + (over.archive?.object.bytes ?? 0) + (over.book ? over.book.manifest.bytes + over.book.files.reduce((a, f) => a + f.object.bytes, 0) : 0) + (over.libraryPack?.object.bytes ?? 0) + (over.legacyRemap?.object.bytes ?? 0) + (over.overlay?.object.bytes ?? 0)
  };
  const m = { ...base, counts, fingerprint: "" } as StoreManifest;
  m.fingerprint = over.fingerprint ?? computeFingerprint(m);
  return m;
}

export function makeOffer(over: Partial<CatalogueOffer> = {}): CatalogueOffer {
  return {
    offerId: "demo-uni", offerKind: "university_collection", status: "available", category: "varsity", title: { en: "Demo University", bn: "ডেমো বিশ্ববিদ্যালয়" },
    sortOrder: 10, version: 1, manifest: { sha256: hex("manifest-demo"), bytes: 500 }, questionCount: 3, packCount: 1, totalBytes: 150, assetCount: 1,
    institutionIds: ["inst-syn"], access: "public", ...over
  };
}

export function makeCatalogue(offers: CatalogueOffer[] = [makeOffer()], catalogueVersion = 1): StoreCatalogue {
  return { format: 1, type: "store-catalogue", catalogueVersion, generatedAt: "2026-12-03T00:00:00.000Z", offers };
}

export function signedCatalogue(catalogue: StoreCatalogue = makeCatalogue()) {
  const kp = generateKeyPair();
  const payload = JSON.stringify(catalogue);
  const envelope = signPayload(payload, "test-key", kp.secretKey);
  return { kp, envelope, payload, trusted: [{ keyId: "test-key", publicKey: kp.publicKey }] };
}
