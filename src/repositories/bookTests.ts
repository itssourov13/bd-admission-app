import type { SqlDb } from "../db/types.ts";
import { ELIGIBLE_SQL, REVIEW_CANDIDATE_SQL } from "./content.ts";

/**
 * Book test templates (docs/library/BOOK_READER.md). A template is only a preset over the EXISTING practice pool: it never
 * creates its own question list, so verification and practice-gate rules cannot be bypassed. `official` is carried through
 * verbatim and drives labelling; a historical question set is never presented as an official model test.
 */
export type TemplateKind = "chapter" | "subject" | "full" | "model" | "custom";
export interface BookTemplate {
  id: string;
  kind: TemplateKind;
  title: string;
  titleBn: string | null;
  official: boolean;
  /** Canonical `questions.subject` value this template resolves to in the book (null = whole book or unresolved). */
  subject: string | null;
  unitId: string | null;
  /** Questions the pool can really serve (verified+open, else provisional candidates; blocked never counted). */
  poolSize: number;
  provisional: boolean;
  /** Stored defaults; null = learner chooses in exam setup. */
  questionCount: number | null;
  durationSeconds: number | null;
  /** False when a subject template matches no subject present in the book. */
  resolved: boolean;
}

interface Row { id: string; kind: TemplateKind; title: string; title_bn: string | null; unit_id: string | null; subject_key: string | null; question_count: number | null; duration_seconds: number | null; official: number; sort_order: number }

export async function listBookTemplates(db: SqlDb, bookId: string): Promise<BookTemplate[]> {
  const rows = await db.getAllAsync<Row>("SELECT id, kind, title, title_bn, unit_id, subject_key, question_count, duration_seconds, official, sort_order FROM book_test_templates WHERE book_id = ? ORDER BY sort_order, id", [bookId]);
  if (rows.length === 0) return [];
  const counts = await db.getAllAsync<{ subject: string | null; e: number; c: number }>(
    `SELECT q.subject AS subject, COUNT(DISTINCT CASE WHEN ${ELIGIBLE_SQL} THEN q.id END) AS e, COUNT(DISTINCT CASE WHEN ${REVIEW_CANDIDATE_SQL} THEN q.id END) AS c
     FROM content_unit_questions cq JOIN questions q ON q.id = cq.question_id WHERE cq.book_id = ? GROUP BY q.subject`, [bookId]
  );
  const bySubject = new Map(counts.filter((x) => x.subject).map((x) => [x.subject!.normalize("NFC").toLowerCase(), x]));
  const pool = (e: number, c: number) => (e > 0 ? { poolSize: e, provisional: false } : { poolSize: c, provisional: c > 0 });
  const total = counts.reduce((a, x) => ({ e: a.e + Number(x.e), c: a.c + Number(x.c) }), { e: 0, c: 0 });
  return rows.map((r) => {
    let subject: string | null = null;
    let resolved = true;
    let p = pool(total.e, total.c);
    if (r.kind === "subject" && r.subject_key) {
      const hit = bySubject.get(r.subject_key.normalize("NFC").toLowerCase());
      subject = hit ? counts.find((x) => x === hit)!.subject : null;
      resolved = Boolean(hit);
      p = hit ? pool(Number(hit.e), Number(hit.c)) : { poolSize: 0, provisional: false };
    }
    return { id: r.id, kind: r.kind, title: r.title, titleBn: r.title_bn, official: r.official === 1, subject, unitId: r.unit_id, ...p, questionCount: r.question_count, durationSeconds: r.duration_seconds, resolved };
  });
}

/** How a template must be labelled: only a publisher-declared official model paper may say so. */
export function templateLabelKind(t: Pick<BookTemplate, "official" | "kind">): "official_model" | "practice" {
  return t.official && t.kind === "model" ? "official_model" : "practice";
}

/** Exam-setup scope for a template (shared practice scope; the pool rules live in the existing engine). */
export function templateScope(t: Pick<BookTemplate, "subject" | "unitId">, bookId: string): { bookId: string; subject?: string; unitId?: string } {
  return { bookId, ...(t.subject ? { subject: t.subject } : {}), ...(t.unitId ? { unitId: t.unitId } : {}) };
}
