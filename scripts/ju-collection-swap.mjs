#!/usr/bin/env node
// One-shot, reproducible data swap: replaces the old JU (50 packs) and JU-U (84 packs) bundled question packs with the
// polished 86-pack JU staging collection. Pure data preparation; it never touches a database.
//
//   node scripts/ju-collection-swap.mjs --staging <dir> --map <csv> [--base <git-ref>] [--write] [--report <file>]
//
// Without --write it only prints what it would do. What it does, deterministically:
//  1. Namespaces any source-document id that is declared by more than one staged pack as `<id>--<batch id without "batch-">`
//     (the same convention the previous JU packs used), rewriting batch.sourceDocumentIds, rule.sourceDocumentIds,
//     question.source.documentId and appearance.sourceDocumentId consistently.
//  2. Restores verified exam rules that the staging packs carry as `unconfigured` from the base ref (original rule values
//     plus the rule's source documents) so an incoming unconfigured rule can never downgrade a verified one.
//  3. Marks each pack to replace the appearances of its own papers (operational flag; excluded from the pack signature).
//  4. Deletes the old ju-*.json and ju-unverified-*.json packs and writes the staged packs.
//  5. Writes data/legacy-remap/ju-unverified-to-ju.json from the refined mapping CSV and prints the legacy batch ids that the
//     schema-v14 migration must retire.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PACK_DIR = join(repoRoot, "data/question-packs");
const REMAP_FILE = join(repoRoot, "data/legacy-remap/ju-unverified-to-ju.json");

/** `<id>--<suffix>`: deterministic, unique per pack because batch ids are unique. */
export function sourceNamespaceSuffix(batchId) {
  return String(batchId).replace(/^batch-/, "");
}

/**
 * Namespaces every source-document id that is declared by two or more packs. Returns { packs, renamed } where `renamed`
 * lists { batchId, from, to }. Ids declared by exactly one pack are never touched.
 */
export function namespaceSharedSourceDocuments(packs) {
  const owners = new Map();
  for (const p of packs) {
    for (const s of p.sourceDocuments ?? []) owners.set(s.id, (owners.get(s.id) ?? 0) + 1);
  }
  const shared = new Set([...owners].filter(([, n]) => n > 1).map(([id]) => id));
  const renamed = [];
  for (const p of packs) {
    const suffix = sourceNamespaceSuffix(p.batch.id);
    const map = new Map();
    for (const s of p.sourceDocuments ?? []) {
      if (!shared.has(s.id)) continue;
      const to = `${s.id}--${suffix}`;
      map.set(s.id, to);
      renamed.push({ batchId: p.batch.id, from: s.id, to });
      s.id = to;
    }
    if (map.size === 0) continue;
    const re = (id) => (id == null ? id : map.get(id) ?? id);
    if (Array.isArray(p.batch.sourceDocumentIds)) p.batch.sourceDocumentIds = p.batch.sourceDocumentIds.map(re);
    for (const r of p.examRules ?? []) if (Array.isArray(r.sourceDocumentIds)) r.sourceDocumentIds = r.sourceDocumentIds.map(re);
    for (const q of p.questions) {
      q.source.documentId = re(q.source.documentId);
      for (const a of q.appearances ?? []) if (a.sourceDocumentId != null) a.sourceDocumentId = re(a.sourceDocumentId);
    }
  }
  return { packs, renamed };
}

/** Restores verified/illustrative rules (and the source documents they cite) over incoming `unconfigured` ones. */
export function restoreVerifiedRules(newPack, basePack) {
  const restored = [];
  for (const oldRule of basePack?.examRules ?? []) {
    if (oldRule.verificationStatus === "unconfigured") continue;
    const idx = newPack.examRules.findIndex((r) => r.id === oldRule.id);
    if (idx < 0 || newPack.examRules[idx].verificationStatus !== "unconfigured") continue;
    newPack.examRules[idx] = structuredClone(oldRule);
    const have = new Set(newPack.sourceDocuments.map((s) => s.id));
    for (const sid of oldRule.sourceDocumentIds ?? []) {
      if (have.has(sid)) continue;
      const doc = basePack.sourceDocuments.find((s) => s.id === sid);
      if (!doc) throw new Error(`Base rule ${oldRule.id} cites missing source document ${sid}.`);
      newPack.sourceDocuments.push(structuredClone(doc));
      have.add(sid);
    }
    newPack.batch.sourceDocumentIds = [...new Set([...(newPack.batch.sourceDocumentIds ?? []), ...(oldRule.sourceDocumentIds ?? [])])];
    restored.push(oldRule.id);
  }
  return restored;
}

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; } else if (c === '"') quoted = false; else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); if (row.some((x) => x !== "")) rows.push(row); }
  return rows;
}

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

function main() {
  const staging = arg("--staging");
  const mapCsv = arg("--map");
  const base = arg("--base", "HEAD");
  const write = process.argv.includes("--write");
  if (!staging || !mapCsv) throw new Error("--staging <dir> and --map <csv> are required.");

  const stagedFiles = readdirSync(staging).filter((f) => f.endsWith(".json")).sort();
  const staged = stagedFiles.map((f) => ({ file: f, pack: JSON.parse(readFileSync(join(staging, f), "utf8")) }));
  const baseFiles = execFileSync("git", ["-C", repoRoot, "ls-tree", "--name-only", base, "data/question-packs/"], { encoding: "utf8" })
    .split("\n").map((l) => l.replace("data/question-packs/", "")).filter((f) => /^ju-.*\.json$/.test(f));
  const baseJu = baseFiles.filter((f) => !f.startsWith("ju-unverified-"));
  const baseJuU = baseFiles.filter((f) => f.startsWith("ju-unverified-"));
  const readBase = (f) => JSON.parse(execFileSync("git", ["-C", repoRoot, "show", `${base}:data/question-packs/${f}`], { encoding: "utf8", maxBuffer: 1 << 28 }));

  const { renamed } = namespaceSharedSourceDocuments(staged.map((s) => s.pack));

  const restoredRules = [];
  const baseByBatch = new Map();
  const baseByRule = new Map();
  for (const f of baseJu) {
    const bp = readBase(f);
    baseByBatch.set(bp.batch.id, bp);
    for (const r of bp.examRules) if (r.verificationStatus !== "unconfigured") baseByRule.set(r.id, bp);
  }
  for (const { pack } of staged) {
    for (const r of pack.examRules) {
      const bp = baseByRule.get(r.id);
      if (bp) restoredRules.push(...restoreVerifiedRules(pack, bp));
    }
  }
  for (const { pack } of staged) {
    pack.replaceExistingPaperContent = true;
    pack.replaceExistingPaperIds = pack.papers.map((p) => p.id);
  }

  // Legacy ownership: base JU batches whose id no longer exists after the swap are retired by migration v14.
  const newBatchIds = new Set(staged.map((s) => s.pack.batch.id));
  const legacyJuBatches = [...baseByBatch.keys()].filter((id) => !newBatchIds.has(id)).sort();
  const legacyJuUBatches = baseJuU.map((f) => readBase(f).batch.id).sort();

  const rows = parseCsv(readFileSync(mapCsv, "utf8"));
  const header = rows.shift();
  const iOld = header.indexOf("old_question_id"), iNew = header.indexOf("new_question_id");
  if (iOld < 0 || iNew < 0) throw new Error("Mapping CSV needs old_question_id and new_question_id columns.");
  const pairs = rows.map((r) => [r[iOld], r[iNew]]);
  const newIds = new Set(staged.flatMap((s) => s.pack.questions.map((q) => q.id)));
  const problems = [];
  if (new Set(pairs.map((p) => p[0])).size !== pairs.length) problems.push("duplicate old ids in mapping");
  if (new Set(pairs.map((p) => p[1])).size !== pairs.length) problems.push("duplicate new ids in mapping");
  for (const [o, n] of pairs) { if (!newIds.has(n)) problems.push(`target missing: ${n}`); if (/\s/.test(o + n)) problems.push(`whitespace in ${o}`); }
  const baseJuUIds = new Set(baseJuU.flatMap((f) => readBase(f).questions.map((q) => q.id)));
  if (baseJuUIds.size !== pairs.length || pairs.some(([o]) => !baseJuUIds.has(o))) problems.push("mapping does not cover exactly the base JU-U question ids");

  const report = {
    staged: staged.length,
    stagedQuestions: staged.reduce((n, s) => n + s.pack.questions.length, 0),
    removedJuPacks: baseJu.length, removedJuUPacks: baseJuU.length,
    renamedSourceDocuments: renamed.length, renamedSample: renamed.slice(0, 3),
    restoredRules, legacyJuBatches, legacyJuUBatchCount: legacyJuUBatches.length,
    mappingRows: pairs.length, problems
  };
  console.log(JSON.stringify({ ...report, legacyJuBatches: legacyJuBatches.length, renamedSample: report.renamedSample }, null, 1));
  if (problems.length) throw new Error("Problems: " + problems.slice(0, 5).join("; "));
  if (!write) return;

  for (const f of [...baseJu, ...baseJuU]) rmSync(join(PACK_DIR, f), { force: true });
  for (const { file, pack } of staged) writeFileSync(join(PACK_DIR, file), JSON.stringify(pack, null, 2) + "\n");
  mkdirSync(dirname(REMAP_FILE), { recursive: true });
  const csvSha = createHash("sha256").update(readFileSync(mapCsv)).digest("hex");
  writeFileSync(REMAP_FILE, JSON.stringify({ id: "ju-unverified-to-ju", description: "Old JU-U (ju-unverified-bank) question id -> new JU question id. Bijective; applied by the JU cutover after the new JU packs are imported.", sourceCsvSha256: csvSha, rows: pairs }) + "\n");
  const reportFile = arg("--report");
  if (reportFile) writeFileSync(reportFile, JSON.stringify(report, null, 1));
  writeFileSync("/tmp/ju_legacy_batches.json", JSON.stringify({ legacyJuBatches, legacyJuUBatches }, null, 1));
  console.log("written", staged.length, "packs; legacy batch lists in /tmp/ju_legacy_batches.json");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
