import assert from "node:assert/strict";
import { test } from "node:test";
import { overallFraction } from "../src/features/store/offerModel.ts";
import { PROGRESS_STEPS, presentProgress } from "../src/features/store/progressView.ts";

type P = Parameters<typeof presentProgress>[0];
const snap = (o: Partial<P>): P => ({ op: "install", phase: "downloading", fraction: 0, done: 0, total: 0, bytesDone: 0, bytesTotal: 0, ...o });

test("download-only percent is independent of the overall percent", () => {
  const job = { op: "install" as const, phase: "downloading" as const, done: 0, total: 1, bytesDone: 50, bytesTotal: 100 };
  const fraction = overallFraction(job);
  const v = presentProgress(snap({ ...job, fraction }));
  assert.equal(v.download?.kind, "active");
  assert.equal(v.download?.kind === "active" ? v.download.percent : -1, 50, "half of the bytes");
  assert.equal(v.overallPercent, Math.round((0.03 + 0.67 * 0.5) * 100), "overall is weighted across all stages");
  assert.notEqual(v.overallPercent, 50);
  assert.deepEqual(v.step, { index: 2, total: PROGRESS_STEPS.length });
  assert.equal(v.stepPercent, null);
});

test("stage numbers follow the install order", () => {
  PROGRESS_STEPS.forEach((phase, i) => {
    const v = presentProgress(snap({ phase, fraction: 0.5 }));
    assert.deepEqual(v.step, { index: i + 1, total: 5 }, phase);
  });
});

test("after the download the byte total stays visible and the current step reports its own percent", () => {
  for (const phase of ["verifying", "importing"] as const) {
    const v = presentProgress(snap({ phase, fraction: 0.75, done: 1, total: 4, bytesDone: 10, bytesTotal: 10 }));
    assert.deepEqual(v.download, { kind: "done", bytesTotal: 10 }, phase);
    assert.equal(v.stepPercent, 25, phase);
  }
  const fin = presentProgress(snap({ phase: "finishing", fraction: 0.99, done: 3, total: 3, bytesDone: 10, bytesTotal: 10 }));
  assert.deepEqual(fin.download, { kind: "done", bytesTotal: 10 });
  assert.equal(fin.stepPercent, null, "finishing has no sub-progress");
});

test("no byte total: the download falls back to a file counter, and to nothing when nothing is known", () => {
  assert.deepEqual(presentProgress(snap({ phase: "downloading", done: 2, total: 5 })).download, { kind: "files", done: 2, total: 5 });
  assert.equal(presentProgress(snap({ phase: "downloading" })).download, null);
  assert.equal(presentProgress(snap({ phase: "manifest" })).download, null);
  assert.equal(presentProgress(snap({ phase: "verifying", total: 0 })).stepPercent, null);
});

test("removal and waiting have no stages; unknown work has no overall percent", () => {
  const rm = presentProgress(snap({ op: "remove", phase: "removing", fraction: null }));
  assert.deepEqual({ ...rm }, { overallPercent: null, step: null, download: null, stepPercent: null });
  const wait = presentProgress(snap({ phase: "waiting", fraction: null }));
  assert.equal(wait.overallPercent, null);
  assert.equal(wait.step, null);
  assert.equal(wait.download, null);
});

test("values are clamped and never exceed their range", () => {
  const over = presentProgress(snap({ phase: "downloading", fraction: 1.7, bytesDone: 500, bytesTotal: 100 }));
  assert.equal(over.overallPercent, 100);
  assert.deepEqual(over.download, { kind: "active", bytesDone: 100, bytesTotal: 100, percent: 100 });
  const under = presentProgress(snap({ phase: "downloading", fraction: -2, bytesDone: -5, bytesTotal: 100 }));
  assert.equal(under.overallPercent, 0);
  assert.deepEqual(under.download, { kind: "active", bytesDone: 0, bytesTotal: 100, percent: 0 });
  assert.equal(presentProgress(snap({ phase: "importing", done: Number.NaN, total: 4 })).stepPercent, 0);
});

test("a resumed download starts from the bytes already on disk and never moves backwards through the stages", () => {
  const jobs = [
    { phase: "manifest", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 },
    { phase: "downloading", done: 0, total: 1, bytesDone: 400, bytesTotal: 1000 }, // resumed: 400 B were already staged
    { phase: "downloading", done: 0, total: 1, bytesDone: 700, bytesTotal: 1000 },
    { phase: "downloading", done: 1, total: 1, bytesDone: 1000, bytesTotal: 1000 },
    { phase: "verifying", done: 1, total: 2, bytesDone: 1000, bytesTotal: 1000 },
    { phase: "importing", done: 1, total: 2, bytesDone: 1000, bytesTotal: 1000 },
    { phase: "finishing", done: 2, total: 2, bytesDone: 1000, bytesTotal: 1000 }
  ] as const;
  let last = -1;
  for (const j of jobs) {
    const v = presentProgress({ op: "install", ...j, fraction: overallFraction({ op: "install", ...j }) });
    assert.ok(v.overallPercent !== null && v.overallPercent >= last, `${j.phase} ${v.overallPercent} >= ${last}`);
    last = v.overallPercent;
  }
  assert.ok(last >= 98 && last <= 100);
});
