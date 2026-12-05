import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { freshDb } from "./helpers.ts";
import { Publisher, setup, enc } from "./storePublisher.ts";
import { makeCatalogue } from "./storeFixtures.ts";
import { CATALOGUE_PATH, objectPath } from "../src/services/store/paths.ts";
import { signPayload } from "../src/services/store/signature.ts";
import { sha256Bytes } from "../src/services/sha256.ts";
import { syncCatalogue } from "../src/services/store/installer.ts";
import { createBrandResolver, serializeBrandDocument, svgProblem, validateBrandDocument, validateBrandReferences, type BrandDocument } from "../src/services/store/brand.ts";
import { getBrandRegistry } from "../src/repositories/brand.ts";
import { validateCatalogue } from "../src/services/store/validators.ts";
import { SEED_BRAND_DOCUMENT } from "../src/features/branding/seedRegistry.ts";
import { resolveLogoAsset, setBrandDocument, setBrandFileUriResolver, getBrand } from "../src/features/branding/brandState.ts";
import { groupInstitutions, universityDisplayName, universityKeyOf } from "../src/features/catalog/universities.ts";
import { buildStore, verifyStore } from "../scripts/store/lib.ts";
import { generateKeyPair } from "../src/services/store/signature.ts";
import { HAS_CONTENT_ROOT, contentData } from "./contentRoot.ts";

// ---- SYNTHETIC "Zeta University": proves a new university needs no application code -----------------------------------------
const ZETA_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#123456"/></svg>';
const zetaDoc = (version: number, svg = ZETA_SVG): { doc: BrandDocument; svgBytes: Uint8Array } => {
  const svgBytes = enc(svg);
  return {
    svgBytes,
    doc: {
      format: 1, type: "brand-registry", registryVersion: version, variantSuffixes: ["u", "v"],
      institutions: [
        { key: "du", shortName: "DU", name: { en: "University of Dhaka", bn: "ঢাকা বিশ্ববিদ্যালয়" }, sortOrder: 10, aliases: [] },
        { key: "zu", shortName: "ZU", name: { en: "Zeta University", bn: "জেটা বিশ্ববিদ্যালয়" }, sortOrder: 5, aliases: ["zeta-unverified-bank"], logo: "zu" }
      ],
      publishers: [{ key: "zpress", shortName: "ZP", name: { en: "Zeta Press", bn: "জেটা প্রেস" }, sortOrder: 1, aliases: [] }],
      logos: [{ key: "zu", object: { sha256: sha256Bytes(svgBytes), bytes: svgBytes.length, ext: "svg" }, source: "synthetic", permission: "test" }]
    }
  };
};

function publishBrand(pub: Publisher, doc: BrandDocument, svgBytes?: Uint8Array, version = 1) {
  const docBytes = enc(serializeBrandDocument(doc));
  pub.put(objectPath({ sha256: sha256Bytes(docBytes), ext: "json" }), docBytes);
  if (svgBytes) pub.put(objectPath(doc.logos[0].object), svgBytes);
  pub.catalogueVersion += 1;
  const cat = { ...makeCatalogue(pub.offers, pub.catalogueVersion), brand: { version, object: { sha256: sha256Bytes(docBytes), bytes: docBytes.length, ext: "json" as const } } };
  pub.put(CATALOGUE_PATH, enc(JSON.stringify(signPayload(JSON.stringify(cat), "k", pub.kp.secretKey))));
}

test("a synthetic university arrives through the Store with its logo and needs no application code", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { doc, svgBytes } = zetaDoc(1);
  publishBrand(pub, doc, svgBytes);
  const { deps, disk } = setup(pub);

  const r = await syncCatalogue(db, deps);
  assert.equal(r.ok, true);
  assert.equal(r.brand?.status, "updated");
  assert.equal(r.brand?.logosFetched, 1);
  assert.equal(await disk.has(doc.logos[0].object), true, "logo stored content-addressed");

  const held = await getBrandRegistry(db);
  assert.equal(held?.version, 1);
  assert.deepEqual(held?.logos.map((l) => l.key), ["zu"]);

  // The app resolves it purely from data: names, order, variant grouping (ZU-V is Zeta, never a separate university) and artwork.
  setBrandFileUriResolver((ref) => `file:///private/${ref.sha256}.${ref.ext}`);
  setBrandDocument(held!.document);
  try {
    const brand = getBrand();
    assert.equal(universityKeyOf("ZU-V"), "zu");
    assert.equal(universityKeyOf("zeta-unverified-bank"), "zu");
    assert.equal(universityDisplayName("ZU-U", "UNVERIFIED — whatever stored", "en"), "Zeta University");
    assert.equal(universityDisplayName("ZU", "x", "bn"), "জেটা বিশ্ববিদ্যালয়");
    const groups = groupInstitutions([
      { id: "du", code: "DU", name: "Dhaka", paperCount: 1, questionCount: 1, eligibleCount: 1, reviewCandidateCount: 0 },
      { id: "zu-v", code: "ZU-V", name: "Zeta V", paperCount: 1, questionCount: 1, eligibleCount: 1, reviewCandidateCount: 0 },
      { id: "zu-u", code: "ZU-U", name: "Zeta U", paperCount: 1, questionCount: 1, eligibleCount: 1, reviewCandidateCount: 0 }
    ]);
    assert.deepEqual(groups.map((g) => g.key), ["zu", "du"], "registry sortOrder decides the order");
    assert.deepEqual(groups[0].institutionIds, ["zu-v", "zu-u"]);
    const asset = resolveLogoAsset(brand.institution("ZU-V"));
    assert.equal(asset?.kind, "file");
    assert.match((asset as { uri: string }).uri, /^file:\/\/\/private\/[0-9a-f]{64}\.svg$/);
    assert.equal(brand.publisher("ZPress")?.key, "zpress");
  } finally { setBrandFileUriResolver(null); setBrandDocument(null); }
});

test("missing or tampered logos degrade gracefully and heal on the next sync", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { doc, svgBytes } = zetaDoc(1);
  publishBrand(pub, doc, svgBytes);
  pub.tamper.add(objectPath(doc.logos[0].object));
  const { deps, disk } = setup(pub);
  const first = await syncCatalogue(db, deps);
  assert.equal(first.ok, true, "a bad logo never fails the catalogue sync");
  assert.deepEqual(first.brand?.logosMissing, ["zu"]);
  assert.equal(await disk.has(doc.logos[0].object), false, "nothing unverified is stored");
  assert.equal((await getBrandRegistry(db))?.logos.length, 0);
  assert.equal(resolveLogoAsset(createBrandResolver(doc).institution("zu")), undefined, "no file => monogram");

  pub.tamper.clear();
  publishBrand(pub, doc, svgBytes);
  const second = await syncCatalogue(db, deps);
  assert.equal(second.brand?.status, "healed");
  assert.equal((await getBrandRegistry(db))?.logos.length, 1);
  const third = await syncCatalogue(db, deps);
  assert.equal(third.brand?.status, "unchanged");
});

test("an SVG with active content is refused and never stored", async () => {
  assert.ok(svgProblem('<svg viewBox="0 0 1 1"><script>x</script></svg>'));
  assert.ok(svgProblem('<svg viewBox="0 0 1 1"><image href="https://evil/x.png"/></svg>'));
  assert.ok(svgProblem('<svg viewBox="0 0 1 1" onload="x()"></svg>'));
  assert.equal(svgProblem(ZETA_SVG), null);
  const db = await freshDb();
  const pub = new Publisher();
  const bad = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><script>alert(1)</script></svg>';
  const { doc, svgBytes } = zetaDoc(1, bad);
  publishBrand(pub, doc, svgBytes);
  const { deps, disk } = setup(pub);
  const r = await syncCatalogue(db, deps);
  assert.deepEqual(r.brand?.logosMissing, ["zu"]);
  assert.equal(await disk.has(doc.logos[0].object), false);
});

test("registry versions are monotonic and immutable on the device", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const v2 = zetaDoc(2);
  publishBrand(pub, v2.doc, v2.svgBytes, 2);
  const { deps } = setup(pub);
  assert.equal((await syncCatalogue(db, deps)).brand?.status, "updated");
  const v1 = zetaDoc(1);
  publishBrand(pub, v1.doc, v1.svgBytes, 1);
  assert.equal((await syncCatalogue(db, deps)).brand?.status, "stale", "a lower version never replaces the held registry");
  assert.equal((await getBrandRegistry(db))?.version, 2);
  const changed = zetaDoc(2);
  changed.doc.institutions[1].shortName = "ZZ";
  publishBrand(pub, changed.doc, changed.svgBytes, 2);
  assert.equal((await syncCatalogue(db, deps)).brand?.status, "failed", "same version, different content is refused");
  assert.equal((await getBrandRegistry(db))?.document.institutions[1].shortName, "ZU");
});

test("a catalogue without a registry leaves the held registry untouched (existing installs)", async () => {
  const db = await freshDb();
  const pub = new Publisher();
  const { doc, svgBytes } = zetaDoc(1);
  publishBrand(pub, doc, svgBytes);
  const { deps } = setup(pub);
  await syncCatalogue(db, deps);
  pub.publish();
  const r = await syncCatalogue(db, deps);
  assert.equal(r.ok, true);
  assert.equal(r.brand, undefined);
  assert.equal((await getBrandRegistry(db))?.version, 1);
});

test("registry validation and cross-references", () => {
  const { doc } = zetaDoc(1);
  assert.equal(validateBrandDocument(doc).ok, true);
  assert.equal(validateBrandDocument({ ...doc, institutions: [...doc.institutions, { ...doc.institutions[0] }] }).ok, false, "duplicate key");
  assert.equal(validateBrandDocument({ ...doc, institutions: [{ ...doc.institutions[1], logo: "nope" }] }).ok, false, "unknown logo");
  const offers = [{ offerId: "zu", offerKind: "university_collection", institutionIds: ["zu", "zeta-unverified-bank"] }, { offerId: "bk", offerKind: "publisher_book", institutionIds: [], publisherId: "zpress" }];
  assert.deepEqual(validateBrandReferences(doc, offers), []);
  assert.equal(validateBrandReferences(doc, [{ offerId: "x", offerKind: "university_collection", institutionIds: ["unknown-uni"] }]).length, 1);
  assert.equal(validateBrandReferences(doc, [{ offerId: "x", offerKind: "publisher_book", institutionIds: [], publisherId: "ghost" }]).length, 1);
  assert.equal(validateCatalogue({ ...makeCatalogue(), brand: { version: 1, object: { sha256: "zz", bytes: 1, ext: "json" } } }).ok, false);
});

test("the publisher builds, signs and verifies a tree that carries a brand registry; broken references stop the build", () => {
  const root = mkdtempSync(join(tmpdir(), "brand-pub-"));
  mkdirSync(join(root, "data/question-packs"), { recursive: true });
  mkdirSync(join(root, "data/branding/logos"), { recursive: true });
  const { doc } = zetaDoc(1);
  writeFileSync(join(root, "data/branding/logos/zu.svg"), ZETA_SVG);
  const source = { ...doc, logos: [{ key: "zu", file: "logos/zu.svg", source: "synthetic" }] };
  writeFileSync(join(root, "data/branding/registry.json"), JSON.stringify(source));
  const kp = generateKeyPair();
  const config = { format: 1 as const, brandRegistry: "data/branding/registry.json", offers: [
    { offerId: "zu", offerKind: "university_collection" as const, category: "varsity" as const, sortOrder: 1, status: "coming_soon" as const, title: { en: "Z", bn: "জ" }, institutionIds: ["zu"] }
  ] };
  const out = join(root, "out");
  const built = buildStore({ root, outDir: out, config, now: "2026-12-05T00:00:00.000Z", signing: { keyId: "t", secretKey: kp.secretKey } });
  assert.deepEqual(built.problems, []);
  const v = verifyStore({ dir: out, trustedKeys: [{ keyId: "t", publicKey: kp.publicKey }], requireSignature: true });
  assert.deepEqual(v.errors, []);
  const again = buildStore({ root, outDir: out, config, now: "2027-01-01T00:00:00.000Z", signing: { keyId: "t", secretKey: kp.secretKey } });
  assert.equal(again.catalogueVersion, built.catalogueVersion, "unchanged inputs => unchanged catalogue (deterministic)");

  const unknown = buildStore({ root, outDir: join(root, "o2"), config: { ...config, offers: [{ ...config.offers[0], institutionIds: ["not-in-registry"] }] }, now: "2026-12-05T00:00:00.000Z" });
  assert.equal(unknown.ok, false);
  assert.match(unknown.problems.join("\n"), /not in the brand registry/);

  writeFileSync(join(root, "data/branding/registry.json"), JSON.stringify({ ...source, institutions: [{ ...source.institutions[1], shortName: "ZZ" }, source.institutions[0]] }));
  const unbumped = buildStore({ root, outDir: out, config, now: "2026-12-06T00:00:00.000Z" });
  assert.equal(unbumped.ok, false);
  assert.match(unbumped.problems.join("\n"), /bump registryVersion/);
});

test("university and publisher logos are content-only and never bundled in the app", () => {
  for (const gone of [
    "../src/features/branding/bundledLogos.ts", "../src/features/catalog/universityLogos.ts", "../src/features/library/publisherLogos.ts",
    "../assets/universities/du.svg", "../assets/universities/ru.svg", "../assets/universities/ju.svg",
    "../assets/universities/hstu.png", "../assets/universities/cu.png", "../assets/publishers/aspect.png"
  ]) assert.equal(existsSync(new URL(gone, import.meta.url)), false, `${gone} must stay outside the app bundle`);
});

test("the offline seed agrees with the content repository registry for every seeded identity", { skip: !HAS_CONTENT_ROOT }, () => {
  const live = JSON.parse(readFileSync(contentData("branding", "registry.json"), "utf8")) as BrandDocument;
  for (const kind of ["institutions", "publishers"] as const) {
    for (const s of SEED_BRAND_DOCUMENT[kind]) {
      const l = live[kind].find((x) => x.key === s.key);
      assert.ok(l, `${kind} ${s.key} missing from the content registry`);
      assert.deepEqual({ ...l, logo: undefined }, { ...s, logo: undefined });
    }
  }
});

test("the content repository registry is valid and fully backs the published offers", { skip: !HAS_CONTENT_ROOT }, () => {
  const live = JSON.parse(readFileSync(contentData("branding", "registry.json"), "utf8"));
  assert.ok(live.logos.every((l: { file: string }) => existsSync(contentData("branding", l.file))));
  const config = JSON.parse(readFileSync(contentData("store", "collections.json"), "utf8"));
  const doc = { ...live, type: "brand-registry", logos: live.logos.map((l: { key: string }) => ({ key: l.key, object: { sha256: "0".repeat(64), bytes: 1, ext: "png" } })) };
  assert.equal(validateBrandDocument(doc).ok, true);
  assert.deepEqual(validateBrandReferences(doc, config.offers), []);
});
