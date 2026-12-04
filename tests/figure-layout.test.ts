import assert from "node:assert/strict";
import { test } from "node:test";
import { FIGURE_MAX_HEIGHT, FIGURE_MAX_UPSCALE, fitFigure } from "../src/features/questions/figureLayout.ts";

const RATIOS: [string, number, number][] = [
  ["very wide 7.2:1", 720, 100],
  ["wide circuit 4.27:1 (ru q024)", 785, 184],
  ["landscape 2.1:1", 840, 400],
  ["structure 2.15:1 (ru q052)", 900, 419],
  ["square", 500, 500],
  ["portrait", 300, 600],
  ["tall formula", 100, 900]
];
const WIDTHS = [160, 232, 280, 328, 360, 412, 700];
const ROLES = [FIGURE_MAX_HEIGHT.question, FIGURE_MAX_HEIGHT.option, FIGURE_MAX_HEIGHT.explanation];

test("fitFigure never exceeds the available width or max height and preserves the source aspect ratio", () => {
  for (const [name, w, h] of RATIOS) for (const avail of WIDTHS) for (const maxH of ROLES) {
    const f = fitFigure(w, h, avail, maxH);
    const ctx = `${name} avail=${avail} maxH=${maxH}`;
    assert.ok(f.width <= avail, `width ${ctx}`);
    assert.ok(f.height <= maxH, `height ${ctx}`);
    assert.ok(f.width >= 1 && f.height >= 1, `positive ${ctx}`);
    assert.ok(Number.isInteger(f.width) && Number.isInteger(f.height), `whole dp ${ctx}`);
    // floor rounding may only shave under 1dp per side: ratio error is bounded by that.
    const ratioError = Math.abs(f.width / f.height - w / h) / (w / h);
    assert.ok(ratioError <= 1 / Math.min(f.width, f.height) + 1e-9, `ratio ${ctx} err=${ratioError}`);
    assert.ok(f.scale !== null && f.scale <= FIGURE_MAX_UPSCALE + 1e-9, `scale ${ctx}`);
  }
});

test("wide circuit on a narrow phone shrinks to the parent instead of overflowing (screenshot 01)", () => {
  const f = fitFigure(785, 184, 280, FIGURE_MAX_HEIGHT.question);
  assert.equal(f.width, 280);
  assert.equal(f.height, Math.floor(280 * 184 / 785));
  // nested option column: narrower parent, still fits
  const o = fitFigure(785, 184, 232, FIGURE_MAX_HEIGHT.option);
  assert.equal(o.width, 232);
  assert.ok(o.height <= FIGURE_MAX_HEIGHT.option);
});

test("portrait art is limited by role height, not stretched to the width", () => {
  const f = fitFigure(300, 600, 328, FIGURE_MAX_HEIGHT.option);
  assert.equal(f.height, FIGURE_MAX_HEIGHT.option);
  assert.equal(f.width, 80);
  const tall = fitFigure(100, 900, 328, FIGURE_MAX_HEIGHT.question);
  assert.equal(tall.height, FIGURE_MAX_HEIGHT.question);
  assert.ok(tall.width < 328);
});

test("tiny sources are only enlarged up to the upscale cap", () => {
  const f = fitFigure(60, 30, 328, FIGURE_MAX_HEIGHT.question);
  assert.equal(f.width, 60 * FIGURE_MAX_UPSCALE);
  assert.equal(f.height, 30 * FIGURE_MAX_UPSCALE);
});

test("unknown or invalid source dimensions fall back to a bounded 16:9 frame", () => {
  for (const [w, h] of [[undefined, undefined], [0, 10], [10, 0], [NaN, 5], [null, null], [-4, 4]] as [number | null | undefined, number | null | undefined][]) {
    const f = fitFigure(w, h, 300, FIGURE_MAX_HEIGHT.option);
    assert.ok(f.width <= 300 && f.height <= FIGURE_MAX_HEIGHT.option && f.width >= 1 && f.height >= 1);
    assert.equal(f.scale, null);
  }
  const g = fitFigure(undefined, undefined, 5000, 90);
  assert.ok(g.height <= 90);
});

test("degenerate available sizes never produce zero, negative or NaN dimensions", () => {
  for (const avail of [0, -5, NaN, Infinity]) {
    const f = fitFigure(400, 200, avail, 160);
    assert.ok(Number.isFinite(f.width) && Number.isFinite(f.height) && f.width >= 1 && f.height >= 1, String(avail));
  }
});
