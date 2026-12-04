import { licenseAllowsContent } from "../features/library/model.ts";
import { validateQuestionAssets } from "./assetRefs.mjs";

export interface LibraryValidation { valid: boolean; errors: string[]; warnings: string[] }

const ID = /^[A-Za-z0-9._:-]{1,80}$/;
const OPTION_ID = /^[A-Za-z0-9._-]{1,16}$/;
const LANGS = ["bn", "en", "mixed"];
const TARGETS = ["varsity", "medical", "engineering", "general"];
const CATEGORIES = ["varsity", "medical", "engineering"];
const CONTENT_TYPES = ["book", "question_bank", "model_test", "mixed"];
const VERIFICATION = ["verified", "unverified", "metadata_only"];
const LICENSES = ["licensed", "public_domain", "owner_created", "permission_pending", "metadata_only"];
const UNIT_KINDS = ["chapter", "unit", "section", "test"];
const PUBLISHER_KINDS = ["publisher", "coaching", "institution", "community"];
const MAX_ERRORS = 50;
const V2_QUESTION_KEYS = new Set(["id", "text", "type", "category", "subject", "topic", "options", "correctOptionIds", "answerDisposition", "answerVerificationStatus",
  "contentVerificationStatus", "source", "explanation", "assetPaths", "explanationAssetPaths", "extractionNote", "explanationSource", "explanationVerification",
  "unitIds", "practiceGate", "gateReasons", "answerConfidence", "provenance"]);
const GATE = ["open", "blocked"];
const CONFIDENCE = ["high", "medium", "low"];
const ANSWER_STATES = ["keyed", "none_correct", "missing"];
const TEST_KINDS = ["chapter", "subject", "full", "model", "custom"];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const nonEmpty = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

/**
 * Structural + legal validation of a library pack. Pure (no database). Errors block installation; warnings do not.
 * The licence gate is deliberate: content may only be installed when its licence status says it may be shipped.
 */
export interface LibraryValidator {
  /** Checks one chunk of questions against the head (units, source documents, ids seen so far). Memory is bounded by the chunk plus the id set. */
  addQuestions(chunk: readonly unknown[]): void;
  /** True once any error has been found, so a caller can stop reading further chunks. */
  hasErrors(): boolean;
  /** Runs the checks that need the whole picture (question count, tests) and returns the result. */
  finish(): LibraryValidation;
}

/** Validates a pack whose `questions` may be absent: feed them with addQuestions(), then call finish(). */
export function createLibraryValidator(pack: unknown): LibraryValidator {
  const errors: string[] = [];
  const warnings: string[] = [];
  const err = (m: string) => { if (errors.length < MAX_ERRORS) errors.push(m); };
  if (!isObj(pack)) { errors.push("Pack must be an object."); return { addQuestions() { /* nothing to check */ }, hasErrors: () => true, finish: () => ({ valid: false, errors, warnings }) }; }
  if (pack.schemaVersion !== 1 && pack.schemaVersion !== 2) err("schemaVersion must be 1 or 2.");
  const v2 = pack.schemaVersion === 2;
  if (pack.kind !== "library") err('kind must be "library".');

  const pub = pack.publisher;
  if (!isObj(pub)) err("publisher is required.");
  else {
    if (typeof pub.id !== "string" || !ID.test(pub.id)) err("publisher.id is invalid.");
    if (typeof pub.slug !== "string" || !/^[a-z0-9-]{1,60}$/.test(pub.slug)) err("publisher.slug must be lowercase letters, digits and hyphens.");
    if (!nonEmpty(pub.name)) err("publisher.name is required.");
    if (pub.kind !== undefined && !PUBLISHER_KINDS.includes(String(pub.kind))) err("publisher.kind is invalid.");
  }

  const book = pack.book;
  let bookOk = false;
  if (!isObj(book)) err("book is required.");
  else {
    bookOk = true;
    if (typeof book.id !== "string" || !ID.test(book.id)) err("book.id is invalid.");
    if (!nonEmpty(book.title)) err("book.title is required.");
    if (!LANGS.includes(String(book.language))) err("book.language is invalid.");
    if (!TARGETS.includes(String(book.targetCategory))) err("book.targetCategory is invalid.");
    if (!CONTENT_TYPES.includes(String(book.contentType))) err("book.contentType is invalid.");
    if (!VERIFICATION.includes(String(book.verificationStatus))) err("book.verificationStatus is invalid.");
    if (!LICENSES.includes(String(book.licenseStatus))) err("book.licenseStatus is invalid.");
    if (!Number.isInteger(book.contentVersion) || (book.contentVersion as number) < 1) err("book.contentVersion must be an integer >= 1.");
    if (book.publicationYear != null && (!Number.isInteger(book.publicationYear) || (book.publicationYear as number) < 1900 || (book.publicationYear as number) > 2100)) err("book.publicationYear is out of range.");
    for (const f of ["authors", "description", "collection", "coverageNote", "rightsHolder", "rightsReference", "rightsReviewedOn"] as const) {
      if (book[f] != null && typeof book[f] !== "string") err(`book.${f} must be a string.`);
    }
    if (typeof book.rightsReviewedOn === "string" && !/^\d{4}-\d{2}-\d{2}$/.test(book.rightsReviewedOn)) err("book.rightsReviewedOn must be YYYY-MM-DD.");
    if (book.identifiers != null) {
      const ids = book.identifiers as Record<string, unknown>;
      if (typeof ids !== "object" || Array.isArray(ids) || Object.values(ids).some((v) => typeof v !== "string")) err("book.identifiers must be an object of strings.");
    }
    if (book.examRelevance != null && (!Array.isArray(book.examRelevance) || (book.examRelevance as unknown[]).some((v) => typeof v !== "string"))) err("book.examRelevance must be an array of strings.");
  }

  const docs = Array.isArray(pack.sourceDocuments) ? pack.sourceDocuments : (err("sourceDocuments must be an array."), []);
  const docIds = new Set<string>();
  for (const d of docs as unknown[]) {
    if (!isObj(d) || typeof d.id !== "string" || !ID.test(d.id) || !nonEmpty(d.filename)) { err("A source document is missing a valid id or filename."); continue; }
    if (docIds.has(d.id)) err(`Duplicate source document id ${d.id}.`);
    docIds.add(d.id);
  }

  const units = Array.isArray(pack.units) ? pack.units : (err("units must be an array."), []);
  const unitIds = new Set<string>();
  const parents = new Map<string, string | null>();
  for (const u of units as unknown[]) {
    if (!isObj(u) || typeof u.id !== "string" || !ID.test(u.id)) { err("A unit has no valid id."); continue; }
    if (unitIds.has(u.id)) err(`Duplicate unit id ${u.id}.`);
    unitIds.add(u.id);
    if (!nonEmpty(u.title)) err(`Unit ${u.id} has no title.`);
    if (!UNIT_KINDS.includes(String(u.kind))) err(`Unit ${u.id} has an invalid kind.`);
    if (!Number.isInteger(u.sortOrder)) err(`Unit ${u.id} needs an integer sortOrder.`);
    if (v2) {
      for (const f of ["role", "code", "subjectKey"] as const) if (u[f] != null && typeof u[f] !== "string") err(`Unit ${u.id} ${f} must be a string.`);
      for (const f of ["pageStart", "pageEnd"] as const) if (u[f] != null && !Number.isInteger(u[f])) err(`Unit ${u.id} ${f} must be an integer.`);
    }
    parents.set(u.id, typeof u.parentId === "string" ? u.parentId : null);
  }
  for (const [id, parent] of parents) {
    if (parent !== null && !unitIds.has(parent)) err(`Unit ${id} references missing parent ${parent}.`);
    // Cycle check: walking up must terminate.
    let cursor: string | null = id; let steps = 0;
    while (cursor !== null && steps++ <= parents.size) cursor = parents.get(cursor) ?? null;
    if (cursor !== null) { err(`Unit ${id} is part of a parent cycle.`); break; }
  }

  const qIds = new Set<string>();
  let unverified = 0;
  let questionCount = 0;
  const checkQuestion = (q: unknown): void => {
    if (!isObj(q) || typeof q.id !== "string" || !ID.test(q.id)) { err("A question has no valid id."); return; }
    if (qIds.has(q.id)) err(`Duplicate question id ${q.id}.`);
    qIds.add(q.id);
    if (!nonEmpty(q.text)) err(`Question ${q.id} has no text.`);
    if (q.type !== "single_choice" && q.type !== "multiple_choice") err(`Question ${q.id} has an invalid type.`);
    if (!CATEGORIES.includes(String(q.category))) err(`Question ${q.id} has an invalid category.`);
    for (const m of validateQuestionAssets(q, `Question ${q.id}`)) err(m);
    const opts = Array.isArray(q.options) ? q.options : [];
    if (opts.length < 2) err(`Question ${q.id} needs at least two options.`);
    const optIds = new Set<string>(); const orders = new Set<number>(); const texts = new Set<string>();
    for (const o of opts as unknown[]) {
      if (!isObj(o) || typeof o.id !== "string" || !OPTION_ID.test(o.id) || !(nonEmpty(o.text) || (typeof o.text === "string" && Array.isArray(o.assetPaths) && o.assetPaths.length > 0)) || !Number.isInteger(o.order)) { err(`Question ${q.id} has an invalid option.`); continue; }
      if (optIds.has(o.id)) err(`Question ${q.id} repeats option id ${o.id}.`);
      if (orders.has(o.order as number)) err(`Question ${q.id} repeats an option order.`);
      optIds.add(o.id); orders.add(o.order as number);
      const norm = o.text.trim().toLowerCase();
      if (norm !== "" && texts.has(norm)) warnings.push(`Question ${q.id} has duplicate option text.`);
      texts.add(norm);
    }
    const correct = q.correctOptionIds;
    if (correct !== null && correct !== undefined) {
      if (!Array.isArray(correct) || correct.some((c) => typeof c !== "string" || !optIds.has(c))) err(`Question ${q.id} lists a correct option that does not exist.`);
      else if (q.type === "single_choice" && correct.length > 1) err(`Question ${q.id} is single_choice but lists several correct options.`);
    }
    if (q.answerVerificationStatus === "verified") {
      const none = q.answerDisposition === "no_correct_option";
      if (!none && (!Array.isArray(correct) || correct.length === 0)) err(`Question ${q.id} is answer-verified but has no correct option.`);
    } else if (q.answerVerificationStatus === "unverified" || q.answerVerificationStatus === "unknown") unverified++;
    else err(`Question ${q.id} has an invalid answerVerificationStatus.`);
    if (q.contentVerificationStatus !== "verified" && q.contentVerificationStatus !== "unverified") err(`Question ${q.id} has an invalid contentVerificationStatus.`);
    const qUnits = Array.isArray(q.unitIds) ? q.unitIds : [];
    if (qUnits.length === 0) err(`Question ${q.id} must belong to at least one unit.`);
    for (const uid of qUnits) if (typeof uid !== "string" || !unitIds.has(uid)) err(`Question ${q.id} references missing unit ${String(uid)}.`);
    if (!isObj(q.source) || typeof q.source.documentId !== "string" || !docIds.has(q.source.documentId)) err(`Question ${q.id} references a missing source document.`);
    if (v2) validateV2Question(q, err);
  };
  return {
    addQuestions(chunk) { for (const q of chunk) { questionCount++; checkQuestion(q); } },
    hasErrors: () => errors.length > 0,
    finish() {
  if (bookOk) {
    const b = book as Record<string, unknown>;
    const hasQuestions = questionCount > 0;
    if (hasQuestions && !licenseAllowsContent(b.licenseStatus as never)) {
      err("licenseStatus metadata_only means catalogue metadata only; a pack with questions needs another licenseStatus.");
    }
    // Rights information is informational: an unverified or pending licence is surfaced, never an error.
    if (b.licenseStatus === "permission_pending") warnings.push("Rights: licenseStatus is permission_pending; permission has not been verified (informational, not blocking).");
    if (hasQuestions && !nonEmpty(b.rightsHolder)) warnings.push("Rights: no rightsHolder recorded (informational, not blocking).");
    if (hasQuestions && b.verificationStatus === "metadata_only") err("A pack with questions cannot have verificationStatus metadata_only.");
    if (!hasQuestions && b.verificationStatus !== "metadata_only") warnings.push("Pack has no questions; it will be recorded as catalogue metadata only.");
    if (hasQuestions && (units as unknown[]).length === 0) err("A pack with questions needs at least one unit.");
  }

  if (v2) {
    const tests = pack.tests === undefined ? [] : pack.tests;
    if (!Array.isArray(tests)) err("tests must be an array.");
    else {
      const tIds = new Set<string>();
      for (const t of tests as unknown[]) {
        if (!isObj(t) || typeof t.id !== "string" || !ID.test(t.id) || !nonEmpty(t.title) || !TEST_KINDS.includes(String(t.kind))) { err("A test template is invalid."); continue; }
        if (tIds.has(t.id)) err(`Duplicate test id ${t.id}.`);
        tIds.add(t.id);
        if (t.unitId != null && (typeof t.unitId !== "string" || !unitIds.has(t.unitId))) err(`Test ${t.id} references a missing unit.`);
        for (const f of ["questionCount", "durationSeconds"] as const) if (t[f] != null && (!Number.isInteger(t[f]) || (t[f] as number) < 1)) err(`Test ${t.id} ${f} must be a positive integer.`);
      }
    }
  }
  if (unverified > 0) warnings.push(`${unverified} question(s) have unverified or unknown answers; they are practised only as provisional candidates.`);
  return { valid: errors.length === 0, errors, warnings };
    }
  };
}

/** Whole-pack validation (unchanged behaviour): the incremental validator fed with the pack's own questions. */
export function validateLibraryPack(pack: unknown): LibraryValidation {
  const v = createLibraryValidator(pack);
  if (!isObj(pack)) return v.finish();
  if (Array.isArray(pack.questions)) v.addQuestions(pack.questions);
  const r = v.finish();
  if (!Array.isArray(pack.questions)) { r.errors.unshift("questions must be an array."); r.valid = false; }
  return r;
}

/** schemaVersion 2 questions must state their practice decision and provenance explicitly; unknown fields are rejected, never dropped. */
function validateV2Question(q: Record<string, unknown>, err: (m: string) => void): void {
  for (const k of Object.keys(q)) if (!V2_QUESTION_KEYS.has(k)) err(`Question ${String(q.id)} has unknown field ${k}.`);
  if (!GATE.includes(String(q.practiceGate))) err(`Question ${String(q.id)} needs practiceGate open|blocked.`);
  const reasons = q.gateReasons;
  const hasReasons = Array.isArray(reasons) && reasons.length > 0 && reasons.every((r) => typeof r === "string" && r.length > 0);
  if (q.practiceGate === "blocked" && !hasReasons) err(`Question ${String(q.id)} is blocked without gateReasons.`);
  if (q.practiceGate === "open" && reasons != null && !(Array.isArray(reasons) && reasons.length === 0)) err(`Question ${String(q.id)} is open but lists gateReasons.`);
  if (q.answerConfidence != null && !CONFIDENCE.includes(String(q.answerConfidence))) err(`Question ${String(q.id)} has an invalid answerConfidence.`);
  const p = q.provenance;
  if (!isObj(p)) { err(`Question ${String(q.id)} needs provenance.`); return; }
  if (!ANSWER_STATES.includes(String(p.answerSourceState))) err(`Question ${String(q.id)} has an invalid provenance.answerSourceState.`);
  if (p.explanationState !== "present" && p.explanationState !== "absent") err(`Question ${String(q.id)} has an invalid provenance.explanationState.`);
  if (!Array.isArray(p.flags) || p.flags.some((f) => typeof f !== "string" || f.length === 0 || f.length > 120)) err(`Question ${String(q.id)} needs provenance.flags as strings.`);
  const hasExplanation = typeof q.explanation === "string" && q.explanation.trim().length > 0;
  if ((p.explanationState === "present") !== hasExplanation) err(`Question ${String(q.id)} explanationState disagrees with its explanation text.`);
  const correct = Array.isArray(q.correctOptionIds) ? q.correctOptionIds : null;
  const derived = correct && correct.length > 0 ? "keyed" : q.answerDisposition === "no_correct_option" ? "none_correct" : "missing";
  if (p.answerSourceState !== derived) err(`Question ${String(q.id)} answerSourceState disagrees with its key (${derived}).`);
  if (Array.isArray(p.sourceRefs)) for (const r of p.sourceRefs as unknown[]) if (!isObj(r) || !nonEmpty(r.institution)) err(`Question ${String(q.id)} has an invalid sourceRef.`);
  if (p.extra != null && (!isObj(p.extra) || JSON.stringify(p.extra).length > 4000)) err(`Question ${String(q.id)} provenance.extra must be a small object.`);
}
