#!/usr/bin/env node
// Apply / verify evidence-ledgered question edits (see scripts/lib/question-edits.mjs).
//   node scripts/apply-question-edits.mjs [ledger.json ...]            apply (idempotent; all-or-nothing per pack file)
//   node scripts/apply-question-edits.mjs --dry-run [ledger.json ...]  verify pre-conditions + identity, write nothing
//   node scripts/apply-question-edits.mjs --check [--baseline REF]     every edit is applied AND identity equals REF (default HEAD)
// With no ledger arguments every <content root>/data/question-edits/*.json is used. Select the workspace with CONTENT_ROOT or --content-root.
import { resolve } from "node:path";
import { applyLedgers, auditAgainstBaseline, loadLedgers } from "./lib/question-edits.mjs";
import { requireContentRoot } from "./lib/content-root.mjs";

// Ledgers and packs live in the external content workspace (CONTENT_ROOT / --content-root, docs/store/CONTENT_ROOT.md).
let root;
try { root = requireContentRoot(); } catch (e) { console.error(e.message); process.exit(2); }
const args = stripContentRoot(process.argv.slice(2));
function stripContentRoot(a) { const out = []; for (let i = 0; i < a.length; i++) { if (a[i] === "--content-root") { i++; continue; } if (a[i].startsWith("--content-root=")) continue; out.push(a[i]); } return out; }
const flag = (n) => args.includes(n);
const baselineAt = args.indexOf("--baseline");
const baseline = baselineAt >= 0 ? args[baselineAt + 1] : "HEAD";
const files = args.filter((a, i) => !a.startsWith("--") && !(baselineAt >= 0 && i === baselineAt + 1)).map((f) => resolve(f));
const ledgers = loadLedgers(root, files);
if (!ledgers.length) { console.log("No question-edit ledgers found."); process.exit(0); }

const check = flag("--check");
const result = applyLedgers(root, ledgers, { dryRun: flag("--dry-run") || check });
const errors = [...result.errors];
if (check) {
  // In --check mode nothing may still be pending.
  if (result.applied > 0) errors.push(`${result.applied} ledger edit(s) are not applied yet; run apply-question-edits without --check.`);
  errors.push(...auditAgainstBaseline(root, ledgers, baseline));
}
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
const total = ledgers.reduce((n, { doc }) => n + (doc.edits?.length ?? 0), 0);
if (check) console.log(`Question edits ok: ${total} edit(s) applied across ${result.files.length} pack file(s); identity matches ${baseline}.`);
else console.log(`${flag("--dry-run") ? "Dry run" : "Applied"}: ${result.applied} edit(s) ${flag("--dry-run") ? "would be written" : "written"}, ${result.already} already in place, ${result.files.length} pack file(s) checked; identity guards passed.`);
