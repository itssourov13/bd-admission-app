#!/usr/bin/env node
// Read-only formatting scan. Runs the *real* learner view (src/services/questionDisplay.ts: the same marker/description
// split, structured-math layout and plain-text formatting the app uses) over every university pack and the bundled
// Library pack, and reports what is still visibly wrong AFTER display formatting.
//   node scripts/scan-question-formatting.mjs [--json] [--verbose] [--packs <dir>] [--library <file>]
// Classes: confirmed defects (exit code 1), review candidates (need a source/human check, never auto-fixed) and
// informational counts (figures shown through the described-figure fallback card).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findResidualDefects, learnerView } from "../src/services/questionDisplay.ts";
import { requireContentRoot } from "./lib/content-root.mjs";

/** The external content workspace (CONTENT_ROOT / --content-root); resolved lazily so tests that pass explicit sources need none. */
const contentRoot = () => requireContentRoot();

/** Loads { group, file, doc } sources. Exported so tests can scan fixtures instead of the real packs. */
export function loadSources({ packDir = join(contentRoot(), "data", "question-packs"), libraryFile = join(contentRoot(), "data", "library-packs", "ruv-aspect-library-pack.json") } = {}) {
  const sources = [];
  for (const f of readdirSync(packDir).filter((f) => f.endsWith(".json")).sort()) {
    sources.push({ group: "university", file: f, doc: JSON.parse(readFileSync(join(packDir, f), "utf8")) });
  }
  if (libraryFile && existsSync(libraryFile)) sources.push({ group: "ruv-library", file: libraryFile.split("/").pop(), doc: JSON.parse(readFileSync(libraryFile, "utf8")) });
  return sources;
}

/** Pure scan over loaded sources. Counts are per field (`fields`) and per distinct question (`questions`). */
export function scanSources(sources, { examplesPerKind = 3 } = {}) {
  const fields = {};
  const questionSets = {};
  const examples = {};
  let questions = 0;
  for (const { group, file, doc } of sources) {
    for (const q of doc.questions ?? []) {
      questions++;
      const parts = [["stem", q.text], ...(q.options ?? []).map((o) => [`option ${o.id}`, o.text]), ["explanation", q.explanation]];
      const seen = new Set();
      for (const [field, text] of parts) {
        if (typeof text !== "string" || text === "") continue;
        for (const d of findResidualDefects(text, learnerView(text))) {
          const key = `${d.class}|${group}|${d.kind}`;
          fields[key] = (fields[key] ?? 0) + 1;
          if (!seen.has(key)) { seen.add(key); (questionSets[key] ??= new Set()).add(q.id); }
          const list = (examples[key] ??= []);
          if (list.length < examplesPerKind) list.push({ id: q.id, file, field, detail: d.detail });
        }
      }
    }
  }
  const rows = Object.keys(fields).sort().map((key) => {
    const [cls, group, kind] = key.split("|");
    return { class: cls, group, kind, fields: fields[key], questions: questionSets[key].size, examples: examples[key] };
  });
  return { questions, rows, confirmed: rows.filter((r) => r.class === "confirmed") };
}

function main() {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const asJson = args.includes("--json");
  const verbose = args.includes("--verbose");
  const sources = loadSources({ ...(opt("--packs") ? { packDir: resolve(opt("--packs")) } : {}), ...(opt("--library") ? { libraryFile: resolve(opt("--library")) } : {}) });
  const report = scanSources(sources, { examplesPerKind: verbose ? 80 : 3 });
  if (asJson) console.log(JSON.stringify({ packs: sources.length, ...report }, null, 2));
  else {
    console.log(`Scanned ${report.questions} questions in ${sources.length} packs.`);
    for (const cls of ["confirmed", "candidate", "info"]) {
      const rows = report.rows.filter((r) => r.class === cls);
      console.log(`\n${cls.toUpperCase()}${cls === "confirmed" ? " defects" : cls === "candidate" ? " (review, not auto-fixed)" : " (handled by UI fallback)"}: ${rows.length === 0 ? "none" : ""}`);
      for (const r of rows) {
        console.log(`  ${`${r.group}:${r.kind}`.padEnd(46)} fields=${String(r.fields).padStart(5)} questions=${String(r.questions).padStart(4)}`);
        if (verbose || cls === "confirmed") for (const e of r.examples) console.log(`      ${e.id} [${e.field}] ${e.detail}`);
      }
    }
  }
  if (report.confirmed.length) {
    console.error(`Confirmed formatting defects remain: ${report.confirmed.map((r) => `${r.group}:${r.kind}=${r.fields}`).join(", ")}`);
    process.exit(1);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
