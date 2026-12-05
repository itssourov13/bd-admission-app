/**
 * Presentation-time mathematical / scientific notation for question text. Pure and UI-independent.
 *
 * The canonical question-pack strings are never rewritten: `formatMathText` only produces a display string and
 * `spokenMathText` produces a screen-reader string. Superscripts and subscripts are emitted as Unicode characters so
 * they work inside an ordinary <Text> (selectable, no inline layout tricks) with Bangla and English together.
 *
 * Supported (everything else degrades to the original text, never to a guess):
 *   - powers: `10^23`, `10^-7`, `10^{-8}`, `ms^-1`, `x^(2n)`, `e^-x`, `3^x`, `sin^-1`
 *   - ionic charges: `Cu^2+`, `O^2-`, `Na^+`, `Cl^-`, `NH4^+`, `Fe(CN)6]^-2`, `e^-`
 *   - sub/superscripts on one token: `^nP_r`, `^12C_3`, `^85_37Rb`, `^{64}_{28}`, `H_2`, `x_{n-1}`
 *   - unit-vector hats: `2i^ + 3j^`, `i^+k^`
 *   - a small, explicit LaTeX remnant set: `\( \)`, `\left \right`, `\mathrm{..}`, `\circ`, `\times`, `\cdot`,
 *     `\hat{i}`, simple `\frac{a}{b}`
 * Deliberately NOT transformed: a caret next to Bangla letters (a transcription artefact such as `শ^সন`), an exponent
 * that cannot be written fully with Unicode super/subscripts (`2/3`, `√3`, `π`, `a+b` with spaces), ambiguous
 * exponents (`PV^γ-1`, `3^bx`), decimal exponents, and nested powers.
 */

import { EXTRA_SYMBOLS, SYMBOLS } from "./latexSymbols.ts";
import { collapseMathRegionSpaces, needsPlainNotation, normalizePlainNotation } from "./plainNotation.ts";

export type MathSegment =
  | { kind: "text"; source: string; display: string }
  | { kind: "sup"; source: string; display: string; content: string; charge?: boolean; leading?: boolean }
  | { kind: "sub"; source: string; display: string; content: string }
  | { kind: "hat"; source: string; display: string; content: string };

const SUP: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  "+": "⁺", "-": "⁻", "−": "⁻", "–": "⁻", "=": "⁼", "(": "⁽", ")": "⁾",
  a: "ᵃ", b: "ᵇ", c: "ᶜ", d: "ᵈ", e: "ᵉ", f: "ᶠ", g: "ᵍ", h: "ʰ", i: "ⁱ", j: "ʲ", k: "ᵏ", l: "ˡ", m: "ᵐ",
  n: "ⁿ", o: "ᵒ", p: "ᵖ", r: "ʳ", s: "ˢ", t: "ᵗ", u: "ᵘ", v: "ᵛ", w: "ʷ", x: "ˣ", y: "ʸ", z: "ᶻ",
  A: "ᴬ", B: "ᴮ", D: "ᴰ", E: "ᴱ", G: "ᴳ", H: "ᴴ", I: "ᴵ", J: "ᴶ", K: "ᴷ", L: "ᴸ", M: "ᴹ", N: "ᴺ", O: "ᴼ",
  P: "ᴾ", R: "ᴿ", T: "ᵀ", U: "ᵁ", V: "ⱽ", W: "ᵂ",
  β: "ᵝ", γ: "ᵞ", δ: "ᵟ", θ: "ᶿ", φ: "ᵠ", χ: "ᵡ"
};
const SUB: Record<string, string> = {
  "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
  "+": "₊", "-": "₋", "−": "₋", "–": "₋", "=": "₌", "(": "₍", ")": "₎",
  a: "ₐ", e: "ₑ", h: "ₕ", i: "ᵢ", j: "ⱼ", k: "ₖ", l: "ₗ", m: "ₘ", n: "ₙ", o: "ₒ", p: "ₚ", r: "ᵣ", s: "ₛ",
  t: "ₜ", u: "ᵤ", v: "ᵥ", x: "ₓ"
};

function mapAll(text: string, table: Record<string, string>): string | null {
  if (text.length === 0) return null;
  let out = "";
  for (const ch of text) {
    const m = table[ch];
    if (m === undefined) return null;
    out += m;
  }
  return out;
}

const isDigit = (c: string | undefined) => c !== undefined && c >= "0" && c <= "9";
const isLatin = (c: string | undefined) => c !== undefined && /[A-Za-z]/.test(c);
const isAlnum = (c: string | undefined) => c !== undefined && /[A-Za-z0-9]/.test(c);
const isSign = (c: string | undefined) => c === "+" || c === "-" || c === "−" || c === "–";
const isBangla = (c: string | undefined) => c !== undefined && /[\u0980-\u09FF]/.test(c);
const GREEK_EXP = /[βγδθφχ]/;

/** Index of the bracket that closes the one at `open`, honouring nesting; -1 when unbalanced. */
function matching(s: string, open: number, o: string, c: string): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === o) depth++;
    else if (s[i] === c && --depth === 0) return i;
  }
  return -1;
}

const BLACKBOARD: Record<string, string> = { R: "ℝ", N: "ℕ", Z: "ℤ", Q: "ℚ", C: "ℂ", P: "ℙ" };
/** Combining marks for accent commands. `overline`/`underline` are applied to every character so the bar is continuous. */
const ACCENT: Record<string, string> = {
  vec: "\u20D7", overrightarrow: "\u20D7", bar: "\u0304", tilde: "\u0303", widetilde: "\u0303", hat: "\u0302", widehat: "\u0302",
  dot: "\u0307", ddot: "\u0308", check: "\u030C", overline: "\u0305", underline: "\u0332"
};
const PER_CHAR = new Set(["overline", "underline"]);
const ESC = "\uE000"; // protects a command that was deliberately left as written from being matched again

/**
 * Content of a `{...}` script group at `at`, rendered with the same display rules (so `e^{x+e^{x}}` and
 * `E_{Zn^{2+}/Zn}` read as `e^(x+eˣ)` / `E_(Zn²⁺/Zn)`), plus its raw length. Null when braces or commands remain.
 */
function braceGroup(s: string, at: number): { text: string; length: number } | null {
  if (s[at] !== "{") return null;
  const end = matching(s, at, "{", "}");
  if (end < 0) return null;
  const raw = s.slice(at + 1, end);
  if (raw.includes("\\")) return null;
  const text = (/[{^_]/.test(raw) ? parseMathText(raw).map((x) => x.display).join("") : raw).trim();
  if (/[{}]/.test(text)) return null;
  return { text, length: raw.length };
}

/** Argument of an accent/overset command: `{...}`, a following command (`\imath`), or one character. */
function readArg(s: string, at: number): { content: string; end: number } | null {
  let i = at;
  while (s[i] === " ") i++;
  if (s[i] === "{") {
    const e = matching(s, i, "{", "}");
    return e < 0 ? null : { content: s.slice(i + 1, e), end: e + 1 };
  }
  if (s[i] === "\\") {
    const m = /^\\[A-Za-z]+/.exec(s.slice(i));
    return m ? { content: m[0], end: i + m[0].length } : null;
  }
  return i < s.length ? { content: s[i]!, end: i + 1 } : null;
}

/** `\vec{F}` `\hat{i}` `\overline{A+B}` `\bar{x}` `\tilde{x}` -> base + combining marks. Unresolvable arguments stay as written. */
function applyAccents(s: string): string {
  const re = /\\(vec|overrightarrow|bar|tilde|widetilde|hat|widehat|dot|ddot|check|overline|underline)(?![A-Za-z])/;
  for (let guard = 0; guard < 60; guard++) {
    const m = re.exec(s);
    if (!m) break;
    const arg = readArg(s, m.index + m[0].length);
    if (!arg) { s = s.slice(0, m.index) + ESC + s.slice(m.index + 1); continue; }
    const inner = applyAccents(arg.content).trim();
    // `V_{R}` / `F_1`: the mark belongs on the base letter and the scripts follow it.
    const scripted = /^([^\\{}_^\s])((?:[_^]\{[^{}\\]*\}|[_^][A-Za-z0-9])*)$/u.exec(inner);
    if (inner === "" || (!scripted && /[\\{}]/.test(inner.replace(new RegExp(ESC, "g"), "")))) { s = s.slice(0, m.index) + ESC + s.slice(m.index + 1); continue; }
    const mark = ACCENT[m[1]!]!;
    const perChar = PER_CHAR.has(m[1]!) || (m[1] === "bar" && [...inner].length > 1 && !scripted);
    const shown = perChar ? [...inner].map((c) => (/\s/.test(c) ? c : c + mark)).join("") : scripted ? scripted[1]! + mark + scripted[2]! : inner + mark;
    s = s.slice(0, m.index) + shown.normalize("NFC") + s.slice(arg.end);
  }
  return s.replace(new RegExp(ESC, "g"), "\\");
}

/** Reaction-arrow decorations: `\xrightarrow[u]{o}`, `\overset{o}{→}`, `\stackrel{o}{→}`, `\underset{u}{→}` -> `—[o / u]→`. */
const ARROWS = /^[→⇌↔⟶⟵⇒⟹]$/;
function stackBase(base: string, over: string, under: string): string {
  const composed = /^—\[(.*)\]([→⇌↔⟶⟵⇒⟹])$/.exec(base);
  const arrow = composed ? composed[2]! : ARROWS.test(base) ? base : null;
  if (arrow === null) {
    const o = over.trim();
    const u = under.trim();
    return base + (o ? (/^[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+$/.test(o) ? o : `(${o})`) : "") + (u ? `(${u})` : "");
  }
  const labels = [over.trim(), composed ? composed[1]! : "", under.trim()].filter((x) => x !== "");
  return labels.length ? `—[${labels.join(" / ")}]${arrow}` : arrow;
}
function reduceStacked(input: string): string {
  let s = input;
  for (let guard = 0; guard < 60; guard++) {
    const m = /\\(xrightarrow|xleftarrow|overset|stackrel|underset)(?![A-Za-z])/.exec(s);
    if (!m) break;
    let p = m.index + m[0].length;
    let underOpt = "";
    if (m[1]!.startsWith("x") && s[p] === "[") {
      const close = s.indexOf("]", p);
      if (close < 0) { s = s.slice(0, m.index) + ESC + s.slice(m.index + 1); continue; }
      underOpt = s.slice(p + 1, close);
      p = close + 1;
    }
    const a = readArg(s, p);
    if (!a || s[p] !== "{") { s = s.slice(0, m.index) + ESC + s.slice(m.index + 1); continue; }
    let replacement: string;
    let end = a.end;
    if (m[1]!.startsWith("x")) {
      replacement = stackBase(m[1] === "xleftarrow" ? "⟵" : "→", reduceStacked(a.content), reduceStacked(underOpt));
    } else {
      const b = readArg(s, a.end);
      if (!b || s[a.end] !== "{") { s = s.slice(0, m.index) + ESC + s.slice(m.index + 1); continue; }
      const top = reduceStacked(a.content);
      const base = reduceStacked(b.content).trim();
      replacement = m[1] === "underset" ? stackBase(base, "", top) : stackBase(base, top, "");
      end = b.end;
    }
    s = s.slice(0, m.index) + replacement + s.slice(end);
  }
  return s.replace(new RegExp(ESC, "g"), "\\");
}

/** Known command, or a known command glued to one capital letter (`\equivC` -> `≡C`). */
function symbolFor(name: string): string | undefined {
  const exact = SYMBOLS[name] ?? EXTRA_SYMBOLS[name];
  if (exact !== undefined) return exact;
  const m = /^([a-z]{3,})([A-Z])$/.exec(name);
  if (m) {
    const head = SYMBOLS[m[1]!] ?? EXTRA_SYMBOLS[m[1]!];
    if (head !== undefined && head.length === 1) return head + m[2];
  }
  return undefined;
}

/** Explicit LaTeX remnants only. Anything else is left exactly as written. */
function normalizeLatex(input: string): string {
  if (!input.includes("\\")) return input;
  // Whitespace inside a math region is not significant in TeX: close up letter-spaced formulas first.
  let s = input.replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner: string) => `\\(${collapseMathRegionSpaces(inner)}\\)`);
  s = s.replace(/\\\(|\\\)/g, "").replace(/\\left(?![A-Za-z])|\\right(?![A-Za-z])/g, "");
  s = s.replace(/\\cfrac(?![A-Za-z])/g, "\\frac");
  s = s.replace(/(?<!\\)\\[ ;]/g, " ").replace(/(?<!\\)\\[,!]/g, "");
  s = s.replace(/\\(?:rm|bf|it|mathit|mathsf)(?![A-Za-z])[ \t]*/g, "");
  s = s.replace(/\\mathbb\s*\{([A-Za-z])\}/g, (_m, c: string) => BLACKBOARD[c] ?? c);
  s = s.replace(/\\mathrm\{([^{}]*)\}/g, (_m, inner: string) => inner.replace(/~/g, ""));
  s = s.replace(/\\times(?![A-Za-z])/g, "×").replace(/\\cdot(?![A-Za-z])/g, "·");
  s = s.replace(/\^\{\\circ\}|\^\\circ(?![A-Za-z])/g, "°").replace(/\\circ(?![A-Za-z])/g, "°");
  // Explicit symbol words only (Greek letters, relations, arrows). Unknown commands stay as written.
  s = s.replace(/\\([A-Za-z]+)(?![A-Za-z])/g, (m, name: string) => symbolFor(name) ?? m);
  // Text-style wrappers: the braces only delimit upright text, so the content is shown as written (\text{29} -> 29).
  s = s.replace(/\\(?:text|textrm|textbf|mathbf|operatorname)\s*\{([^{}]*)\}/g, (_m, inner: string) => inner);
  s = s.replace(/\\imath(?![A-Za-z])/g, "ı").replace(/\\jmath(?![A-Za-z])/g, "ȷ");
  s = applyAccents(s);
  s = s.replace(/\\(?:q?quad)(?![A-Za-z])/g, " ");
  s = reduceStacked(s);
  // Isotope written subscript-first (`_{29}^{68}Cu`): show it as mass number then atomic number, like `^{68}_{29}Cu`.
  s = s.replace(/_\{(\d+)\}\^\{(\d+)\}(?=[A-Z])/g, "^{$2}_{$1}");
  // Empty script groups carry nothing (`H_{}`).
  s = s.replace(/[_^]\{\s*\}/g, "");
  // `\sqrt{x}` / `\sqrt[n]{x}` outside a laid-out expression (e.g. inside an exponent) -> `√x`, `√(x+1)`, `n√(x)`
  for (let guard = 0; guard < 8; guard++) {
    const m = /\\sqrt\s*(?:\[([^\[\]]*)\])?\s*\{/.exec(s);
    if (!m) break;
    const open = m.index + m[0].length - 1;
    const end = matching(s, open, "{", "}");
    if (end < 0) break;
    const body = s.slice(open + 1, end).trim();
    s = s.slice(0, m.index) + (m[1] !== undefined ? `${m[1]}√` : "√") + (/^[A-Za-z0-9.π]+$/.test(body) ? body : `(${body})`) + s.slice(end + 1);
  }
  for (let guard = 0; guard < 8; guard++) {
    const at = s.indexOf("\\frac{");
    if (at < 0) break;
    const aEnd = matching(s, at + 5, "{", "}");
    if (aEnd < 0 || s[aEnd + 1] !== "{") break;
    const bEnd = matching(s, aEnd + 1, "{", "}");
    if (bEnd < 0) break;
    const a = s.slice(at + 6, aEnd);
    const b = s.slice(aEnd + 2, bEnd);
    const wrap = (x: string) => (/^[A-Za-z0-9.]+(?:\^(?:\{[^{}\s]*\}|[-−+]?[A-Za-z0-9]+))?$/.test(x) ? x : `(${x})`);
    s = s.slice(0, at) + `${wrap(a)}/${wrap(b)}` + s.slice(bEnd + 1);
  }
  return s;
}

interface Exponent { content: string; display: string; length: number; charge?: boolean }

const ION_BASE = /(?:[A-Z][a-z]?\d*|\)|\]|\b[e])$/;

function parseExponent(s: string, p: number, before: string, leading: boolean): Exponent | null {
  const c = s[p];
  if (c === undefined) return null;
  if (c === "{") {
    const end = matching(s, p, "{", "}");
    if (end < 0) return null;
    let content = s.slice(p + 1, end).trim();
    if (/^\d*\s*[+\-−]$/.test(content)) content = content.replace(/\s+/g, "");
    if (content.includes("^") || /\s/.test(content)) return null;
    const display = mapAll(content, SUP);
    return display ? { content, display, length: end - p + 1 } : null;
  }
  if (c === "(") {
    const end = matching(s, p, "(", ")");
    if (end < 0 || end - p > 17) return null;
    const content = s.slice(p + 1, end);
    if (content.includes("^") || /\s/.test(content)) return null;
    const display = mapAll(content, SUP);
    return display ? { content, display, length: end - p + 1 } : null;
  }
  if (isSign(c)) {
    const n = s[p + 1];
    if (isDigit(n)) {
      let q = p + 1;
      while (isDigit(s[q])) q++;
      if (s[q] === "." && isDigit(s[q + 1])) return null; // decimal exponents are not representable
      const content = s.slice(p, q);
      return { content, display: mapAll(content, SUP)!, length: q - p };
    }
    if ((isLatin(n) || (n !== undefined && GREEK_EXP.test(n))) && !isAlnum(s[p + 2]) && !isSign(s[p + 2])) {
      const content = c + n;
      const display = mapAll(content, SUP);
      return display ? { content, display, length: 2 } : null;
    }
    // A bare sign is a charge when it closes an ion-looking base and is not the start of an operand.
    if (n === undefined || !(isAlnum(n) || n === "(")) {
      if (ION_BASE.test(before)) return { content: c, display: SUP[c]!, length: 1, charge: true };
    }
    return null;
  }
  if (isDigit(c)) {
    let q = p;
    while (isDigit(s[q])) q++;
    const digits = s.slice(p, q);
    const sign = s[q];
    if (isSign(sign) && !isAlnum(s[q + 1]) && s[q + 1] !== "(" && ION_BASE.test(before)) {
      const content = digits + sign;
      return { content, display: mapAll(content, SUP)!, length: q + 1 - p, charge: true };
    }
    return { content: digits, display: mapAll(digits, SUP)!, length: q - p };
  }
  if (isLatin(c) || GREEK_EXP.test(c)) {
    const n = s[p + 1];
    const display = mapAll(c, SUP);
    if (!display) return null;
    // Leading single letter as in ^nP_r / ^nC_r.
    if (leading && /[PC]/.test(n ?? "") && s[p + 2] === "_") return { content: c, display, length: 1 };
    // `3^x`, `e^x)`: only when the letter is the whole exponent and no sign follows directly (`PV^γ-1` is ambiguous).
    if (n !== undefined && (isAlnum(n) || isBangla(n) || isSign(n) || n === "(" || n === "^" || n === "_")) return null;
    return { content: c, display, length: 1 };
  }
  return null;
}

function parseSubscript(s: string, p: number): Exponent | null {
  const c = s[p];
  if (c === undefined) return null;
  if (c === "{") {
    const end = matching(s, p, "{", "}");
    if (end < 0) return null;
    const content = s.slice(p + 1, end).trim();
    if (/[\s^_]/.test(content)) return null;
    const display = mapAll(content, SUB);
    return display ? { content, display, length: end - p + 1 } : null;
  }
  if (isDigit(c)) {
    let q = p;
    while (isDigit(s[q])) q++;
    const content = s.slice(p, q);
    return { content, display: mapAll(content, SUB)!, length: q - p };
  }
  if (isLatin(c)) {
    const n = s[p + 1];
    const display = mapAll(c, SUB);
    if (!display || (n !== undefined && (isAlnum(n) || n === "_" || isBangla(n)))) return null;
    return { content: c, display, length: 1 };
  }
  return null;
}

/** `i^`, `j^`, `k^` as unit-vector hats: a lone letter (optionally after a coefficient) not followed by an operand. */
function isUnitVectorHat(s: string, caret: number): boolean {
  const letter = s[caret - 1];
  if (!letter || !/[ijk]/.test(letter)) return false;
  const before = s[caret - 2];
  if (isLatin(before) || isBangla(before)) return false;
  const n = s[caret + 1];
  if (n === undefined) return true;
  if (isSign(n)) {
    const after = s[caret + 2];
    return (after !== undefined && /[ijk]/.test(after) && s[caret + 3] === "^") || after === undefined || /\s/.test(after);
  }
  return !(isAlnum(n) || isBangla(n) || n === "{" || n === "(");
}

/** `{/}` is a stray grouping of one separator; `cos^{3}{x}` / `ln{y}` group a function argument. Sets like `{0}` are untouched. */
function unwrapBareGroups(s: string): string {
  if (!s.includes("{")) return s;
  return s
    .replace(/(?<![\^_])\{([/,|])\}/g, "$1")
    .replace(/\b(sin|cos|tan|cot|sec|csc|ln|log|exp)((?:\^\{?[-−]?\d+\}?|[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+)?)\{([^{}\s\\]{1,6})\}/g, "$1$2 $3");
}

export function hasMathMarkup(input: string): boolean {
  return input.includes("^") || input.includes("\\") || input.includes("_") || needsPlainNotation(input);
}

export function parseMathText(input: string): MathSegment[] {
  if (!hasMathMarkup(input)) return [{ kind: "text", source: input, display: input }];
  const s = unwrapBareGroups(normalizePlainNotation(normalizeLatex(input)));
  const out: MathSegment[] = [];
  let buf = "";
  const flush = () => { if (buf) { out.push({ kind: "text", source: buf, display: buf }); buf = ""; } };
  const before = () => out.map((x) => x.source).join("") + buf;

  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (ch === "^") {
      const prev = s[i - 1];
      const leading = prev === undefined || /[\s(\[=,:;"'“‘>]/.test(prev);
      if (isBangla(prev) && !/^(?:[-−+]?\d|\{)/.test(s.slice(i + 1))) { buf += ch; continue; }
      // Unit-vector hat: i^, j^, k^ standing alone as a symbol.
      if (isUnitVectorHat(s, i)) {
        buf = buf.slice(0, -1);
        flush();
        const letter = s[i - 1]!;
        out.push({ kind: "hat", source: letter + "^", display: (letter + "\u0302").normalize("NFC"), content: letter });
        continue;
      }
      const e = parseExponent(s, i + 1, before(), leading);
      if (e) {
        flush();
        out.push({ kind: "sup", source: s.slice(i, i + 1 + e.length), display: e.display, content: e.content, charge: e.charge, leading: leading && !isAlnum(prev) });
        i += e.length;
        continue;
      }
      const group = braceGroup(s, i + 1);
      if (group !== null) {
        buf += group.text === "" ? "" : /^[°′″.·]$/.test(group.text) ? group.text : `^(${group.text})`;
        i += group.length + 2;
        continue;
      }
      buf += ch;
      continue;
    }
    if (ch === "_") {
      const prev = s[i - 1];
      const baseOk = prev !== undefined && (isAlnum(prev) || /[}\])∫∑∏Σ\u0300-\u036F\u20D0-\u20FF]/.test(prev));
      const e = baseOk || /\^/.test(s[i - 1] ?? "") ? parseSubscript(s, i + 1) : null;
      if (e) {
        flush();
        out.push({ kind: "sub", source: s.slice(i, i + 1 + e.length), display: e.display, content: e.content });
        i += e.length;
        continue;
      }
      const group = braceGroup(s, i + 1);
      if (group !== null) {
        const limLike = /(?:lim|limsup|liminf|max|min|sup|inf)$/.test(buf);
        buf += group.text === "" ? "" : limLike ? `(${group.text})` : group.text.length === 1 ? `_${group.text}` : `_(${group.text})`;
        i += group.length + 2;
        continue;
      }
    }
    buf += ch;
  }
  flush();
  return out;
}

/** Display string with Unicode super/subscripts. Returns the input unchanged when nothing is recognised. */
export function formatMathText(input: string): string {
  if (!hasMathMarkup(input)) return input;
  return parseMathText(input).map((x) => x.display).join("");
}

type Lang = "bn" | "en";
const WORDS: Record<Lang, { power: string; sup: string; sub: string; hat: string; charge: string; plus: string; minus: string }> = {
  en: { power: "to the power of", sup: "superscript", sub: "subscript", hat: "hat", charge: "with charge", plus: "plus", minus: "minus" },
  bn: { power: "ঘাত", sup: "ঊর্ধ্বলিখ", sub: "নিম্নলিখ", hat: "হ্যাট", charge: "চার্জ", plus: "প্লাস", minus: "মাইনাস" }
};
const spokenSigns = (text: string, w: (typeof WORDS)[Lang]) =>
  text.replace(/[-−–]/g, ` ${w.minus} `).replace(/\+/g, ` ${w.plus} `).replace(/\s+/g, " ").trim();

/** Screen-reader text: powers, charges and subscripts are spelled out; plain text is unchanged. */
export function spokenMathText(input: string, lang: Lang = "en"): string {
  if (!hasMathMarkup(input)) return input;
  const w = WORDS[lang];
  const parts = parseMathText(input).map((seg) => {
    switch (seg.kind) {
      case "text": return seg.display;
      case "hat": return ` ${seg.content} ${w.hat} `;
      case "sub": return ` ${w.sub} ${seg.content} `;
      case "sup":
        if (seg.charge) return ` ${w.charge} ${spokenSigns(seg.content, w)} `;
        return seg.leading ? ` ${w.sup} ${spokenSigns(seg.content, w)} ` : ` ${w.power} ${spokenSigns(seg.content, w)} `;
    }
  });
  return parts.join("").replace(/\s+/g, " ").trim();
}
