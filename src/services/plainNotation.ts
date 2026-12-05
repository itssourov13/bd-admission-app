
/**
 * Conservative, display-only repair of *plain-text* scientific notation and chemical formulas that were captured with
 * their sub/superscripts as separate, space-delimited tokens (`Al 2 O 3`, `Fe 2+`, `4.0 × 10 -3`, `H B r` inside a
 * math region). Stored strings are never rewritten. Anything ambiguous is left exactly as written:
 *   - a token is only treated as a formula when every letter group parses as real element symbols;
 *   - a lone element + digit is a subscript only when the context confirms a formula (next token is another formula,
 *     a charge, a reaction arrow, closing punctuation, or - for H/N/O/F/Cl/Br/I - a Bangla word);
 *   - `10 -3` is an exponent only directly after a multiplication sign and only when the minus is attached to the digits
 *     (`3 × 10 - 6` stays a subtraction).
 */

const ELEMENTS = new Set(
  ("H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe " +
    "Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr").split(" ")
);
const SUB: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉" };
const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "−": "⁻", "–": "⁻" };
const sub = (d: string) => [...d].map((c) => SUB[c] ?? c).join("");
const sup = (d: string) => [...d].map((c) => SUP[c] ?? c).join("");
const DIATOMIC_BANGLA_OK = new Set(["H", "N", "O", "F", "Cl", "Br", "I"]);
const SINGLE_OK = new Set(["H", "N", "O", "F", "Cl", "Br", "I", "S", "P", "C"]);

/** Number of element symbols in a letters-only chunk (`HNO` -> 3), or null when it is not made of real elements. */
function elementCount(letters: string): number | null {
  const groups = letters.match(/[A-Z][a-z]?/g);
  if (!groups || groups.join("") !== letters) return null;
  let n = 0;
  for (const g of groups) {
    if (ELEMENTS.has(g)) { n++; continue; }
    // "Ca" style two-letter groups must be real; otherwise try splitting a lowercase tail off (never valid for us).
    return null;
  }
  return n;
}

/**
 * Formula word without brackets/digits (`Ca(OH)2` -> letters `CaOH`), or null. A leading coefficient or hydrate dot
 * (`2NH`, `.3H`) is allowed and ignored; subscript digits that are already Unicode (`CO₃`) count as digits.
 * `strong` marks a word that is unmistakably a formula on its own (two or more elements, or it carries a digit).
 */
function formulaLetters(word: string): { letters: string; count: number; strong: boolean } | null {
  const body = word.replace(/^[.·]?\d*(?=[A-Z(])/, "");
  if (!/^(?:[A-Z][a-z]?[\d₀-₉]*|\((?:[A-Z][a-z]?[\d₀-₉]*)+\)[\d₀-₉]*)+$/.test(body)) return null;
  const letters = body.replace(/[\d₀-₉()]/g, "");
  const count = elementCount(letters);
  return count === null ? null : { letters, count, strong: count >= 2 || /[\d₀-₉]/.test(body) };
}

const OPEN = /^[(\[<>=+,;]+/;
const CLOSE = /[)\],.;:]+$/;
function splitPunct(token: string): { open: string; core: string; close: string } {
  const open = OPEN.exec(token)?.[0] ?? "";
  let rest = token.slice(open.length);
  const close = CLOSE.exec(rest)?.[0] ?? "";
  rest = rest.slice(0, rest.length - close.length);
  return { open, core: rest, close };
}

const isArrowish = (t: string) => /^(?:→|⇌|↔|⟶|=|⇒|->)$/.test(t);
const isSignToken = (t: string) => /^[+\-−]$/.test(t);
const nextIsOpSep = (sep: string | undefined) => sep !== undefined && /^[ \t]*[<>=|]+[ \t]*$/.test(sep);
const isStateOrGroup = (t: string | undefined) => t !== undefined && /^\((?:g|aq|s|l)\)|^\([A-Z]/.test(t);
const isBoundaryToken = (t: string | undefined) =>
  t === undefined || /^[\u0980-\u09FF]/.test(t) || isArrowish(t) || isSignToken(t) || isStateOrGroup(t) || /^[)\],.;:]+$/.test(t);

export function needsPlainNotation(text: string): boolean {
  return /\d/.test(text) && (/[A-Z]/.test(text) || /10/.test(text));
}

/** Sub/superscript digits that were separated from their element by whitespace. */
function repairFormulas(text: string): string {
  if (!/[A-Z][a-z]?(?:\)?) \d/.test(text) && !/ [+\-−]( |$)/.test(text)) return text;
  const parts = text.split(/([ \t]*[<>=|]+[ \t]*|[ \t]+)/); // words at even indexes, separators at odd
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const word = parts[i]!;
    if (i % 2 === 1) { out.push(word); continue; }
    const { open, core, close } = splitPunct(word);
    const f = core ? formulaLetters(core) : null;
    const sep = parts[i + 1];
    const digitTok = parts[i + 2];
    // `Ca₃(PO₄) 2` : a parenthesised formula followed by its subscript
    if (open === "(" && close === ")" && f?.strong && sep === " " && digitTok !== undefined && /^\d$/.test(digitTok) && isBoundaryToken(parts[i + 3] === " " ? parts[i + 4] : parts[i + 3] === undefined ? undefined : "")) {
      out.push(word + sub(digitTok));
      i += 2;
      continue;
    }
    if (f && close === "" && sep === " " && digitTok !== undefined) {
      const dm = /^(\d{1,2})([+\-−]?)([)\],.;:]*)$/.exec(digitTok);
      if (dm) {
        const digits = dm[1]!;
        const sign = dm[2]!;
        const trail = dm[3]!;
        const nextSep = parts[i + 3];
        const nextTok = parts[i + 4];
        const nextCore = nextTok === undefined ? "" : splitPunct(nextTok).core;
        const nextFormula = nextSep === " " && nextTok !== undefined ? formulaLetters(nextCore) : null;
        const atEnd = nextTok === undefined || trail !== "" || nextSep === undefined || nextIsOpSep(nextSep);
        const nextIsBangla = nextTok !== undefined && /^[\u0980-\u09FF]/.test(nextTok);
        const nextIsConnector = nextTok !== undefined && (isArrowish(nextTok) || isSignToken(nextTok));
        // `(g)` `(aq)` state labels and `2-` style charges only ever follow a formula.
        const nextIsState = nextSep === " " && isStateOrGroup(nextTok);
        const nextIsClose = nextSep === " " && nextTok !== undefined && /^[)\]][,.;:]*$/.test(nextTok);
        const nextIsCharge = nextSep === " " && nextTok !== undefined && /^\d[+\-−]$/.test(nextTok);
        const afterNext = parts[i + 5] === undefined ? undefined : parts[i + 6];
        const chain = nextFormula !== null && parts[i + 5] === " " && afterNext !== undefined && /^\d{1,2}(?![\d.])/.test(afterNext);
        const lastEl = /[A-Z][a-z]?$/.exec(f.letters)?.[0] ?? "";
        if (sign !== "") {
          // `Fe 2+` -> Fe²⁺ (ion charge). Needs a real formula and a following boundary.
          if (atEnd || nextIsBangla || nextIsConnector || nextFormula || nextIsState || nextIsClose) {
            out.push(open + core + sup(digits + sign) + trail);
            i += 2;
            continue;
          }
        } else if (digits.length <= 2) {
          const multi = f.count >= 2;
          const ok = multi
            ? digits.length === 1 || nextFormula !== null || atEnd || nextIsState
            : (nextFormula !== null && digits.length === 1 && (SINGLE_OK.has(lastEl) || nextFormula.strong || chain)) ||
              (chain && digits.length === 2 && /^[CHNO]$/.test(lastEl) && /^[CHNOS]/.test(nextCore)) ||
              ((atEnd || nextIsConnector || nextIsState || nextIsCharge || nextIsClose) && SINGLE_OK.has(lastEl) && digits.length === 1) ||
              (nextIsBangla && DIATOMIC_BANGLA_OK.has(lastEl) && digits === "2");
          // `Tk 3790`, `N 36 × 1000`, `At 2 pm` etc. never reach here (not formulas, or context rejects them).
          if (ok) {
            let piece = open + core + sub(digits) + trail;
            i += 2;
            if (nextIsCharge && trail === "" && nextTok !== undefined) { piece += sup(nextTok); i += 2; }
            // Join with a directly following formula chunk (`Al₂ O₃` -> `Al₂O₃`) and tuck closing punctuation in.
            while (parts[i + 1] === " " && parts[i + 2] !== undefined && trail === "") {
              const nxt = parts[i + 2]!;
              const sp = splitPunct(nxt);
              if (sp.core === "" && sp.open === "" && /^[)\]]+$/.test(sp.close)) { piece += sp.close; i += 2; break; }
              if (sp.open === "" && formulaLetters(sp.core) && !/^\d/.test(sp.core)) {
                // peek: only join when this chunk is itself followed by a digit token we will convert, or is clearly a chunk
                const after = parts[i + 4];
                const digitFollows = parts[i + 3] === " " && after !== undefined && /^\d{1,2}[)\],.;:]*$/.test(after);
                const bareEnds = isBoundaryToken(parts[i + 3] === " " ? parts[i + 4] : parts[i + 3] === undefined ? undefined : "");
                if (digitFollows || multi || formulaLetters(sp.core)?.strong || (!/[\d₀-₉]/.test(sp.core) && bareEnds)) { piece += sp.core; if (sp.close) piece += sp.close; i += 2; if (digitFollows) { piece += sub(/^\d{1,2}/.exec(after!)![0]); piece += after!.replace(/^\d{1,2}/, ""); i += 2; } continue; }
              }
              break;
            }
            out.push(piece);
            continue;
          }
        }
      }
    }
    // Lone charge sign after a formula (`H + + NO` -> H⁺ +): only when the next token is another sign/arrow/end.
    if (f && close === "" && sep === " " && digitTok !== undefined && isSignToken(digitTok)) {
      const after = parts[i + 4];
      const afterSep = parts[i + 3];
      if (after === undefined || afterSep === undefined || nextIsOpSep(afterSep) || isSignToken(after) || isArrowish(after) || isStateOrGroup(after)) {
        const lastEl = /[A-Z][a-z]?$/.exec(f.letters)?.[0] ?? "";
        if (f.count >= 2 || SINGLE_OK.has(lastEl) || lastEl === "" || (after !== undefined && isStateOrGroup(after))) {
          out.push(open + core + sup(digitTok));
          i += 2;
          continue;
        }
      }
    }
    out.push(word);
  }
  return out.join("");
}

/** `× 10 -3` (minus attached to the digits, directly after a multiplication sign) -> `× 10⁻³`. */
function repairScientific(text: string): string {
  if (!/10/.test(text)) return text;
  return text.replace(/((?:×|x|X|\*)[ \t]*10)[ \t]?([-−–])(\d{1,2})(?![\d]|\.\d)/g, (_m, head: string, sign: string, digits: string) => `${head}${sup(sign + digits)}`);
}

/** Display-only plain-text repair. Returns the input unchanged when nothing qualifies. */
export function normalizePlainNotation(text: string): string {
  if (!needsPlainNotation(text)) return text;
  return repairScientific(repairFormulas(text));
}

/**
 * Whitespace inside an explicit math region (`\( ... \)`) carries no meaning in TeX, so letter-spaced formulas
 * captured as `C H_{3} C H_{2} O H` are closed up: `CH_{3}CH_{2}OH`. Operators keep their spacing.
 */
export function collapseMathRegionSpaces(inner: string): string {
  let s = inner;
  // single lowercase letters spelling a word: `d i l u t e d` -> `diluted`
  s = s.replace(/(?<![A-Za-z\\])(?:[a-z] ){3,}[a-z](?![A-Za-z])/g, (m) => m.replace(/ /g, ""));
  // element second letter: `B r`, `N a`, `C l`
  s = s.replace(/(?<![A-Za-z\\])([A-Z])[ \t]+(?=[a-z](?![A-Za-z]))/g, "$1");
  // formula chunks: `H B`, `H_{3} C`, `) O`, `2 R`
  s = s.replace(/(?<=[A-Za-z0-9)\]}])[ \t]+(?=[A-Z(\[])/g, (m, offset: number, whole: string) => {
    const before = whole.slice(0, offset);
    // keep the space after a command word (`\mathrm {`, `\to X`) and after multi-letter lowercase words (`sin A`)
    if (/\\[A-Za-z]+$/.test(before) || /(?<![A-Za-z])[a-z]{2,}$/.test(before)) return m;
    return "";
  });
  return s;
}

/** English words that happen to be element symbols; `At 25°C`, `In 0.5 L` are never formulas. */
const ENGLISH_WORDS = new Set(["At", "In", "As", "No", "Be", "Co", "He", "Re", "Am", "Us", "Pa"]);

/**
 * What is still left after `normalizePlainNotation`: element-looking words directly followed by a bare 1-2 digit token
 * (`Cl 1 নম্বর`, `B 2`, `Cu 60`-like data). By construction these are the cases the normalizer refused for lack of
 * context, so they are review candidates, not confirmed defects. Plain words (`Tk 290`) never parse as elements.
 */
export function findSpacedFormulaCandidates(text: string): string[] {
  if (!needsPlainNotation(text)) return [];
  const parts = text.split(/([ \t]*[<>=|]+[ \t]*|[ \t]+)/);
  const hits: string[] = [];
  for (let i = 0; i + 2 < parts.length; i += 2) {
    if (parts[i + 1] !== " ") continue;
    const { core, close } = splitPunct(parts[i]!);
    if (close !== "" || core === "" || ENGLISH_WORDS.has(core)) continue;
    const f = formulaLetters(core);
    if (!f) continue;
    const dm = /^(\d{1,2})[+\-−]?[)\],.;:]*$/.exec(parts[i + 2]!);
    if (!dm) continue;
    const last = /[A-Z][a-z]?$/.exec(f.letters)?.[0] ?? "";
    if (f.count === 1 && dm[1]!.length === 2 && !/^[CHNO]$/.test(last)) continue; // `Cu 60`, `B 12 মাসে`: a value, not a subscript
    hits.push(`${core} ${parts[i + 2]}`);
  }
  return hits;
}
