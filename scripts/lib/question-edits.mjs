// Deterministic, evidence-ledgered question edits for university packs.
//
// A ledger (data/question-edits/*.json, schema "question-edit-ledger/1") lists every intended change as
//   { id, packFile, questionId, field, before, after, category, evidence }.
// Applying it is all-or-nothing per pack file and guarded by identity checks:
//   * every edit's `before` must equal the current value (or `after` already be present: idempotent re-run);
//   * the "residual" of EVERY question (everything except the editable display fields) and every non-question top-level key
//     must be byte-identical before and after: question ids/order, option ids/order, correctOptionIds, appearances, source,
//     provenance, verification statuses, practice gates and any other key cannot change through this tool;
//   * the pack must round-trip through JSON.stringify(…, null, 2) so a write produces a minimal diff.
// Editable fields: text, explanation, assetPaths, explanationAssetPaths, options.<id>.text, options.<id>.assetPaths.
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { assetPathProblem, validateAssetList } from "../../src/services/assetRefs.mjs";

export const LEDGER_DIR = (root) => resolve(root, "data/question-edits");
export const PACK_DIR = (root) => resolve(root, "data/question-packs");
const EDITABLE_Q = new Set(["text", "explanation", "assetPaths", "explanationAssetPaths"]);
const EDITABLE_OPT = new Set(["text", "assetPaths"]);
const deepEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Everything about a question that an edit must NOT change. */
export function residualOfQuestion(q) {
  const out = {};
  for (const [k, v] of Object.entries(q)) {
    if (EDITABLE_Q.has(k)) continue;
    if (k === "options" && Array.isArray(v)) out.options = v.map((o) => Object.fromEntries(Object.entries(o).filter(([ok]) => !EDITABLE_OPT.has(ok))));
    else out[k] = v;
  }
  return out;
}

/** Residual of a whole pack: non-question keys verbatim + per-question residual, in order. */
export function residualOfPack(pack) {
  const rest = Object.fromEntries(Object.entries(pack).filter(([k]) => k !== "questions"));
  return JSON.stringify({ rest, questions: (pack.questions ?? []).map(residualOfQuestion) });
}

export function parseField(field) {
  if (EDITABLE_Q.has(field)) return { kind: "question", name: field };
  const m = /^options\.([A-Za-z0-9_-]+)\.(text|assetPaths)$/.exec(field);
  if (m) return { kind: "option", optionId: m[1], name: m[2] };
  return null;
}

// An absent field is written as `null` in a ledger (JSON cannot express undefined): `before: null` means "the field is not
// there yet", `after: null` removes it again.
function getValue(q, f) {
  const v = f.kind === "question" ? q[f.name] : (q.options ?? []).find((x) => x.id === f.optionId)?.[f.name];
  return v === undefined ? null : v;
}
function setValue(q, f, value) {
  const target = f.kind === "question" ? q : (q.options ?? []).find((x) => x.id === f.optionId);
  if (!target) return false;
  if (value === null) delete target[f.name];
  else target[f.name] = value;
  return true;
}

export function loadLedgers(root, files) {
  const dir = LEDGER_DIR(root);
  const names = files?.length ? files : existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith(".json")).sort().map((n) => join(dir, n)) : [];
  return names.map((file) => ({ file, doc: JSON.parse(readFileSync(file, "utf8")) }));
}

/** Static validation of ledger entries (no pack access). */
export function validateLedger(doc, label) {
  const errors = [];
  if (doc.schema !== "question-edit-ledger/1") return [`${label}: unsupported schema "${doc.schema}".`];
  const seen = new Set();
  for (const e of doc.edits ?? []) {
    const at = `${label} ${e.id ?? "(no id)"}`;
    for (const k of ["id", "packFile", "questionId", "field", "category", "evidence"]) if (!e[k]) errors.push(`${at}: missing "${k}".`);
    if (!("before" in e) || !("after" in e)) errors.push(`${at}: before and after are both required.`);
    if (seen.has(e.id)) errors.push(`${at}: duplicate edit id.`);
    seen.add(e.id);
    const f = parseField(e.field ?? "");
    if (!f) { errors.push(`${at}: field "${e.field}" is not editable.`); continue; }
    if (deepEqual(e.before, e.after)) errors.push(`${at}: before equals after (no-op).`);
    if (f.name === "assetPaths" || e.field === "explanationAssetPaths") {
      errors.push(...validateAssetList(e.after, `${at} after`));
      for (const p of e.after ?? []) if (typeof p === "string" && assetPathProblem(p)) errors.push(`${at}: invalid path ${p}.`);
    } else if (typeof e.after !== "string" || typeof e.before !== "string") errors.push(`${at}: text edits need string before/after.`);
    else if (e.after.trim() === "" && e.before.trim() !== "") errors.push(`${at}: an edit may not blank out text.`);
  }
  return errors;
}

/**
 * Applies (or, with dryRun, only verifies) ledgers. Returns { errors, applied, already, files }.
 * Nothing is written for a pack file that has any error.
 */
export function applyLedgers(root, ledgers, { dryRun = false } = {}) {
  const errors = [];
  let applied = 0;
  let already = 0;
  const files = [];
  const byFile = new Map();
  for (const { file, doc } of ledgers) {
    errors.push(...validateLedger(doc, file));
    for (const e of doc.edits ?? []) {
      if (!byFile.has(e.packFile)) byFile.set(e.packFile, []);
      byFile.get(e.packFile).push({ ...e, ledger: file });
    }
  }
  // a (pack, question, field) may be edited by only one entry
  const keys = new Set();
  for (const edits of byFile.values()) for (const e of edits) {
    const k = `${e.packFile}|${e.questionId}|${e.field}`;
    if (keys.has(k)) errors.push(`${e.id}: field ${e.field} of ${e.questionId} is edited by more than one ledger entry.`);
    keys.add(k);
  }
  for (const [packFile, edits] of [...byFile].sort()) {
    const path = join(PACK_DIR(root), packFile);
    if (!existsSync(path)) { errors.push(`${packFile}: pack file not found.`); continue; }
    const raw = readFileSync(path, "utf8");
    const pack = JSON.parse(raw);
    const nl = raw.endsWith("\n") ? "\n" : "";
    if (JSON.stringify(pack, null, 2) + nl !== raw) { errors.push(`${packFile}: does not round-trip through JSON.stringify(…, 2); refusing to reformat.`); continue; }
    const before = residualOfPack(pack);
    const local = [];
    let fileApplied = 0;
    let fileAlready = 0;
    for (const e of edits) {
      const matches = (pack.questions ?? []).filter((q) => q.id === e.questionId);
      if (matches.length !== 1) { local.push(`${e.id}: question ${e.questionId} found ${matches.length} times in ${packFile}.`); continue; }
      const f = parseField(e.field);
      if (!f) continue;
      const q = matches[0];
      const cur = getValue(q, f);
      if (deepEqual(cur, e.after)) { fileAlready++; continue; }
      if (!deepEqual(cur, e.before)) { local.push(`${e.id}: pre-condition mismatch for ${e.questionId} ${e.field}; the current value is neither the ledger's before nor after (concurrent change?).`); continue; }
      if (!setValue(q, f, e.after)) { local.push(`${e.id}: option ${f.optionId} not found on ${e.questionId}.`); continue; }
      fileApplied++;
    }
    if (!local.length && residualOfPack(pack) !== before) local.push(`${packFile}: identity guard failed (a non-editable field changed); nothing written.`);
    if (!local.length) {
      for (const e of edits) {
        const q = pack.questions.find((x) => x.id === e.questionId);
        if (!deepEqual(getValue(q, parseField(e.field)), e.after)) local.push(`${e.id}: post-condition failed for ${e.questionId} ${e.field}.`);
      }
    }
    if (local.length) { errors.push(...local); continue; }
    if (fileApplied && !dryRun) writeFileSync(path, JSON.stringify(pack, null, 2) + nl, "utf8");
    applied += fileApplied;
    already += fileAlready;
    files.push({ packFile, applied: fileApplied, already: fileAlready });
  }
  return { errors, applied, already, files };
}

/**
 * Identity audit against a git baseline (default HEAD): for every pack with a ledger entry, the residual of the working file
 * must equal the residual at the baseline. Catches a hand edit that slipped an id/key/status change in beside the ledger.
 */
export function auditAgainstBaseline(root, ledgers, baseline = "HEAD") {
  const errors = [];
  const packs = new Set(ledgers.flatMap(({ doc }) => (doc.edits ?? []).map((e) => e.packFile)));
  for (const packFile of [...packs].sort()) {
    let baseRaw;
    try { baseRaw = execFileSync("git", ["show", `${baseline}:data/question-packs/${packFile}`], { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }); }
    catch { errors.push(`${packFile}: not present at ${baseline}; cannot audit identity.`); continue; }
    const now = JSON.parse(readFileSync(join(PACK_DIR(root), packFile), "utf8"));
    if (residualOfPack(JSON.parse(baseRaw)) !== residualOfPack(now)) errors.push(`${packFile}: identity differs from ${baseline} (ids, option order, keys, provenance, statuses or another non-editable field changed).`);
  }
  return errors;
}
