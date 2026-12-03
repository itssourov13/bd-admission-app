import assert from "node:assert/strict";
import test from "node:test";
import { findResidualDefects, learnerView } from "../src/services/questionDisplay.ts";
import { scanSources } from "../scripts/scan-question-formatting.mjs";

test("learner view removes capture markers and extracts written figure descriptions", () => {
  const view = learnerView("প্রশ্ন [IMAGE:diagram-01.png] এবং [image: benzene ring] শেষ");
  assert.equal(view.shown, "প্রশ্ন এবং শেষ");
  assert.deepEqual(view.describedFigures, ["benzene ring"]);
});

test("file-name image markers are removed without inventing a description", () => {
  const view = learnerView("[image: option-a.webp]");
  assert.equal(view.shown, "");
  assert.deepEqual(view.describedFigures, []);
});

test("unsupported macros remain visible and are classified as confirmed", () => {
  const source = "প্রশ্ন \\unknownmacro{x}";
  const view = learnerView(source);
  const defects = findResidualDefects(source, view);
  assert.ok(defects.some((d) => d.class === "confirmed" && d.kind === "unsupported-macro"));
});

test("unmatched inline math delimiter is a candidate, not a confirmed renderer defect", () => {
  const source = "\\(0";
  const view = learnerView(source);
  const defects = findResidualDefects(source, view);
  assert.ok(defects.some((d) => d.class === "candidate" && d.kind === "truncated-math-fragment"));
  assert.equal(defects.some((d) => d.class === "confirmed"), false);
});

test("scanner counts fields and unique questions, separating fallback information from defects", () => {
  const sources = [{
    group: "university",
    file: "fixture.json",
    doc: {
      questions: [
        { id: "q-1", text: "Stem [image: labelled circuit]", options: [{ id: "a", text: "A" }], explanation: "" },
        { id: "q-2", text: "Plain", options: [{ id: "a", text: "Option \\unknownmacro" }], explanation: "" }
      ]
    }
  }];
  const report = scanSources(sources);
  assert.equal(report.questions, 2);
  assert.equal(report.confirmed.length, 1);
  const macro = report.rows.find((r) => r.kind === "unsupported-macro");
  assert.equal(macro?.fields, 1);
  assert.equal(macro?.questions, 1);
  const fallback = report.rows.find((r) => r.kind === "described-figure-fallback");
  assert.equal(fallback?.class, "info");
  assert.equal(fallback?.fields, 1);
});
