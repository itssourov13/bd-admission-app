import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isFilterChange } from "../src/services/filterSelection.ts";
import { createRequestGate } from "../src/services/requestGate.ts";

const browseSource = readFileSync(new URL("../app/browse.tsx", import.meta.url), "utf8");

test("browse filter: re-selecting the active subject or All is not a change", () => {
  assert.equal(isFilterChange("physics", "physics"), false, "same subject chip");
  assert.equal(isFilterChange(undefined, undefined), false, "All pressed while All is active");
  assert.equal(isFilterChange("physics", "chemistry"), true);
  assert.equal(isFilterChange("physics", undefined), true, "subject -> All");
  assert.equal(isFilterChange(undefined, "physics"), true, "All -> subject");
});

test("browse filter: a sequence of presses only reloads on real changes (BRW-01 model)", () => {
  // Models the screen: loading is entered only for a real change, and every real change re-runs the loader.
  let subject: string | undefined;
  let state: "loading" | "ready" = "ready";
  let loads = 0;
  const gate = createRequestGate();
  const settle = () => { const id = gate.begin(); loads += 1; if (gate.isCurrent(id)) state = "ready"; };
  const press = (value: string | undefined) => {
    if (!isFilterChange(subject, value)) return;
    state = "loading";
    subject = value;
    settle();
  };
  for (const v of [undefined, "a", "a", "a", undefined, undefined, "b", "a"]) {
    press(v);
    assert.equal(state, "ready", `stuck loading after pressing ${String(v)}`);
  }
  assert.equal(loads, 4, "a -> All -> b -> a are the only real changes");
});

test("browse screen: changeSubject guards before entering the loading state", () => {
  const start = browseSource.indexOf("const changeSubject");
  assert.ok(start > 0, "changeSubject must exist");
  const body = browseSource.slice(start, browseSource.indexOf("};", start));
  const guard = body.indexOf("isFilterChange(subject, value)");
  const loading = body.indexOf('setState("loading")');
  assert.ok(guard >= 0 && loading >= 0 && guard < loading, "same-value presses must return before setState('loading')");
});

test("browse screen: request-gate, pagination and search protection are still wired", () => {
  assert.match(browseSource, /gate\.begin\(\)/);
  assert.match(browseSource, /gate\.isCurrent\(id\)/);
  assert.match(browseSource, /onEndReached=/);
  assert.match(browseSource, /SEARCH_DEBOUNCE_MS/);
  assert.match(browseSource, /toggleBookmark\(db, id\)/);
});
