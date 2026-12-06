import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { contrast, hexLuminance, luminance, readPng, type Png } from "./pngDecode.ts";

const asset = (name: string) => new URL(`../assets/brand/${name}`, import.meta.url);
const read = (name: string): Png => readPng(asset(name));
const alphaAt = (p: Png, x: number, y: number) => (p.channels === 4 ? p.data[(y * p.width + x) * 4 + 3]! : 255);

/** Bounding box of pixels with alpha above a threshold, in 0..1 of the canvas. */
function inkBounds(p: Png, minAlpha = 24): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = p.width, y0 = p.height, x1 = -1, y1 = -1;
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) if (alphaAt(p, x, y) >= minAlpha) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0: x0 / p.width, y0: y0 / p.height, x1: (x1 + 1) / p.width, y1: (y1 + 1) / p.height };
}

/** Share of (alpha-weighted) ink whose contrast against `surface` reaches `min`. */
function inkShareWithContrast(p: Png, surface: string, min: number): number {
  const ls = hexLuminance(surface);
  let good = 0, total = 0;
  for (let i = 0; i < p.width * p.height; i++) {
    const a = alphaAt(p, i % p.width, Math.floor(i / p.width)) / 255;
    if (a < 0.5) continue;
    const o = i * p.channels;
    const c = contrast(luminance(p.data[o]!, p.data[o + 1]!, p.data[o + 2]!), ls);
    total += 1; if (c >= min) good += 1;
  }
  return total === 0 ? 0 : good / total;
}

test("every identity asset exists with the exact size and alpha channel its surface needs", () => {
  const spec: [string, number, 3 | 4][] = [
    ["app-icon.png", 1024, 3], ["adaptive-icon.png", 1024, 4], ["adaptive-monochrome.png", 1024, 4],
    ["splash-icon.png", 1024, 4], ["splash-icon-dark.png", 1024, 4], ["logo-mark.png", 512, 4], ["logo-mark-dark.png", 512, 4]
  ];
  for (const [name, size, channels] of spec) {
    const p = read(name);
    assert.equal(p.width, size, `${name} width`); assert.equal(p.height, size, `${name} height`);
    assert.equal(p.channels, channels, `${name}: ${channels === 4 ? "must be transparent" : "launcher icon must be opaque (the store rejects alpha)"}`);
  }
  for (const svg of ["brand-mark.svg", "brand-mark-dark.svg"]) assert.match(readFileSync(asset(svg), "utf8"), /<svg[^>]+viewBox=/);
});

test("the launcher icon is white-led, not a dark or green tile", () => {
  const p = read("app-icon.png");
  let light = 0, n = 0;
  for (let y = 0; y < p.height; y += 8) for (let x = 0; x < p.width; x += 8) { const o = (y * p.width + x) * 3; light += luminance(p.data[o]!, p.data[o + 1]!, p.data[o + 2]!) > 0.8 ? 1 : 0; n++; }
  assert.ok(light / n > 0.7, `only ${(100 * light / n).toFixed(0)}% of the icon is light; the plate must dominate`);
});

test("Android adaptive foreground and monochrome layers keep all ink inside the 66dp safe zone of the 108dp canvas", () => {
  const lo = (1 - 66 / 108) / 2, hi = 1 - lo; // 0.194 .. 0.806
  for (const name of ["adaptive-icon.png", "adaptive-monochrome.png"]) {
    const b = inkBounds(read(name));
    for (const v of [b.x0, b.y0]) assert.ok(v >= lo - 0.005, `${name}: ink starts at ${v.toFixed(3)} < ${lo.toFixed(3)}`);
    for (const v of [b.x1, b.y1]) assert.ok(v <= hi + 0.005, `${name}: ink ends at ${v.toFixed(3)} > ${hi.toFixed(3)}`);
    assert.ok(b.x1 - b.x0 >= 0.4, `${name}: mark is too small to read as a launcher icon`);
  }
});

test("the monochrome layer is a single flat colour so the system can tint it", () => {
  const p = read("adaptive-monochrome.png");
  for (let i = 0; i < p.width * p.height; i += 97) {
    if (p.data[i * 4 + 3]! < 200) continue;
    assert.deepEqual([p.data[i * 4]!, p.data[i * 4 + 1]!, p.data[i * 4 + 2]!], [0, 0, 0]);
  }
});

test("transparent assets have transparent corners (no baked-in plate)", () => {
  for (const name of ["adaptive-icon.png", "adaptive-monochrome.png", "splash-icon.png", "splash-icon-dark.png", "logo-mark.png", "logo-mark-dark.png"]) {
    const p = read(name);
    for (const [x, y] of [[0, 0], [p.width - 1, 0], [0, p.height - 1], [p.width - 1, p.height - 1]] as const) assert.equal(alphaAt(p, x, y), 0, `${name} corner ${x},${y}`);
  }
});

test("the in-app mark has real contrast on its own theme (the old single mark vanished on white)", () => {
  // Gold is a deliberate accent on light surfaces (~2:1), so require the page shapes (the bulk of the ink) to clear 3:1.
  for (const surface of ["#FFFFFF", "#F5F7FA"]) assert.ok(inkShareWithContrast(read("logo-mark.png"), surface, 3) >= 0.8, `light mark on ${surface}`);
  for (const surface of ["#0E1722", "#162131"]) assert.ok(inkShareWithContrast(read("logo-mark-dark.png"), surface, 4.5) >= 0.99, `dark mark on ${surface}`);
  // The dark-theme mark must NOT be used on a light surface and vice versa: each fails the other's surface, which is why two assets exist.
  assert.ok(inkShareWithContrast(read("logo-mark-dark.png"), "#FFFFFF", 3) < 0.5);
  assert.ok(inkShareWithContrast(read("logo-mark.png"), "#0E1722", 3) < 0.9);
});

test("splash images are wired per theme and the launcher/adaptive/monochrome layers come from app.config.js", () => {
  const cfg = readFileSync(new URL("../app.config.js", import.meta.url), "utf8");
  assert.match(cfg, /image: "\.\/assets\/brand\/splash-icon\.png"/);
  assert.match(cfg, /dark: \{ image: "\.\/assets\/brand\/splash-icon-dark\.png"/);
  assert.match(cfg, /monochromeImage: "\.\/assets\/brand\/adaptive-monochrome\.png"/);
  assert.match(cfg, /backgroundColor: brand\.colors\.iconPlate/);
  assert.doesNotMatch(cfg, /backgroundColor: brand\.colors\.navy900/, "the adaptive icon must no longer sit on a dark navy tile");
  for (const f of ["splash-icon.png", "splash-icon-dark.png", "adaptive-monochrome.png", "adaptive-icon.png", "app-icon.png"]) assert.ok(existsSync(asset(f)), f);
  const brand = JSON.parse(readFileSync(new URL("../brand.config.json", import.meta.url), "utf8"));
  assert.match(brand.colors.iconPlate, /^#[0-9A-F]{6}$/i);
});

test("Logo picks the dark or light mark from the active theme", () => {
  const src = readFileSync(new URL("../src/components/ui/Logo.tsx", import.meta.url), "utf8");
  assert.match(src, /logo-mark\.png/); assert.match(src, /logo-mark-dark\.png/);
  assert.match(src, /isDark \? MARK_DARK : MARK_LIGHT/);
});
