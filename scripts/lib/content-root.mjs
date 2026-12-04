// External content workspace resolution (docs/store/CONTENT_ROOT.md).
// Production question packs, LibraryPacks, book packages, figures, overlays and Store collections live in the private content repository
// (bd-admission-content), never in this app repository. Tooling locates that workspace through, in priority order:
//   1. --content-root <dir> | --content-root=<dir>
//   2. the CONTENT_ROOT environment variable
//   3. a sibling checkout named "bd-admission-content" next to this repository (developer convenience; no copying needed)
// The content root contains a `data/` directory (data/question-packs, data/library-packs, data/store, data/books, ...).
import { existsSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const isDir = (p) => existsSync(p) && statSync(p).isDirectory();

/** Absolute content root from argv/env/sibling checkout, or null when none can be found. */
export function contentRootFromArgs(argv = process.argv.slice(2), env = process.env) {
  const eq = argv.find((a) => a.startsWith("--content-root="));
  const at = argv.indexOf("--content-root");
  const raw = eq ? eq.slice("--content-root=".length) : at >= 0 ? argv[at + 1] : env.CONTENT_ROOT;
  if (raw && raw.trim()) return resolve(raw.trim());
  const sibling = resolve(appRoot, "..", "bd-admission-content");
  return isDir(join(sibling, "data", "question-packs")) ? sibling : null;
}

/** Throws a clear error unless a content root is configured and has the expected data layout. Returns the absolute root. */
export function requireContentRoot(argv = process.argv.slice(2), env = process.env) {
  const root = contentRootFromArgs(argv, env);
  if (!root) throw new Error("No content root: set CONTENT_ROOT (or pass --content-root <dir>) to the bd-admission-content checkout. Production content is not stored in this repository.");
  if (!isDir(join(root, "data", "question-packs"))) throw new Error(`Content root ${root} has no data/question-packs directory.`);
  return root;
}

/** Absolute path inside <contentRoot>/data (throws when there is no content root). contentDataPath("question-packs", "x.json"). */
export function contentDataPath(...parts) {
  return join(requireContentRoot(), "data", ...parts);
}

/** True when a content root can be resolved (lets tests that need production content skip cleanly). */
export function hasContentRoot(argv = process.argv.slice(2), env = process.env) {
  try { requireContentRoot(argv, env); return true; } catch { return false; }
}
