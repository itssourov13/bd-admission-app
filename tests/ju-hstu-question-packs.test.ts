import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { freshDb } from "./helpers.ts";
import { importQuestionPack } from "../src/services/importer.ts";
import { validateQuestionPack } from "../src/services/questionPackValidator.mjs";
import { countEligible, contentTotals, getPaperRule, listInstitutions, listPapers, listPaperQuestionIds } from "../src/repositories/content.ts";
import type { QuestionPack } from "../src/types/question-pack.ts";
import { planExam } from "../src/services/exam.ts";
import { contentData } from "./contentRoot.ts";

const packDirectory = contentData("question-packs");

function loadAllPacks(): { filename: string; pack: QuestionPack }[] {
  return readdirSync(packDirectory)
    .filter((filename) => filename.endsWith(".json"))
    .sort()
    .map((filename) => ({
      filename,
      pack: JSON.parse(readFileSync(join(packDirectory, filename), "utf8")) as QuestionPack
    }));
}

function targetPacks() {
  return loadAllPacks().filter(({ pack }) =>
    pack.institutions.some((institution) => institution.code === "JU" || institution.code === "HSTU") &&
    !pack.institutions.some((institution) => institution.code === "HSTU-U")
  );
}

test("JU and HSTU packs preserve Muse metadata, statuses, and globally unique references", () => {
  const entries = targetPacks();
  assert.equal(entries.length, 93);

  const questions = entries.flatMap(({ pack }) => pack.questions);
  const counts = {
    JU: { packs: 0, questions: 0, verified: 0, unverified: 0, unknown: 0, multipleChoice: 0 },
    HSTU: { packs: 0, questions: 0, verified: 0, unverified: 0, unknown: 0, multipleChoice: 0 }
  };
  const batches = new Set<string>();
  const papers = new Set<string>();
  const questionIds = new Set<string>();
  const sourceIds = new Set<string>();
  const ruleIds = new Set<string>();
  let warningCount = 0;
  let duplicateOptionQuestions = 0;
  let normalizedSharedSourceIds = 0;

  for (const { filename, pack } of entries) {
    const institution = pack.institutions[0];
    assert.ok(institution && (institution.code === "JU" || institution.code === "HSTU"), filename);
    const stats = counts[institution.code];
    stats.packs += 1;
    stats.questions += pack.questions.length;

    const validation = validateQuestionPack(pack);
    assert.equal(validation.valid, true, `${filename}: ${validation.errors.join("; ")}`);
    warningCount += validation.warnings.length;

    assert.ok(!batches.has(pack.batch.id), `duplicate batch id: ${pack.batch.id}`);
    batches.add(pack.batch.id);

    const declaredSourceIds = new Set(pack.sourceDocuments.map((source) => source.id));
    for (const source of pack.sourceDocuments) {
      assert.ok(!sourceIds.has(source.id), `source id is not globally unique: ${source.id}`);
      sourceIds.add(source.id);
      if (source.id.startsWith("udvash-ju-abswer-combined--")) normalizedSharedSourceIds += 1;
    }
    for (const sourceId of pack.batch.sourceDocumentIds) {
      assert.ok(declaredSourceIds.has(sourceId), `${filename}: batch source reference ${sourceId}`);
    }

    for (const paper of pack.papers) {
      assert.ok(!papers.has(paper.id), `duplicate paper id: ${paper.id}`);
      papers.add(paper.id);
    }
    for (const rule of pack.examRules) {
      assert.ok(!ruleIds.has(rule.id), `duplicate exam-rule id: ${rule.id}`);
      ruleIds.add(rule.id);
      const hstu2024 = institution.code === "HSTU" && pack.papers[0]?.academicSession === "2024-2025";
      const ju2024 = institution.code === "JU" && pack.papers[0]?.academicSession === "2024-2025" &&
        ["ju-a-2024-2025-set02", "ju-d-2024-2025-set12", "ju-d-2024-2025-set13"].includes(rule.paperId);
      if (hstu2024) {
        assert.equal(rule.verificationStatus, "verified", `${filename}: HSTU circular verifies the MCQ component total`);
        assert.equal(rule.totalMarks, 100, filename);
        assert.equal(rule.correctMarks, undefined, filename);
        assert.equal(rule.incorrectPenalty, undefined, filename);
        assert.equal(rule.unansweredMarks, undefined, filename);
        assert.equal(rule.totalQuestions, undefined, filename);
        assert.equal(rule.durationSeconds, undefined, filename);
      } else if (ju2024) {
        assert.equal(rule.verificationStatus, "verified", `${filename}: JU circular partially verifies the exam pattern`);
        assert.equal(rule.totalMarks, 80, filename);
        assert.equal(rule.totalQuestions, 80, filename);
        assert.equal(rule.durationSeconds, 3300, filename);
        assert.equal(rule.incorrectPenalty, 0.2, filename);
        assert.equal(rule.correctMarks, undefined, filename);
        assert.equal(rule.unansweredMarks, undefined, filename);
      } else {
        assert.equal(rule.verificationStatus, "unconfigured", `${filename}: no exact official rule was verified`);
      }
      for (const sourceId of rule.sourceDocumentIds ?? []) {
        assert.ok(declaredSourceIds.has(sourceId), `${filename}: rule source reference ${sourceId}`);
      }
    }

    for (const question of pack.questions) {
      assert.ok(!questionIds.has(question.id), `duplicate question id: ${question.id}`);
      questionIds.add(question.id);
      assert.ok(declaredSourceIds.has(question.source.documentId), `${filename}: source reference ${question.id}`);
      for (const appearance of question.appearances) {
        if (appearance.sourceDocumentId) {
          assert.ok(declaredSourceIds.has(appearance.sourceDocumentId), `${filename}: appearance source ${question.id}`);
        }
      }
      stats[question.answerVerificationStatus] += 1;
      if (question.type === "multiple_choice") stats.multipleChoice += 1;
      if (new Set(question.options.map((option) => option.text.trim())).size !== question.options.length) {
        duplicateOptionQuestions += 1;
      }
    }
  }

  assert.deepEqual(counts, {
    JU: { packs: 86, questions: 7253, verified: 7150, unverified: 96, unknown: 7, multipleChoice: 17 },
    HSTU: { packs: 7, questions: 293, verified: 282, unverified: 1, unknown: 10, multipleChoice: 0 }
  });
  assert.equal(questions.length, 7546);
  assert.ok(questions.every((question) => question.contentVerificationStatus === "verified"));
  assert.equal(warningCount, 140);
  assert.equal(duplicateOptionQuestions, 42);
  assert.equal(normalizedSharedSourceIds, 40);
  assert.equal(batches.size, 93);
  assert.equal(papers.size, 101);
  assert.equal(questionIds.size, 7546);
  assert.equal(ruleIds.size, 101);
  assert.equal(sourceIds.size, 180);
});

test("all current bundled question packs import transactionally, preserve eligibility, and re-import idempotently", async () => {
  const entries = loadAllPacks();
  const additions = targetPacks();
  assert.equal(entries.length, 182);
  assert.equal(additions.length, 93);

  const db = await freshDb();
  for (const { filename, pack } of entries) {
    const report = await importQuestionPack(db, pack);
    assert.equal(report.ok, true, `${filename}: ${report.errors.join("; ")}`);
  }

  const scalar = async (sql: string): Promise<number> =>
    Number((await db.getFirstAsync<{ n: number }>(sql))?.n ?? 0);
  assert.deepEqual(await contentTotals(db), { questions: 15295, eligible: 14284, institutions: 6 });
  assert.deepEqual({
    batches: await scalar("SELECT COUNT(*) AS n FROM question_batches"),
    papers: await scalar("SELECT COUNT(*) AS n FROM exam_papers"),
    rules: await scalar("SELECT COUNT(*) AS n FROM exam_rules"),
    unconfiguredRules: await scalar("SELECT COUNT(*) AS n FROM exam_rules WHERE verification_status = 'unconfigured'"),
    sources: await scalar("SELECT COUNT(*) AS n FROM source_documents"),
    appearances: await scalar("SELECT COUNT(*) AS n FROM question_appearances"),
    options: await scalar("SELECT COUNT(*) AS n FROM question_options"),
    verified: await scalar("SELECT COUNT(*) AS n FROM questions WHERE answer_status = 'verified'"),
    unverified: await scalar("SELECT COUNT(*) AS n FROM questions WHERE answer_status = 'unverified'"),
    unknown: await scalar("SELECT COUNT(*) AS n FROM questions WHERE answer_status = 'unknown'"),
    unverifiedContent: await scalar("SELECT COUNT(*) AS n FROM questions WHERE content_status = 'unverified'")
  }, {
    batches: 182,
    papers: 200,
    rules: 154,
    unconfiguredRules: 143,
    sources: 358,
    appearances: 15295,
    options: 62345,
    verified: 14595,
    unverified: 677,
    unknown: 23,
    unverifiedContent: 212
  });
  assert.equal((await countEligible(db, { institutionId: "ju" })), 6841);
  assert.equal((await countEligible(db, { institutionId: "hstu" })), 939);
  assert.equal(await scalar("SELECT COUNT(*) AS n FROM exam_rules WHERE total_marks = 100 AND verification_status = 'verified'"), 6);
  const partialRule = await getPaperRule(db, "hstu-a-2024-2025-shift-1");
  assert.equal(partialRule?.status, "verified");
  assert.equal(partialRule?.totalMarks, 100);
  assert.equal(partialRule?.correctMarks, null);
  assert.equal(partialRule?.incorrectPenalty, null);
  assert.equal(partialRule?.unansweredMarks, null);
  assert.equal(partialRule?.totalQuestions, null);
  assert.equal(partialRule?.durationSeconds, null);
  assert.equal(planExam("hstu-a-2024-2025-shift-1", partialRule).kind, "unavailable");

  const juPartialRule = await getPaperRule(db, "ju-a-2024-2025-set02");
  assert.equal(juPartialRule?.status, "verified");
  assert.equal(juPartialRule?.totalMarks, 80);
  assert.equal(juPartialRule?.totalQuestions, 80);
  assert.equal(juPartialRule?.durationSeconds, 3300);
  assert.equal(juPartialRule?.incorrectPenalty, 0.2);
  assert.equal(juPartialRule?.correctMarks, null);
  assert.equal(juPartialRule?.unansweredMarks, null);
  assert.deepEqual(planExam("ju-a-2024-2025-set02", juPartialRule), {
    kind: "paper", required: 80, durationSeconds: 3300, official: true
  });

  const institutions = await listInstitutions(db, "varsity");
  const ju = institutions.find((institution) => institution.code === "JU");
  const hstu = institutions.find((institution) => institution.code === "HSTU");
  const ru = institutions.find((institution) => institution.id === "ru");
  const cu = institutions.find((institution) => institution.id === "cu");
  assert.ok(ju, "JU must appear in the Varsity catalogue");
  assert.ok(hstu, "HSTU must appear in the Varsity catalogue");
  assert.ok(ru, "curated RU Science must appear in the Varsity catalogue");
  assert.ok(cu, "CU A Unit must appear in the Varsity catalogue");
  assert.deepEqual(
    { papers: cu.paperCount, questions: cu.questionCount, eligible: cu.eligibleCount, candidates: cu.reviewCandidateCount },
    { papers: 26, questions: 2558, eligible: 2185, candidates: 307 }
  );
  assert.deepEqual(
    { papers: ru.paperCount, questions: ru.questionCount, eligible: ru.eligibleCount, candidates: ru.reviewCandidateCount },
    { papers: 46, questions: 4249, eligible: 4144, candidates: 86 }
  );
  assert.equal(await scalar("SELECT COUNT(*) AS n FROM exam_rules WHERE paper_id IN (SELECT id FROM exam_papers WHERE institution_id = 'ru')"), 0);
  assert.deepEqual(
    { papers: ju.paperCount, questions: ju.questionCount, eligible: ju.eligibleCount },
    { papers: 94, questions: 7253, eligible: 6841 }
  );
  assert.deepEqual(
    { papers: hstu.paperCount, questions: hstu.questionCount, eligible: hstu.eligibleCount },
    { papers: 17, questions: 950, eligible: 939 }
  );

  const juPapers = await listPapers(db, { institutionId: "ju" });
  const hstuPapers = await listPapers(db, { institutionId: "hstu" });
  const cuPapers = await listPapers(db, { institutionId: "cu" });
  assert.equal(juPapers.length, 94);
  assert.equal(hstuPapers.length, 17);
  assert.equal(cuPapers.length, 26);
  assert.equal(cuPapers.reduce((sum, paper) => sum + paper.questionCount, 0), 2558);
  assert.equal(cuPapers.reduce((sum, paper) => sum + paper.eligibleCount, 0), 2185);
  assert.ok(cuPapers.every((paper) => paper.eligibleCount > 0), "CU papers must not trigger the provisional-only fallback");
  const cu2025Rule = await getPaperRule(db, "cu-a-2025-2026");
  assert.equal(cu2025Rule?.status, "verified");
  assert.equal(planExam("cu-a-2025-2026", cu2025Rule).kind, "unavailable", "partial CU subject-selection/scoring rules must not enable official Standard Exam");
  assert.equal(juPapers.reduce((sum, paper) => sum + paper.questionCount, 0), 7253);
  assert.equal(hstuPapers.reduce((sum, paper) => sum + paper.questionCount, 0), 950);
  assert.equal((await listPaperQuestionIds(db, "ju-a-2010-2011-set1", 100, 0)).length, 100);
  assert.equal((await listPaperQuestionIds(db, "hstu-a-2016-2017", 100, 0)).length, 26);

  for (const { filename, pack } of additions) {
    const report = await importQuestionPack(db, pack);
    assert.equal(report.ok, true, `${filename} re-import: ${report.errors.join("; ")}`);
    assert.equal(report.questions.inserted, 0, filename);
    assert.equal(report.questions.updated, 0, filename);
    assert.equal(report.questions.skipped, pack.questions.length, filename);
    if (pack.replaceExistingPaperIds?.length) {
      const replaced = pack.questions.flatMap((question) => question.appearances)
        .filter((appearance) => pack.replaceExistingPaperIds.includes(appearance.paperId)).length;
      const totalAppearances = pack.questions.reduce((count, question) => count + question.appearances.length, 0);
      assert.equal(report.appearances.inserted, replaced, filename);
      assert.equal(report.appearances.skipped, totalAppearances - replaced, filename);
    } else if (pack.replaceExistingPaperContent) {
      assert.equal(report.appearances.inserted, pack.questions.length, filename);
      assert.equal(report.appearances.skipped, 0, filename);
    } else {
      assert.equal(report.appearances.inserted, 0, filename);
      assert.equal(report.appearances.skipped, pack.questions.length, filename);
    }
  }

  assert.equal(await scalar("SELECT COUNT(*) AS n FROM questions"), 15295);
  assert.equal(await scalar("SELECT COUNT(*) AS n FROM question_appearances"), 15295);
});
