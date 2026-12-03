import { Buffer } from "node:buffer";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkFigureManifest, checkGlobalPlacements, imageSize, loadQuestionIndex, loadSharedAssets } from "../lib/figure-manifest.mjs";
import { checkRefs, collectPackRefs, loadOverlays, renderOverlayModule } from "../lib/asset-index.mjs";

const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const clone = (v) => JSON.parse(JSON.stringify(v));

/** A buffer whose PNG header declares width x height (all the manifest checker reads). */
function pngBuf(width, height, salt = "") {
  const b = Buffer.alloc(40);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.write("IHDR", 12, "ascii");
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  b.write(salt.slice(0, 10), 30, "ascii");
  return b;
}

const FIG = "assets/univ-figures/FIG-1.png";
const OLD = "assets/old/source.png";
const SPEC = "data/asset-masters/university/FIG-1.figure.json";
const SVG = "data/asset-masters/university/FIG-1.svg";
const SPEC_BYTES = Buffer.from('{"spec":1}');
const SVG_BYTES = Buffer.from("<svg/>");
const FIG_BYTES = pngBuf(200, 100);

const baseQuestion = (extra = {}) => ({ id: "Q1", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }], ...extra });
const baseAsset = (over = {}) => ({
  assetId: "FIG-1", version: 1, status: "held", packId: "packA", questionId: "Q1", placement: "stem", optionId: null,
  path: FIG, sha256: sha(FIG_BYTES), bytes: FIG_BYTES.length, width: 200, height: 100, aspectRatio: 2,
  contentBounds: [0.05, 0.05, 0.95, 0.95], canvasOccupancy: 0.81,
  master: { spec: SPEC, specSha256: sha(SPEC_BYTES), svg: SVG, svgSha256: sha(SVG_BYTES), derivationNote: "test" },
  supersedes: [OLD],
  review: { technical: { state: "pending" }, subject: { state: "pending" } },
  ...over
});
const approved = { technical: { state: "approved" }, subject: { state: "approved" } };

function write(root, rel, data) {
  const file = join(root, rel);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, typeof data === "string" || Buffer.isBuffer(data) ? data : JSON.stringify(data));
}

/**
 * Builds a throw-away repo root: one pack with one question, one figure file, masters, a superseded source asset and a
 * manifest. `opts.assets` replaces the manifest record list, `opts.question` the pack question, `opts.extraPacks` adds packs.
 */
function fixture(opts = {}) {
  const root = mkdtempSync(join(tmpdir(), "figure-manifest-"));
  write(root, `data/question-packs/${FIG}`, opts.figBytes ?? FIG_BYTES);
  write(root, `data/question-packs/${OLD}`, pngBuf(10, 10, "old"));
  write(root, SPEC, SPEC_BYTES);
  write(root, SVG, SVG_BYTES);
  write(root, "data/question-packs/packA.json", { batch: { id: "packA" }, questions: [opts.question ?? baseQuestion()] });
  for (const [name, pack] of Object.entries(opts.extraPacks ?? {})) write(root, `data/question-packs/${name}.json`, pack);
  if (opts.manifest !== false) write(root, "data/asset-manifests/university-figures.json", opts.manifestDoc ?? { schema: "university-figure-manifest/1", assets: opts.assets ?? [baseAsset()] });
  if (opts.shared) write(root, "data/asset-manifests/shared-assets.json", opts.shared);
  for (const [name, doc] of Object.entries(opts.overlays ?? {})) write(root, `data/asset-overlays/${name}`, doc);
  return root;
}
const run = (root, o) => checkFigureManifest(root, o);
const withRoot = (opts, fn) => {
  const root = fixture(opts);
  try { return fn(root); } finally { rmSync(root, { recursive: true, force: true }); }
};
const hasError = (result, pattern) => result.errors.some((e) => pattern.test(e));

// ---------------------------------------------------------------------------------------------------------------- imageSize
test("imageSize reads PNG, lossy/lossless/extended WebP and JPEG headers, and null for junk", () => {
  assert.deepEqual(imageSize(pngBuf(321, 123)), { width: 321, height: 123 });
  const webp = (tag, fill) => { const b = Buffer.alloc(40); b.write("RIFF", 0, "ascii"); b.write("WEBP", 8, "ascii"); b.write(tag, 12, "ascii"); fill(b); return b; };
  assert.deepEqual(imageSize(webp("VP8X", (b) => { b.writeUIntLE(799, 24, 3); b.writeUIntLE(399, 27, 3); })), { width: 800, height: 400 });
  assert.deepEqual(imageSize(webp("VP8 ", (b) => { b.writeUInt16LE(640, 26); b.writeUInt16LE(480, 28); })), { width: 640, height: 480 });
  assert.deepEqual(imageSize(webp("VP8L", (b) => { b[20] = 0x2f; b.writeUInt32LE((300 - 1) | ((200 - 1) << 14), 21); })), { width: 300, height: 200 });
  assert.equal(imageSize(webp("WEIR", () => {})), null);
  const jpeg = Buffer.alloc(40); jpeg[0] = 0xff; jpeg[1] = 0xd8; jpeg[2] = 0xff; jpeg[3] = 0xc0; jpeg.writeUInt16BE(11, 4); jpeg.writeUInt16BE(77, 7); jpeg.writeUInt16BE(99, 9);
  assert.deepEqual(imageSize(jpeg), { width: 99, height: 77 });
  assert.equal(imageSize(Buffer.from("not an image at all, just some text padded out....")), null);
  assert.equal(imageSize(Buffer.from([1, 2, 3])), null);
});

// ---------------------------------------------------------------------------------------------------------------- valid
test("a held figure with pending review is valid when its question does not reference it; old source asset is accounted for", () => {
  withRoot({}, (root) => {
    const r = run(root);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.counts, { assets: 1, placed: 0, superseded: 1 });
    assert.ok(r.accounted.has(FIG) && r.accounted.has(OLD));
    assert.equal(r.targets.get("Q1|stem|"), "FIG-1");
  });
});

test("a placed stem figure with approved technical + subject review is valid", () => {
  withRoot({ assets: [baseAsset({ status: "placed", review: approved })], question: baseQuestion({ assetPaths: [FIG] }) }, (root) => {
    const r = run(root);
    assert.deepEqual(r.errors, []);
    assert.equal(r.counts.placed, 1);
  });
});

test("a placed option figure is keyed by option id, never by position", () => {
  const asset = baseAsset({ status: "placed", review: approved, placement: "option", optionId: "b" });
  const question = baseQuestion({ options: [{ id: "a", text: "A" }, { id: "b", text: "", assetPaths: [FIG] }] });
  withRoot({ assets: [asset], question }, (root) => assert.deepEqual(run(root).errors, []));
  // same figure claimed for option b, but the pack attached it to option a
  const wrong = baseQuestion({ options: [{ id: "a", text: "", assetPaths: [FIG] }, { id: "b", text: "B" }] });
  withRoot({ assets: [asset], question: wrong }, (root) => {
    const r = run(root);
    assert.ok(hasError(r, /option b does not reference/), r.errors.join("\n"));
    assert.ok(hasError(r, /uses ".*", which the manifest assigns to Q1 option b/));
  });
});

test("without a manifest file the tree behaves as before, unless figure files exist", () => {
  withRoot({ manifest: false }, (root) => {
    const r = run(root);
    assert.ok(hasError(r, /has no manifest/));
  });
  const root = mkdtempSync(join(tmpdir(), "figure-manifest-empty-"));
  try {
    mkdirSync(join(root, "data/question-packs/assets/ns"), { recursive: true });
    assert.deepEqual(run(root).errors, []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------------------------------------------------------- schema
test("manifest-level errors: invalid JSON, unsupported schema", () => {
  withRoot({ manifestDoc: "{ nope" }, (root) => assert.ok(hasError(run(root), /not valid JSON/)));
  withRoot({ manifestDoc: { schema: "other/9", assets: [] } }, (root) => assert.ok(hasError(run(root), /unsupported schema/)));
});

test("required fields, unsafe ids, bad placement and bad status are reported", () => {
  const cases = [
    [(a) => { delete a.sha256; }, /missing "sha256"/],
    [(a) => { a.assetId = "bad id"; }, /unsafe characters/],
    [(a) => { a.placement = "footer"; }, /placement "footer" must be stem, option or explanation/],
    [(a) => { a.status = "approved"; }, /status must be "placed" or "held"/],
    [(a) => { a.placement = "option"; a.optionId = null; }, /needs an optionId/],
    [(a) => { a.optionId = "a"; }, /optionId is only valid for an option placement/],
    [(a) => { a.path = "assets/other/FIG-1.png"; }, /path must live under assets\/univ-figures\//],
    [(a) => { a.path = "../escape.png"; }, /must start with "assets\/"/],
    [(a) => { a.master.derivationNote = ""; }, /missing "master"|derivationNote is required/],
    [(a) => { delete a.master.derivationNote; }, /derivationNote is required/],
    [(a) => { a.review.technical.state = "maybe"; }, /need a state of pending\/approved\/rejected/]
  ];
  for (const [mutate, pattern] of cases) {
    const a = baseAsset(); mutate(a);
    withRoot({ assets: [a] }, (root) => { const r = run(root); assert.ok(hasError(r, pattern), `${pattern}\n${r.errors.join("\n")}`); });
  }
});

test("duplicate assetId, duplicate path and a doubly claimed placement are errors", () => {
  const second = baseAsset({ path: "assets/univ-figures/FIG-2.png" });
  withRoot({ assets: [baseAsset(), second] }, (root) => {
    write(root, "data/question-packs/assets/univ-figures/FIG-2.png", FIG_BYTES);
    const r = run(root);
    assert.ok(hasError(r, /duplicate assetId/));
    assert.ok(hasError(r, /already claimed by FIG-1/));
  });
  withRoot({ assets: [baseAsset(), baseAsset({ assetId: "FIG-9" })] }, (root) => {
    const r = run(root);
    assert.ok(hasError(r, /is also the path of FIG-1/));
    assert.ok(hasError(r, /placement stem of Q1 is already claimed by FIG-1/));
  });
});

// ---------------------------------------------------------------------------------------------------------------- hashes, dims, files
test("stale SHA-256, wrong dimensions, wrong aspect ratio and unreadable images are errors", () => {
  withRoot({ assets: [baseAsset({ sha256: "0".repeat(64) })] }, (root) => assert.ok(hasError(run(root), /stale hash/)));
  withRoot({ assets: [baseAsset({ sha256: "0".repeat(64) })] }, (root) => assert.deepEqual(run(root, { verifyHashes: false }).errors, []));
  withRoot({ assets: [baseAsset({ width: 300, aspectRatio: 3 })] }, (root) => assert.ok(hasError(run(root), /declared 300x100 but the file is 200x100/)));
  withRoot({ assets: [baseAsset({ aspectRatio: 1.5 })] }, (root) => assert.ok(hasError(run(root), /aspectRatio 1.5 does not match/)));
  const junk = Buffer.from("this is certainly not an image, padded to be longer than thirty bytes");
  withRoot({ figBytes: junk, assets: [baseAsset({ sha256: sha(junk) })] }, (root) => assert.ok(hasError(run(root), /not a readable PNG\/JPEG\/WebP/)));
});

test("a missing figure file, an orphan figure file and a missing superseded source are errors", () => {
  withRoot({ assets: [baseAsset({ path: "assets/univ-figures/GONE.png" })] }, (root) => {
    const r = run(root);
    assert.ok(hasError(r, /file "assets\/univ-figures\/GONE.png" does not exist/));
    assert.ok(hasError(r, /FIG-1\.png" is not described in the manifest \(orphan\)/));
  });
  withRoot({ assets: [baseAsset({ supersedes: ["assets/old/lost.png"] })] }, (root) => assert.ok(hasError(run(root), /superseded source asset "assets\/old\/lost.png" no longer exists/)));
  withRoot({ assets: [baseAsset({ supersedes: ["nonsense"] })] }, (root) => assert.ok(hasError(run(root), /superseded path "nonsense"/)));
});

test("stale master spec/svg hashes and missing master files are errors", () => {
  withRoot({ assets: [(() => { const a = baseAsset(); a.master.specSha256 = "1".repeat(64); return a; })()] }, (root) => assert.ok(hasError(run(root), /master file ".*figure\.json" changed since/)));
  withRoot({ assets: [(() => { const a = baseAsset(); a.master.svgSha256 = "1".repeat(64); return a; })()] }, (root) => assert.ok(hasError(run(root), /master file ".*\.svg" changed since/)));
  withRoot({ assets: [(() => { const a = baseAsset(); a.master.svg = "data/asset-masters/missing.svg"; return a; })()] }, (root) => assert.ok(hasError(run(root), /master file ".*missing\.svg" does not exist/)));
});

// ---------------------------------------------------------------------------------------------------------------- bounds
test("content bounds: occupancy mismatch, mostly empty artboard and content touching the edge", () => {
  withRoot({ assets: [baseAsset({ canvasOccupancy: 0.9 })] }, (root) => assert.ok(hasError(run(root), /disagrees with contentBounds/)));
  withRoot({ assets: [baseAsset({ contentBounds: [0.3, 0.3, 0.7, 0.7], canvasOccupancy: 0.16 })] }, (root) => assert.ok(hasError(run(root), /mostly empty/)));
  withRoot({ assets: [baseAsset({ contentBounds: [0, 0.05, 0.95, 0.95], canvasOccupancy: 0.855 })] }, (root) => assert.ok(hasError(run(root), /touches the artboard edge/)));
  withRoot({ assets: [baseAsset({ contentBounds: [0.5, 0.1, 0.4, 0.9], canvasOccupancy: 0.1 })] }, (root) => assert.ok(hasError(run(root), /contentBounds must be/)));
  withRoot({ assets: [baseAsset({ contentBounds: [0.1, 0.1, 1.2, 0.9], canvasOccupancy: 0.5 })] }, (root) => assert.ok(hasError(run(root), /contentBounds must be/)));
});

// ---------------------------------------------------------------------------------------------------------------- review gates
test("review gate: a placed figure needs BOTH reviews approved; pending or rejected is an error", () => {
  const placed = { assetPaths: [FIG] };
  for (const review of [
    { technical: { state: "pending" }, subject: { state: "pending" } },
    { technical: { state: "approved" }, subject: { state: "pending" } },
    { technical: { state: "pending" }, subject: { state: "approved" } },
    { technical: { state: "approved" }, subject: { state: "rejected" } }
  ]) {
    withRoot({ assets: [baseAsset({ status: "placed", review })], question: baseQuestion(placed) }, (root) => assert.ok(hasError(run(root), /unreviewed figure must not be placed/), JSON.stringify(review)));
  }
});

test("a held figure must not be referenced by its question, even when fully approved", () => {
  withRoot({ assets: [baseAsset({ status: "held", review: approved })], question: baseQuestion({ assetPaths: [FIG] }) }, (root) => assert.ok(hasError(run(root), /held figure ".*" must not be referenced by its question/)));
});

// ---------------------------------------------------------------------------------------------------------------- placement identity
test("placement identity: unknown question, unknown option, unreferenced figure, stale superseded reference", () => {
  withRoot({ assets: [baseAsset({ questionId: "NOPE" })] }, (root) => assert.ok(hasError(run(root), /question NOPE was not found in pack packA/)));
  withRoot({ assets: [baseAsset({ packId: "packZ" })] }, (root) => assert.ok(hasError(run(root), /was not found in pack packZ/)));
  withRoot({ assets: [baseAsset({ placement: "option", optionId: "z" })] }, (root) => assert.ok(hasError(run(root), /option "z" does not exist on Q1/)));
  withRoot({ assets: [baseAsset({ status: "placed", review: approved })] }, (root) => assert.ok(hasError(run(root), /does not reference ".*FIG-1\.png" in its pack/)));
  withRoot({ assets: [baseAsset({ status: "placed", review: approved })], question: baseQuestion({ assetPaths: [FIG, OLD] }) }, (root) => assert.ok(hasError(run(root), /still references the superseded asset/)));
});

test("placement identity: question id that also exists in another pack is ambiguous", () => {
  withRoot({ extraPacks: { packB: { batch: { id: "packB" }, questions: [baseQuestion()] } } }, (root) => assert.ok(hasError(run(root), /question id Q1 also exists in packB/)));
});

test("placement identity: pack references into the figure namespace must be recorded and must match their own placement", () => {
  const ghost = "assets/univ-figures/FIG-1.png";
  // other question references a recorded figure
  withRoot({ extraPacks: { packB: { batch: { id: "packB" }, questions: [{ id: "Q2", options: [{ id: "a", text: "A" }], assetPaths: [ghost] }] } } }, (root) => {
    const r = run(root);
    assert.ok(hasError(r, /Q2: stem references|Q2: stem uses ".*FIG-1\.png", which the manifest assigns to Q1 stem/), r.errors.join("\n"));
  });
  // reference to an unrecorded file in the namespace
  withRoot({ question: baseQuestion({ explanationAssetPaths: ["assets/univ-figures/ghost.png"] }) }, (root) => assert.ok(hasError(run(root), /manifest has no record \(unreviewed placement\)/)));
  // right question, wrong placement
  withRoot({ assets: [baseAsset({ status: "placed", review: approved })], question: baseQuestion({ explanationAssetPaths: [FIG] }) }, (root) => assert.ok(hasError(run(root), /explanation uses ".*", which the manifest assigns to Q1 stem/)));
});

// ---------------------------------------------------------------------------------------------------------------- shared allow-list
const refsOf = (root) => collectPackRefs(root);
const twoQuestionPacks = (path) => ({
  packA: { batch: { id: "packA" }, questions: [{ id: "Q1", options: [{ id: "a", text: "A" }], assetPaths: [path] }] },
  packB: { batch: { id: "packB" }, questions: [{ id: "Q2", options: [{ id: "a", text: "A" }], assetPaths: [path] }] }
});
function sharedFixture(sharedDoc, path = "assets/ns/shared.png") {
  const root = mkdtempSync(join(tmpdir(), "figure-shared-"));
  write(root, `data/question-packs/${path}`, pngBuf(10, 10));
  for (const [name, doc] of Object.entries(twoQuestionPacks(path))) write(root, `data/question-packs/${name}.json`, doc);
  if (sharedDoc) write(root, "data/asset-manifests/shared-assets.json", sharedDoc);
  return root;
}
const record = (over = {}) => ({ path: "assets/ns/shared.png", targets: ["Q1|stem|", "Q2|stem|"], reason: "identical repeated question", evidence: "compared", ...over });
const sharedDoc = (...entries) => ({ schema: "shared-asset-allowlist/1", shared: entries });
const globalCheck = (root) => checkGlobalPlacements(root, refsOf(root), loadOverlays(root), loadQuestionIndex(root));

test("shared allow-list: an asset used by two placements without a record is an error", () => {
  const root = sharedFixture(null);
  try { assert.ok(hasError(globalCheck(root), /used by 2 different placements .* without a shared-use record/)); } finally { rmSync(root, { recursive: true, force: true }); }
});

test("shared allow-list: an exact record is accepted (target order does not matter)", () => {
  const root = sharedFixture(sharedDoc(record({ targets: ["Q2|stem|", "Q1|stem|"] })));
  try {
    const r = globalCheck(root);
    assert.deepEqual(r.errors, []);
    assert.equal(r.sharedCount, 1);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("shared allow-list drift: a record that lists too few, wrong or extra targets, or has gone stale, fails; it is never a blanket exception", () => {
  const cases = [
    [sharedDoc(record({ targets: ["Q1|stem|", "Q9|stem|"] })), /targets differ from the actual references/],
    [sharedDoc(record({ targets: ["Q1|stem|", "Q2|stem|", "Q3|stem|"] })), /targets differ from the actual references/],
    [sharedDoc(record({ targets: ["Q1|stem|", "Q2|option|a"] })), /targets differ from the actual references/],
    [sharedDoc(record(), record({ path: "assets/ns/not-shared.png", targets: ["Q5|stem|", "Q6|stem|"] })), /not-shared\.png" is no longer shared by 2\+ placements; remove the stale record/],
    [sharedDoc(record(), record()), /is listed twice/],
    [sharedDoc(record({ targets: ["Q1|stem|"] })), /needs a path, 2\+ targets, a reason and evidence/],
    [sharedDoc(record({ reason: "" })), /needs a path, 2\+ targets, a reason and evidence/],
    [sharedDoc(record({ evidence: undefined })), /needs a path, 2\+ targets, a reason and evidence/],
    [{ schema: "wrong/1", shared: [] }, /unsupported schema/]
  ];
  for (const [doc, pattern] of cases) {
    const root = sharedFixture(doc);
    try { const r = globalCheck(root); assert.ok(hasError(r, pattern), `${pattern}\n${r.errors.join("\n")}`); } finally { rmSync(root, { recursive: true, force: true }); }
  }
});

test("shared allow-list: one record never excuses a different asset", () => {
  const root = sharedFixture(sharedDoc(record({ path: "assets/ns/other.png" })));
  try {
    const r = globalCheck(root);
    assert.ok(hasError(r, /shared\.png" is used by 2 different placements/));
    assert.ok(hasError(r, /other\.png" is no longer shared/));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("loadSharedAssets reports malformed JSON and a missing file as empty", () => {
  const root = mkdtempSync(join(tmpdir(), "figure-shared-json-"));
  try {
    assert.deepEqual(loadSharedAssets(root).errors, []);
    write(root, "data/asset-manifests/shared-assets.json", "{ bad");
    assert.ok(loadSharedAssets(root).errors[0].includes("not valid JSON"));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------------------------------------------------------- overlays
const overlayDoc = (questionId, path, extra = {}) => ({
  schemaVersion: 1,
  questions: { [questionId]: { assetPaths: [path], ...extra } },
  assets: { [path]: { questionId, placement: "stem", optionId: null, status: "placed", sha256: sha(pngBuf(10, 10)) } }
});
function overlayFixture(overlays, packs = {}) {
  const root = mkdtempSync(join(tmpdir(), "figure-overlay-"));
  for (const p of ["a", "b"]) write(root, `data/question-packs/assets/ns/${p}.png`, pngBuf(10, 10));
  for (const [name, doc] of Object.entries(packs)) write(root, `data/question-packs/${name}.json`, doc);
  for (const [name, doc] of Object.entries(overlays)) write(root, `data/asset-overlays/${name}`, doc);
  return root;
}

test("overlay collision: the same question in two overlay documents is reported and refuses to render", () => {
  const root = overlayFixture({ "one.json": overlayDoc("Q1", "assets/ns/a.png"), "two.json": overlayDoc("Q1", "assets/ns/b.png") });
  try {
    const r = globalCheck(root);
    assert.ok(hasError(r, /question Q1 appears in both one\.json and two\.json/));
    assert.throws(() => renderOverlayModule(root), /Overlay collision: question Q1 is defined by both one\.json and two\.json/);
    assert.ok(hasError(checkRefs(root), /overlay collision: question Q1/));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("overlay collision: the same asset path described by two overlay documents is reported", () => {
  const root = overlayFixture({ "one.json": overlayDoc("Q1", "assets/ns/a.png"), "two.json": overlayDoc("Q2", "assets/ns/a.png") });
  try { assert.ok(hasError(globalCheck(root), /asset "assets\/ns\/a\.png" is described by both one\.json and two\.json/)); } finally { rmSync(root, { recursive: true, force: true }); }
});

test("distinct overlay documents for distinct questions render together and in sorted question order", () => {
  const root = overlayFixture({ "one.json": overlayDoc("Q2", "assets/ns/a.png"), "two.json": overlayDoc("Q1", "assets/ns/b.png") });
  try {
    assert.deepEqual(globalCheck(root).errors, []);
    const text = renderOverlayModule(root);
    assert.ok(text.indexOf('"Q1"') < text.indexOf('"Q2"'));
    assert.match(text, /QUESTION_ASSET_OVERLAY_COUNT = 2/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("overlay/native conflict: an overlay never layers over the pack's own asset in the same placement", () => {
  const pack = { batch: { id: "packA" }, questions: [{ id: "Q1", options: [{ id: "a", text: "A", assetPaths: ["assets/ns/b.png"] }, { id: "b", text: "B" }], assetPaths: ["assets/ns/b.png"], explanationAssetPaths: ["assets/ns/b.png"] }] };
  const overlay = overlayDoc("Q1", "assets/ns/a.png", { explanationAssetPaths: ["assets/ns/a.png"], optionAssetPaths: { a: ["assets/ns/a.png"] } });
  const root = overlayFixture({ "one.json": overlay }, { packA: pack });
  try {
    const r = globalCheck(root);
    const line = r.errors.find((e) => /would layer over the pack's own/.test(e));
    assert.ok(line, r.errors.join("\n"));
    assert.match(line, /stem, explanation, option a/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("overlay on a different placement than the native asset is allowed", () => {
  const pack = { batch: { id: "packA" }, questions: [{ id: "Q1", options: [{ id: "a", text: "A" }], assetPaths: ["assets/ns/b.png"] }] };
  const overlay = { schemaVersion: 1, questions: { Q1: { explanationAssetPaths: ["assets/ns/a.png"] } }, assets: { "assets/ns/a.png": { questionId: "Q1", placement: "explanation", optionId: null, status: "placed", sha256: sha(pngBuf(10, 10)) } } };
  const root = overlayFixture({ "one.json": overlay }, { packA: pack });
  try { assert.deepEqual(globalCheck(root).errors, []); } finally { rmSync(root, { recursive: true, force: true }); }
});

test("an overlay + pack pair that share one asset across placements needs the same shared-use record as two packs", () => {
  const pack = { batch: { id: "packA" }, questions: [{ id: "Q1", options: [{ id: "a", text: "A" }], assetPaths: ["assets/ns/a.png"] }] };
  const root = overlayFixture({ "one.json": overlayDoc("Q2", "assets/ns/a.png") }, { packA: pack });
  try { assert.ok(hasError(globalCheck(root), /used by 2 different placements/)); } finally { rmSync(root, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------------------------------------------------------- end to end
test("checkRefs wires the manifest in: held figures + superseded sources are not orphans; manifest errors surface", () => {
  withRoot({}, (root) => {
    const r = checkRefs(root);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.warnings, []);
    assert.deepEqual(r.figures, { assets: 1, placed: 0, superseded: 1 });
  });
  withRoot({ assets: [baseAsset({ sha256: "0".repeat(64) })] }, (root) => assert.ok(hasError(checkRefs(root), /stale hash/)));
});
