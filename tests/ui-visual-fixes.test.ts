import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { translations } from "../src/i18n/translations.ts";

// Source-level wiring checks for the 2026-12-06 UI/UX fixes (the app has no component renderer in the node test runner).
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("Home: both card pairs let the Card fill the equal-height row (fill + flex-1) and grow with their text", () => {
  const home = src("app/(tabs)/index.tsx");
  assert.equal((home.match(/\bfill>/g) ?? []).length, 3, "category card + Quick Practice pair use Tappable fill");
  assert.ok(!/<Card className="p-4 gap-3 min-h-\[150px\]">/.test(home), "no fixed-height-only category card");
  assert.match(home, /flexGrow: 1/);
  const tappable = src("src/components/ui/Tappable.tsx");
  assert.match(tappable, /fill \? \[FILL, animated\] : animated/);
});

test("Store: refresh is a visible-label action with a busy state, a haptic and a stable minimum width", () => {
  const store = src("app/(tabs)/store.tsx");
  assert.match(store, /<HeaderTextAction[^>]*busy=\{syncing\}/);
  assert.match(store, /haptics\.select\(\)/);
  const header = src("src/components/common/TabHeader.tsx");
  assert.match(header, /accessibilityLabel=\{text\}/, "visible text is the accessible name");
  assert.match(header, /accessibilityState=\{\{ disabled: busy, busy \}\}/);
  assert.match(header, /minWidth = 132/);
  assert.match(header, /shrink-0/, "the action is never squeezed by a long title at large font scale");
});

test("Profile order: Question feedback, then Tools & preferences, then Settings in its own last group", () => {
  const profile = src("app/(tabs)/profile.tsx");
  const feedback = profile.indexOf('t("profile.reportsSection")');
  const tools = profile.indexOf('t("profile.group.tools")');
  const settings = profile.indexOf('t("profile.group.settings")');
  assert.ok(feedback > 0 && tools > feedback && settings > tools);
  assert.equal(profile.indexOf('t("settings.open")') > settings, true, "the Settings row sits under its own header");
  for (const route of ["/reports", "/marking-profiles", "/settings"]) assert.ok(profile.includes(`href("${route}")`), `${route} navigation kept`);
});

test("BrandLogo renders one layer at a time through logoPhase and reports SVG readiness", () => {
  const logo = src("src/components/ui/BrandLogo.tsx");
  assert.match(logo, /showsFallback\(phase\) \?/);
  assert.match(logo, /artworkVisible \?/);
  assert.match(logo, /key=\{asset\.sha256\}/);
  assert.match(logo, /onReady=\{onLoaded\}/);
  assert.match(logo, /onError=\{onFailed\}/);
  assert.match(src("src/components/ui/StoredSvg.tsx"), /onReady\?\.\(\)/);
});

test("Store progress copy exists in Bangla and English and keeps overall and download-only wording apart", () => {
  for (const key of ["store.refreshShort", "store.refreshing", "store.progress.overall", "store.progress.step", "store.progress.downloadActive",
    "store.progress.downloadDone", "store.progress.downloadFiles", "store.progress.stepPercent", "profile.group.settings"] as const) {
    const entry = translations[key];
    assert.ok(entry.bn.length > 0 && entry.en.length > 0, key);
  }
  assert.match(translations["store.progress.downloadActive"].en, /Download only/);
  assert.match(translations["store.progress.overall"].en, /overall/);
  for (const key of ["store.progress.downloadActive", "store.progress.overall", "store.progress.step", "store.progress.stepPercent"] as const) {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    assert.equal(ph(translations[key].bn), ph(translations[key].en), `${key}: same placeholders in both languages`);
  }
});

test("Expo config wires every brand asset and each file exists", () => {
  const config = src("app.config.js");
  for (const f of ["adaptive-icon.png", "adaptive-monochrome.png", "splash-icon.png", "splash-icon-dark.png"]) {
    assert.ok(config.includes(`./assets/brand/${f}`), `${f} referenced`);
  }
  for (const f of ["app-icon.png", "adaptive-icon.png", "adaptive-monochrome.png", "splash-icon.png", "splash-icon-dark.png", "logo-mark.png",
    "logo-mark-dark.png", "brand-mark.svg", "brand-mark-dark.svg"]) {
    assert.ok(existsSync(new URL(`../assets/brand/${f}`, import.meta.url)), `${f} exists`);
  }
  assert.ok(existsSync(new URL("../scripts/brand/generate-brand-assets.py", import.meta.url)), "asset generator kept");
});
