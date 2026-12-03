/**
 * Explicit LaTeX word -> Unicode table shared by the structured layout (mathLayout) and the plain display path
 * (mathText). Unknown commands are never in this table: they stay exactly as written.
 */
export const SYMBOLS: Record<string, string> = {
  ge: "≥", geq: "≥", le: "≤", leq: "≤", ne: "≠", neq: "≠", approx: "≈", equiv: "≡", pm: "±", mp: "∓", infty: "∞",
  sum: "∑", prod: "∏", int: "∫", partial: "∂", nabla: "∇", to: "→", rightarrow: "→", leftarrow: "←", Rightarrow: "⇒",
  Leftrightarrow: "⇔", in: "∈", cup: "∪", cap: "∩", subset: "⊂", forall: "∀", exists: "∃", therefore: "∴",
  times: "×", cdot: "·", div: "÷", circ: "°", lbrace: "{", rbrace: "}", lt: "<", gt: ">", ldots: "…", cdots: "⋯", dots: "…",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", lambda: "λ",
  mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  sin: "sin", cos: "cos", tan: "tan", cot: "cot", sec: "sec", csc: "csc", log: "log", ln: "ln", lim: "lim", exp: "exp",
  max: "max", min: "min", det: "det"
};

/** Extra single-symbol words (chemistry / logic) used by plain-text display only. */
export const EXTRA_SYMBOLS: Record<string, string> = {
  rightleftharpoons: "⇌", leftrightarrow: "↔", longrightarrow: "⟶", longleftrightarrow: "⟷", oplus: "⊕", propto: "∝", parallel: "∥",
  prime: "′", degree: "°", angle: "∠", perp: "⊥", cup: "∪", cap: "∩", hbar: "ħ", ell: "ℓ", angstrom: "Å",
  emptyset: "∅", varnothing: "∅", mid: "|", vert: "|", lg: "lg", diagup: "/", bullet: "∙", AA: "Å", land: "∧", lor: "∨", neg: "¬",
  setminus: "∖", subseteq: "⊆", supset: "⊃", supseteq: "⊇", notin: "∉", ni: "∋"
};
