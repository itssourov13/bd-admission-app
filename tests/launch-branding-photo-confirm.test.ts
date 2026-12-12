import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readPng } from "./pngDecode.ts";
import { translations } from "../src/i18n/translations.ts";

const require = createRequire(import.meta.url);
const src = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const brand = JSON.parse(src("brand.config.json")) as { name: string };
const cropLabel = require("../plugins/withCropSaveLabel.js") as {
  writeCropActionStrings: (resDir: string) => void;
  LABELS: Record<string, string>;
  STRING_NAME: string;
  FILE_NAME: string;
};

/** Value of a PNG tEXt chunk, or null. */
function pngText(path: string, keyword: string): string | null {
  const buf = readFileSync(new URL(`../${path}`, import.meta.url));
  for (let off = 8; off < buf.length; off += 12 + buf.readUInt32BE(off)) {
    if (buf.toString("ascii", off + 4, off + 8) !== "tEXt") continue;
    const body = buf.subarray(off + 8, off + 8 + buf.readUInt32BE(off));
    const zero = body.indexOf(0);
    if (body.toString("latin1", 0, zero) === keyword) return body.toString("latin1", zero + 1);
  }
  return null;
}

const imageWidthDp = Number(/imageWidth: (\d+)/.exec(src("app.config.js"))![1]);

test("splash geometry in the generator matches app.config.js", () => {
  assert.equal(Number(/SPLASH_WIDTH_DP = (\d+)/.exec(src("scripts/brand/generate-brand-assets.py"))![1]), imageWidthDp);
});

for (const name of ["splash-icon.png", "splash-icon-dark.png"]) {
  test(`${name}: mark with the current brand name beneath it, inside the Android 12 circle`, () => {
    assert.equal(pngText(`assets/brand/${name}`, "wordmark"), brand.name, "brand renamed: rerun scripts/brand/generate-brand-assets.py");
    const p = readPng(new URL(`../assets/brand/${name}`, import.meta.url));
    const radius = (96 / imageWidthDp) * p.width;
    const rows: boolean[] = [];
    let farthest = 0;
    for (let y = 0; y < p.height; y++) {
      for (let x = 0; x < p.width; x++) {
        if (p.data[(y * p.width + x) * 4 + 3]! < 24) continue;
        rows[y] = true;
        farthest = Math.max(farthest, Math.hypot(x + 0.5 - p.width / 2, y + 0.5 - p.height / 2));
      }
    }
    assert.ok(farthest <= radius, `ink reaches ${farthest.toFixed(0)}px, mask radius is ${radius.toFixed(0)}px`);
    const bands: [number, number][] = [];
    for (let y = 0; y < p.height; y++) {
      if (!rows[y]) continue;
      const last = bands.at(-1);
      // Gaps under 4 dp belong to the same shape group (dot of the "i", spark above the pages).
      if (last && y - last[1] < (4 / imageWidthDp) * p.width) last[1] = y;
      else bands.push([y, y]);
    }
    assert.equal(bands.length, 2, "expected a mark block and a separate name block");
    assert.ok(bands[1]![0] > p.height / 2, "the name sits below the centre, under the mark");
  });
}

test("the crop action override writes Save for every covered locale and Bengali for bn", () => {
  const dir = mkdtempSync(join(tmpdir(), "crop-label-"));
  try {
    cropLabel.writeCropActionStrings(dir);
    cropLabel.writeCropActionStrings(dir); // idempotent across repeated prebuilds
    assert.deepEqual(readdirSync(dir).sort(), Object.keys(cropLabel.LABELS).sort());
    const read = (folder: string) => readFileSync(join(dir, folder, cropLabel.FILE_NAME), "utf8");
    assert.match(read("values"), /<string name="crop_image_menu_crop">Save<\/string>/);
    assert.ok(read("values-bn").includes(`>${translations["common.save"].bn}<`));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the override is wired into the config and still targets the cropper version it was verified against", () => {
  const config = require("../app.config.js") as { plugins: unknown[] };
  assert.ok(config.plugins.includes("./plugins/withCropSaveLabel"));
  const gradle = readFileSync(require.resolve("expo-image-picker/package.json").replace(/package\.json$/, "android/build.gradle"), "utf8");
  assert.match(gradle, /com\.vanniktech:android-image-cropper:4\.7\.0/, `cropper changed: confirm it still uses the ${cropLabel.STRING_NAME} string`);
});

test("photo changes are confirmed only after the durable commit, and never on cancel", () => {
  const hook = src("src/features/profile/useProfilePhoto.ts");
  assert.match(hook, /if \(picked\.status === "cancelled"\) return null;\s+await commitProfilePhoto\([^)]*\);\s+return "saved";/);
  assert.match(hook, /await removeProfilePhoto\([^)]*\);\s+return "removed";/);
  assert.match(hook, /const done = await task\(\);\s+if \(done\) \{[\s\S]*?setNotice\(done\);[\s\S]*?announceForAccessibility/);
  for (const key of ["profile.photo.saved", "profile.photo.removed"] as const) {
    assert.ok(translations[key].en && translations[key].bn, key);
  }
  assert.match(src("app/(tabs)/profile.tsx"), /profile\.photo\.saved/);
});
