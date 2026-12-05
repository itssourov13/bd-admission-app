import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { contentData, HAS_CONTENT_ROOT } from "./contentRoot.ts";

const root = new URL("../", import.meta.url);

test("university and publisher logos are not bundled in the app", () => {
  for (const path of [
    "assets/universities/du.svg", "assets/universities/ru.svg", "assets/universities/ju.svg",
    "assets/universities/hstu.png", "assets/universities/cu.png", "assets/publishers/aspect.png",
    "src/features/branding/bundledLogos.ts"
  ]) assert.equal(existsSync(new URL(path, root)), false, `${path} must remain outside the app bundle`);
  // App identity artwork is separate and must remain intact.
  for (const path of ["assets/brand/app-icon.png", "assets/brand/adaptive-icon.png", "assets/brand/splash-icon.png"]) {
    assert.ok(existsSync(new URL(path, root)), `${path} is the app's own branding, not a university/publisher logo`);
  }
});

test("the content registry retains source, licence, permission and real logo files", { skip: !HAS_CONTENT_ROOT }, () => {
  const doc = JSON.parse(readFileSync(contentData("branding", "registry.json"), "utf8"));
  assert.equal(doc.registryVersion, 1);
  assert.ok(doc.logos.length >= 1);
  for (const logo of doc.logos) {
    for (const field of ["source", "licence", "permission"]) assert.ok(typeof logo[field] === "string" && logo[field].trim().length > 0, `${logo.key}.${field} must be retained`);
    assert.ok(existsSync(contentData("branding", logo.file)), `missing content logo ${logo.file}`);
  }
});
