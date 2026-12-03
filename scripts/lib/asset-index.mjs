// Shared offline asset pipeline helpers: scan the asset tree, render the Metro index, and cross-check references from
// every content origin (university packs in data/question-packs, LibraryPacks in data/library-packs).
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { assetPathProblem, collectQuestionAssetRefs, validateAssetList } from "../../src/services/assetRefs.mjs";
import { checkFigureManifest, checkGlobalPlacements, loadQuestionIndex } from "./figure-manifest.mjs";

export const DATA_ROOT = (root) => resolve(root, "data/question-packs");
export const ASSET_ROOT = (root) => join(DATA_ROOT(root), "assets");
export const LIBRARY_PACK_DIR = (root) => resolve(root, "data/library-packs");

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
}

/** Every asset file as a key relative to data/question-packs (e.g. "assets/ru-v/ab12.png"), sorted, with path problems. */
export function scanAssets(root) {
  const base = DATA_ROOT(root);
  const keys = walk(ASSET_ROOT(root)).filter((p) => statSync(p).isFile()).map((p) => relative(base, p).split("\\").join("/")).sort();
  const problems = [];
  for (const key of keys) {
    const problem = assetPathProblem(key);
    if (problem) problems.push(`Asset file "${key}" ${problem}.`);
  }
  return { keys, problems };
}

/** All asset references (with their owner) from university packs and LibraryPacks. */
export function collectPackRefs(root) {
  const refs = [];
  const read = (dir, filter, origin) => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir).filter(filter).sort()) {
      const json = JSON.parse(readFileSync(join(dir, name), "utf8"));
      for (const q of Array.isArray(json.questions) ? json.questions : []) {
        for (const r of collectQuestionAssetRefs(q)) refs.push({ origin, pack: name, question: q.id, ...r });
      }
    }
  };
  read(DATA_ROOT(root), (n) => n.endsWith(".json"), "question-pack");
  read(LIBRARY_PACK_DIR(root), (n) => n.endsWith(".json"), "library-pack");
  for (const { name, doc } of loadOverlays(root)) {
    for (const [question, entry] of Object.entries(doc.questions ?? {})) {
      for (const r of overlayEntryRefs(entry)) refs.push({ origin: "asset-overlay", pack: name, question, ...r });
    }
  }
  return refs;
}

/**
 * Asset placement overlays (data/asset-overlays/*.json) attach bundled assets to questions that arrive through installed
 * Library packages (e.g. the ASPECT Master QB ZIP), without rewriting the question records. See src/services/assetOverlay.ts.
 */
export const OVERLAY_DIR = (root) => resolve(root, "data/asset-overlays");

export function loadOverlays(root) {
  const dir = OVERLAY_DIR(root);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => n.endsWith(".json")).sort().map((name) => ({ name, doc: JSON.parse(readFileSync(join(dir, name), "utf8")) }));
}

/** The stem / option / explanation references of one overlay question entry, in render order. */
export function overlayEntryRefs(entry) {
  const refs = [];
  for (const path of entry?.assetPaths ?? []) refs.push({ kind: "question", optionId: undefined, path });
  for (const [optionId, list] of Object.entries(entry?.optionAssetPaths ?? {})) for (const path of list ?? []) refs.push({ kind: "option", optionId, path });
  for (const path of entry?.explanationAssetPaths ?? []) refs.push({ kind: "explanation", optionId: undefined, path });
  return refs;
}

const PLACEMENT_OF_KIND = { question: "stem", option: "option", explanation: "explanation" };

/**
 * Structural + integrity checks for overlays: valid lists, each referenced path described in `assets` with the same
 * question / placement / option, every reference used once, held assets never referenced, declared SHA-256 matching the
 * bundled file. Returns { errors, held: Set<path>, placed, counts }.
 */
export function checkOverlays(root, { verifyHashes = true } = {}) {
  const errors = [];
  const held = new Set();
  const counts = { questions: 0, stem: 0, option: 0, explanation: 0, held: 0, assets: 0 };
  for (const { name, doc } of loadOverlays(root)) {
    if (doc.schemaVersion !== 1) { errors.push(`${name}: unsupported schemaVersion ${doc.schemaVersion}.`); continue; }
    const assets = doc.assets ?? {};
    const used = new Map();
    for (const [question, entry] of Object.entries(doc.questions ?? {})) {
      counts.questions++;
      errors.push(...validateAssetList(entry.assetPaths, `${name} ${question} question`));
      errors.push(...validateAssetList(entry.explanationAssetPaths, `${name} ${question} explanation`));
      for (const [optionId, list] of Object.entries(entry.optionAssetPaths ?? {})) errors.push(...validateAssetList(list, `${name} ${question} option ${optionId}`));
      for (const r of overlayEntryRefs(entry)) {
        const meta = assets[r.path];
        if (used.has(r.path)) errors.push(`${name} ${question}: asset "${r.path}" is referenced more than once (also by ${used.get(r.path)}).`);
        used.set(r.path, question);
        if (!meta) { errors.push(`${name} ${question}: asset "${r.path}" has no entry in "assets".`); continue; }
        if (meta.status !== "placed") errors.push(`${name} ${question}: held asset "${r.path}" must not be referenced.`);
        if (meta.questionId !== question || meta.placement !== PLACEMENT_OF_KIND[r.kind] || (meta.optionId ?? undefined) !== r.optionId) {
          errors.push(`${name} ${question}: ${r.kind}${r.optionId ? " " + r.optionId : ""} reference "${r.path}" disagrees with its asset record (${meta.questionId} ${meta.placement}${meta.optionId ? " " + meta.optionId : ""}).`);
        }
        counts[PLACEMENT_OF_KIND[r.kind]]++;
      }
    }
    for (const [path, meta] of Object.entries(assets)) {
      counts.assets++;
      const problem = assetPathProblem(path);
      if (problem) { errors.push(`${name}: asset "${path}" ${problem}.`); continue; }
      const file = join(DATA_ROOT(root), path);
      if (!existsSync(file)) { errors.push(`${name}: asset "${path}" does not exist.`); continue; }
      if (verifyHashes && meta.sha256 && sha256File(file) !== meta.sha256) errors.push(`${name}: asset "${path}" SHA-256 does not match the overlay record.`);
      if (meta.status === "held") { held.add(path); counts.held++; if (!meta.holdReason) errors.push(`${name}: held asset "${path}" needs a holdReason.`); }
      else if (meta.status === "placed") { if (!used.has(path)) errors.push(`${name}: placed asset "${path}" is not referenced by any overlay question.`); }
      else errors.push(`${name}: asset "${path}" has unknown status "${meta.status}".`);
    }
  }
  return { errors, held, counts };
}

function sha256File(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

/** Cross-document collision check: a question id must be defined by exactly one overlay document (a second one must never silently replace the first). */
export function checkOverlayCollisions(root) {
  const owner = {};
  const errors = [];
  for (const { name, doc } of loadOverlays(root)) {
    for (const id of Object.keys(doc.questions ?? {})) {
      if (owner[id]) errors.push(`Overlay collision: question ${id} is defined by both ${owner[id]} and ${name}.`);
      else owner[id] = name;
    }
  }
  return errors;
}

/** Reference problems: missing files, invalid paths. Orphans (unreferenced files) are reported separately as warnings. */
export function checkRefs(root) {
  const { keys, problems } = scanAssets(root);
  const have = new Set(keys);
  const refs = collectPackRefs(root);
  const errors = [...problems];
  for (const r of refs) {
    const p = assetPathProblem(r.path);
    if (p) errors.push(`${r.pack} ${r.question}: asset "${r.path}" ${p}.`);
    else if (!have.has(r.path)) errors.push(`${r.pack} ${r.question}: ${r.kind} asset "${r.path}" does not exist.`);
  }
  const overlays = checkOverlays(root);
  errors.push(...overlays.errors, ...checkOverlayCollisions(root));
  // Manifest identity + GLOBAL placement checks (cross-overlay collisions, overlay-over-native layering, undeclared shared use).
  const index = loadQuestionIndex(root);
  const figures = checkFigureManifest(root, { index });
  const placements = checkGlobalPlacements(root, refs, loadOverlays(root), index);
  errors.push(...figures.errors, ...placements.errors);
  const used = new Set(refs.map((r) => r.path));
  // Held overlay assets are intentionally bundled but unplaced; superseded source assets are kept on purpose and recorded in the
  // figure manifest. Both are accounted for, not reported as orphans.
  const orphans = keys.filter((k) => !used.has(k) && !overlays.held.has(k) && !figures.accounted.has(k));
  return {
    errors, warnings: [...orphans.map((k) => `Asset "${k}" is not referenced by any pack.`), ...figures.warnings], refCount: refs.length, uniqueRefs: used.size, assetCount: keys.length,
    heldCount: overlays.held.size, overlay: overlays.counts, figures: figures.counts, sharedCount: placements.sharedCount
  };
}
