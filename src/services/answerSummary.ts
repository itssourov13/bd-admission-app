/**
 * Answer summary shown at the top of a revealed answer, before the explanation (ADR-053).
 *
 * Pure and React-free: derives the cue from the canonical option rows (`options[].isCorrect`) and the question's
 * answer-verification status, so it works identically for university packs and Library packages and never needs
 * "Ans:" text inside explanation strings. Answer verification stays the only axis consulted; content status,
 * explanation text and figures never change what the cue says.
 */
import type { TranslationKey } from "../i18n/translations";
import type { QuestionView } from "../types/domain";

export type AnswerSummary =
  /** Verified key: one or several correct option keys, in option order. */
  | { kind: "verified"; keys: string[]; plural: boolean }
  /** Verified record that explicitly lists no correct option. Never carries a letter. */
  | { kind: "none_correct" }
  /** Unverified source key, shown only where the surface already permits it. Never styled as verified. */
  | { kind: "source"; keys: string[] };

export interface AnswerSummaryOptions {
  /** The answer/explanation has been revealed. Nothing is derived before reveal. */
  reveal: boolean;
  /** Flash/exam review of unverified keys: a single-key source answer may be shown (provisional scoring). */
  provisionalScoring?: boolean;
  /** Library/book surfaces: an unverified source key (one or several) may be shown with its label. */
  showSourceKey?: boolean;
}

type SummaryQuestion = Pick<QuestionView, "type" | "answerStatus" | "options">;

/** Returns the answer cue to render, or null when nothing trustworthy can be said (unknown/missing/conflicting key). */
export function deriveAnswerSummary(question: SummaryQuestion, options: AnswerSummaryOptions): AnswerSummary | null {
  if (!options.reveal) return null;
  const keys = question.options.filter((o) => o.isCorrect).map((o) => o.key);
  if (question.answerStatus === "verified") {
    if (keys.length === 0) return { kind: "none_correct" };
    return { kind: "verified", keys, plural: keys.length > 1 || question.type === "multiple_choice" };
  }
  // Only an explicitly unverified source key may be shown. "unknown" never reveals a key, even if option rows exist.
  if (question.answerStatus === "unverified" && keys.length > 0) {
    if ((options.provisionalScoring && keys.length === 1) || options.showSourceKey) return { kind: "source", keys };
  }
  return null;
}

/** Upper-cased, comma-separated key list in option order, e.g. "A, C". */
export function formatAnswerKeys(keys: readonly string[]): string {
  return keys.map((k) => k.toUpperCase()).join(", ");
}

/** Translation key and parameters for a summary line. `keys` is the formatted key list (see formatAnswerKeys). */
export function answerSummaryLabel(summary: AnswerSummary, keys: string): { key: TranslationKey; params?: Record<string, string> } {
  switch (summary.kind) {
    case "none_correct": return { key: "question.answerNoneCorrect" };
    case "source": return { key: "question.sourceAnswerCandidate", params: { key: keys } };
    case "verified": return { key: summary.plural ? "question.answerPlural" : "question.answerSingle", params: { keys } };
  }
}
