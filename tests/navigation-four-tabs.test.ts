import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname;
const read = (p: string) => readFileSync(root + p, "utf8");

test("the custom tab bar renders exactly Home, Library, Store, Profile, in that order", () => {
  const bar = read("src/components/navigation/AppTabBar.tsx");
  assert.match(bar, /ROOT_TABS = \["index", "library", "store", "profile"\] as const/);
  const layout = read("app/(tabs)/_layout.tsx");
  assert.match(layout, /tabBar=\{\(props\) => <AppTabBar/);
  for (const key of ["tab.home", "tab.library", "tab.store", "tab.profile"]) assert.ok(layout.includes(`t("${key}")`), key);
});

test("the tab bar is accessible, haptic and reduced-motion aware, and keeps the safe-area metrics", () => {
  const bar = read("src/components/navigation/AppTabBar.tsx");
  assert.match(bar, /accessibilityRole="tab"/);
  assert.match(bar, /accessibilityState=\{\{ selected: focused \}\}/);
  assert.match(bar, /useReducedMotion/);
  assert.match(bar, /haptics\.select\(\)/);
  assert.match(bar, /metrics\.paddingBottom/);
  assert.match(read("app/(tabs)/_layout.tsx"), /tabBarMetrics\(insets\.bottom\)/);
});

test("Library is a real tab screen and the old stack index route is gone (no duplicate /library route)", () => {
  assert.ok(readFileSync(root + "app/(tabs)/library.tsx", "utf8").includes("export default function LibraryScreen"));
  assert.throws(() => readFileSync(root + "app/library/index.tsx"));
});
