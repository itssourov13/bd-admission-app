import type { QuestionPackItem, QuestionSourceDocument } from "./question-pack.ts";
import type { BookContentType, BookLanguage, BookTargetCategory, BookVerification, LicenseStatus, PublisherKind, UnitKind } from "./domain.ts";

/**
 * Library pack: one publisher book (or question bank) with its unit tree and questions, installable without any
 * university paper. Questions reuse the shared question/option shape (so the whole practice engine works on them)
 * but have no paper appearances; membership is expressed through `unitIds`. The question order in `questions` is the
 * book's own printed order.
 *
 * A pack that carries questions MUST declare a licence under which the content may be shipped
 * (licensed | public_domain | owner_created). permission_pending / metadata_only packs may only carry metadata.
 */
export interface LibraryPackUnit {
  id: string;
  parentId?: string | null;
  kind: UnitKind;
  title: string;
  titleBn?: string | null;
  sortOrder: number;
  /** v2: publication vocabulary for the level (part, paper, subject, chapter, topic, subtopic, set, ...). */
  role?: string | null;
  /** v2: publisher's stable numbering, e.g. "PHY1-C01". */
  code?: string | null;
  /** v2: printed page range covered by the unit. */
  pageStart?: number | null;
  pageEnd?: number | null;
  /** v2: normalised subject key used for filters and subject tests. */
  subjectKey?: string | null;
}

/** v2: where a question came from. Raw values are kept as given; normalised display fields live on the question. */
export interface LibraryPackProvenance {
  sourceRef?: string | null;
  sourcePage?: number | null;
  sourceFilePage?: number | null;
  sourceTag?: string | null;
  sourceInstitution?: string | null;
  sourceYear?: number | null;
  subjectRaw?: string | null;
  subsection?: string | null;
  /** keyed = a key letter is printed; none_correct = source says no option is correct; missing = no usable key. */
  answerSourceState: "keyed" | "none_correct" | "missing";
  explanationState: "present" | "absent";
  /** Source review flags, verbatim. */
  flags: string[];
  /** Every institution/session the question was printed for. */
  sourceRefs?: { institution: string; examYear?: number | null; sessionLabel?: string | null }[];
  /** Anything else worth preserving (continuation pages, figure notes, remap hints); small JSON object. */
  extra?: Record<string, unknown> | null;
}

export interface LibraryPackTestTemplate {
  id: string;
  kind: "chapter" | "subject" | "full" | "model" | "custom";
  title: string;
  titleBn?: string | null;
  unitId?: string | null;
  subjectKey?: string | null;
  questionCount?: number | null;
  durationSeconds?: number | null;
  marking?: Record<string, unknown> | null;
  selection?: Record<string, unknown> | null;
  official?: boolean;
  sortOrder?: number;
}

export interface LibraryPackQuestion extends Omit<QuestionPackItem, "appearances" | "source"> {
  /** Units (chapter/section/test) this question belongs to; at least one. */
  unitIds: string[];
  /** v2 (required for schemaVersion 2): explicit practice decision derived by the conversion layer. */
  practiceGate?: "open" | "blocked";
  /** v2: why the gate is blocked (non-empty exactly when practiceGate is "blocked"). */
  gateReasons?: string[];
  /** v2: the source's own confidence in its printed key (informational). */
  answerConfidence?: "high" | "medium" | "low" | null;
  /** v2 (required for schemaVersion 2). */
  provenance?: LibraryPackProvenance;
  source: { documentId: string; pageNumber?: number | null; questionNumber?: number | null };
}

export interface LibraryPack {
  schemaVersion: 1 | 2;
  kind: "library";
  publisher: { id: string; slug: string; name: string; nameBn?: string | null; kind?: PublisherKind; description?: string | null; website?: string | null };
  book: {
    id: string;
    title: string;
    titleBn?: string | null;
    edition?: string | null;
    publicationYear?: number | null;
    subject?: string | null;
    language: BookLanguage;
    targetCategory: BookTargetCategory;
    contentType: BookContentType;
    verificationStatus: BookVerification;
    /** Monotonic integer; an installed higher version is never replaced by a lower one. */
    contentVersion: number;
    versionLabel?: string | null;
    sourceNote?: string | null;
    licenseStatus: LicenseStatus;
    licenseNote?: string | null;
    /** Optional catalogue metadata: lets any publisher's publication describe itself without UI changes. */
    authors?: string | null;
    description?: string | null;
    /** Series/collection name (kept separate from publisher, category and the publication itself). */
    collection?: string | null;
    /** External identifiers, e.g. { isbn: "..." }. */
    identifiers?: Record<string, string> | null;
    /** Exams/universities the content is relevant to. */
    examRelevance?: string[] | null;
    coverageNote?: string | null;
    /** Optional rights metadata (informational; licenseStatus/licenseNote above carry the status). */
    rightsHolder?: string | null;
    rightsReference?: string | null;
    /** ISO date YYYY-MM-DD. */
    rightsReviewedOn?: string | null;
  };
  sourceDocuments: QuestionSourceDocument[];
  units: LibraryPackUnit[];
  questions: LibraryPackQuestion[];
  /** v2: test definitions shipped with the publication. */
  tests?: LibraryPackTestTemplate[];
}
