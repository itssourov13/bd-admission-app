#!/usr/bin/env node
// Proves the function entry bundles the way Neon bundles it (esbuild, one ESM file, Node 24) and reports the size.
// A broken relative import (e.g. into ../../src) or an unsupported syntax fails here instead of at `neon deploy`.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(new URL("../functions/reports.ts", import.meta.url));
const result = await build({
  entryPoints: [entry], bundle: true, write: false, platform: "node", format: "esm", target: "node24", logLevel: "silent",
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" }
});
const text = result.outputFiles[0].text;
const leaked = /\d{6,}:[A-Za-z0-9_-]{30,}/.test(text);
console.log(`bundle ok: ${(text.length / 1024).toFixed(0)} KiB, ${result.warnings.length} warning(s)`);
if (leaked) { console.error("A bot-token-shaped string is present in the bundle."); process.exit(1); }
if (!/export\s*{[^}]*default/.test(text)) { console.error("The bundle has no default export (Neon Functions need `export default { fetch }`)."); process.exit(1); }
