#!/usr/bin/env node
import { Buffer } from "node:buffer";
import { contentDataPath } from "./lib/content-root.mjs";
// Stages the ASPECT Master QB 2026 offline visual sidecar into the app's shared offline asset system.
//
//   node scripts/stage-aspect-master-qb-visuals.mjs [--sidecar <tar.gz>] [--package <package dir>] [--workspace <reconstruction dir>]
//
// What it does (and refuses to do anything else on a mismatch):
//   1. verifies the sidecar archive SHA-256, extracts it to a temp dir and verifies every line of its SHA256SUMS;
//   2. cross-checks the two sidecar manifests (per-asset reference candidates vs the per-question overlay);
//   3. checks every mapped question ID / option ID against the real Master QB package and, where the sidecar recorded one,
//      the per-question sourceRecordSha256 (Python json.dumps(sort_keys=True, ensure_ascii=False) of the package record);
//   4. optionally verifies the SVG master and PNG reference checksums in the reconstruction workspace (kept outside the repo);
//   5. copies the 668 runtime WebP files to data/question-packs/assets/aspect-master-qb-2026/ and writes the placement overlay
//      data/asset-overlays/aspect-master-qb-2026.json. Question records and the package are never modified.
//
// Afterwards run `pnpm question-assets:index` (regenerates the Metro asset map and the overlay module) and
// `pnpm question-assets:check`.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assetPathProblem } from "../src/services/assetRefs.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const WORKSPACE = arg("--workspace", "/home/kali/gpt-workspace/aspect-visual-reconstruction-2026-11-29");
const SIDECAR = arg("--sidecar", join(WORKSPACE, "dist/aspect-master-qb-offline-assets-2026-11-30.tar.gz"));
const PACKAGE = arg("--package", "/home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026/package-v3/aspect-master-qb-2026");
const SIDECAR_SHA256 = "63264e33e4ca9ed7758ef944045371d4be0cefcabc10ebb63ee171c2e24d58c7";
const NAMESPACE = "aspect-master-qb-2026";
const ASSET_DIR = contentDataPath("question-packs", "assets", NAMESPACE);
const OVERLAY_FILE = contentDataPath("asset-overlays", `${NAMESPACE}.json`);

// Final placement decisions for the six held option mappings (see docs/audits/ASPECT_MASTER_QB_VISUAL_INTEGRATION_2026-11-30.md).
// Held files stay in the bundled collection but are attached to no stem, option or explanation.
const HOLD_DECISIONS = {
  "ASP-CHEM2-C02-P379-RU-09":
    "Held, not placed. The four files are the same 'Tartaric acid stereoisomers' panel (only the 'Option a–d' header differs). The structured options are the numeric answers 2, 3, 4, 1, so no option placement is defensible. A stem placement would reveal the answer (three stereoisomers). An explanation placement is not supported either: the rendered R/S descriptors disagree with the panel captions (e.g. the meso panel is annotated S,S) and the captions overlap. Needs a corrected single explanation figure and source-page review.",
  "ASP-CHEM2-C02-P409-CoU-01":
    "Option A (CH3-CHO) and option D (CH3-CO-CH3) are plain-text aliphatic options with no aromatic structure, so the A/D files are held, not placed. Options B and C keep their own provisional option files (opt-b, opt-c) from the sidecar overlay; those remain pending source and scientific review."
};

const fail = (msg) => { console.error("stage-aspect-visuals: " + msg); process.exit(1); };
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/** Python json.dumps(v, ensure_ascii=False, sort_keys=True) with default separators. */
export function pyJson(v) {
  if (v === null) return "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") { if (!Number.isInteger(v)) return String(v); return String(v); }
  if (typeof v === "string") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(pyJson).join(", ") + "]";
  const keys = Object.keys(v).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ": " + pyJson(v[k])).join(", ") + "}";
}

function main() {
  if (!existsSync(SIDECAR)) fail(`sidecar not found: ${SIDECAR}`);
  const tarSha = sha256(readFileSync(SIDECAR));
  if (tarSha !== SIDECAR_SHA256) fail(`sidecar SHA-256 ${tarSha} != expected ${SIDECAR_SHA256}`);

  const tmp = mkdtempSync(join(tmpdir(), "aspect-visuals-"));
  try {
    execFileSync("tar", ["-xzf", SIDECAR, "-C", tmp]);
    // 1. SHA256SUMS
    const sums = new Map();
    for (const line of readFileSync(join(tmp, "SHA256SUMS"), "utf8").split("\n").filter(Boolean)) {
      const m = /^([0-9a-f]{64})\s+\*?(.+)$/.exec(line);
      if (!m) fail(`bad SHA256SUMS line: ${line}`);
      const file = m[2].replace(/^\.\//, "");
      if (sha256(readFileSync(join(tmp, file))) !== m[1]) fail(`checksum mismatch: ${file}`);
      sums.set(file, m[1]);
    }
    const webps = readdirSync(join(tmp, "assets", NAMESPACE)).filter((f) => f.endsWith(".webp")).sort();
    const others = readdirSync(join(tmp, "assets", NAMESPACE)).filter((f) => !f.endsWith(".webp"));
    if (others.length) fail(`unexpected non-WebP files in sidecar: ${others.join(", ")}`);

    const refs = JSON.parse(readFileSync(join(tmp, "manifest/asset_reference_candidates.json"), "utf8"));
    const overlay = JSON.parse(readFileSync(join(tmp, "manifest/question_asset_overlay_candidates.json"), "utf8"));
    if (refs.entries.length !== webps.length) fail(`manifest has ${refs.entries.length} entries but ${webps.length} WebP files`);

    // 2. Package questions
    const pkgManifest = JSON.parse(readFileSync(join(PACKAGE, "manifest.json"), "utf8"));
    const questions = new Map();
    for (const f of readdirSync(join(PACKAGE, "questions")).filter((n) => n.endsWith(".json")).sort()) {
      const part = JSON.parse(readFileSync(join(PACKAGE, "questions", f), "utf8"));
      for (const q of part.questions) questions.set(q.id, q);
    }
    if (questions.size !== pkgManifest.counts.questions) fail(`package question count ${questions.size} != manifest ${pkgManifest.counts.questions}`);

    // Optional external source/reference material (SVG masters, PNG exports) — verified, never copied into the app.
    const integrationPath = join(WORKSPACE, "manifest/integration_manifest.json");
    const integration = existsSync(integrationPath) ? new Map(JSON.parse(readFileSync(integrationPath, "utf8")).assets.map((a) => [a.assetId, a])) : null;

    const assets = {};
    const derived = {};
    const counts = { stem: 0, option: 0, explanation: 0, held: 0, sourceChecked: 0 };
    const seenPaths = new Set();
    for (const e of refs.entries) {
      const path = e.webp.path;
      if (assetPathProblem(path)) fail(`${e.assetId}: invalid path ${path}`);
      if (seenPaths.has(path)) fail(`duplicate asset path ${path}`);
      seenPaths.add(path);
      if (sums.get(path) !== e.webp.sha256) fail(`${e.assetId}: manifest sha256 differs from SHA256SUMS`);
      if (!webps.includes(basename(path))) fail(`${e.assetId}: file missing`);
      const q = questions.get(e.questionId);
      if (!q) fail(`${e.assetId}: question ${e.questionId} is not in the package`);
      if (!["stem", "option", "explanation"].includes(e.placement)) fail(`${e.assetId}: unknown placement ${e.placement}`);
      if (e.placement === "option" && !q.options.some((o) => o.id === e.optionId)) fail(`${e.assetId}: option ${e.optionId} not in ${e.questionId}`);
      if (e.placement !== "option" && e.optionId != null) fail(`${e.assetId}: non-option placement carries optionId`);
      const held = e.mappingDisposition === "HOLD_SUSPECT_MAPPING";

      let source = null;
      const im = integration?.get(e.assetId);
      if (im) {
        if (im.webp.sha256 !== e.webp.sha256) fail(`${e.assetId}: integration manifest WebP hash differs`);
        if (im.questionId !== e.questionId || im.placement !== e.placement || (im.optionId ?? null) !== (e.optionId ?? null)) fail(`${e.assetId}: integration manifest placement differs`);
        if (im.sourceRecordSha256 && im.sourceRecordSha256 !== sha256(Buffer.from(pyJson(q), "utf8"))) fail(`${e.assetId}: package record changed since reconstruction`);
        for (const kind of ["svg", "png"]) {
          const file = join(WORKSPACE, im[kind].path);
          if (!existsSync(file) || sha256(readFileSync(file)) !== im[kind].sha256) fail(`${e.assetId}: ${kind} source/reference file missing or changed`);
        }
        source = { svg: { path: im.svg.path, sha256: im.svg.sha256 }, png: { path: im.png.path, sha256: im.png.sha256 } };
        counts.sourceChecked++;
      }
      assets[path] = {
        assetId: e.assetId, questionId: e.questionId, placement: e.placement, optionId: e.optionId ?? null,
        status: held ? "held" : "placed", mapping: held ? "held" : "provisional",
        placementConfidence: e.confidence, sidecarDisposition: e.mappingDisposition, scientificReview: e.scientificReview,
        bytes: e.webp.bytes, sha256: e.webp.sha256, width: e.webp.width, height: e.webp.height,
        ...(held ? { holdReason: HOLD_DECISIONS[e.questionId] ?? fail(`no hold decision recorded for ${e.questionId}`) } : {}),
        ...(e.reviewFinding ? { reviewFinding: e.reviewFinding } : {}),
        ...(source ? { sourceMaterial: source } : {})
      };
      if (held) { counts.held++; continue; }
      counts[e.placement]++;
      const d = (derived[e.questionId] ??= {});
      if (e.placement === "stem") (d.assetPaths ??= []).push(path);
      else if (e.placement === "explanation") (d.explanationAssetPaths ??= []).push(path);
      else ((d.optionAssetPaths ??= {})[e.optionId] ??= []).push(path);
    }

    // 3. The sidecar's own per-question overlay must say exactly the same thing, and its record hashes must match the package.
    const norm = (o) => JSON.stringify({ a: o.assetPaths ?? [], e: o.explanationAssetPaths ?? [], o: Object.fromEntries(Object.entries(o.optionAssetPaths ?? {}).sort()) });
    const ids = Object.keys(derived).sort();
    if (ids.join() !== Object.keys(overlay.questions).sort().join()) fail("overlay question set differs from the reference manifest");
    let hashChecked = 0;
    const out = {};
    for (const id of ids) {
      const cand = overlay.questions[id];
      if (norm(cand) !== norm(derived[id])) fail(`${id}: overlay paths differ from the reference manifest`);
      const actual = sha256(Buffer.from(pyJson(questions.get(id)), "utf8"));
      if (cand.sourceRecordSha256 !== actual) fail(`${id}: package record changed since reconstruction (sourceRecordSha256 mismatch)`);
      hashChecked++;
      out[id] = { sourceRecordSha256: actual, ...derived[id] };
    }

    // 4. Write runtime assets + overlay.
    rmSync(ASSET_DIR, { recursive: true, force: true });
    mkdirSync(ASSET_DIR, { recursive: true });
    for (const f of webps) copyFileSync(join(tmp, "assets", NAMESPACE, f), join(ASSET_DIR, f));
    mkdirSync(dirname(OVERLAY_FILE), { recursive: true });
    const doc = {
      schemaVersion: 1,
      collection: NAMESPACE,
      bookId: pkgManifest.bookId,
      sourcePackage: { packageId: pkgManifest.packageId, contentVersion: pkgManifest.contentVersion },
      sidecar: { file: basename(SIDECAR), sha256: SIDECAR_SHA256, generatedOn: refs.generatedOn },
      sourceMaterial: { location: WORKSPACE, note: "SVG masters and PNG reference exports stay in the reconstruction workspace; they are not bundled." },
      placementStatus: "PROVISIONAL — placements follow the reconstruction manifest; none is scientifically or source-page verified. 'held' assets are bundled but not placed.",
      statusPolicy: "Asset visibility is independent of answerVerificationStatus / contentVerificationStatus / explanationVerification / practiceGate, which this overlay never changes.",
      counts: { assets: webps.length, placed: webps.length - counts.held, held: counts.held, stem: counts.stem, option: counts.option, explanation: counts.explanation, questionsWithPlacements: ids.length, questionsInCollection: new Set(refs.entries.map((e) => e.questionId)).size },
      questions: out,
      assets
    };
    writeFileSync(OVERLAY_FILE, JSON.stringify(doc, null, 2) + "\n", "utf8");
    console.log(`Staged ${webps.length} WebP assets (${counts.stem} stem / ${counts.option} option / ${counts.explanation} explanation placements, ${counts.held} held) for ${ids.length} questions.`);
    console.log(`Verified: sidecar SHA-256, ${sums.size} SHA256SUMS lines, ${hashChecked} package record hashes, ${counts.sourceChecked} SVG+PNG source/reference pairs.`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
