# Book reader, contents, progress and search

Status: implemented on branch `feat/ju-final-import-readiness-2026-11-29` (commits after `0519e4e`). Evolves the existing Library; no parallel navigation.

## Routes
| Route | Purpose |
| --- | --- |
| `app/library/book/[id].tsx` | Publication home. Books whose units carry a `role` (v15 hierarchy vocabulary) show subject cards with progress, Read/Continue, Search and Contents; legacy session books (RU-V) keep their drawers unchanged. |
| `app/library/read/[id].tsx` | Sequential reader. Params: `unit` (optional), `q` (optional question id). Without params it resumes from `book_reading_progress`, else the first leaf unit. |
| `app/library/search/[id].tsx` | Offline search. `id=all` searches every available book. Result tap opens the reader at the exact question. |

## Reader behaviour
- One unit (with its sub-units) at a time, in the book's own `content_unit_questions.position` order, 20 questions per page (lazy `onEndReached`), unit id list capped at 2,000.
- Each question: printed-page chip, source tag, "flagged in source" chip, bookmark, report, **Show answer & explanation** (explicit reveal), "source has no explanation" note, "not offered in practice or tests" note for `practice_gate='blocked'`.
- Answers stay provisional: the existing `QuestionCard` shows the source key only as an unverified hint (`showSourceKey`). Nothing here changes `answer_status`.
- Text size follows the global question-text-size setting (honoured by `MathText`); no separate reader scale exists.
- Previous/next chapter walks `leafSequence` (leaf units with questions). "Practice this chapter" reuses `/flash/setup` with the unit scope, so the practice pool rules (verified/open gate) apply unchanged.

## Contents (TOC)
`src/features/library/toc.ts` is pure and hierarchy-agnostic: `visibleTocRows` (expand/collapse, filter with auto-expanded ancestors, Bangla/English/code matching), `initialExpanded` (path to the current unit, else first root), `leafSequence`, `adjacentLeaves`, `breadcrumb`, `pageRangeLabel`, `resolveResume`. `TocPanel` renders it (full-screen modal, per-unit question count, printed page range, read progress).

### Contents interaction model (2026-12-03)
One rule for every row, for any hierarchy depth or vocabulary (`tocBodyAction` in `toc.ts`):

| Row | Body tap | Right side |
|---|---|---|
| Has nested content | Expands / collapses (never navigates) | Labelled **Open →** button opens it in the reader |
| Leaf | Opens it in the reader | Arrow icon |

A chevron always means *expand*; an arrow always means *go to the reader*. Branch rows show a filled disclosure circle with a right/down chevron, a "N sections" count (`TocRow.childCount`, direct children, vocabulary-neutral), a tinted background while expanded, and `accessibilityState.expanded` for screen readers. The current unit keeps its green tint plus a left accent bar, so "current" is never confused with "expanded". Indentation is `tocIndentLevel(depth)` (clamped, bad depth data tolerated). A one-line legend under the filter explains the two actions while the panel has expandable rows. Touch targets are >= 44dp (row body 56dp, Open button 40dp + hitSlop). Colours come from theme tokens only (light and dark).

Known limitation: while a filter is active, ancestors of matches are force-expanded, so tapping their body is a no-op until the filter is cleared (unchanged behaviour).

## Progress and resume
- `book_reading_progress` (v15): last unit/question/printed page, one row per book. Saved 700 ms after the first >=60% visible question changes.
- `book_question_seen` (**schema v16 `book_reader_activity`**): one row per opened question (first/last seen, view count). Drives per-unit and book progress (`getUnitProgress`, `getBookOverview`) and "recently read".
- Both tables have **no foreign keys**: a book update, purge or reinstall never deletes or blocks learner state. `getResumeTarget` validates against the current hierarchy: a missing unit means "not resumable"; a question no longer in the unit keeps the unit and drops the question.
- Seen counts only include questions that still belong to the book.

## Search (`src/repositories/bookSearch.ts`)
- FTS5 table `book_search(question_id, book_id UNINDEXED, body, expl, opts, loc)`, tokenizer `unicode61 remove_diacritics 0`, prefix 2/3/4. Created **lazily** (not in a migration, so a device without FTS5 still opens the app) plus `book_search_state(book_id, content_version, indexed_count)` for staleness.
- Indexed text: question stem, explanation, option text, unit title (English+Bangla) and source tag. Rebuilt per book when `content_version` or membership count changes; dropped inside `purgeBookContent`.
- Query: every token quoted and prefix-matched, tokens ANDed; ranking `bm25` with weights stem 10, explanation 4, options 1, location 2; snippets with highlight runs (trailing Bengali marks pulled into the highlight by `extendHits`).
- Fallback: LIKE scan when FTS is unavailable, errors, or finds nothing (mid-word substrings, formula fragments). The UI shows "Using basic search" in that mode.
- Blocked-gate records remain searchable (the reader flags them); only available (`bundled`/`installed`) books are searched.
- Real-data evidence: see CHANGELOG entry of the search commit (`scripts/dev/search-check.ts`).

## Tests
`tests/book-reader.test.ts`, `tests/book-search.test.ts`, `tests/schema-v15.test.ts` (updated for v16).
