// Pure, deterministic derivation of per-question verification status for the ASPECT Master QB conversion.
//
// Source of truth: Muse's extraction (README: "Answers from circled badges, triple-checked against the ASPECT Explanation
// and option text; the book is the source of truth."). Muse's JSONL has no per-question status field, so the status is
// derived here from Muse's per-question evidence only: the answer key, confidence.{stem,options,answer,explanation} and flags.
//
// Four independent axes are produced. None of them is derived from another:
//   answer      -> answerVerificationStatus      (is the printed key reliable?)
//   content     -> contentVerificationStatus     (are the stem/option texts faithful and readable?)
//   explanation -> explanationVerification       (separate metadata; never changes answer/content status)
//   practice    -> practiceGate/gateReasons      (independent safety exclusion; visuals live here, never in statuses)
//
// Default rule: a valid explicit A-E key that maps to an existing option with answer confidence high or medium is
// "verified" unless an answer-critical exception applies. "medium" alone is NOT an exception. Missing/none/invalid keys,
// low confidence, badge/answer conflicts, ambiguity and conflicting duplicate groups are exceptions and stay unverified.

/** Canonical rules shape; loaded from scripts/aspect-master-qb-rules.json ("statusRules"). */
export function compileRules(statusRules) {
  const rx = (list) => (list ?? []).map((p) => new RegExp(p));
  const answerFlagRules = (statusRules.answerExceptionFlags ?? []).map((e) => ({ re: new RegExp(e.pattern), reason: e.reason }));
  return {
    answerFlagRules,
    contentInclude: rx(statusRules.contentExceptionFlags),
    contentExclude: rx(statusRules.contentExceptionExclude),
    contentForce: rx(statusRules.contentExceptionForce),
    explanationDoubt: rx(statusRules.explanationDoubtFlags),
    gateExplanationDoubt: new Set(statusRules.gateExplanationDoubtFlags ?? []),
    lowConfidence: new Set(statusRules.lowConfidenceValues ?? ["low"]),
    verifiableConfidence: new Set(statusRules.verifiableAnswerConfidence ?? ["high", "medium"]),
    bookErrorReview: new Map(Object.entries(statusRules.possibleBookErrorReview ?? {}).map(([id, v]) => {
      if (!v || (v.scope !== "content" && v.scope !== "explanation") || typeof v.evidence !== "string" || !v.evidence.trim()) throw new Error(`possibleBookErrorReview[${id}] needs scope "content"|"explanation" and an evidence string`);
      return [id, v];
    }))
  };
}

/** True for the flag family Muse uses when it doubts what the book itself prints (possible_book_error and its suffixed variants). */
const isBookErrorFlag = (f) => /^possible_book_error/.test(f);

const nfc = (s) => (s ?? "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

/** Groups of records with the same stem and options but different keys; every member is an exception. */
export function findConflictingKeyIds(rows) {
  const groupKey = (r) => `${nfc(r.stem)}|${Object.keys(r.options).sort().map((k) => nfc(r.options[k])).join("|")}`;
  const groups = new Map();
  for (const r of rows) { const k = groupKey(r); (groups.get(k) ?? groups.set(k, []).get(k)).push(r); }
  const ids = new Set();
  for (const g of groups.values()) if (g.length > 1 && new Set(g.map((x) => String(x.answer))).size > 1) g.forEach((x) => ids.add(x.id));
  return ids;
}

export function classifyKey(record) {
  const keys = Object.keys(record.options ?? {});
  const a = record.answer;
  if (a === "none") return "none_correct";
  if (typeof a === "string" && /^[A-E]$/.test(a)) return keys.includes(a) ? "keyed" : "invalid_ref";
  return "missing";
}

const uniq = (xs) => [...new Set(xs)];

/**
 * @param record a Muse source record
 * @param ctx { rules: compileRules(...), conflictIds: Set<string>, visualRoles?: string[]|null }
 * @returns the four axes plus the exact reasons behind every non-default decision.
 */
export function deriveQuestionStatus(record, ctx) {
  const { rules, conflictIds } = ctx;
  const flags = record.flags ?? [];
  const conf = record.confidence ?? {};
  const keyState = classifyKey(record);

  // ---- answer axis -------------------------------------------------------------------------------------------
  const answerReasons = [];
  if (keyState === "none_correct") answerReasons.push("no_correct_option");
  else if (keyState === "missing") answerReasons.push("no_key");
  else if (keyState === "invalid_ref") answerReasons.push("invalid_key_reference");
  if (conf.answer == null) answerReasons.push("answer_confidence_missing");
  else if (rules.lowConfidence.has(conf.answer)) answerReasons.push("low_answer_confidence");
  else if (!rules.verifiableConfidence.has(conf.answer)) answerReasons.push("answer_confidence_unrecognised");
  // possible_book_error means Muse doubts something the book prints. It is an ANSWER exception only when the printed key may be what is
  // wrong. A reviewed record (rules.possibleBookErrorReview) had its key re-derived as correct for the question as printed, with the
  // book error confined to the stem/option text or the printed explanation; its concern then lives on the content/explanation axis.
  const bookErrorReview = flags.some(isBookErrorFlag) ? rules.bookErrorReview.get(record.id) ?? null : null;
  for (const f of flags) for (const r of rules.answerFlagRules) if (r.re.test(f) && !(r.reason === "possible_book_error" && bookErrorReview)) answerReasons.push(r.reason);
  if (conflictIds.has(record.id)) answerReasons.push("conflicting_key");
  const answerExceptions = uniq(answerReasons);
  const answerVerificationStatus = answerExceptions.length === 0 ? "verified" : "unverified";

  // ---- content axis (stem/option text fidelity only) -------------------------------------------------------
  const contentReasons = [];
  for (const [k, label] of [["stem", "stem"], ["options", "options"]]) {
    if (conf[k] == null) contentReasons.push(`${label}_confidence_missing`);
    else if (rules.lowConfidence.has(conf[k])) contentReasons.push(`${label}_confidence_low`);
  }
  if (flags.some((f) => isContentDoubt(f, rules))) contentReasons.push("content_text_doubt_flag");
  const optionTexts = Object.values(record.options ?? {}).map((t) => nfc(String(t)));
  if (new Set(optionTexts).size < optionTexts.length) contentReasons.push("identical_options");
  const explanation = typeof record.explanation === "string" && record.explanation.trim() ? record.explanation : null;
  if ([record.stem, ...Object.values(record.options ?? {}), explanation ?? ""].some((t) => String(t).includes("\uFFFD"))) contentReasons.push("text_corrupt");
  // possible_book_error is also reported here: Muse doubts what the book prints, which can be the stem/options themselves.
  // A reviewed record whose book error is confined to the printed explanation does not make the stem/options unverified.
  if (bookErrorReview ? bookErrorReview.scope === "content" : flags.includes("possible_book_error")) contentReasons.push("possible_book_error");
  const contentExceptions = uniq(contentReasons);
  const contentVerificationStatus = contentExceptions.length === 0 ? "verified" : "unverified";

  // ---- explanation axis (metadata; never feeds answer/content status) -----------------------------------
  const explanationReasons = [];
  if (explanation) {
    if (conf.explanation != null && rules.lowConfidence.has(conf.explanation)) explanationReasons.push("explanation_confidence_low");
    if (flags.some((f) => rules.explanationDoubt.some((r) => r.test(f)))) explanationReasons.push("explanation_doubt_flag");
    if (bookErrorReview?.scope === "explanation") explanationReasons.push("possible_book_error");
  }
  const explanationVerification = explanation ? (explanationReasons.length === 0 ? "verified" : "unverified") : null;

  // ---- practice gate (independent) ---------------------------------------------------------------------------
  const gateReasons = [...answerExceptions, ...contentExceptions];
  if (flags.some((f) => rules.gateExplanationDoubt.has(f)) || bookErrorReview?.scope === "explanation") gateReasons.push("explanation_doubt");
  const visual = !!(record.figure || record.figure_note);
  const role = ctx.visualRoles ?? null;
  // A stem/option picture the app does not ship blocks practice; an explanation-only picture does not. Unknown role = needed.
  if (visual && !(Array.isArray(role) && role.length > 0 && role.every((x) => x === "explanation"))) gateReasons.push("visual_pending");
  const reasons = uniq(gateReasons);

  return {
    keyState, answerVerificationStatus, answerExceptions, contentVerificationStatus, contentExceptions,
    explanationVerification, explanationReasons: uniq(explanationReasons),
    practiceGate: reasons.length ? "blocked" : "open", gateReasons: reasons, visualDependent: visual,
    bookErrorReview: bookErrorReview ? { scope: bookErrorReview.scope, evidence: bookErrorReview.evidence } : null
  };
}

export function isContentDoubt(flag, rules) {
  if (rules.contentForce.some((r) => r.test(flag))) return true;
  if (!rules.contentInclude.some((r) => r.test(flag))) return false;
  return !rules.contentExclude.some((r) => r.test(flag));
}
