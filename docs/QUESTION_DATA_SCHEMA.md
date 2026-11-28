# Question-pack data schema — version 1

This document describes the implemented JSON contract used to import historical admission question batches. A pack is data input, not application code. The repository has a validator and transactional importer; the build pipeline compiles validated packs into a generated SQLite seed asset and a compact manifest for startup synchronization.

## Top-level shape

A QuestionPack has schemaVersion: 1 and these fields:

| Field | Meaning |
|---|---|
| schemaVersion | Required integer. The current supported version is 1. |
| replaceExistingPaperContent | Optional boolean. When `true`, the importer transactionally replaces active appearances for only the paper IDs declared in this pack. It does not delete question rows or bookmarks/session history. |
| replaceExistingPaperIds | Optional array of paper IDs declared in this pack. Requires replaceExistingPaperContent=true; IDs must be unique and non-empty. When supplied, only these paper appearances are replaced. This supports packs that reference a shared canonical paper while owning only a subset of its appearances. |
| batch | Required stable batch ID, category, optional description and source-document ID list. |
| sourceDocuments | Required array of source metadata records. |
| institutions | Required array of institution IDs, codes and display names. |
| papers | Required array of institution-linked paper/year/session/unit metadata. |
| examRules | Required array; it may be empty. Rules can carry scoring/duration metadata and verification state. |
| questions | Required array; it may be empty for a structurally valid pack. |

The validator checks the schema version, identifiers, relationships, options, correct-answer references, appearances and rule status before an import can proceed. Invalid packs must be corrected before being indexed.

## Source documents

Each source document requires:

- id: stable ID used by references in the same pack.
- filename: source filename.
- sourceType: pdf, image, structured-data or other.

Optional metadata includes title, sha256 and notes. Preserve the original supplied PDF and its filename. A hash is useful for identifying the immutable source copy, but must represent the actual file.

## Institutions and papers

Each institution has id, code and name. Use a stable institution ID and a unique institution code.

Each paper has id, institutionId, category, and numeric year. category is varsity, medical or engineering. Optional fields are academicSession, unit and title.

institutionId must reference a declared institution. Keep each paper/year/unit/session identity and official naming traceable to the supplied source rather than guessing missing metadata.

## Exam rules and score provenance

Each rule requires id, paperId and verificationStatus. The status is verified, illustrative or unconfigured. Optional values include `correctMarks`, `incorrectPenalty`, `unansweredMarks`, `durationSeconds`, `totalQuestions`, `totalMarks`, `selectionConfig`, `sourceDocumentIds` and `sourceNote`. `totalMarks` is the official total of the relevant MCQ component and is not a substitute for the per-question scoring components.

Exam patterns vary by institution and by paper/year/session/unit; do not assume all universities use the same number of questions or duration. A 100-question RU exam is not a template for another institution that uses 80 or 60 questions. Attach each rule to the correct paper record and retain the official source document or an auditable source note. The runtime consumes an exact paper's own question count and duration only when both are present and usable. It does not substitute the generic defaults for an exact paper. The 100-question/60-minute default is reserved for general all-catalogue practice; explicitly selected Custom Practice is unscored and is not an official-format simulation.

Schema v1 does not model section-wise question quotas or separate per-section timers as first-class fields. If an official pattern requires those constraints, preserve the source details and extend/version the pack contract and runtime before claiming it is supported; do not silently ignore those constraints.

- `verificationStatus: "verified"` means the declared fact(s) have been verified against their cited source; it does not imply every optional field is known. A partial verified rule may contain `totalMarks` while leaving question count, duration or scoring values unset.
- A complete numeric score requires all three explicit scoring values: `correctMarks`, `incorrectPenalty` and `unansweredMarks`. Never replace an absent component with zero.
- Keep supporting source-document references or a note so the rule can be audited.
- Unknown or unverified rules must not be promoted to official rules.
- An illustrative rule is never to be presented as an official institution marking scheme.
- Verify question count, duration and scoring for the exact paper/year/session/unit from an official source; never infer one institution's pattern from another's.

## Question records

Each question requires id, text, type, category, options, correctOptionIds, answerVerificationStatus, contentVerificationStatus, appearances and source. Optional `answerDisposition` preserves a verified source-key state that does not identify any listed option.

- type: single_choice or multiple_choice.
- category: varsity, medical or engineering.
- subject and topic are optional.
- Each option has id, text and a numeric order. Preserve the original option order; do not assume every paper uses exactly four options.
- correctOptionIds is an array of option IDs or null. Verified single-choice questions normally point to exactly one existing option. A verified source marker meaning no listed option is correct is represented by `correctOptionIds: []` and `answerDisposition: "no_correct_option"`; do not invent an option or key. Verified multiple-choice questions can point to two or more existing option IDs.
- `answerDisposition`: optional; currently `no_correct_option` means the verified source marker explicitly says none of the listed choices is correct. In that case `correctOptionIds` must be an empty array and the question remains verified, but it is not eligible for the existing single-choice practice pool.
- `answerVerificationStatus`: verified, unverified or unknown.
- `contentVerificationStatus`: verified or unverified.
- appearances records each paper where the question appeared. Each appearance requires paperId and may include questionNumber, pageNumber and sourceDocumentId.
- source requires documentId and may include pageNumber and questionNumber.
- explanation and local assetPaths are optional.

Question, option, appearance, paper and source IDs must be stable within the batch and all references must resolve. Preserve multiple verified appearances of a question. Similar wording alone is not grounds to deduplicate or merge question records.

## Which questions are eligible for practice?

Current implementation: the scored Flash/Standard practice pool supports both **single-choice** and **multiple-choice** questions when the answer and content are verified, there are at least two options, and the correct-option count matches the question type. A multiple-choice submission is graded by exact set: missing a correct option or selecting an extra option makes the response incorrect. Verified no-correct-option records are never scored. The provisional review-candidate pool remains single-choice only; unverified multiple-choice items are browse-only until their full correct set is confirmed.

A missing or uncertain answer must remain missing/uncertain. Never infer an official answer from memory or from an unverified key.

## Synthetic structure example

The example below shows shape only; it is not a historical admission question:

    {
      "schemaVersion": 1,
      "batch": {
        "id": "batch-example-not-historical",
        "category": "varsity",
        "sourceDocumentIds": ["source-example"]
      },
      "sourceDocuments": [
        {
          "id": "source-example",
          "filename": "example.pdf",
          "sourceType": "pdf"
        }
      ],
      "institutions": [
        {
          "id": "fictional-institution",
          "code": "TEST",
          "name": "Fictional Test Institution"
        }
      ],
      "papers": [
        {
          "id": "fictional-paper",
          "institutionId": "fictional-institution",
          "category": "varsity",
          "year": 2025
        }
      ],
      "examRules": [],
      "questions": []
    }

This is a synthetic structural example with an intentionally empty question list. Do not ship it as historical content.

## Import and update semantics

1. Validate the pack before import; validation errors must block the import.
2. Import content and source relationships transactionally.
3. Report meaningful inserted/updated/skipped/rejected counts and keep validation warnings visible for review.
4. Re-importing the same pack must be idempotent and must not duplicate questions or source appearances.
5. For a deliberate paper-bank replacement, set `replaceExistingPaperContent: true`; active appearances for only the pack's declared papers are cleared inside the same transaction before new appearances are inserted.
6. Replacement preserves question rows and all user-owned bookmarks, sessions, answers and result history. Questions no longer present in the replacement remain available to FK-backed historical records but are no longer in the active paper catalogue, global browse totals, or practice pools because active catalogue queries require a current paper appearance.
7. A write failure must roll back the batch instead of leaving partial content.

See QUESTION_IMPORT_WORKFLOW.md for the operational process, pack-index command and required human review steps.
