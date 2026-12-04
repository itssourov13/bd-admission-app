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

test("splitFigureText removes capture markers and separates non-file figure descriptions", async () => {
  const { splitFigureText } = await import("../src/features/questions/figurePlaceholders.ts");
  const result = splitFigureText("স্টেম [IMAGE:abc.png] এবং [image: benzene ring] শেষে");
  assert.equal(result.text, "স্টেম এবং শেষে");
  assert.deepEqual(result.descriptions, ["benzene ring"]);
});

test("splitFigureText does not invent descriptions for image filenames", async () => {
  const { splitFigureText } = await import("../src/features/questions/figurePlaceholders.ts");
  for (const source of ["[image: diagram.svg]", "[IMAGE:figure.webp]", ""]) {
    assert.deepEqual(splitFigureText(source), { text: "", descriptions: [] });
  }
});

test("splitFigureText preserves ordinary and malformed marker-like text", async () => {
  const { splitFigureText } = await import("../src/features/questions/figurePlaceholders.ts");
  for (const source of ["সাধারণ প্রশ্ন", "[image:", "[IMAGE]"]) {
    assert.deepEqual(splitFigureText(source), { text: source, descriptions: [] });
  }
});
