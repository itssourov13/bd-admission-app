import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  forgetLoadedLogo, initialLogoPhase, nextLogoPhase, rememberLogoLoaded, resetLoadedLogos, showsArtwork, showsFallback, type LogoPhase
} from "../src/features/branding/logoPhase.ts";

const A = "a".repeat(64);
const B = "b".repeat(64);
beforeEach(() => resetLoadedLogos());

test("a loading logo shows only the monogram; a loaded one shows only the artwork (never both)", () => {
  for (const phase of ["loading", "ready", "failed"] as LogoPhase[]) {
    assert.notEqual(showsFallback(phase), showsArtwork(phase), `${phase}: exactly one layer`);
  }
  assert.equal(showsFallback("loading"), true);
  assert.equal(showsArtwork("loading"), false);
  assert.equal(showsFallback("ready"), false, "the monogram is removed once the artwork is visible, so transparent pixels cannot reveal it");
  assert.equal(showsArtwork("ready"), true);
  assert.equal(showsFallback("failed"), true);
  assert.equal(showsArtwork("failed"), false);
});

test("phase transitions: loading -> ready | failed", () => {
  assert.equal(nextLogoPhase("loading", "loaded"), "ready");
  assert.equal(nextLogoPhase("loading", "failed"), "failed");
  assert.equal(nextLogoPhase("ready", "failed"), "failed", "a file that breaks after loading falls back to the monogram");
  assert.equal(nextLogoPhase("ready", "loaded"), "ready", "a repeated load event is idempotent");
});

test("failed is terminal: a late loaded event cannot resurrect a broken logo", () => {
  assert.equal(nextLogoPhase("failed", "loaded"), "failed");
  assert.equal(nextLogoPhase("failed", "failed"), "failed");
});

test("a hash that loaded once starts ready; unknown, forgotten and reset hashes start loading", () => {
  assert.equal(initialLogoPhase(A), "loading");
  rememberLogoLoaded(A);
  assert.equal(initialLogoPhase(A), "ready");
  assert.equal(initialLogoPhase(B), "loading", "memory is per content hash");
  forgetLoadedLogo(A);
  assert.equal(initialLogoPhase(A), "loading", "a logo that later fails is not trusted again");
  rememberLogoLoaded(A);
  rememberLogoLoaded(B);
  resetLoadedLogos();
  assert.equal(initialLogoPhase(A), "loading");
  assert.equal(initialLogoPhase(B), "loading");
});

test("forgetting an unknown hash is harmless", () => {
  assert.doesNotThrow(() => forgetLoadedLogo(B));
  assert.equal(initialLogoPhase(B), "loading");
});
