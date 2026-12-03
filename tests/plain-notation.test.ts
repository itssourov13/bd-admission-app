import assert from "node:assert/strict";
import test from "node:test";
import { collapseMathRegionSpaces, findSpacedFormulaCandidates, normalizePlainNotation } from "../src/services/plainNotation.ts";

test("repairs spaced chemical formulas and hydrate notation for display", () => {
  assert.equal(normalizePlainNotation("Al 2 O 3 .3H 2 O"), "Al₂O₃.3H₂O");
  assert.equal(normalizePlainNotation("2NH 3 (g) ⇌ N 2 (g) + 3H 2 (g)"), "2NH₃ (g) ⇌ N₂ (g) + 3H₂ (g)");
  assert.equal(normalizePlainNotation("একটি আয়রণ আকরিকে 60% Fe 2 O 3 আছে।"), "একটি আয়রণ আকরিকে 60% Fe₂O₃ আছে।");
  assert.equal(normalizePlainNotation("O 2 2- এর বন্ধন ক্রম"), "O₂²⁻ এর বন্ধন ক্রম");
});

test("repairs ionic charge and formula tokens without changing neighbouring prose", () => {
  assert.equal(normalizePlainNotation("Fe 2+ দ্রবণে"), "Fe²⁺ দ্রবণে");
  assert.equal(normalizePlainNotation("Na 2 CO₃ দ্রবীভূত"), "Na₂CO₃ দ্রবীভূত");
});

test("repairs scientific exponents only when the sign and digits follow multiplication", () => {
  assert.equal(normalizePlainNotation("4.0 × 10 -3"), "4.0 × 10⁻³");
  assert.equal(normalizePlainNotation("1.69×10 −3 mol"), "1.69×10⁻³ mol");
  assert.equal(normalizePlainNotation("40×10 − 60×5"), "40×10 − 60×5");
  assert.equal(normalizePlainNotation("3 × 10 - 6 ÷ 2"), "3 × 10 - 6 ÷ 2");
});

test("ambiguous words, amounts, percentages, and ordinary text are preserved", () => {
  for (const value of ["At 25°C", "Tk 290", "Cu 60 Zn 40", "H 2 0", "সাধারণ বাংলা লেখা"]) {
    assert.equal(normalizePlainNotation(value), value, value);
  }
});

test("spaced formula review candidates exclude common words and ambiguous measurements", () => {
  assert.deepEqual(findSpacedFormulaCandidates("At 25°C এবং Tk 290"), []);
  assert.deepEqual(findSpacedFormulaCandidates("Cu 60 Zn 40"), []);
  assert.ok(findSpacedFormulaCandidates("Cl 1 নম্বর").length > 0);
});

test("math-region whitespace cleanup closes letter-spaced formula tokens", () => {
  assert.equal(collapseMathRegionSpaces("C H_{3} C H_{2} O H"), "CH_{3}CH_{2}OH");
});
