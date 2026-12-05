// AUD-01 regression: CI must provision the external content repository at a pinned revision and fail fast without it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const ci = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");

test("CI checks out the content repository at a pinned 40-character commit", () => {
  assert.match(ci, /CONTENT_REF: [0-9a-f]{40}\b/);
  assert.match(ci, /repository: \$\{\{ env\.CONTENT_REPO \}\}/);
  assert.match(ci, /ref: \$\{\{ env\.CONTENT_REF \}\}/);
  assert.equal(/CONTENT_REF: (main|master|HEAD)/.test(ci), false, "never a moving branch");
});

test("CI exposes CONTENT_ROOT, authenticates with a secret and fails fast when either is missing", () => {
  assert.match(ci, /CONTENT_ROOT: \$\{\{ github\.workspace \}\}\/bd-admission-content/);
  assert.match(ci, /secrets\.CONTENT_REPO_TOKEN/);
  assert.match(ci, /-z "\$CONTENT_REPO_TOKEN"/);
  assert.match(ci, /exit 1/);
  assert.match(ci, /rev-parse HEAD/, "the checked-out revision is compared with the pin");
});

test("the content checkout happens before any content-dependent step and no token is hard-coded", () => {
  const order = ["Checkout pinned content repository", "Build and integrity-check bundled content", "Run automated tests"].map((n) => ci.indexOf(n));
  assert.ok(order.every((i) => i > 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.equal(/ghp_|github_pat_/.test(ci), false);
});

test("AUD-02: the preview build profile names its EAS environment explicitly and carries no secrets", () => {
  const eas = JSON.parse(readFileSync(new URL("../eas.json", import.meta.url), "utf8"));
  assert.equal(eas.build.preview.environment, "preview");
  assert.equal(JSON.stringify(eas).includes("DATABASE_URL"), false);
  assert.equal(eas.build.preview.env, undefined, "public Store values live in the EAS environment, not in the repository");
});
