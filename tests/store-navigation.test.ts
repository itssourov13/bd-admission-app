import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { translations } from "../src/i18n/translations.ts";

const root = new URL("..", import.meta.url).pathname;
const read = (p: string) => readFileSync(root + p, "utf8");
const table = translations as Record<string, unknown>;

test("bottom navigation is Home, Library, Store, Profile; Varsity and Medical are hidden but still routable", () => {
  const layout = read("app/(tabs)/_layout.tsx");
  const order = [...layout.matchAll(/<Tabs\.Screen name="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, ["index", "library", "store", "varsity", "medical", "profile"]);
  assert.match(layout, /name="varsity" options=\{\{[^}]*href: null/);
  assert.match(layout, /name="medical" options=\{\{[^}]*href: null/);
  assert.doesNotMatch(layout, /name="(store|index|profile)"[^/]*href: null/);
  for (const f of ["index", "library", "store", "varsity", "medical", "profile"]) assert.ok(existsSync(`${root}app/(tabs)/${f}.tsx`), `${f} route file`);
  assert.ok(existsSync(`${root}app/store/[offerId].tsx`));
});

test("Home and Library link to the Store, and Home keeps its Varsity, Medical and Library shortcuts", () => {
  const home = read("app/(tabs)/index.tsx");
  for (const to of ["/(tabs)/store", "/(tabs)/varsity", "/(tabs)/medical", "/library"]) assert.ok(home.includes(`"${to}"`), `Home links to ${to}`);
  assert.match(read("app/(tabs)/library.tsx"), /href\("\/\(tabs\)\/store"\)/);
  assert.match(read("app/(tabs)/library.tsx"), /href\("\/library\/packages"\)/, "existing package management entry is kept");
});

test("Store screens only use translation keys that exist, and tab/home/library entry keys are present", () => {
  const files = ["app/(tabs)/store.tsx", "app/store/[offerId].tsx", "app/(tabs)/index.tsx", "app/(tabs)/library.tsx", "src/components/store/StorageCard.tsx", "src/components/store/OfferCard.tsx"];
  for (const f of files) for (const m of read(f).matchAll(/\bt\("([\w.]+)"/g)) assert.ok(m[1]! in table, `${f}: missing key ${m[1]}`);
  for (const k of ["tab.store", "tab.library", "store.home.title", "store.home.subtitle", "store.home.emptyTitle", "store.home.emptyBody", "store.home.openStore"]) assert.ok(k in table, k);
});

test("Store open targets are tab routes that exist, and screens never cancel jobs on unmount", () => {
  assert.match(read("src/features/store/offerModel.ts"), /"\/\(tabs\)\/medical" : "\/\(tabs\)\/varsity"/);
  for (const f of ["app/(tabs)/store.tsx", "app/store/[offerId].tsx", "src/hooks/useStoreJobs.ts", "src/hooks/useStoreOffers.ts"]) {
    assert.doesNotMatch(read(f), /return \(\) => [^;]*(cancel|storeJobs)/, `${f}: no cleanup that stops a job`);
  }
  // Opening the Store refreshes through the tested policy, never through app startup.
  assert.match(read("app/(tabs)/store.tsx"), /useFocusEffect[\s\S]*autoRefreshDecision/);
});

test("StorageCard re-measures on focus and on every finished install/remove without a lint-unsafe hook dependency", () => {
  const card = read("src/components/store/StorageCard.tsx");
  assert.match(card, /useFocusEffect\(load\)/);
  assert.match(card, /useEffect\(\(\) => \{ load\(\); \}, \[load, revision\]\)/);
});
