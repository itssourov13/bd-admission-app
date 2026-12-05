import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { translations } from "../src/i18n/translations.ts";
import { ACTION_LABEL, CATEGORY_LABEL, ERROR_CODES, errorLabel, KIND_LABEL, NOTE_LABEL, PHASE_LABEL, SECTION_LABEL, STATE_LABEL } from "../src/features/store/labels.ts";

const root = new URL("..", import.meta.url).pathname;
const table = translations as Record<string, { bn: string; en: string }>;
const storeKeys = Object.keys(table).filter((k) => k.startsWith("store.") || k === "tab.store");
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
const BENGALI = /[\u0980-\u09FF]/;

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) sources(p, out); else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

test("every Store string exists in Bengali and English with identical placeholders", () => {
  assert.ok(storeKeys.length >= 100, `expected the full store.* set, found ${storeKeys.length}`);
  for (const key of storeKeys) {
    const { bn, en } = table[key]!;
    assert.ok(bn.trim() && en.trim(), `${key}: empty text`);
    assert.deepEqual(placeholders(bn), placeholders(en), `${key}: placeholders differ between bn and en`);
    const words = en.replace(/\{\w+\}/g, "").trim();
    if (words) {
      assert.ok(BENGALI.test(bn), `${key}: Bengali text has no Bengali script`);
      assert.notEqual(bn, en, `${key}: Bengali is identical to English`);
    }
  }
});

test("the whole translation table stays in parity (no key is missing a language)", () => {
  for (const [key, v] of Object.entries(table)) {
    assert.equal(typeof v.bn, "string", `${key}: bn`); assert.equal(typeof v.en, "string", `${key}: en`);
    assert.deepEqual(placeholders(v.bn), placeholders(v.en), `${key}: placeholders`);
  }
});

test("every translation key the Store UI references exists", () => {
  const found = new Set<string>();
  for (const file of [...sources(join(root, "app")), ...sources(join(root, "src"))]) {
    if (file.endsWith("translations.ts")) continue;
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/\bt\(\s*["'`]((?:store\.[A-Za-z0-9_.]+)|tab\.store)["'`]/g)) found.add(m[1]!);
  }
  assert.ok(found.size > 20, `only ${found.size} store keys referenced in source`);
  for (const key of found) assert.ok(key in table, `source references missing translation key "${key}"`);
});

test("label maps cover every state, action, section, category, kind, phase and note, and point at real keys", () => {
  const maps: Record<string, Record<string, string>> = { STATE_LABEL, ACTION_LABEL, SECTION_LABEL, CATEGORY_LABEL, KIND_LABEL, PHASE_LABEL, NOTE_LABEL };
  const expected: Record<string, string[]> = {
    STATE_LABEL: ["available", "installed", "update_available", "queued", "working", "paused", "failed", "assets_incomplete", "removed", "unavailable", "coming_soon"],
    ACTION_LABEL: ["install", "update", "resume", "retry", "remove", "cancel", "reinstall", "download_figures", "open"],
    SECTION_LABEL: ["updates", "installed", "available", "later"],
    CATEGORY_LABEL: ["varsity", "medical", "engineering", "books"],
    KIND_LABEL: ["university_collection", "publisher_book"],
    PHASE_LABEL: ["waiting", "manifest", "downloading", "verifying", "importing", "finishing", "removing"],
    NOTE_LABEL: ["update_paused", "update_failed"]
  };
  for (const [name, map] of Object.entries(maps)) {
    assert.deepEqual(Object.keys(map).sort(), [...expected[name]!].sort(), `${name} keys`);
    for (const [k, key] of Object.entries(map)) assert.ok(key in table, `${name}.${k} -> missing "${key}"`);
  }
});

test("every installer error code has a message, and unknown codes fall back to the generic one", () => {
  const installer = readFileSync(join(root, "src/services/store/installer.ts"), "utf8");
  const union = /export type StoreErrorCode =([^;]+);/.exec(installer)?.[1] ?? "";
  const codes = [...union.matchAll(/"(\w+)"/g)].map((m) => m[1]!);
  assert.ok(codes.length >= 15);
  for (const code of [...codes, "not_ready", "interrupted"]) {
    assert.ok((ERROR_CODES as readonly string[]).includes(code), `error code "${code}" has no Store message`);
    assert.notEqual(errorLabel(code), "store.error.generic", code);
    assert.ok(errorLabel(code) in table, code);
  }
  assert.equal(errorLabel("something_new"), "store.error.generic");
});
