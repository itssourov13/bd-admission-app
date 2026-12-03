#!/usr/bin/env node
// Shared offline asset pipeline. Indexes EVERY image under data/question-packs/assets/** (any namespace folder, png/jpg/webp)
// into src/content/questionAssets.ts, because JSON asset paths are dynamic and cannot be passed to require(). It also
// renders the asset placement overlays (data/asset-overlays/*.json) into src/content/questionAssetOverlays.ts.
//   node scripts/build-question-assets.mjs           regenerate the index + overlay module
//   node scripts/build-question-assets.mjs --check   write nothing; fail on a stale index/overlay module, invalid path,
//                                                    missing referenced file, overlay inconsistency or checksum mismatch
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bundledKeys, checkRefs, renderIndex, renderOverlayModule, scanAssets } from "./lib/asset-index.mjs";
import { requireContentRoot } from "./lib/content-root.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, "..");
// Source assets, overlays and manifests come from the external content workspace (CONTENT_ROOT); generated modules stay in this app.
let root;
try { root = requireContentRoot(); } catch (e) { console.error(e.message); process.exit(1); }
const outFile = resolve(appRoot, "src/content/questionAssets.ts");
const overlayFile = resolve(appRoot, "src/content/questionAssetOverlays.ts");
const argv = process.argv.slice(2);
const check = argv.includes("--check");
// Bundle policy: "none" (default, shipped) registers no static figure at all (Store-delivered, resolved from app-private storage);
// "overlay" registers only overlay-owned visuals (transitional); "all" registers every file (development/tests only).
const flag = argv.find((a) => a.startsWith("--bundle="));
const at = argv.indexOf("--bundle");
const bundle = flag ? flag.slice("--bundle=".length) : at >= 0 ? argv[at + 1] : (process.env.CONTENT_BUNDLE || "none");
if (bundle !== "none" && bundle !== "overlay" && bundle !== "all") { console.error("--bundle must be none, overlay or all"); process.exit(1); }
// Static require() paths are only meaningful for the policies that bundle files; they point from src/content to the content workspace.
const requireBase = relative(resolve(appRoot, "src/content"), resolve(root, "data/question-packs")).split("\\").join("/") + "/";

const { keys, problems } = scanAssets(root);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
const registered = bundledKeys(root, keys, bundle);
const body = renderIndex(registered, bundle, requireBase);
// A cross-overlay collision makes the merged module ambiguous: report it as a normal validation error instead of a stack trace.
let overlayBody = "";
let overlayRenderError = null;
try { overlayBody = renderOverlayModule(root); } catch (e) { overlayRenderError = e instanceof Error ? e.message : String(e); }

if (check) {
  const refs = checkRefs(root);
  const errors = [...refs.errors];
  if (overlayRenderError) errors.push(overlayRenderError);
  if (!existsSync(outFile) || readFileSync(outFile, "utf8") !== body) errors.push("src/content/questionAssets.ts is stale; run `pnpm question-assets:index`.");
  if (!overlayRenderError && (!existsSync(overlayFile) || readFileSync(overlayFile, "utf8") !== overlayBody)) errors.push("src/content/questionAssetOverlays.ts is stale; run `pnpm question-assets:index`.");
  for (const w of refs.warnings) console.warn("warning: " + w);
  if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
  const o = refs.overlay;
  console.log(`Asset check ok: ${refs.assetCount} asset(s), ${refs.refCount} reference(s) (${refs.uniqueRefs} unique), ${refs.heldCount} held, index up to date.`);
  if (o.assets) console.log(`Overlays: ${o.questions} question(s), ${o.stem} stem / ${o.option} option / ${o.explanation} explanation placement(s), ${o.held} held, ${o.assets} asset record(s) checksum-verified.`);
  if (refs.figures.assets) console.log(`University figures: ${refs.figures.assets} manifest record(s) (${refs.figures.placed} placed, ${refs.figures.superseded} superseded source asset(s) kept), hashes/dimensions/placements verified; ${refs.sharedCount} explicit shared-use record(s).`);
} else {
  if (overlayRenderError) { console.error(overlayRenderError); process.exit(1); }
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, body, "utf8");
  writeFileSync(overlayFile, overlayBody, "utf8");
  console.log(`Indexed ${keys.length} local question asset(s) into src/content/questionAssets.ts`);
  console.log(`Rendered asset overlays into src/content/questionAssetOverlays.ts`);
}
