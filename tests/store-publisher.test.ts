import assert from "node:assert/strict";
import { test } from "node:test";
import { appendFileSync, copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildStore, loadConfig, verifyStore, type StoreConfig } from "../scripts/store/lib.ts";
import { generateKeyPair } from "../src/services/store/signature.ts";
import { contentData } from "./contentRoot.ts";

const root = contentData("..");
const contentRoot = contentData("..");
const config = loadConfig(contentData("store", "collections.json"));
const NOW = "2026-12-03T00:00:00.000Z";
const kp = generateKeyPair();
const signing = { keyId: "test", secretKey: kp.secretKey };
const trusted = [{ keyId: "test", publicKey: kp.publicKey }];
const tmp = () => mkdtempSync(join(tmpdir(), "store-pub-"));
const duConfig = (): StoreConfig => ({ format: 1, offers: [config.offers.find((o) => o.offerId === "du")!] });
function duPacks(): string {
  const dir = tmp();
  for (const f of readdirSync(contentData("question-packs")).filter((x) => x.startsWith("du-") && x.endsWith(".json"))) copyFileSync(contentData("question-packs", f), join(dir, f));
  return dir;
}

test("real publish tree: scope, counts, signature and independent verification", () => {
  const out = tmp();
  try {
    const res = buildStore({ root, outDir: out, config, now: NOW, signing });
    assert.equal(res.ok, true, res.problems.join("\n"));
    assert.deepEqual(res.offers.map((o) => o.offerId).sort(), ["aspect-master-qb-2026", "aspect-ru-verified-sets", "cu", "du", "hstu", "hstu-unverified", "ju", "ru"]);
    const master = res.offers.find((o) => o.offerId === "aspect-master-qb-2026")!;
    assert.deepEqual([master.questions, master.packs, master.assets], [14564, 0, 668]);
    const masterManifest = JSON.parse(readFileSync(join(out, "v1/manifests/aspect-master-qb-2026@1.json"), "utf8"));
    assert.deepEqual([masterManifest.book.questionCount, masterManifest.overlay.assetCount, masterManifest.overlay.placedAssetCount, masterManifest.overlay.heldAssetCount], [14564, 668, 662, 6]);
    // Curated RU university packs are a separate offer; only legacy ru-c-/ru-vq- identifiers remain excluded.
    const excluded = config.excluded ?? [];
    const published = readdirSync(contentData("question-packs")).filter((f) => f.endsWith(".json") && !excluded.some((e) => f.startsWith(e.filePrefix)));
    assert.equal(res.offers.reduce((a, o) => a + o.packs, 0), published.length);
    const ru = res.offers.find((o) => o.offerId === "ru")!;
    assert.deepEqual([ru.questions, ru.packs], [4249, 46]);
    assert.equal(excluded.some((e) => "ru-sci-".startsWith(e.filePrefix)), false, "curated RU packs must not match legacy exclusions");
    const ruManifest = JSON.parse(readFileSync(join(out, "v1/manifests/ru@1.json"), "utf8"));
    assert.deepEqual([ruManifest.offerId, ruManifest.counts.questions, ruManifest.counts.packs], ["ru", 4249, 46]);
    const book = res.offers.find((o) => o.offerId === "aspect-ru-verified-sets")!;
    assert.ok(book.questions > 0 && book.packs === 0 && book.assets > 0);
    assert.equal(book.questions, 1828, "ASPECT RU-V remains a distinct LibraryPack offer");
    const v = verifyStore({ dir: out, trustedKeys: trusted, requireSignature: true });
    assert.equal(v.ok, true, v.errors.join("\n"));
    assert.equal(v.signed, true);
    assert.equal(v.offers, 10);
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test("rebuild is idempotent and byte-identical; changed content bumps only that offer version", () => {
  const packs = duPacks(); const out = tmp();
  try {
    const cfg = duConfig();
    const a = buildStore({ root, outDir: out, config: cfg, now: NOW, signing, packDir: packs });
    assert.equal(a.ok, true, a.problems.join("\n"));
    const snap = () => Object.fromEntries(["v1/catalogue.json", "v1/manifests/du@1.json"].map((p) => [p, readFileSync(join(out, p), "utf8")]));
    const before = snap();
    const b = buildStore({ root, outDir: out, config: cfg, now: "2027-02-02T00:00:00.000Z", signing, packDir: packs });
    assert.equal(b.offers[0].changed, false);
    assert.deepEqual(snap(), before);
    const file = join(packs, readdirSync(packs).filter((f) => f.endsWith(".json")).sort()[0]);
    const json = JSON.parse(readFileSync(file, "utf8"));
    json.batch.notes = `${json.batch.notes ?? ""} (edited)`;
    json.questions[0].explanation = `${json.questions[0].explanation ?? ""} (edited)`;
    writeFileSync(file, JSON.stringify(json));
    const c = buildStore({ root, outDir: out, config: cfg, now: "2027-03-03T00:00:00.000Z", signing, packDir: packs });
    assert.equal(c.ok, true, c.problems.join("\n"));
    assert.equal(c.offers[0].version, 2);
    assert.equal(c.catalogueVersion, 2);
    assert.ok(existsSync(join(out, "v1/manifests/du@1.json")) && existsSync(join(out, "v1/manifests/du@2.json")));
    assert.equal(verifyStore({ dir: out, trustedKeys: trusted, requireSignature: true }).ok, true);
  } finally { rmSync(packs, { recursive: true, force: true }); rmSync(out, { recursive: true, force: true }); }
});

test("verifier rejects tampered objects, wrong keys, unsigned trees and missing files", () => {
  const packs = duPacks(); const out = tmp(); const unsignedOut = tmp();
  try {
    const cfg = duConfig();
    assert.equal(buildStore({ root, outDir: out, config: cfg, now: NOW, signing, packDir: packs }).ok, true);
    const wrong = verifyStore({ dir: out, trustedKeys: [{ keyId: "test", publicKey: generateKeyPair().publicKey }], requireSignature: true });
    assert.equal(wrong.ok, false);
    assert.match(wrong.errors[0], /bad_signature/);
    assert.equal(buildStore({ root, outDir: unsignedOut, config: cfg, now: NOW, packDir: packs }).signed, false);
    assert.equal(verifyStore({ dir: unsignedOut, trustedKeys: trusted, requireSignature: true }).ok, false);
    const dev = verifyStore({ dir: unsignedOut, trustedKeys: [] });
    assert.equal(dev.ok, true);
    assert.ok(dev.warnings.some((w) => /UNSIGNED/.test(w)));
    const d = readdirSync(join(out, "v1/objects"))[0];
    const obj = join(out, "v1/objects", d, readdirSync(join(out, "v1/objects", d))[0]);
    appendFileSync(obj, "x");
    const t = verifyStore({ dir: out, trustedKeys: trusted, requireSignature: true });
    assert.equal(t.ok, false);
    assert.ok(t.errors.some((e) => /hash mismatch/.test(e)));
    rmSync(obj);
    assert.ok(verifyStore({ dir: out, trustedKeys: trusted, requireSignature: true }).errors.some((e) => /missing/.test(e)));
  } finally { for (const p of [packs, out, unsignedOut]) rmSync(p, { recursive: true, force: true }); }
});

test("build fails loudly when a pack file is not assigned to any offer", () => {
  const packs = duPacks(); const out = tmp();
  try {
    const first = readdirSync(packs).find((x) => x.endsWith(".json"))!;
    copyFileSync(join(packs, first), join(packs, "zz-orphan.json"));
    const res = buildStore({ root, outDir: out, config: duConfig(), now: NOW, signing, packDir: packs });
    assert.equal(res.ok, false);
    assert.ok(res.problems.some((p) => /zz-orphan\.json is not assigned/.test(p)));
  } finally { rmSync(packs, { recursive: true, force: true }); rmSync(out, { recursive: true, force: true }); }
});
