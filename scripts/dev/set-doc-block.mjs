#!/usr/bin/env node
// Replaces (or inserts at the top of) a marker-delimited block inside a Markdown doc.
//   node scripts/dev/set-doc-block.mjs <doc.md> <BLOCK_NAME> <block-file.md>
// The block file must contain the full `<!-- NAME:BEGIN -->` ... `<!-- NAME:END -->` section. Used to keep the Store sections of
// docs/TASK_STATE.md, docs/HANDOFF.md and docs/CHANGELOG.md current without rewriting the long historical documents.
import { readFileSync, writeFileSync } from "node:fs";

const [doc, name, blockFile] = process.argv.slice(2);
if (!doc || !name || !blockFile) {
  console.error("usage: set-doc-block.mjs <doc.md> <BLOCK_NAME> <block-file.md>");
  process.exit(2);
}
const begin = `<!-- ${name}:BEGIN -->`;
const end = `<!-- ${name}:END -->`;
const block = readFileSync(blockFile, "utf8").trimEnd() + "\n\n";
if (!block.startsWith(begin) || !block.trimEnd().endsWith(end)) {
  console.error(`block file must start with ${begin} and end with ${end}`);
  process.exit(2);
}
const text = readFileSync(doc, "utf8");
const a = text.indexOf(begin);
const b = text.indexOf(end);
let next;
if (a >= 0 && b > a) next = text.slice(0, a) + block + text.slice(b + end.length).replace(/^\n+/, "");
else next = block + text;
writeFileSync(doc, next);
console.log(`${a >= 0 ? "updated" : "inserted"} ${name} in ${doc}`);
