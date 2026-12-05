/**
 * Single, UI-independent entry point for "what the learner sees" for a stored question string, plus a classifier for the
 * defects that are still visible after formatting. Display-only: stored pack/SQLite strings are never rewritten.
 *
 * `learnerView` mirrors `QuestionCard` + `MathText` exactly: capture markers and written figure descriptions are lifted
 * out with the same `splitFigureText` the card uses (descriptions become a labelled figure card, not text), and the
 * remaining text goes through the same `parseMathLayout` -> `MathNode` else `formatMathText` decision `MathText` makes.
 * The formatting scanner (scripts/scan-question-formatting.mjs) and the regression tests use this module, so they
 * measure the same transformation path as the app.
 */
import { splitFigureText } from "../features/questions/figurePlaceholders.ts";
import { parseMathLayout, type MathNode } from "./mathLayout.ts";
import { formatMathText } from "./mathText.ts";
import { findSpacedFormulaCandidates } from "./plainNotation.ts";

function flatten(nodes: readonly MathNode[]): string {
  return nodes.map((n): string => {
    switch (n.kind) {
      case "text": return n.text;
      case "frac": return `(${flatten(n.num)})/(${flatten(n.den)})`;
      case "sqrt": return n.index ? `${flatten(n.index)}√(${flatten(n.body)})` : `√(${flatten(n.body)})`;
      case "lines": return n.lines.map(flatten).join("\n");
      case "matrix": return n.rows.map((r) => r.map(flatten).join(" ")).join("; ");
    }
  }).join("");
}

/** Plain-text rendition of the learner-visible text (structured layouts are flattened). */
export function displayText(input: string): string {
  const layout = parseMathLayout(input);
  return layout ? flatten(layout) : formatMathText(input);
}

export interface LearnerView {
  /** Text shown as the part's own text (after marker removal and math formatting). */
  shown: string;
  /** Written figure descriptions rendered by the figure-description fallback card (never as plain text). */
  describedFigures: string[];
}

export function learnerView(raw: string): LearnerView {
  const { text, descriptions } = splitFigureText(raw);
  return { shown: displayText(text), describedFigures: descriptions };
}

export type ConfirmedKind = "unsupported-macro" | "raw-script-braces" | "capture-marker-visible";
export type CandidateKind = "truncated-math-fragment" | "spaced-scientific-notation" | "spaced-chemical-formula" | "bangla-caret";
export type InfoKind = "described-figure-fallback";
export type ResidualKind = ConfirmedKind | CandidateKind | InfoKind;
export type DefectClass = "confirmed" | "candidate" | "info";

export interface ResidualDefect { kind: ResidualKind; class: DefectClass; detail: string }

/** `× 10 -3`: a minus attached to the digits directly after a multiplication sign. `× 10 − 6 ÷ 2` is arithmetic and is not flagged. */
const SCI_SPACED = /(?:×|x|X|\*)[ \t]*10[ \t]?[-−–]\d/;
const BANGLA_CARET = /[\u0980-\u09FF]\^|\^[\u0980-\u09FF]/;

/**
 * Classifies what is still wrong in a *learner view*:
 *  - confirmed: a display defect no content decision can excuse (macro/brace/marker text is visible);
 *  - candidate: needs a human or source check (truncated stored text, ambiguous spacing, OCR caret) - never auto-fixed;
 *  - info: handled by a UI fallback (described figures).
 */
export function findResidualDefects(source: string, view: LearnerView): ResidualDefect[] {
  const out: ResidualDefect[] = [];
  const { shown } = view;
  const macros = shown.match(/\\[A-Za-z]{2,}/g);
  if (macros) out.push({ kind: "unsupported-macro", class: "confirmed", detail: [...new Set(macros)].join(" ") });
  if (/[_^]\{/.test(shown)) out.push({ kind: "raw-script-braces", class: "confirmed", detail: (shown.match(/[_^]\{[^}]*\}?/) ?? [""])[0] });
  if (/\[image:/i.test(shown)) out.push({ kind: "capture-marker-visible", class: "confirmed", detail: (shown.match(/\[image:[^\]]*\]?/i) ?? [""])[0] });
  for (const d of view.describedFigures) out.push({ kind: "described-figure-fallback", class: "info", detail: d });
  // An unclosed `\(` means the stored text was cut off (typically at a `<` while scraping): the learner sees a fragment.
  const opens = (source.match(/\\\(/g) ?? []).length;
  const closes = (source.match(/\\\)/g) ?? []).length;
  if (opens !== closes) out.push({ kind: "truncated-math-fragment", class: "candidate", detail: `${opens} open / ${closes} close; shown ${JSON.stringify(shown.slice(0, 40))}` });
  if (SCI_SPACED.test(shown)) out.push({ kind: "spaced-scientific-notation", class: "candidate", detail: (shown.match(SCI_SPACED) ?? [""])[0] });
  const formulas = findSpacedFormulaCandidates(shown);
  if (formulas.length > 0) out.push({ kind: "spaced-chemical-formula", class: "candidate", detail: formulas.slice(0, 3).join(" | ") });
  if (BANGLA_CARET.test(shown)) out.push({ kind: "bangla-caret", class: "candidate", detail: (shown.match(BANGLA_CARET) ?? [""])[0] });
  return out;
}
