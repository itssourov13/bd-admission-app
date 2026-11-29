#!/usr/bin/env node
// Converts the ASPECT Master QB 2026 source JSONL into a versioned, chunked Library book package (format 2).
// Deterministic: same source + same rules => byte-identical package. The source records are never modified; raw values
// are preserved in provenance and every derived status is computed by the explicit rules below (docs/library/BOOK_PACKAGE_FORMAT.md).
//
//   node scripts/build-book-package.mjs --source <aspect_questions.jsonl> --out <dir> [--source-zip-sha256 <hex>] [--rules <json>]
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compileRules, deriveQuestionStatus, findConflictingKeyIds } from "./lib/master-qb-status.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const source = opt("source");
const outDir = opt("out");
if (!source || !outDir) { console.error("usage: build-book-package.mjs --source <jsonl> --out <dir> [--source-zip-sha256 <hex>] [--rules <json>]"); process.exit(2); }
const rulesPath = resolve(opt("rules", join(here, "aspect-master-qb-rules.json")));
const rulesRaw = readFileSync(rulesPath);
const rules = JSON.parse(rulesRaw);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const sha8 = (s) => createHash("sha1").update(s).digest("hex").slice(0, 8);

const BOOK_ID = "aspect-varsity-solution-master-qb-science-2026";
const SOURCE_DOC = "src-aspect-master-qb-2026";
const CONTENT_VERSION = Number(opt("content-version", "3"));
// Owner-confirmed distribution permission (recorded in this project on 2026-11-29). This is a rights attestation only:
// it is independent of every verification status. Answer/content statuses come from Muse's per-question review evidence
// (scripts/lib/master-qb-status.mjs), never from the licence.
const RIGHTS_REVIEWED_ON = "2026-11-29";
const LICENSE_NOTE = `Owner confirmed on ${RIGHTS_REVIEWED_ON} that permission has been obtained to digitise, transcribe, structure, store, bundle and distribute the ASPECT Master QB publication inside BD Admission App. This confirms distribution rights only; it does not verify the printed answer keys or the book content.`;
const RIGHTS_REFERENCE = `Owner attestation recorded ${RIGHTS_REVIEWED_ON} (see docs/audits/ASPECT_MASTER_QB_IMPORT_AUDIT_2026-11-13.md and docs/audits/ASPECT_LIBRARY_UX_RUNTIME_AUDIT_2026-11-17.md). No written permission document is stored in the repository; the source does not identify a named rights holder, so none is recorded.`;
const nfc = (s) => (s ?? "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

const sourceBytes = readFileSync(source);
const rows = sourceBytes.toString("utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));

function subjectOf(raw) {
  let e = rules.subjects[raw];
  if (!e) throw new Error(`Unmapped subject value: ${raw}`);
  if (e.alias) e = rules.subjects[e.alias];
  return e;
}

// ---- institution / year parsing from free-form source tags (best effort; the raw tag is always kept) ----
const institutions = [...new Set(rows.map((r) => r.university))].filter((u) => rows.filter((r) => r.university === u).length >= 2).sort((a, b) => b.length - a.length);
function yearStart(token) {
  const m = /(\d{2,4})\s*-\s*(\d{2,4})/.exec(token);
  if (!m) return null;
  const y = Number(m[1]);
  if (m[1].length === 4) return y;
  return y <= 40 ? 2000 + y : 1900 + y;
}
function parseTag(tag, primary) {
  if (!tag) return [];
  const inner = tag.replace(/^\[/, "").replace(/\]$/, "");
  const refs = [];
  for (const token of inner.split(/,\s*(?=[A-Za-z])/)) {
    const code = institutions.find((c) => token.startsWith(c) && !/[A-Za-z]/.test(token[c.length] ?? ""));
    if (code) refs.push({ institution: code, examYear: yearStart(token), sessionLabel: token.trim() });
    else if (refs.length > 0) {
      const last = refs[refs.length - 1];
      last.sessionLabel = `${last.sessionLabel}, ${token.trim()}`;
      if (last.examYear == null) last.examYear = yearStart(token);
    }
  }
  if (refs.length === 0 && primary) refs.push({ institution: primary, examYear: yearStart(inner), sessionLabel: inner.trim() });
  return refs;
}

// ---- status / gate derivation (pure rules live in scripts/lib/master-qb-status.mjs) ----
const statusRules = compileRules(rules.statusRules);
const conflictIds = findConflictingKeyIds(rows);

const visualRoles = rules.visualRolesFile ? JSON.parse(readFileSync(resolve(dirname(rulesPath), rules.visualRolesFile), "utf8")) : {};

const derivedById = new Map();
function convertQuestion(r, subj, leafId) {
  const keys = Object.keys(r.options).sort();
  const options = keys.map((k, i) => ({ id: k.toLowerCase(), text: String(r.options[k]), order: i + 1 }));
  const a = r.answer;
  const d = deriveQuestionStatus(r, { rules: statusRules, conflictIds, visualRoles: visualRoles[r.id] ?? null });
  derivedById.set(r.id, d);
  const keyed = d.keyState === "keyed";
  const none = d.keyState === "none_correct";
  const answerSourceState = keyed ? "keyed" : none ? "none_correct" : "missing";
  const explanation = typeof r.explanation === "string" && r.explanation.trim() ? r.explanation : null;
  const flags = r.flags ?? [];
  const visual = d.visualDependent;
  const role = visualRoles[r.id] ?? null;
  const extra = {};
  if (r.confidence) extra.confidence = r.confidence;
  for (const k of ["university_block", "continued_from_pdf_page", "explanation_continues_to_pdf_page"]) if (r[k] != null) extra[k] = r[k];
  if (visual) extra.visual = { sourceFigure: !!r.figure, note: r.figure_note ?? null, roles: role };
  const exceptions = {};
  if (d.answerExceptions.length) exceptions.answer = d.answerExceptions;
  if (d.contentExceptions.length) exceptions.content = d.contentExceptions;
  if (d.explanationReasons.length) exceptions.explanation = d.explanationReasons;
  if (Object.keys(exceptions).length) extra.statusExceptions = exceptions;
  const refs = parseTag(r.source_tag, r.university);
  const seqNum = /(\d+)\D*$/.exec(r.seq ?? "");
  return {
    id: r.id, text: r.stem, type: "single_choice", category: "varsity", subject: subj.title, topic: r.topic, options,
    correctOptionIds: keyed ? [a.toLowerCase()] : none ? [] : null,
    ...(none ? { answerDisposition: "no_correct_option" } : {}),
    answerVerificationStatus: d.answerVerificationStatus, contentVerificationStatus: d.contentVerificationStatus,
    ...(d.explanationVerification ? { explanationVerification: d.explanationVerification } : {}),
    source: { documentId: SOURCE_DOC, pageNumber: r.printed_page ?? null, questionNumber: seqNum ? Number(seqNum[1]) : null },
    explanation,
    ...(r.figure_note ? { extractionNote: r.figure_note } : {}),
    unitIds: [leafId],
    practiceGate: d.practiceGate,
    gateReasons: d.gateReasons,
    answerConfidence: r.confidence?.answer ?? null,
    provenance: {
      sourceRef: r.seq ?? null, sourcePage: r.printed_page ?? null, sourceFilePage: r.pdf_page ?? null, sourceTag: r.source_tag ?? null,
      sourceInstitution: r.university ?? null, sourceYear: refs[0]?.examYear ?? null, subjectRaw: r.subject, subsection: r.subsection ?? null,
      answerSourceState, explanationState: explanation ? "present" : "absent", flags, sourceRefs: refs, extra
    }
  };
}

// ---- hierarchy: subject > paper > chapter > topic > subtopic (printed order of first appearance) ----
const units = new Map();
let sortOrder = 0;
function unit(id, parentId, kind, role, title, titleBn, extra = {}) {
  let u = units.get(id);
  if (!u) {
    u = { id, parentId, kind, role, title, titleBn: titleBn ?? null, sortOrder: ++sortOrder, ...extra, pageStart: null, pageEnd: null };
    units.set(id, u);
  } else if (u.parentId !== parentId) throw new Error(`Unit id collision with different parent: ${id}`);
  return u;
}
const touch = (u, page) => { if (page == null) return; u.pageStart = u.pageStart == null ? page : Math.min(u.pageStart, page); u.pageEnd = u.pageEnd == null ? page : Math.max(u.pageEnd, page); };

const questions = [];
const topicRunsSeen = new Set();
let noncontiguousTopicRuns = 0;
let lastLeaf = null;
for (const r of rows) {
  const subj = subjectOf(r.subject);
  const us = unit(`ms-${subj.key}`, null, "unit", "subject", subj.title, subj.titleBn, { code: subj.code, subjectKey: subj.key });
  const up = unit(`${us.id}-p${r.paper}`, us.id, "unit", "paper", `Paper ${r.paper}`, `${["", "১ম", "২য়"][r.paper] ?? r.paper} পত্র`, { code: `${subj.code}${r.paper}`, subjectKey: subj.key });
  const uc = unit(`${up.id}-c${r.chapter_no}`, up.id, "chapter", "chapter", `${r.chapter_no}. ${r.chapter}`, `${r.chapter_no}. ${r.chapter}`, { code: `${subj.code}${r.paper}-C${r.chapter_no}`, subjectKey: subj.key });
  const ut = unit(`${uc.id}-t${sha8(r.topic)}`, uc.id, "section", "topic", r.topic, r.topic, { subjectKey: subj.key });
  let leaf = ut;
  if (r.subsection) leaf = unit(`${ut.id}-s${sha8(String(r.subsection))}`, ut.id, "section", "subtopic", String(r.subsection), String(r.subsection), { subjectKey: subj.key });
  for (let u = leaf; u; u = u.parentId ? units.get(u.parentId) : null) touch(u, r.printed_page);
  if (lastLeaf !== leaf.id) { if (topicRunsSeen.has(leaf.id)) noncontiguousTopicRuns++; topicRunsSeen.add(leaf.id); lastLeaf = leaf.id; }
  questions.push(convertQuestion(r, subj, leaf.id));
}
const unitList = [...units.values()];

// ---- package files ----
rmSync(outDir, { recursive: true, force: true });
mkdirSync(join(outDir, "questions"), { recursive: true });
mkdirSync(join(outDir, "reports"), { recursive: true });
const files = [];
const emit = (rel, obj, kind) => {
  const body = Buffer.from(JSON.stringify(obj) + "\n", "utf8");
  writeFileSync(join(outDir, rel), body);
  files.push({ path: rel, kind, bytes: body.length, sha256: sha(body) });
};

const sourceZipSha = opt("source-zip-sha256", null);
const subjectCounts = {};
for (const q of questions) subjectCounts[q.subject] = (subjectCounts[q.subject] ?? 0) + 1;
const book = {
  schemaVersion: 2, kind: "library",
  publisher: { id: "pub-aspect", slug: "aspect", name: "ASPECT", nameBn: "অ্যাসপেক্ট", kind: "publisher" },
  book: {
    id: BOOK_ID, title: "ASPECT Varsity Solution — Master Question Bank (Science)", titleBn: "অ্যাসপেক্ট ভার্সিটি সলিউশন — মাস্টার প্রশ্নব্যাংক (বিজ্ঞান)",
    edition: "2026", publicationYear: 2026, subject: "Science", language: "bn", targetCategory: "varsity", contentType: "mixed",
    verificationStatus: "unverified", contentVersion: CONTENT_VERSION, versionLabel: `master-qb-2026.${CONTENT_VERSION}`,
    sourceNote: "Topic-wise university question bank with explanations, converted from the structured extraction of the printed book. Answer keys are the printed circled badges, checked by the extraction review against the explanations and option text; each question carries its own answer/content verification status, and records with a documented answer or text exception stay unverified and out of scored practice.",
    licenseStatus: "licensed", licenseNote: LICENSE_NOTE, rightsReference: RIGHTS_REFERENCE, rightsReviewedOn: RIGHTS_REVIEWED_ON,
    collection: "ASPECT", examRelevance: ["varsity"], coverageNote: "Printed pages 1-984; 11 printed pages are missing from the scan and printed page 417 was not extracted."
  },
  sourceDocuments: [{ id: SOURCE_DOC, filename: "Aspect_Varsity_Solution_Master_QB_FINAL_2026-11-22.zip", sha256: sourceZipSha, sourceType: "structured-data", notes: `aspect_questions.jsonl sha256 ${sha(sourceBytes)}` }],
  tests: [
    { id: "test-full-bank", kind: "full", title: "Full question bank practice", titleBn: "সম্পূর্ণ প্রশ্নব্যাংক অনুশীলন", official: false, sortOrder: 0 },
    ...["physics", "chemistry", "mathematics", "biology"].map((k, i) => ({ id: `test-subject-${k}`, kind: "subject", title: `${subjectOf({ physics: "Physics", chemistry: "Chemistry", mathematics: "Mathematics", biology: "Biology" }[k]).title} practice`, subjectKey: k, official: false, sortOrder: i + 1 }))
  ]
};
emit("book.json", book, "book");
emit("units.json", { units: unitList }, "units");
const perPart = rules.questionsPerPart ?? 500;
const parts = Math.ceil(questions.length / perPart);
for (let i = 0; i < parts; i++) emit(`questions/part-${String(i + 1).padStart(4, "0")}.json`, { part: i + 1, questions: questions.slice(i * perPart, (i + 1) * perPart) }, "questions");

// ---- reports ----
const tally = (f) => { const m = {}; for (const q of questions) for (const k of f(q)) m[k] = (m[k] ?? 0) + 1; return Object.fromEntries(Object.entries(m).sort((a, b) => b[1] - a[1])); };
const open = questions.filter((q) => q.practiceGate === "open").length;
const report = {
  generatedFrom: { sourceSha256: sha(sourceBytes), rulesSha256: sha(rulesRaw), statusModuleSha256: sha(readFileSync(join(here, "lib/master-qb-status.mjs"))), script: "scripts/build-book-package.mjs" },
  counts: { questions: questions.length, options: questions.reduce((n, q) => n + q.options.length, 0), units: unitList.length, parts, subjects: subjectCounts },
  subjectNormalisation: Object.fromEntries(Object.entries(rows.reduce((m, r) => { const k = `${r.subject}->${subjectOf(r.subject).title}`; m[k] = (m[k] ?? 0) + 1; return m; }, {}))),
  practiceGate: { open, blocked: questions.length - open, reasons: tally((q) => q.gateReasons) },
  answerSourceState: tally((q) => [q.provenance.answerSourceState]),
  verification: {
    answer: tally((q) => [q.answerVerificationStatus]),
    content: tally((q) => [q.contentVerificationStatus]),
    explanation: tally((q) => [q.explanationVerification ?? "absent"]),
    answerAndContentVerified: questions.filter((q) => q.answerVerificationStatus === "verified" && q.contentVerificationStatus === "verified").length,
    answerExceptionReasons: tally((q) => q.provenance.extra.statusExceptions?.answer ?? []),
    answerExceptionRecords: questions.filter((q) => q.answerVerificationStatus !== "verified").length,
    contentExceptionReasons: tally((q) => q.provenance.extra.statusExceptions?.content ?? []),
    contentExceptionRecords: questions.filter((q) => q.contentVerificationStatus !== "verified").length,
    explanationExceptionReasons: tally((q) => q.provenance.extra.statusExceptions?.explanation ?? []),
    answerConfidence: tally((q) => [q.answerConfidence ?? "none"]),
    stemConfidence: tally((q) => [q.provenance.extra.confidence?.stem ?? "none"]),
    optionsConfidence: tally((q) => [q.provenance.extra.confidence?.options ?? "none"]),
    explanationConfidence: tally((q) => [q.provenance.extra.confidence?.explanation ?? "none"]),
    answerKeyStateByConfidence: tally((q) => [`${q.provenance.answerSourceState}|${q.answerConfidence ?? "none"}|${q.answerVerificationStatus}`]),
    missingKey: questions.filter((q) => q.provenance.answerSourceState === "missing").length,
    noCorrectOption: questions.filter((q) => q.provenance.answerSourceState === "none_correct").length,
    scoredPoolCandidates: questions.filter((q) => q.answerVerificationStatus === "verified" && q.contentVerificationStatus === "verified" && q.practiceGate === "open" && q.correctOptionIds?.length === 1).length
  },
  visualDependency: {
    visualRecords: questions.filter((q) => q.provenance.extra.visual).length,
    visualPendingGate: questions.filter((q) => q.gateReasons.includes("visual_pending")).length,
    visualRecordsAnswerVerified: questions.filter((q) => q.provenance.extra.visual && q.answerVerificationStatus === "verified").length,
    visualRecordsContentVerified: questions.filter((q) => q.provenance.extra.visual && q.contentVerificationStatus === "verified").length,
    visualOnlyBlockedByVisual: questions.filter((q) => q.gateReasons.length === 1 && q.gateReasons[0] === "visual_pending").length
  },
  explanationState: tally((q) => [q.provenance.explanationState]),
  explanationAbsentWithoutSourceFlag: questions.filter((q) => q.provenance.explanationState === "absent" && !q.provenance.flags.some((f) => /no_explanation/.test(f))).length,
  conflictingKeyRecords: conflictIds.size,
  noncontiguousTopicRuns,
  visualRecords: questions.filter((q) => q.provenance.extra.visual).length,
  sourceRefsParsed: { questionsWithRefs: questions.filter((q) => q.provenance.sourceRefs.length).length, withYear: questions.filter((q) => q.provenance.sourceYear != null).length }
};
writeFileSync(join(outDir, "reports/conversion-report.json"), JSON.stringify(report, null, 2) + "\n");
files.push({ path: "reports/conversion-report.json", kind: "report", bytes: Buffer.byteLength(JSON.stringify(report, null, 2) + "\n"), sha256: sha(Buffer.from(JSON.stringify(report, null, 2) + "\n")) });

const manifest = {
  packageFormat: 2, packageId: `${BOOK_ID}@${CONTENT_VERSION}`, bookId: BOOK_ID, contentVersion: CONTENT_VERSION,
  schemaTarget: { libraryPack: 2, minDbVersion: 15 },
  rights: { licenseStatus: book.book.licenseStatus, distributable: book.book.licenseStatus === "licensed", reviewedOn: book.book.rightsReviewedOn, reference: book.book.rightsReference },
  generatedFrom: report.generatedFrom, counts: report.counts,
  files: files.filter((f) => f.kind !== "report"), reports: files.filter((f) => f.kind === "report")
};
writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(JSON.stringify({ out: resolve(outDir), packageId: manifest.packageId, ...report.counts, open, blocked: questions.length - open }, null, 1));
