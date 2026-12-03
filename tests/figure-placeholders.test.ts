import assert from "node:assert/strict";
import { test } from "node:test";
import { hasFigurePlaceholder, stripFigurePlaceholders } from "../src/features/questions/figurePlaceholders.ts";

test("detects and strips captured image markers without changing surrounding question text", () => {
  const source = "প্রশ্নের অংশ [IMAGE:abc123.png] বাকিটুকু";
  assert.equal(hasFigurePlaceholder(source), true);
  assert.equal(stripFigurePlaceholders(source), "প্রশ্নের অংশ বাকিটুকু");
});

test("a stem consisting only of an image marker becomes empty display text", () => {
  const source = "[IMAGE:diagram.svg]";
  assert.equal(hasFigurePlaceholder(source), true);
  assert.equal(stripFigurePlaceholders(source), "");
});

test("ordinary text and malformed marker-like text remain unchanged", () => {
  for (const source of ["সাধারণ প্রশ্ন", "[IMAGE]", "[IMAGE:missing", ""]) {
    assert.equal(hasFigurePlaceholder(source), source.includes("[IMAGE:"));
    assert.equal(stripFigurePlaceholders(source), source);
  }
});
