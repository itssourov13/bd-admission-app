import test from "node:test";
import assert from "node:assert/strict";
import { answerSummaryLabel, deriveAnswerSummary, formatAnswerKeys, type AnswerSummaryOptions } from "../src/services/answerSummary.ts";
import { translations } from "../src/i18n/translations.ts";

type Q = Parameters<typeof deriveAnswerSummary>[0];
const KEYS = ["a", "b", "c", "d"];
function q(status: Q["answerStatus"], correct: string[], type: Q["type"] = "single_choice"): Q {
  return { type, answerStatus: status, options: KEYS.map((key, i) => ({ key, order: i + 1, text: key, isCorrect: correct.includes(key), assetPaths: [] })) } as unknown as Q;
}
const REVEAL: AnswerSummaryOptions = { reveal: true };
const line = (s: ReturnType<typeof deriveAnswerSummary>, lang: "bn" | "en") => {
  assert.ok(s);
  const keys = "keys" in s ? formatAnswerKeys(s.keys) : "";
  const label = answerSummaryLabel(s, keys);
  return translations[label.key][lang].replace(/\{(\w+)\}/g, (_, k) => label.params?.[k] ?? "");
};

test("nothing is derived before reveal", () => {
  assert.equal(deriveAnswerSummary(q("verified", ["c"]), { reveal: false }), null);
});

test("verified single key: one prominent key, localised in Bangla and English", () => {
  const s = deriveAnswerSummary(q("verified", ["c"]), REVEAL);
  assert.deepEqual(s, { kind: "verified", keys: ["c"], plural: false });
  assert.equal(line(s, "en"), "Correct answer: C");
  assert.equal(line(s, "bn"), "সঠিক উত্তর: C");
});

test("verified multiple keys keep option order and use the plural label", () => {
  const s = deriveAnswerSummary(q("verified", ["c", "a"], "multiple_choice"), REVEAL);
  assert.deepEqual(s, { kind: "verified", keys: ["a", "c"], plural: true });
  assert.equal(line(s, "en"), "Correct answers: A, C");
  assert.equal(line(s, "bn"), "সঠিক উত্তরসমূহ: A, C");
});

test("multiple-choice type with one verified key still uses the plural label", () => {
  assert.equal(line(deriveAnswerSummary(q("verified", ["b"], "multiple_choice"), REVEAL), "en"), "Correct answers: B");
});

test("verified record with no correct option says so and never invents a letter", () => {
  const s = deriveAnswerSummary(q("verified", []), REVEAL);
  assert.deepEqual(s, { kind: "none_correct" });
  assert.equal(line(s, "en"), "No listed option is correct");
  assert.equal(line(s, "bn"), "কোনো বিকল্প সঠিক নয়");
});

test("unverified source key is labelled unverified, only where the surface permits it", () => {
  const unverified = q("unverified", ["b"]);
  assert.equal(deriveAnswerSummary(unverified, REVEAL), null);
  const library = deriveAnswerSummary(unverified, { reveal: true, showSourceKey: true });
  assert.deepEqual(library, { kind: "source", keys: ["b"] });
  assert.equal(line(library, "en"), "Unverified source answer: B");
  assert.match(line(library, "bn"), /যাচাই হয়নি/);
  assert.deepEqual(deriveAnswerSummary(unverified, { reveal: true, provisionalScoring: true }), { kind: "source", keys: ["b"] });
});

test("provisional scoring shows only a single source key; library surface may show several", () => {
  const multi = q("unverified", ["a", "c"], "multiple_choice");
  assert.equal(deriveAnswerSummary(multi, { reveal: true, provisionalScoring: true }), null);
  assert.deepEqual(deriveAnswerSummary(multi, { reveal: true, showSourceKey: true }), { kind: "source", keys: ["a", "c"] });
});

test("unverified source key is never reported as verified", () => {
  const s = deriveAnswerSummary(q("unverified", ["b"]), { reveal: true, showSourceKey: true });
  assert.equal(s?.kind, "source");
  assert.notEqual(line(s, "en"), "Correct answer: B");
});

test("unknown, missing or conflicting keys never produce a cue or a placeholder", () => {
  assert.equal(deriveAnswerSummary(q("unknown", []), REVEAL), null);
  assert.equal(deriveAnswerSummary(q("unknown", ["a", "b"]), { reveal: true, showSourceKey: true, provisionalScoring: true }), null);
  assert.equal(deriveAnswerSummary(q("unverified", []), { reveal: true, showSourceKey: true }), null);
});

test("answer cue is independent of explanation presence (derived from options and status only)", () => {
  const withNone = { ...q("verified", ["d"]), explanation: null, explanationAssetPaths: [] };
  const withText = { ...withNone, explanation: "long text", explanationAssetPaths: ["x.webp"] };
  assert.deepEqual(deriveAnswerSummary(withNone, REVEAL), deriveAnswerSummary(withText, REVEAL));
});

test("answer-summary translations exist in both languages", () => {
  for (const key of ["question.answerSingle", "question.answerPlural", "question.answerNoneCorrect", "question.sourceAnswerCandidate"] as const) {
    assert.ok(translations[key].bn.length > 0 && translations[key].en.length > 0, key);
  }
});

test("duplicate suppression: the shared card owns the answer cue; Flash and the multi-select panel no longer repeat it", async () => {
  const { readFileSync } = await import("node:fs");
  const card = readFileSync(new URL("../src/components/common/QuestionCard.tsx", import.meta.url), "utf8");
  const flash = readFileSync(new URL("../app/flash/play.tsx", import.meta.url), "utf8");
  assert.equal((card.match(/testID="answer-summary"/g) ?? []).length, 1);
  assert.ok(card.indexOf('testID="answer-summary"') < card.indexOf('t("question.explanation")'), "answer cue precedes the explanation heading");
  assert.ok(!card.includes("question.correctSet") && !card.includes("question.sourceAnswerCandidate\", {"), "no second correct-key line in the card");
  assert.ok(!flash.includes("flash.correctAnswer"), "Flash has no separate correct-answer line");
  assert.ok(!("flash.correctAnswer" in translations) && !("question.correctSet" in translations));
});
