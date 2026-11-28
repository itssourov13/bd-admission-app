export type QuestionCategory = "varsity" | "medical" | "engineering";
export type VerificationStatus = "verified" | "unverified" | "unknown" | "illustrative" | "unconfigured";

export interface QuestionSourceDocument {
  id: string;
  filename: string;
  title?: string | null;
  sha256?: string | null;
  sourceType: "pdf" | "image" | "structured-data" | "other";
  notes?: string | null;
}

export interface QuestionPackOption {
  id: string;
  text: string;
  order: number;
  /** Optional offline images for an image-based option; `text` may then be a short label or empty. */
  assetPaths?: string[];
}

export interface QuestionPackAppearance {
  paperId: string;
  questionNumber?: number | null;
  pageNumber?: number | null;
  sourceDocumentId?: string | null;
}

export interface QuestionPackItem {
  id: string;
  text: string;
  type: "single_choice" | "multiple_choice";
  category: QuestionCategory;
  subject?: string | null;
  topic?: string | null;
  options: QuestionPackOption[];
  correctOptionIds: string[] | null;
  /** Explicit source-key state when the PDF marks that no listed option is correct. */
  answerDisposition?: "no_correct_option";
  answerVerificationStatus: "verified" | "unverified" | "unknown";
  contentVerificationStatus: "verified" | "unverified";
  appearances: QuestionPackAppearance[];
  source: {
    documentId: string;
    pageNumber?: number | null;
    questionNumber?: number | null;
  };
  explanation?: string | null;
  /** Offline images shown with the question stem. */
  assetPaths?: string[];
  /** Offline images shown with the explanation (revealed with it). */
  explanationAssetPaths?: string[];
  /** Extraction / verification provenance notes. Persisted and exported verbatim; never shown as an official source. */
  extractionNote?: string | null;
  /** Where the explanation came from (e.g. "ai_generated"). */
  explanationSource?: string | null;
  /** Verification state of the explanation (e.g. "unverified"). */
  explanationVerification?: string | null;
}

export interface QuestionPackPaper {
  id: string;
  institutionId: string;
  category: QuestionCategory;
  year: number;
  academicSession?: string | null;
  unit?: string | null;
  title?: string | null;
}

export interface ExamSelectionConfig {
  /** Select a fixed number of subject sections from the listed choices. */
  mode: "select_subjects";
  subjects: string[];
  subjectCount: number;
  /** When present, draw exactly this many eligible questions from each selected subject. */
  questionsPerSubject?: number;
}

export interface QuestionPackExamRule {
  id: string;
  paperId: string;
  correctMarks?: number;
  incorrectPenalty?: number;
  unansweredMarks?: number;
  durationSeconds?: number;
  totalQuestions?: number;
  /** Official total marks for the MCQ component; does not imply per-question scoring is known. */
  totalMarks?: number;
  selectionConfig?: ExamSelectionConfig | null;
  verificationStatus: "verified" | "illustrative" | "unconfigured";
  sourceDocumentIds?: string[];
  sourceNote?: string | null;
}

export interface QuestionPack {
  schemaVersion: 1;
  /** Replaces active appearances for the papers in this pack inside the import transaction; preserves question rows and all user-owned history. */
  replaceExistingPaperContent?: boolean;
  /** Optional subset to replace when replaceExistingPaperContent is true; defaults to every paper in this pack. */
  replaceExistingPaperIds?: string[];
  batch: {
    id: string;
    category: QuestionCategory;
    description?: string | null;
    sourceDocumentIds: string[];
  };
  sourceDocuments: QuestionSourceDocument[];
  institutions: { id: string; code: string; name: string }[];
  papers: QuestionPackPaper[];
  examRules: QuestionPackExamRule[];
  questions: QuestionPackItem[];
}
