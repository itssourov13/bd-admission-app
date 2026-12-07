import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { translations } from "../src/i18n/translations.ts";
import { containsBengali, prefersBengaliFamily } from "../src/features/profile/nameScript.ts";

const root = new URL("..", import.meta.url).pathname;
const read = (p: string) => readFileSync(root + p, "utf8");
const table = translations as Record<string, { bn: string; en: string }>;

test("name script: Bengali characters select the Bengali family regardless of the app language", () => {
  assert.equal(containsBengali("সৌরভ"), true);
  assert.equal(containsBengali("Sourov সৌরভ"), true);
  assert.equal(containsBengali("Sourov Mondol"), false);
  assert.equal(containsBengali(""), false);
  assert.equal(prefersBengaliFamily("en", "সৌরভ"), true);
  assert.equal(prefersBengaliFamily("en", "Sourov"), false);
  assert.equal(prefersBengaliFamily("bn", "Sourov"), true);
});

test("name editor: Cancel, Back and leaving the screen discard the draft; nothing is saved behind the person's back", () => {
  const hook = read("src/features/profile/useProfileName.ts");
  assert.equal(/pending/.test(hook), false, "the save-on-leave pending draft is gone");
  assert.equal((hook.match(/saveDisplayName\(/g) ?? []).length, 1, "the only write is the explicit save()");
  assert.match(hook, /BackHandler\.addEventListener\("hardwareBackPress"/);
  assert.match(hook, /cancel\(\); return true;/);
});

test("persistence failures on the Profile screen are surfaced, never swallowed", () => {
  const screen = read("app/(tabs)/profile.tsx");
  assert.equal(/\(\) => undefined\)/.test(screen), false, "no empty rejection handler on profile saves");
  assert.match(screen, /updateProfile\(db, patch\)\.then\(reload, \(\) => Alert\.alert\(t\("error\.title"\), t\("error\.saveFailed"\)\)\)/);
});

test("removing the photo asks first and the confirmation strings exist in both languages", () => {
  const screen = read("app/(tabs)/profile.tsx");
  assert.match(screen, /onRemove=\{\(\) => \{ closeSheet\(\); confirmRemovePhoto\(\); \}\}/);
  assert.match(screen, /style: "destructive", onPress: \(\) => void photo\.remove\(\)/);
  for (const key of ["profile.photo.removeTitle", "profile.photo.removeBody"]) {
    assert.ok(table[key]?.en && table[key]?.bn, key);
    assert.ok(containsBengali(table[key]!.bn), `${key} has real Bengali text`);
  }
});

test("the photo sheet slides like the report sheet, and the tab bar yields to the keyboard", () => {
  assert.match(read("src/features/profile/ProfilePhotoSheet.tsx"), /animationType="slide"/);
  const bar = read("src/components/navigation/AppTabBar.tsx");
  assert.match(bar, /keyboardDidShow/);
  assert.match(bar, /if \(keyboardVisible\) return null;/);
});

test("release metadata is consistent and moved past the already-built 0.2.2 / 22", () => {
  const require = createRequire(import.meta.url);
  const brand = JSON.parse(read("brand.config.json")) as { version: string };
  const pkg = JSON.parse(read("package.json")) as { version: string };
  const config = require("../app.config.js") as { version: string; android: { versionCode: number } };
  assert.equal(brand.version, "0.2.3");
  assert.equal(pkg.version, brand.version);
  assert.equal(config.version, brand.version);
  assert.equal(config.android.versionCode, 23);
});

test("EAS: no autoIncrement on a profile while versionCode lives in the dynamic app.config.js", () => {
  const eas = JSON.parse(read("eas.json")) as { cli: { appVersionSource: string }; build: Record<string, { autoIncrement?: unknown }> };
  assert.equal(eas.cli.appVersionSource, "local");
  for (const [name, profile] of Object.entries(eas.build)) assert.equal(profile.autoIncrement, undefined, `${name} must not auto-increment a dynamic config`);
});
