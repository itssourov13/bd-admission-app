// University figure manifest + GLOBAL asset-placement checks.
//
// 1. data/asset-manifests/university-figures.json ("university-figure-manifest/1") is the canonical identity record for every
//    app-authored university figure: stable assetId + questionId, placement (+ optionId), SHA-256, real dimensions, content
//    bounds, editable master and review state. The storage path may change without changing identity.
// 2. Global placement checks that the per-document overlay validation cannot see: question/asset collisions across several
//    overlay files, overlay-vs-native layering, overlay-vs-manifest conflicts and undeclared shared use of one asset.
//
// Everything is opt-in by file presence, so trees without a manifest/allow-list behave exactly as before.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { assetPathProblem } from "../../src/services/assetRefs.mjs";

export const MANIFEST_DIR = (root) => resolve(root, "data/asset-manifests");
export const FIGURE_MANIFEST_FILE = (root) => join(MANIFEST_DIR(root), "university-figures.json");
export const SHARED_ASSETS_FILE = (root) => join(MANIFEST_DIR(root), "shared-assets.json");
export const FIGURE_NAMESPACE = "assets/univ-figures/";

const PLACEMENTS = ["stem", "option", "explanation"];
const KIND_OF_PLACEMENT = { stem: "question", option: "option", explanation: "explanation" };
export const MIN_CANVAS_OCCUPANCY = 0.5; // below this the artboard carries too much empty canvas (the old q052 PNG was ~0.31)
const MIN_EDGE_MARGIN = 0.004; // normalised; content touching the edge is clipped

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

/** Pixel size from the file header (PNG, JPEG, WebP lossy/lossless/extended). Returns null when unrecognised. */
export function imageSize(buf) {
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47) return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf.length >= 30 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    const tag = buf.toString("ascii", 12, 16);
    if (tag === "VP8 ") return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    if (tag === "VP8L" && buf[20] === 0x2f) { const b = buf.readUInt32LE(21); return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 }; }
    if (tag === "VP8X") return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    return null;
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}

/** Every pack question keyed by `${batch id}::${question id}`, plus a by-id index for ambiguity checks. */
export function loadQuestionIndex(root) {
  const byKey = new Map();
  const byId = new Map();
  for (const [dir, origin] of [[resolve(root, "data/question-packs"), "question-pack"], [resolve(root, "data/library-packs"), "library-pack"]]) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir).filter((n) => n.endsWith(".json")).sort()) {
      const json = readJson(join(dir, name));
      const packId = json?.batch?.id ?? json?.id ?? name.replace(/\.json$/, "");
      for (const q of Array.isArray(json.questions) ? json.questions : []) {
        const entry = { origin, pack: name, packId, q };
        byKey.set(`${packId}::${q.id}`, entry);
        if (!byId.has(q.id)) byId.set(q.id, []);
        byId.get(q.id).push(entry);
      }
    }
  }
  return { byKey, byId };
}

const targetKey = (questionId, placement, optionId) => `${questionId}|${placement}|${optionId ?? ""}`;

/** The native pack list that a placement lives in. */
function packListFor(q, placement, optionId) {
  if (placement === "stem") return q.assetPaths ?? [];
  if (placement === "explanation") return q.explanationAssetPaths ?? [];
  const opt = (q.options ?? []).find((o) => o.id === optionId);
  return opt ? opt.assetPaths ?? [] : null;
}

/** Manifest integrity. Returns { errors, warnings, counts, accounted: Set<path> (manifest paths + superseded paths), targets: Map }. */
export function checkFigureManifest(root, { verifyHashes = true, index } = {}) {
  const errors = [];
  const warnings = [];
  const counts = { assets: 0, placed: 0, superseded: 0 };
  const accounted = new Set();
  const targets = new Map(); // targetKey -> assetId
  const file = FIGURE_MANIFEST_FILE(root);
  const base = resolve(root, "data/question-packs");
  const files = existsSync(join(base, FIGURE_NAMESPACE)) ? readdirSync(join(base, FIGURE_NAMESPACE)).map((n) => FIGURE_NAMESPACE + n) : [];
  if (!existsSync(file)) {
    for (const f of files) errors.push(`Figure file "${f}" has no manifest (data/asset-manifests/university-figures.json).`);
    return { errors, warnings, counts, accounted, targets };
  }
  let doc;
  try { doc = readJson(file); } catch (e) { return { errors: [`university-figures.json is not valid JSON: ${e.message}`], warnings, counts, accounted, targets }; }
  if (doc.schema !== "university-figure-manifest/1") { errors.push(`university-figures.json: unsupported schema "${doc.schema}".`); return { errors, warnings, counts, accounted, targets }; }
  const idx = index ?? loadQuestionIndex(root);
  const ids = new Set();
  const paths = new Map();
  for (const a of Array.isArray(doc.assets) ? doc.assets : []) {
    counts.assets++;
    const at = `manifest ${a.assetId ?? "(no assetId)"}`;
    for (const f of ["assetId", "packId", "questionId", "placement", "path", "sha256", "width", "height", "aspectRatio", "contentBounds", "canvasOccupancy", "master", "review", "version", "status"]) {
      if (a[f] === undefined || a[f] === null || a[f] === "") errors.push(`${at}: missing "${f}".`);
    }
    if (typeof a.assetId !== "string") continue;
    if (ids.has(a.assetId)) errors.push(`${at}: duplicate assetId.`);
    ids.add(a.assetId);
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(a.assetId)) errors.push(`${at}: assetId has unsafe characters.`);
    if (!PLACEMENTS.includes(a.placement)) { errors.push(`${at}: placement "${a.placement}" must be stem, option or explanation.`); continue; }
    if (a.placement === "option" && !a.optionId) errors.push(`${at}: an option placement needs an optionId (an option key, never a position).`);
    if (a.placement !== "option" && a.optionId) errors.push(`${at}: optionId is only valid for an option placement.`);
    if (a.status !== "placed" && a.status !== "held") errors.push(`${at}: status must be "placed" or "held".`);
    const problem = assetPathProblem(a.path);
    if (problem) { errors.push(`${at}: path "${a.path}" ${problem}.`); continue; }
    if (!a.path.startsWith(FIGURE_NAMESPACE)) errors.push(`${at}: path must live under ${FIGURE_NAMESPACE}.`);
    if (paths.has(a.path)) errors.push(`${at}: path "${a.path}" is also the path of ${paths.get(a.path)}.`);
    paths.set(a.path, a.assetId);
    accounted.add(a.path);
    const tk = targetKey(a.questionId, a.placement, a.optionId);
    if (targets.has(tk)) errors.push(`${at}: placement ${a.placement}${a.optionId ? " " + a.optionId : ""} of ${a.questionId} is already claimed by ${targets.get(tk)}.`);
    targets.set(tk, a.assetId);

    // file, hash and real dimensions
    const abs = join(base, a.path);
    if (!existsSync(abs)) errors.push(`${at}: file "${a.path}" does not exist.`);
    else {
      const buf = readFileSync(abs);
      if (verifyHashes && sha256(buf) !== a.sha256) errors.push(`${at}: SHA-256 of "${a.path}" does not match the manifest (stale hash).`);
      const size = imageSize(buf);
      if (!size) errors.push(`${at}: "${a.path}" is not a readable PNG/JPEG/WebP image.`);
      else if (size.width !== a.width || size.height !== a.height) errors.push(`${at}: declared ${a.width}x${a.height} but the file is ${size.width}x${size.height}.`);
    }
    if (!(a.width > 0) || !(a.height > 0)) errors.push(`${at}: invalid dimensions.`);
    else if (Math.abs(a.width / a.height - a.aspectRatio) > 0.001) errors.push(`${at}: aspectRatio ${a.aspectRatio} does not match ${a.width}x${a.height}.`);
    const b = a.contentBounds;
    if (!Array.isArray(b) || b.length !== 4 || b.some((n) => typeof n !== "number" || n < 0 || n > 1) || !(b[0] < b[2]) || !(b[1] < b[3])) errors.push(`${at}: contentBounds must be [x0,y0,x1,y1] within 0..1.`);
    else {
      const occ = (b[2] - b[0]) * (b[3] - b[1]);
      if (Math.abs(occ - a.canvasOccupancy) > 0.002) errors.push(`${at}: canvasOccupancy ${a.canvasOccupancy} disagrees with contentBounds (${occ.toFixed(4)}).`);
      if (occ < MIN_CANVAS_OCCUPANCY) errors.push(`${at}: artboard is mostly empty (content occupies ${(occ * 100).toFixed(0)}%; minimum ${MIN_CANVAS_OCCUPANCY * 100}%). Tighten the artboard.`);
      if (b[0] < MIN_EDGE_MARGIN || b[1] < MIN_EDGE_MARGIN || 1 - b[2] < MIN_EDGE_MARGIN || 1 - b[3] < MIN_EDGE_MARGIN) errors.push(`${at}: content touches the artboard edge (no safe margin).`);
    }

    // editable master
    const m = a.master ?? {};
    for (const [rel, want] of [[m.spec, m.specSha256], [m.svg, m.svgSha256]]) {
      if (!rel) { errors.push(`${at}: master spec/svg paths are required.`); continue; }
      const f = resolve(root, rel);
      if (!existsSync(f)) errors.push(`${at}: master file "${rel}" does not exist.`);
      else if (verifyHashes && want && sha256(readFileSync(f)) !== want) errors.push(`${at}: master file "${rel}" changed since the manifest was written (stale hash).`);
    }
    if (!m.derivationNote) errors.push(`${at}: master.derivationNote is required.`);

    // review gate
    const tech = a.review?.technical?.state;
    const subj = a.review?.subject?.state;
    if (!["pending", "approved", "rejected"].includes(tech) || !["pending", "approved", "rejected"].includes(subj)) errors.push(`${at}: review.technical and review.subject need a state of pending/approved/rejected.`);
    if (a.status === "placed" && (tech !== "approved" || subj !== "approved")) errors.push(`${at}: an unreviewed figure must not be placed (technical=${tech}, subject=${subj}).`);

    // exact question / option / placement in the pack, and no stale reference left beside the new one
    const hits = idx.byKey.get(`${a.packId}::${a.questionId}`);
    if (!hits) { errors.push(`${at}: question ${a.questionId} was not found in pack ${a.packId}.`); }
    else {
      const ambiguous = (idx.byId.get(a.questionId) ?? []).filter((e) => e.packId !== a.packId);
      if (ambiguous.length) errors.push(`${at}: question id ${a.questionId} also exists in ${ambiguous.map((e) => e.packId).join(", ")}.`);
      const list = packListFor(hits.q, a.placement, a.optionId);
      if (list === null) errors.push(`${at}: option "${a.optionId}" does not exist on ${a.questionId}.`);
      else if (a.status === "placed") {
        if (!list.includes(a.path)) errors.push(`${at}: ${a.questionId} ${a.placement}${a.optionId ? " " + a.optionId : ""} does not reference "${a.path}" in its pack.`);
        for (const old of a.supersedes ?? []) if (list.includes(old)) errors.push(`${at}: ${a.questionId} still references the superseded asset "${old}" beside the new figure.`);
      } else if (list.includes(a.path)) errors.push(`${at}: held figure "${a.path}" must not be referenced by its question.`);
    }
    for (const old of a.supersedes ?? []) {
      const p = assetPathProblem(old);
      if (p) errors.push(`${at}: superseded path "${old}" ${p}.`);
      else if (!existsSync(join(base, old))) errors.push(`${at}: superseded source asset "${old}" no longer exists (it must be kept).`);
      else { accounted.add(old); counts.superseded++; }
    }
    if (a.status === "placed") counts.placed++;
  }
  // orphan figure files and undeclared references into the figure namespace
  for (const f of files) if (!paths.has(f)) errors.push(`Figure file "${f}" is not described in the manifest (orphan).`);
  for (const e of idx.byKey.values()) {
    for (const [placement, optionId, list] of [["stem", undefined, e.q.assetPaths], ["explanation", undefined, e.q.explanationAssetPaths], ...(e.q.options ?? []).map((o) => ["option", o.id, o.assetPaths])]) {
      for (const p of Array.isArray(list) ? list : []) {
        if (typeof p !== "string" || !p.startsWith(FIGURE_NAMESPACE)) continue;
        const owner = paths.get(p);
        const a = owner && (doc.assets ?? []).find((x) => x.assetId === owner);
        if (!a) errors.push(`${e.pack} ${e.q.id}: ${placement} references "${p}" but the manifest has no record (unreviewed placement).`);
        else if (a.questionId !== e.q.id || a.placement !== placement || (a.optionId ?? undefined) !== optionId) errors.push(`${e.pack} ${e.q.id}: ${placement}${optionId ? " " + optionId : ""} uses "${p}", which the manifest assigns to ${a.questionId} ${a.placement}${a.optionId ? " " + a.optionId : ""}.`);
      }
    }
  }
  return { errors, warnings, counts, accounted, targets };
}

/** Allow-list of assets that may deliberately be referenced by more than one placement (identical repeated questions). */
export function loadSharedAssets(root) {
  const f = SHARED_ASSETS_FILE(root);
  if (!existsSync(f)) return { errors: [], shared: new Map() };
  const errors = [];
  let doc;
  try { doc = readJson(f); } catch (e) { return { errors: [`shared-assets.json is not valid JSON: ${e.message}`], shared: new Map() }; }
  if (doc.schema !== "shared-asset-allowlist/1") return { errors: [`shared-assets.json: unsupported schema "${doc.schema}".`], shared: new Map() };
  const shared = new Map();
  for (const s of doc.shared ?? []) {
    if (!s.path || !Array.isArray(s.targets) || s.targets.length < 2 || !s.reason || !s.evidence) { errors.push(`shared-assets.json: entry "${s.path}" needs a path, 2+ targets, a reason and evidence.`); continue; }
    if (shared.has(s.path)) errors.push(`shared-assets.json: "${s.path}" is listed twice.`);
    shared.set(s.path, s);
  }
  return { errors, shared };
}

/**
 * GLOBAL placement checks over every reference (packs + overlays + manifest):
 *  - one question id in two overlay documents, or one asset described by two overlay documents (the merge would silently
 *    let the later file win);
 *  - an overlay entry layered over a native pack reference in the same placement;
 *  - one asset used by several placements without an explicit, matching shared-use record (and stale shared records).
 */
export function checkGlobalPlacements(root, refs, overlays, index) {
  const errors = [];
  const questionOwner = new Map();
  const assetOwner = new Map();
  for (const { name, doc } of overlays) {
    for (const id of Object.keys(doc.questions ?? {})) {
      if (questionOwner.has(id)) errors.push(`overlay collision: question ${id} appears in both ${questionOwner.get(id)} and ${name}; merging would silently overwrite one.`);
      else questionOwner.set(id, name);
    }
    for (const path of Object.keys(doc.assets ?? {})) {
      if (assetOwner.has(path)) errors.push(`overlay collision: asset "${path}" is described by both ${assetOwner.get(path)} and ${name}.`);
      else assetOwner.set(path, name);
    }
  }
  // overlay layered over native references
  const idx = index ?? loadQuestionIndex(root);
  for (const { name, doc } of overlays) {
    for (const [id, entry] of Object.entries(doc.questions ?? {})) {
      for (const hit of idx.byId.get(id) ?? []) {
        const q = hit.q;
        const clash = [];
        if ((entry.assetPaths?.length ?? 0) && (q.assetPaths?.length ?? 0)) clash.push("stem");
        if ((entry.explanationAssetPaths?.length ?? 0) && (q.explanationAssetPaths?.length ?? 0)) clash.push("explanation");
        for (const [optionId, list] of Object.entries(entry.optionAssetPaths ?? {})) if ((list?.length ?? 0) && ((q.options ?? []).find((o) => o.id === optionId)?.assetPaths?.length ?? 0)) clash.push(`option ${optionId}`);
        if (clash.length) errors.push(`${name} ${id}: overlay would layer over the pack's own ${clash.join(", ")} asset(s) in ${hit.pack}; replace the native reference instead (overlays append, they do not replace).`);
      }
    }
  }
  // shared use
  const byPath = new Map();
  for (const r of refs) {
    const key = targetKey(r.question, r.kind === "question" ? "stem" : r.kind, r.optionId);
    if (!byPath.has(r.path)) byPath.set(r.path, new Set());
    byPath.get(r.path).add(key);
  }
  const { errors: sharedErrors, shared } = loadSharedAssets(root);
  errors.push(...sharedErrors);
  for (const [path, set] of byPath) {
    if (set.size < 2) continue;
    const rec = shared.get(path);
    if (!rec) { errors.push(`asset "${path}" is used by ${set.size} different placements (${[...set].sort().join("; ")}) without a shared-use record in data/asset-manifests/shared-assets.json.`); continue; }
    const want = [...set].sort().join("\n");
    const have = [...rec.targets].sort().join("\n");
    if (want !== have) errors.push(`asset "${path}": shared-use record targets differ from the actual references (record: ${rec.targets.join("; ")} | actual: ${[...set].sort().join("; ")}).`);
  }
  for (const path of shared.keys()) if ((byPath.get(path)?.size ?? 0) < 2) errors.push(`shared-assets.json: "${path}" is no longer shared by 2+ placements; remove the stale record.`);
  return { errors, sharedCount: shared.size };
}

export { KIND_OF_PLACEMENT };
