# ASPECT Master QB 2026 — Publication Browse and Contents UX Audit

**Audit date:** 2026-12-03 (Asia/Dhaka)
**Status:** Audit complete; application implementation unchanged at audit time. **Resolved afterwards** — see `docs/ARCHITECTURE.md` ("resolved") and `docs/CHANGELOG.md` 2026-12-03 implementation entry.
**Repository:** `feat/ju-final-import-readiness-2026-11-29` at `09af9fd` (`docs(test): record complete root suite results`)
**Audit mode:** Read-only source inspection, supplied screenshot review, focused existing-test review/execution

## 1. Executive summary

Both owner observations are confirmed.

| ID | Observation | Audit result | Scope |
|---|---|---|---|
| BRW-01 | Tapping the already-selected subject in a book's Browse All Questions screen leaves the screen on an endless loading state | **Confirmed — state-transition defect** | Shared Browse screen; affects book scopes and paper scopes, not only ASPECT Master QB |
| TOC-01 | Users may not understand that the small left chevron opens nested Contents; tapping the section title instead opens that section in the reader | **Confirmed — affordance/action ambiguity** | Shared Library `TocPanel`; affects structured publications using the generic hierarchy |

The supplied screenshots show the Contents interaction but do not show the Browse loading defect. BRW-01 is confirmed from the owner's reported reproduction and the source state/effect path; it was not independently reproduced on a physical device during this audit.

No fix, application-source edit, content edit, schema migration, dependency change, version bump, APK build, or deployment was performed.

## 2. Scope and evidence examined

### Repository state

- Initial Git state was clean on branch `feat/ju-final-import-readiness-2026-11-29`.
- Initial HEAD: `09af9fd`.
- Relevant implementation inspected:
  - `app/browse.tsx`
  - `src/components/common/Toggle.tsx` (`ChoiceChip`)
  - `src/services/requestGate.ts`
  - `src/components/library/TocPanel.tsx`
  - `src/features/library/toc.ts`
  - `app/library/book/[id].tsx`
  - `app/library/read/[id].tsx`
  - `src/repositories/library.ts`
  - `src/repositories/content.ts`
- Related documentation inspected: `docs/library/BOOK_READER.md`, `docs/implementation/PHASE_09_ONLINE_OFFLINE.md`, `docs/ARCHITECTURE.md`, `docs/CURRENT_STATE.md`, and the existing ASPECT Library UX audit.

### Supplied screenshots

All four screenshots were opened and visually reviewed from:

`/home/kali/screenshort/bd-admission-app-ss/issue/`

| File | Visible state |
|---|---|
| `admissionbd.app-content-ui-ux-visual-issue01.jpg` | Contents panel with top-level subjects collapsed |
| `admissionbd.app-content-ui-ux-visual-issue02.jpg` | Chemistry expanded to Paper 1 and Paper 2 |
| `admissionbd.app-content-ui-ux-visual-issue03.jpg` | Chemistry → Paper 1 expanded to chapter rows |
| `admissionbd.app-content-ui-ux-visual-issue04.jpg` | A Chemistry chapter expanded to its topic rows |

The screenshots demonstrate that the imported hierarchy is being rendered as nested rows. They do not establish an issue in the ASPECT package's parent IDs or ordering; the reported problem is the discoverability and meaning of the row actions.

## 3. Finding BRW-01 — Re-selecting the active subject leaves Browse in loading state

**Result:** Confirmed from code; consistent with the owner's reproduction.
**Severity:** High for the affected interaction because the question list remains inaccessible until another state-changing action occurs.

### Source trace

1. `ChoiceChip` in `src/components/common/Toggle.tsx` remains pressable when `selected === true`. Selected state changes its visual styling and accessibility state; it does not disable the press callback.
2. `app/browse.tsx` stores the current filter in `subject` (`undefined` means All subjects).
3. `changeSubject(value)` unconditionally performs these two state operations, in this order:
   - sets `state` to `"loading"`;
   - calls `setSubject(value)`.
4. The first-page loader is invoked by `useEffect(() => { void first(); }, [first])`.
5. `first` is memoized from `loadPage`, `subject` and `search`. Its identity changes when one of those dependencies changes.

### Why the same-value press gets stuck

When a user taps the already-active chip, `changeSubject` sets the screen state to `loading`, but `setSubject(value)` receives the existing state value. React does not produce a meaningful subject-state change, so the memoized `loadPage`/`first` dependency chain remains unchanged. The effect that starts the first-page request therefore does not run again. The completed list has already been replaced by the loading view, and no new first-page request is started to move the screen back to `ready`.

This also applies to All subjects when its current value is already `undefined`. The issue is not restricted to a specific subject name.

The owner's workaround is consistent with this control flow: choosing a different subject changes `subject`, changes the `first` callback identity, and runs the loading effect; choosing the previous subject changes it again and runs the effect once more.

### Shared scope

`app/browse.tsx` explicitly shares one screen for:

- a publication/book scope, loaded through `listBookQuestionIds(db, { bookId, unitId }, ...)`; and
- a university/paper scope, loaded through `listPaperQuestionIds(db, paperId, ...)`.

Therefore the state-transition defect is part of the common Browse UI. A later imported book uses the same path; no ASPECT-specific condition is involved. The data query itself accepts the selected subject normally, and the issue occurs before a same-value action can trigger a new query.

### Relevant source locations

- `src/components/common/Toggle.tsx:4-17` — selected `ChoiceChip` remains pressable.
- `app/browse.tsx:35-47` — subject and loading state.
- `app/browse.tsx:55-76` — query callback and effect dependency.
- `app/browse.tsx:118-121` — unconditional loading-state update followed by subject assignment.
- `src/repositories/library.ts:166-191` — shared book-question query.

## 4. Finding TOC-01 — Contents expand affordance and title action are not self-evident

**Result:** Confirmed by screenshot and source trace.
**Severity:** Medium — content remains available, but the visible interaction can lead users to a different destination than they expect.

### What the screenshots establish

The four screenshots show a consistent navigation tree:

`Subject → Paper → Chapter → Topic`

The left-side chevron changes from right-facing to down-facing as a node expands. Its children then appear below with indentation. The visual evidence is sufficient to confirm that the nested hierarchy exists and that expansion is controlled separately from opening the selected content.

The row presents its name and supporting metadata (question count, printed page range, and, where available, reading progress). It does not display an explicit child count or a textual hint that the row contains more levels. The expansion signal is the chevron alone.

### Actual tap behavior

`src/components/library/TocPanel.tsx` renders two separate press targets for a row with children:

- **Chevron target:** a 44×44dp `Pressable`, containing a 20px chevron. Its `onPress` calls `toggle(u.id)`, changing only the expanded set.
- **Title/metadata target:** a separate, wider `Pressable`. Its `onPress` calls `onSelect(u)`.

The title target does not expand the row.

The two controls also expose the same visible unit title as their accessibility label, although the chevron target carries an expanded state. They perform different actions despite sharing the same label text.

### Destination after tapping the title

There are two shared call sites:

- From `app/library/book/[id].tsx`, selecting a Contents row closes the panel and routes to `/library/read/{bookId}` with the selected unit ID.
- From `app/library/read/[id].tsx`, `goUnit(u)` closes the panel, clears the focused question, and sets the reader's `unitId`. The unit-loading effect then loads that selected reader section.

Therefore tapping a Subject, Paper, or Chapter title is a navigation/selection action, not an expand action. A user who expects the whole row to expand can be taken into the reader instead.

### Visual state detail

The green row background is driven by `currentUnitId` (`current` in `TocPanel`), not by whether the node is expanded. Expansion is represented by the chevron direction and child-row visibility. In the supplied screenshots the highlighted Chemistry row is the current unit; its green background should not be interpreted as the expansion state itself.

Indentation is computed from the unit depth at 14dp per level, capped at four indentation steps. The structure is represented visually, but depth is not named in text.

### Generic implementation scope

`TocPanel` is used by both the publication detail screen and the sequential reader. `src/features/library/toc.ts` derives the tree from `parentId` and `depth`, and its component comment explicitly describes arbitrary hierarchy depth and vocabulary. It does not contain an ASPECT book ID, subject name, paper name, chapter name, or topic name condition.

The same UI behavior therefore applies to future structured book imports using the Library's shared unit hierarchy. Legacy session/set books rendered through `SessionDrawer` use a separate component and are not the exact screenshot flow.

### Relevant source locations

- `src/components/library/TocPanel.tsx:23-32` — local expansion state and toggle.
- `src/components/library/TocPanel.tsx:54-72` — row rendering and two distinct press targets.
- `src/features/library/toc.ts:12-20,60-89` — data-driven hierarchy and visible rows.
- `app/library/book/[id].tsx:167` — book-page Contents selection route.
- `app/library/read/[id].tsx:141,219` — reader selection behavior and panel use.

## 5. Cross-book and future-import observations

Both findings are in shared application components rather than the ASPECT Master QB package:

- Browse subject filtering is one route for book/unit and paper scopes.
- Publication Contents uses one generic `TocPanel` for structured hierarchies.
- The TOC logic is keyed by unit IDs, parent relationships and ordering, not by the publication's name or its labels.

This means the findings are not evidence of malformed ASPECT hierarchy data. They describe UI behavior that can recur when another compatible book is imported because that book uses the same shared components.

## 6. Offline-first and future-online context

The inspected book reader and Browse data paths currently read question membership and unit hierarchy from local SQLite repositories (`listUnits`, `listBookQuestionIds`, and the shared question repositories). The current app remains offline-first. Existing package/catalogue work provides optional catalogue refresh and package acquisition contracts, but the current state documentation does not claim a general account-linked cloud sync system is already implemented.

Neither finding is caused by an online request, network timeout, remote catalogue, or backend provider. BRW-01 is a local React state/effect transition issue. TOC-01 is a local UI interaction/affordance issue. The current hierarchy and browsing screens remain publication-agnostic at the component boundary; this audit did not test a future cloud sync implementation or change any online/offline architecture.

## 7. Existing test coverage and verification

### Existing coverage reviewed

- `tests/book-reader.test.ts` checks pure TOC behavior: collapsed roots, expansion, filtering, ancestors, initial expansion, leaf ordering, breadcrumbs and cycle handling.
- `tests/browse-search.test.ts` checks repository search/filter query behavior, including composing a subject with a search term.
- `tests/request-gate.test.ts` checks stale-request protection in the request gate.
- `tests/aspect-library-ux.test.ts` checks publisher presentation and the legacy RU-V ASPECT session/set grouping fixture. It does not test the current Master QB Contents modal's row tap actions.

These tests do not exercise the React UI case of pressing an already-selected subject, nor do they assert the separate chevron-versus-title behavior in `TocPanel`.

### Focused commands run

Environment used for the successful run: Node `22.23.1`, pnpm `11.10.0`.

```text
node --test tests/book-reader.test.ts tests/browse-search.test.ts tests/request-gate.test.ts tests/aspect-library-ux.test.ts
```

**Result: PASS — 18 tests, 18 passed, 0 failed, 0 skipped.**

The shell's default Node was initially `24.19.0`; direct execution of `.ts` tests under that runtime stopped with `ERR_UNKNOWN_FILE_EXTENSION` before the tests ran. The focused suite was then rerun under the repository's Node `22.23.1` toolchain and passed. This was a test-launch runtime mismatch, not a test assertion failure.

No full suite, TypeScript check, lint, Metro export, browser E2E, emulator or physical-device interaction test was run for this audit. No app code changed, so those broader implementation gates were outside this read-only pass.

## 8. Change boundary and open status

- Audit document and project status documentation only.
- No application source, UI, database, question data, book package, assets, configuration, dependency, version, or release artifact changed.
- No fix was attempted and no implementation recommendation/prompt was prepared for Claude.
- BRW-01 and TOC-01 remain open for a separate implementation task.
- No application implementation commit, push, or deployment was performed; only the audit documentation is being recorded in Git.
