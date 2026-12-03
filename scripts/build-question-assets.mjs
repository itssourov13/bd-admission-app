#!/usr/bin/env node
// Asset validation for the external content workspace (CONTENT_ROOT). There is no generated Metro registry any more: figures are never
// bundled in the APK. They are delivered by Store offers as content-addressed objects and resolved from app-private storage
// (src/services/store/assetResolver.ts); placements travel in the offer's overlay document (docs/store/OVERLAYS.md).
//   node scripts/build-question-assets.mjs --check   validate paths, references, overlays, figure manifests and checksums (exit 1 on any error)
import { requireContentRoot } from "./lib/content-root.mjs";
import { checkRefs, scanAssets } from "./lib/asset-index.mjs";

let root;
try { root = requireContentRoot(); } catch (e) { console.error(e.message); process.exit(1); }
const { keys, problems } = scanAssets(root);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
const refs = checkRefs(root);
for (const w of refs.warnings) console.warn("warning: " + w);
if (refs.errors.length) { console.error(refs.errors.join("\n")); process.exit(1); }
const o = refs.overlay;
console.log(`Asset check ok: ${refs.assetCount} asset(s) (${keys.length} scanned), ${refs.refCount} reference(s) (${refs.uniqueRefs} unique), ${refs.heldCount} held.`);
if (o.assets) console.log(`Overlays: ${o.questions} question(s), ${o.stem} stem / ${o.option} option / ${o.explanation} explanation placement(s), ${o.held} held, ${o.assets} asset record(s) checksum-verified.`);
if (refs.figures.assets) console.log(`University figures: ${refs.figures.assets} manifest record(s) (${refs.figures.placed} placed, ${refs.figures.superseded} superseded), hashes/dimensions/placements verified; ${refs.sharedCount} explicit shared-use record(s).`);
