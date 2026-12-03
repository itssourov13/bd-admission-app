// Historical "everything bundled" seed for tests that exercise seed-sync behaviour (S4 bundle policy).
// Production builds use `--bundle none`, so the committed manifest/seed carry no packs. Tests of the bundled-content path build an
// explicit `--bundle all` seed into an isolated temporary directory instead (never touching the committed manifest or seed).
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ContentManifest } from "../src/content/seedFormat.ts";

export interface FullSeed { manifest: ContentManifest; seedPath: string }
let memo: Promise<FullSeed> | undefined;

export function fullSeed(): Promise<FullSeed> {
  memo ??= (async () => {
    const mod: any = await import(new URL("../scripts/build-content.mjs", import.meta.url).href);
    const dir = mkdtempSync(join(tmpdir(), "full-seed-"));
    const seedPath = join(dir, "content_seed.db");
    const r = await mod.buildContent({ bundle: "all", ensure: true, manifestFile: join(dir, "bundledManifest.ts"), seedFile: seedPath });
    if (!r.ok || !r.manifest) throw new Error(`full seed build failed: ${(r.problems ?? []).join("; ")}`);
    if (r.manifest.bundle !== "all") throw new Error("full seed build did not use --bundle all");
    return { manifest: r.manifest as ContentManifest, seedPath };
  })();
  return memo;
}
