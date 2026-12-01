import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { classifyKey, compileRules, deriveQuestionStatus, findConflictingKeyIds, isContentDoubt } from "../lib/master-qb-status.mjs";

const rulesJson = JSON.parse(readFileSync(fileURLToPath(new URL("../aspect-master-qb-rules.json", import.meta.url)), "utf8"));
const rules = compileRules(rulesJson.statusRules);
const CONF = { stem: "high", options: "high", answer: "high", explanation: "high" };
const rec = (over = {}) => ({
  id: "Q1", stem: "Which?", options: { A: "one", B: "two", C: "three", D: "four" }, answer: "B", explanation: "Because two.",
  confidence: { ...CONF }, flags: [], ...over
});
const derive = (over, ctx = {}) => deriveQuestionStatus(rec(over), { rules, conflictIds: new Set(), ...ctx });

test("1 high-confidence valid key, no exception -> verified, open", () => {
  const d = derive();
  assert.equal(d.answerVerificationStatus, "verified");
  assert.equal(d.contentVerificationStatus, "verified");
  assert.deepEqual(d.answerExceptions, []);
  assert.equal(d.practiceGate, "open");
  assert.deepEqual(d.gateReasons, []);
});

test("2 medium-confidence valid key is verified (medium alone is not an exception)", () => {
  const d = derive({ confidence: { ...CONF, answer: "medium" } });
  assert.equal(d.answerVerificationStatus, "verified");
  assert.deepEqual(d.answerExceptions, []);
});

test("3 low answer confidence -> unverified, never auto-promoted", () => {
  const d = derive({ confidence: { ...CONF, answer: "low" } });
  assert.equal(d.answerVerificationStatus, "unverified");
  assert.deepEqual(d.answerExceptions, ["low_answer_confidence"]);
  assert.equal(d.practiceGate, "blocked");
});

test("3b absent or unrecognised answer confidence is an exception", () => {
  assert.deepEqual(derive({ confidence: { ...CONF, answer: undefined } }).answerExceptions, ["answer_confidence_missing"]);
  assert.deepEqual(derive({ confidence: { ...CONF, answer: "maybe" } }).answerExceptions, ["answer_confidence_unrecognised"]);
});

test("4 missing key -> unverified, non-scored", () => {
  const d = derive({ answer: null });
  assert.equal(d.keyState, "missing");
  assert.equal(d.answerVerificationStatus, "unverified");
  assert.ok(d.answerExceptions.includes("no_key"));
  assert.equal(d.practiceGate, "blocked");
});

test("4b key that does not reference an option is an invalid reference", () => {
  const d = derive({ answer: "E" });
  assert.equal(classifyKey(rec({ answer: "E" })), "invalid_ref");
  assert.deepEqual(d.answerExceptions, ["invalid_key_reference"]);
  assert.equal(d.answerVerificationStatus, "unverified");
});

test("5 'none' keeps the no-correct-option disposition and is not scored", () => {
  const d = derive({ answer: "none", flags: ["no_correct_option"] });
  assert.equal(d.keyState, "none_correct");
  assert.equal(d.answerVerificationStatus, "unverified");
  assert.deepEqual(d.answerExceptions, ["no_correct_option"]);
  assert.equal(d.practiceGate, "blocked");
  assert.ok(d.gateReasons.includes("no_correct_option"));
});

for (const [n, flag, reason] of [
  [6, "badge_explanation_mismatch", "badge_explanation_mismatch"],
  [7, "possible_badge_error", "possible_badge_error"],
  [7, "badge_possible_error", "possible_badge_error"],
  [8, "answer_unreadable", "answer_unreadable"],
  [9, "multiple_correct_options", "multiple_correct_options"],
  [9, "double_badge_BD", "multiple_badges"],
  [9, "triple_badge_ABC", "multiple_badges"],
  [9, "multiple_answers_badged_CD", "multiple_badges"],
  [9, "possible_second_correct_option_A", "multiple_correct_options"],
  ["6b", "possible_book_error", "possible_book_error"],
  ["6c", "badge_obscured_by_watermark", "badge_obscured"],
  ["6c", "badge_at_page_edge", "badge_obscured"],
  ["6d", "computed_value_not_among_options", "explanation_result_conflicts_key"],
  ["6d", "explanation_final_result_not_among_options", "explanation_result_conflicts_key"],
  ["6e", "answer_ambiguous_in_explanation", "answer_ambiguous"]
]) {
  test(`${n} flag ${flag} on a keyed, high-confidence record -> answer exception ${reason}`, () => {
    const d = derive({ flags: [flag] });
    assert.equal(d.answerVerificationStatus, "unverified");
    assert.ok(d.answerExceptions.includes(reason), `${d.answerExceptions}`);
    assert.equal(d.practiceGate, "blocked");
  });
}

test("10 conflicting duplicate-key group: every member stays an exception", () => {
  const a = rec({ id: "A", answer: "A" });
  const b = rec({ id: "B", answer: "B" });
  const same1 = rec({ id: "S1", stem: "Other?", answer: "C" });
  const same2 = rec({ id: "S2", stem: "Other?", answer: "C" });
  const ids = findConflictingKeyIds([a, b, same1, same2]);
  assert.deepEqual([...ids].sort(), ["A", "B"], "agreeing duplicates are not conflicts");
  assert.deepEqual(deriveQuestionStatus(a, { rules, conflictIds: ids }).answerExceptions, ["conflicting_key"]);
  assert.deepEqual(deriveQuestionStatus(b, { rules, conflictIds: ids }).answerExceptions, ["conflicting_key"]);
  assert.equal(deriveQuestionStatus(same1, { rules, conflictIds: ids }).answerVerificationStatus, "verified");
  const keyedVsMissing = findConflictingKeyIds([rec({ id: "K", answer: "A" }), rec({ id: "M", answer: null })]);
  assert.deepEqual([...keyedVsMissing].sort(), ["K", "M"]);
});

test("11 answer_only_no_explanation / answer_only keep a valid key verified", () => {
  for (const f of ["answer_only_no_explanation", "answer_only"]) {
    const d = derive({ explanation: null, flags: [f] });
    assert.equal(d.answerVerificationStatus, "verified", f);
    assert.equal(d.contentVerificationStatus, "verified", f);
    assert.equal(d.practiceGate, "open", f);
  }
});

test("12 missing explanation is a separate explanation state and never downgrades the answer", () => {
  const d = derive({ explanation: null, confidence: { ...CONF, explanation: undefined } });
  assert.equal(d.answerVerificationStatus, "verified");
  assert.equal(d.explanationVerification, null);
  assert.deepEqual(d.explanationReasons, []);
});

test("12b explanation-only doubt changes explanation metadata (and the narrow gate), not answer/content status", () => {
  const d = derive({ flags: ["explanation_reasoning_error"], confidence: { ...CONF, explanation: "low" } });
  assert.equal(d.answerVerificationStatus, "verified");
  assert.equal(d.contentVerificationStatus, "verified");
  assert.equal(d.explanationVerification, "unverified");
  assert.deepEqual(d.explanationReasons, ["explanation_confidence_low", "explanation_doubt_flag"]);
  assert.deepEqual(d.gateReasons, ["explanation_doubt"]);
  for (const f of ["explanation_arithmetic_slip", "explanation_word_uncertain", "explanation_does_not_directly_derive_answer"]) {
    const e = derive({ flags: [f] });
    assert.equal(e.answerVerificationStatus, "verified", f);
    assert.equal(e.contentVerificationStatus, "verified", f);
    assert.equal(e.explanationVerification, "unverified", f);
    assert.equal(e.practiceGate, "open", f);
  }
});

test("13/14 figure_present and figure_note never change answer or content status", () => {
  for (const over of [{ flags: ["figure_present"], figure: true }, { flags: [], figure_note: "diagram in stem" }, { flags: ["figure_in_explanation"], figure: true }]) {
    const d = derive(over);
    assert.equal(d.answerVerificationStatus, "verified");
    assert.equal(d.contentVerificationStatus, "verified");
    assert.deepEqual(d.answerExceptions, []);
    assert.deepEqual(d.contentExceptions, []);
    assert.equal(d.visualDependent, true);
  }
});

test("15 a required visual blocks practice only; an explanation-only visual does not", () => {
  const needed = derive({ figure: true });
  assert.equal(needed.practiceGate, "blocked");
  assert.deepEqual(needed.gateReasons, ["visual_pending"]);
  assert.equal(needed.answerVerificationStatus, "verified");
  assert.equal(needed.contentVerificationStatus, "verified");
  const stemRole = derive({ figure: true }, { visualRoles: ["stem"] });
  assert.equal(stemRole.practiceGate, "blocked");
  const explanationOnly = derive({ figure: true }, { visualRoles: ["explanation"] });
  assert.equal(explanationOnly.practiceGate, "open");
  assert.equal(explanationOnly.answerVerificationStatus, "verified");
});

test("16 content uncertainty changes content status only when it concerns the stem/options", () => {
  const stem = derive({ flags: ["stem_text_uncertain"] });
  assert.equal(stem.contentVerificationStatus, "unverified");
  assert.equal(stem.answerVerificationStatus, "verified", "a text doubt does not demote a reviewed key");
  assert.deepEqual(stem.contentExceptions, ["content_text_doubt_flag"]);
  assert.equal(stem.practiceGate, "blocked");
  for (const f of ["option_text_uncertain", "possible_misprint_option_D_megaterim", "stem_truncated_as_printed", "options_A_B_identical"]) {
    assert.equal(derive({ flags: [f] }).contentVerificationStatus, "unverified", f);
  }
  for (const f of ["explanation_text_uncertain", "possible_misprint_explanation_word", "possible_misprint_source_tag", "stem_unit_as_printed", "option_spelling_as_printed", "stem_verified_3x_crop", "topic_confirmed_by_coordinator", "question_number_partially_cut", "watermark_over_stem"]) {
    assert.equal(derive({ flags: [f] }).contentVerificationStatus, "verified", f);
  }
});

test("16b low stem/option confidence, identical options and replacement characters make content unverified; medium does not", () => {
  assert.deepEqual(derive({ confidence: { ...CONF, stem: "low" } }).contentExceptions, ["stem_confidence_low"]);
  assert.deepEqual(derive({ confidence: { ...CONF, options: "low" } }).contentExceptions, ["options_confidence_low"]);
  assert.equal(derive({ confidence: { ...CONF, stem: "medium", options: "medium" } }).contentVerificationStatus, "verified");
  assert.deepEqual(derive({ options: { A: "same", B: "same", C: "x" } }).contentExceptions, ["identical_options"]);
  assert.deepEqual(derive({ stem: "bad \uFFFD" }).contentExceptions, ["text_corrupt"]);
  const book = derive({ flags: ["possible_book_error"] });
  assert.ok(book.contentExceptions.includes("possible_book_error") && book.answerExceptions.includes("possible_book_error"));
});

test("a verified answer is not promoted when the text is corrupt; content and answer stay independent", () => {
  const d = derive({ stem: "x \uFFFD", confidence: { ...CONF, answer: "high" } });
  assert.equal(d.answerVerificationStatus, "verified");
  assert.equal(d.contentVerificationStatus, "unverified");
  const e = derive({ answer: null });
  assert.equal(e.contentVerificationStatus, "verified", "missing key must not demote content");
});

test("topic, source-tag and placement flags never affect any status", () => {
  const d = derive({ flags: ["topic_confirmed_by_coordinator", "university_remapped_tag_wins_final_audit", "duplicate_seq_disambiguated", "banner_tag_university_differs", "answer_only"] });
  assert.equal(d.answerVerificationStatus, "verified");
  assert.equal(d.contentVerificationStatus, "verified");
  assert.equal(d.practiceGate, "open");
});

test("derivation is deterministic and has no side effects on the record", () => {
  const r = rec({ flags: ["figure_present"], figure: true });
  const snapshot = JSON.stringify(r);
  const a = deriveQuestionStatus(r, { rules, conflictIds: new Set() });
  const b = deriveQuestionStatus(r, { rules, conflictIds: new Set() });
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(r), snapshot);
});

test("isContentDoubt exclusion/force precedence", () => {
  assert.equal(isContentDoubt("stem_incomplete_as_printed", rules), true, "incomplete overrides as_printed exclusion");
  assert.equal(isContentDoubt("stem_word_as_printed", rules), false);
});

const SOURCE = process.env.BD_MASTER_QB_SOURCE ?? "/home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026/extracted/aspect_questions.jsonl";
test("real Muse source: representative records and exact reason mapping", { skip: existsSync(SOURCE) ? false : "external source not present" }, () => {
  const rows = readFileSync(SOURCE, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const conflictIds = findConflictingKeyIds(rows);
  const byId = new Map(rows.map((r) => [r.id, deriveQuestionStatus(r, { rules, conflictIds })]));
  const get = (id) => { const d = byId.get(id); assert.ok(d, id); return d; };
  assert.equal(rows.length, 14564);
  assert.equal(get("ASP-PHY1-C01-P002-HSTU-02").answerVerificationStatus, "verified"); // answer_only_no_explanation
  assert.equal(get("ASP-PHY1-C01-P002-HSTU-02").practiceGate, "open");
  assert.deepEqual(get("ASP-PHY1-C03-P025-CU-01").answerExceptions, ["badge_explanation_mismatch"]);
  assert.deepEqual(get("ASP-PHY1-C02-P013-CU-01").answerExceptions, ["no_correct_option"]);
  assert.ok(get("ASP-PHY2-C03-P139-RU-02").answerExceptions.includes("possible_badge_error"));
  assert.ok(get("ASP-PHY1-C03-P017-CoU-02").answerExceptions.includes("answer_unreadable"));
  assert.ok(get("ASP-PHY1-C09-P088-CU-01").answerExceptions.includes("multiple_correct_options"));
  assert.ok(get("ASP-CHEM2-C03-P441-RU-02").answerExceptions.includes("possible_book_error"));
  assert.equal(get("ASP-PHY1-C02-P007-RU-02").answerVerificationStatus, "verified", "figure record keeps its reviewed key");
  assert.deepEqual(get("ASP-PHY1-C02-P007-RU-02").gateReasons, ["visual_pending"]);
  assert.equal(get("ASP-MATH1-C09-P586-SUST-10").answerVerificationStatus, "verified"); // explanation_reasoning_error only
  assert.equal(get("ASP-MATH1-C09-P586-SUST-10").explanationVerification, "unverified");
  assert.equal(get("ASP-PHY1-C04-P031-CoU-02").contentVerificationStatus, "unverified"); // identical options
  assert.equal(get("ASP-PHY1-C04-P031-CoU-02").answerVerificationStatus, "verified");
  assert.deepEqual(get("ASP-PHY2-C04-P156-SUST-01-T02").answerExceptions, ["conflicting_key"]);
  // Aggregate sanity: no keyed high/medium record without an exception is left unverified, and no exception is verified.
  let verifiedWithException = 0, cleanKeyedUnverified = 0;
  for (const r of rows) {
    const d = byId.get(r.id);
    if (d.answerVerificationStatus === "verified" && (d.keyState !== "keyed" || d.answerExceptions.length)) verifiedWithException++;
    if (d.keyState === "keyed" && d.answerExceptions.length === 0 && d.answerVerificationStatus !== "verified") cleanKeyedUnverified++;
  }
  assert.equal(verifiedWithException, 0);
  assert.equal(cleanKeyedUnverified, 0);
  assert.equal([...byId.values()].filter((d) => d.answerVerificationStatus === "verified").length, 14165);
  assert.equal([...byId.values()].filter((d) => d.keyState === "missing").length, 74);
  assert.equal([...byId.values()].filter((d) => d.keyState === "none_correct").length, 124);
});

// ---- possible_book_error: an answer exception only when the printed key may be what is wrong ----------------------------------------
const reviewRules = (review) => compileRules({ ...rulesJson.statusRules, possibleBookErrorReview: review });
const deriveWith = (r, over) => deriveQuestionStatus(rec({ flags: ["possible_book_error"], ...over }), { rules: r, conflictIds: new Set() });

test("17 unreviewed possible_book_error stays an answer exception (conservative default)", () => {
  const d = deriveWith(reviewRules({}));
  assert.equal(d.answerVerificationStatus, "unverified");
  assert.deepEqual(d.answerExceptions, ["possible_book_error"]);
  assert.equal(d.practiceGate, "blocked");
});

test("17b reviewed content-scope error keeps the key verified but flags the stem/options and closes the gate", () => {
  const d = deriveWith(reviewRules({ Q1: { scope: "content", evidence: "key re-derived" } }));
  assert.equal(d.answerVerificationStatus, "verified");
  assert.deepEqual(d.answerExceptions, []);
  assert.equal(d.contentVerificationStatus, "unverified");
  assert.deepEqual(d.contentExceptions, ["possible_book_error"]);
  assert.equal(d.practiceGate, "blocked");
  assert.equal(d.bookErrorReview.scope, "content");
});

test("17c reviewed explanation-scope error leaves content verified, flags the explanation and still closes the gate", () => {
  const d = deriveWith(reviewRules({ Q1: { scope: "explanation", evidence: "slip in explanation only" } }));
  assert.equal(d.answerVerificationStatus, "verified");
  assert.equal(d.contentVerificationStatus, "verified");
  assert.equal(d.explanationVerification, "unverified");
  assert.deepEqual(d.explanationReasons, ["possible_book_error"]);
  assert.deepEqual(d.gateReasons, ["explanation_doubt"]);
  assert.equal(d.practiceGate, "blocked");
});

test("17d a review never rescues a record that has another answer exception", () => {
  const r = reviewRules({ Q1: { scope: "content", evidence: "x" } });
  assert.deepEqual(deriveWith(r, { flags: ["possible_book_error", "badge_explanation_mismatch"] }).answerExceptions, ["badge_explanation_mismatch"]);
  assert.deepEqual(deriveWith(r, { confidence: { ...CONF, answer: "low" } }).answerExceptions, ["low_answer_confidence"]);
  assert.deepEqual(deriveWith(r, { answer: "none" }).answerExceptions, ["no_correct_option"]);
});

test("17e review entries are validated and only apply to flagged records", () => {
  assert.throws(() => reviewRules({ Q1: { scope: "stem", evidence: "x" } }));
  assert.throws(() => reviewRules({ Q1: { scope: "content", evidence: " " } }));
  const d = deriveQuestionStatus(rec({ flags: [] }), { rules: reviewRules({ Q1: { scope: "content", evidence: "x" } }), conflictIds: new Set() });
  assert.equal(d.bookErrorReview, null);
});

test("17f real source: every review entry exists, carries the flag, has a valid key; reviewed vs unreviewed counts are exact", { skip: existsSync(SOURCE) ? false : "external source not present" }, () => {
  const rows = readFileSync(SOURCE, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const review = rulesJson.statusRules.possibleBookErrorReview;
  assert.equal(Object.keys(review).length, 16);
  for (const id of Object.keys(review)) {
    const r = byId.get(id); assert.ok(r, id);
    assert.ok(r.flags.some((f) => /^possible_book_error/.test(f)), `${id} lacks the flag`);
    assert.equal(classifyKey(r), "keyed", id);
  }
  const conflictIds = findConflictingKeyIds(rows);
  const flagged = rows.filter((r) => r.flags.some((f) => /^possible_book_error/.test(f)));
  assert.equal(flagged.length, 48);
  const stillException = flagged.filter((r) => deriveQuestionStatus(r, { rules, conflictIds }).answerExceptions.includes("possible_book_error"));
  assert.equal(stillException.length, 32);
  // Genuine key errors found in review stay exceptions.
  for (const id of ["ASP-MATH1-C09-P564-CU-01", "ASP-MATH1-C09-P568-RU-03", "ASP-MATH2-C01-P620-JKKNIU-05", "ASP-MATH2-C06-P668-DU-01-x"].filter((i) => byId.has(i))) {
    assert.equal(deriveQuestionStatus(byId.get(id), { rules, conflictIds }).answerVerificationStatus, "unverified", id);
  }
});
