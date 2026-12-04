// Regression tests for the 2026-12-04 audit remediation (AUD-04, 07, 08, 10, 13). Pure logic is tested directly; the React Native screens cannot
// be rendered under node, so the screen-level contracts are checked as source assertions. These are NOT device or visual verification.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createTimeoutRetry } from "../src/services/examTimeoutPolicy.ts";
import { tabBarMetrics, TAB_BAR_CONTENT_HEIGHT } from "../src/features/navigation/tabBarMetrics.ts";

const src = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("AUD-08: the deadline finalisation retries a bounded number of times with growing delay, then stops", () => {
  const retry = createTimeoutRetry(3, 1000);
  assert.deepEqual(retry.next(), { delayMs: 0 }, "the first attempt is immediate");
  assert.deepEqual(retry.next(), { delayMs: 1000 });
  assert.deepEqual(retry.next(), { delayMs: 2000 });
  assert.equal(retry.next(), null, "no unbounded retry loop on a persistent failure");
  assert.equal(retry.attempts, 3);
});

test("AUD-08: the exam screen no longer latches the timeout flag permanently", () => {
  const screen = src("app/exam/[id].tsx");
  assert.equal(/timeoutTriggered/.test(screen), false);
  assert.match(screen, /createTimeoutRetry/);
});

test("AUD-07: the tab bar adds the system inset below its content band instead of overriding it", () => {
  assert.deepEqual(tabBarMetrics(0), { height: 64, paddingTop: 6, paddingBottom: 7 }, "no inset keeps the previous 64-point bar");
  const gesture = tabBarMetrics(24);
  assert.equal(gesture.paddingBottom, 24);
  assert.equal(gesture.height, TAB_BAR_CONTENT_HEIGHT + 24);
  assert.equal(tabBarMetrics(Number.NaN).height, 64);
  assert.equal(tabBarMetrics(-5).height, 64);
  const layout = src("app/(tabs)/_layout.tsx");
  assert.match(layout, /useSafeAreaInsets/);
  assert.equal(/height: 64/.test(layout), false);
});

test("AUD-04: the exam screen does not own the per-tick state; the clock and warning components do", () => {
  const screen = src("app/exam/[id].tsx");
  assert.equal(/useNow/.test(screen), false, "no timer state in the screen that owns the question list");
  assert.match(screen, /<ExamClock /);
  assert.match(screen, /<ExamTimeWarning /);
  const clock = src("src/components/common/ExamClock.tsx");
  assert.match(clock, /useNow\(active, 500\)/);
  assert.match(clock, /deadline - now/, "the countdown is still derived from the absolute deadline");
});

test("AUD-13: per-question Flag and Clear are compact buttons with an explicit gap", () => {
  const screen = src("app/exam/[id].tsx");
  const row = screen.slice(screen.indexOf('className="mt-2 flex-row flex-wrap'));
  assert.match(row.split("</View>")[0]!, /gap-2/);
  const buttons = row.split("</View>")[0]!.match(/<Button [^>]*>/g) ?? [];
  assert.equal(buttons.length, 2);
  for (const b of buttons) assert.match(b, /fullWidth=\{false\}/);
});

test("AUD-10: a failed Reader bookmark write is surfaced and not toggled optimistically", () => {
  const reader = src("app/library/read/[id].tsx");
  assert.equal(/catch \{ \/\* keep visual state/.test(reader), false);
  assert.match(reader, /setSaveFailed\(true\)/);
  assert.match(reader, /saveFailed \? <Card/);
});
