import { Buffer } from "node:buffer";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkOverlays, checkRefs, collectPackRefs, renderIndex, renderOverlayModule, scanAssets } from "../lib/asset-index.mjs";

function fixture(setup) {
  const root = mkdtempSync(join(tmpdir(), "asset-index-"));
  mkdirSync(join(root, "data/question-packs/assets/ns-a"), { recursive: true });
  mkdirSync(join(root, "data/library-packs"), { recursive: true });
  setup(root);
  return root;
}
const png = (root, rel) => writeFileSync(join(root, "data/question-packs", rel), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
const q = (id, extra = {}) => ({ id, options: [{ id: "a", text: "A" }, { id: "b", text: "B" }], ...extra });

test("scan indexes every namespace folder and every supported extension", () => {
  const root = fixture((r) => { mkdirSync(join(r, "data/question-packs/assets/ns-b"), { recursive: true }); png(r, "assets/ns-a/one.png"); png(r, "assets/ns-b/two.jpg"); png(r, "assets/ns-b/three.webp"); });
  try {
    const { keys, problems } = scanAssets(root);
    assert.deepEqual(keys, ["assets/ns-a/one.png", "assets/ns-b/three.webp", "assets/ns-b/two.jpg"]);
    assert.deepEqual(problems, []);
    const text = renderIndex(keys);
    assert.match(text, /require\("\.\.\/\.\.\/data\/question-packs\/assets\/ns-a\/one\.png"\)/);
    assert.match(text, /QUESTION_ASSET_COUNT = 3/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("unsupported file types are reported, not silently skipped", () => {
  const root = fixture((r) => { writeFileSync(join(r, "data/question-packs/assets/ns-a/vector.svg"), "<svg/>"); });
  try { assert.equal(scanAssets(root).problems.length, 1); } finally { rmSync(root, { recursive: true, force: true }); }
});

test("references from university packs AND library packs resolve against one asset tree, including option and explanation assets", () => {
  const root = fixture((r) => {
    png(r, "assets/ns-a/stem.png"); png(r, "assets/ns-a/opt.png"); png(r, "assets/ns-a/expl.png"); png(r, "assets/ns-a/orphan.png");
    writeFileSync(join(r, "data/question-packs/uni.json"), JSON.stringify({ questions: [q("u1", { assetPaths: ["assets/ns-a/stem.png"] })] }));
    writeFileSync(join(r, "data/library-packs/lib.json"), JSON.stringify({ questions: [q("l1", { explanationAssetPaths: ["assets/ns-a/expl.png"], options: [{ id: "a", text: "", assetPaths: ["assets/ns-a/opt.png"] }, { id: "b", text: "B" }] })] }));
  });
  try {
    const refs = collectPackRefs(root);
    assert.deepEqual(refs.map((x) => [x.origin, x.kind]).sort(), [["library-pack", "explanation"], ["library-pack", "option"], ["question-pack", "question"]]);
    const result = checkRefs(root);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.warnings, ['Asset "assets/ns-a/orphan.png" is not referenced by any pack.']);
    assert.equal(result.refCount, 3);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("a reference to a missing file or an invalid path is an error", () => {
  const root = fixture((r) => {
    writeFileSync(join(r, "data/library-packs/lib.json"), JSON.stringify({ questions: [q("l1", { assetPaths: ["assets/ns-a/missing.png", "../escape.png"] })] }));
  });
  try {
    const { errors } = checkRefs(root);
    assert.equal(errors.length, 2);
    assert.equal(errors.some((e) => e.includes("does not exist")), true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// ---- Asset placement overlays (data/asset-overlays/*.json) ----
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
function overlayFixture(mutate = (doc) => doc) {
  return fixture((r) => {
    for (const f of ["stem.png", "oa.png", "ex.png", "held.png"]) png(r, `assets/ns-a/${f}`);
    mkdirSync(join(r, "data/asset-overlays"), { recursive: true });
    const meta = (questionId, placement, optionId, status = "placed") => ({ questionId, placement, optionId, status, sha256: sha(PNG), ...(status === "held" ? { holdReason: "test" } : {}) });
    const doc = {
      schemaVersion: 1,
      questions: { Q1: { assetPaths: ["assets/ns-a/stem.png"], optionAssetPaths: { a: ["assets/ns-a/oa.png"] }, explanationAssetPaths: ["assets/ns-a/ex.png"] } },
      assets: {
        "assets/ns-a/stem.png": meta("Q1", "stem", null), "assets/ns-a/oa.png": meta("Q1", "option", "a"),
        "assets/ns-a/ex.png": meta("Q1", "explanation", null), "assets/ns-a/held.png": meta("Q2", "option", "a", "held")
      }
    };
    writeFileSync(join(r, "data/asset-overlays/test.json"), JSON.stringify(mutate(doc)));
  });
}

test("overlay references count as references; held overlay assets are accounted for, not orphans", () => {
  const root = overlayFixture();
  try {
    const refs = collectPackRefs(root);
    assert.deepEqual(refs.map((x) => [x.origin, x.kind, x.optionId ?? null]), [["asset-overlay", "question", null], ["asset-overlay", "option", "a"], ["asset-overlay", "explanation", null]]);
    const result = checkRefs(root);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.warnings, []);
    assert.equal(result.heldCount, 1);
    assert.deepEqual(result.overlay, { questions: 1, stem: 1, option: 1, explanation: 1, held: 1, assets: 4 });
    const module = renderOverlayModule(root);
    assert.match(module, /"Q1": \{"assetPaths":\["assets\/ns-a\/stem\.png"\]/);
    assert.equal(module.includes("held.png"), false, "held assets never reach the runtime module");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("overlay errors: wrong placement role, wrong option, referenced held asset, duplicate reference, checksum mismatch", () => {
  const cases = [
    [(d) => { d.assets["assets/ns-a/stem.png"].placement = "explanation"; return d; }, /disagrees with its asset record/],
    [(d) => { d.questions.Q1.optionAssetPaths = { b: ["assets/ns-a/oa.png"] }; return d; }, /disagrees with its asset record/],
    [(d) => { d.questions.Q1.assetPaths.push("assets/ns-a/held.png"); return d; }, /held asset .* must not be referenced/],
    [(d) => { d.questions.Q3 = { assetPaths: ["assets/ns-a/stem.png"] }; return d; }, /referenced more than once/],
    [(d) => { d.assets["assets/ns-a/ex.png"].sha256 = "0".repeat(64); return d; }, /SHA-256 does not match/],
    [(d) => { delete d.questions.Q1.explanationAssetPaths; return d; }, /placed asset .* is not referenced/]
  ];
  for (const [mutate, pattern] of cases) {
    const root = overlayFixture(mutate);
    try { assert.ok(checkOverlays(root).errors.some((e) => pattern.test(e)), String(pattern)); } finally { rmSync(root, { recursive: true, force: true }); }
  }
});
