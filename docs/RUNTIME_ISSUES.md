# Runtime Issues and Performance Observations

This is the canonical log for owner-observed runtime behavior that needs follow-up. Distinguish a reproducible defect from a perceived delay; do not change app code based on an unisolated observation alone.

## Full project deep-audit cross-reference — 2026-12-04

The source/configuration findings from the read-only audit are recorded in [docs/audits/FULL_PROJECT_DEEP_AUDIT_2026-12-04.md](audits/FULL_PROJECT_DEEP_AUDIT_2026-12-04.md). They are not all owner-observed runtime incidents and are intentionally not duplicated as RUNTIME IDs here. **RUNTIME-002 remains deferred by owner** and its status/content is unchanged. Telegram delivery is still pre-deployment; no live relay behavior was tested.

## Audit remediation cross-reference — 2026-12-04

Fixes and deferrals are in [docs/audits/AUDIT_REMEDIATION_2026-12-04.md](audits/AUDIT_REMEDIATION_2026-12-04.md). RUNTIME-002 remains owner-deferred and untouched. AUD-03 residual: updating an already-installed Store book is visible before offer finalisation (atomic and count-guarded; learner data unaffected; retry idempotent). AUD-07/10/13 need physical-device confirmation.

## Open items

### UI-003 — Profile photo crop flow has no visible Save action

- **First reported:** 2026-12-07, during owner testing of the v0.2.3 Android preview.
- **Area:** Profile → add/change profile photo → crop flow.
- **Owner observation:** the crop screen/action displays `CROP` where the owner expects a `Save` action; no visible Save option is available in that flow.
- **Status:** Open — owner-observed UI issue; not changed in v0.2.3.
- **Priority:** Medium / Profile photo completion flow.
- **Evidence limits:** the exact tap sequence, crop-screen state and screenshot are not included in this text-only report. Do not infer whether the image was already persisted or whether the label is attached to the wrong action without reproducing it.
- **Next action:** reproduce the add/change-photo flow on device, trace the crop/apply/save states and restore a clear final Save action without regressing crop behavior.

### RUNTIME-004 — App-wide slowdown while a Store download is active

- **First reported:** 2026-12-07, during owner testing of the v0.2.3 Android preview.
- **Area:** Store package/content download in progress; app-wide interaction and navigation to other routes.
- **Owner observation:** while a Store download is running, overall app responsiveness drops and the UI can appear stuck for approximately 1–2 seconds; navigating to another route can also pause. The slowdown is not observed after the download finishes or while offline with no active download.
- **Status:** Open — owner-observed device performance issue; not changed in v0.2.3.
- **Priority:** Medium / focused performance investigation.
- **Evidence limits:** no profiler trace, frame-time capture, Android logcat, device model/OS, download size/speed or repeatable timing matrix was supplied. Root cause is unknown; do not attribute it to progress events, rendering, storage I/O or navigation without measurement.
- **Next action:** reproduce on the same device with an active download and a no-download control; capture JS/UI frame timing and timestamps around download progress, storage writes, state updates and route transitions. Fix only the measured bottleneck in the next update.



### RUNTIME-001 — Delay while WhatsApp prepares a shared question-report export


- **First reported:** 2026-11-22, during owner testing of Android preview v0.1.12 / versionCode 12.
- **Area:** Profile → Reported questions → JSON share → Android Sharesheet → WhatsApp.
- **Owner observation:** sharing works, but after selecting WhatsApp it appears to take a little time for WhatsApp to become ready / prepare the share. The owner described a short wait before the share is prepared. No exact elapsed time was measured.
- **Status:** Open — performance observation only; not yet a confirmed app defect.
- **Priority:** Low / investigate when practical. The report feature otherwise passed the owner's device check.
- **Evidence limits:** handset model, Android version, report count, JSON byte size, network state, exact tap sequence and duration were not recorded. No profiler trace or timestamp breakdown exists. There is no evidence yet identifying which component accounts for the delay.

**Do not assume the slow stage.** Possible stages include JSON serialization, writing the UTF-8 cache file, Android Sharesheet/intent hand-off, and WhatsApp's own receiving-activity preparation. A delay after the target opens may be outside this app's control.

**Suggested investigation before any code change:**

1. Reproduce on the same installed v0.1.12 APK and record a few timestamps: user taps Share; serialization begins/ends; cache write begins/completes; `Sharing.shareAsync` is invoked/returns; WhatsApp first appears; WhatsApp becomes ready for recipient selection.
2. Repeat with a small export and a larger report set; record JSON size and count without including report contents or personal data in shared logs.
3. Compare WhatsApp with one other compatible target such as Files/Drive. This helps distinguish app-side export work from target-app initialization.
4. If the pause is before the Sharesheet/WhatsApp launch, profile serialization and cache-file I/O. If it is after WhatsApp opens, check whether WhatsApp itself is still preparing/importing the attachment before changing this app.
5. Only open an implementation task after the slow phase is isolated and a reproducible timing baseline is available. Preserve the versioned JSON contract and privacy exclusions.

**Current decision:** no source, dependency, data, schema or UI change requested or made for this observation. Keep the report flow intact while measuring.

### RUNTIME-002 — Library answer summary can expose a keyed answer with an answer-critical exception

- **First confirmed:** 2026-12-03, during source-level verification of `cd46cd1` (`feat(question): show automatic answer summary before explanations`).
- **Area:** Library Browse and Library Reader, especially ASPECT Master QB 2026. Both enable `showSourceKey` for unverified source answers.
- **Observed behavior:** `src/services/answerSummary.ts` shows an amber source-answer cue whenever `answerStatus === "unverified"`, one or more `options[].isCorrect` keys exist, and the surface permits source keys. It does not inspect the question's answer-exception metadata.
- **Root cause:** the Master QB converter preserves a mapped source key for some answer-unverified records and records the reason in `provenance.extra.statusExceptions.answer` (and source flags). `libraryImporter.ts` persists provenance in `question_provenance.extra_json` and flags in `question_flags`, but `loadQuestions()` / `QuestionView` do not currently load that answer-exception metadata for the shared renderer. The pure summary function therefore cannot distinguish a valid unverified source key from a conflicting/ambiguous one.
- **Confirmed source impact:** the external Master QB source re-analysis found **24 conflicting-key record IDs across 10 duplicate-key groups**; **23 have a mapped key** and currently derive to an amber source cue in a Library surface with `showSourceKey`. One has no key and remains silent. Actual examples reproduced include `ASP-PHY2-C04-P156-SUST-01-T02` (source key A, exception `conflicting_key`) and `ASP-CHEM2-C02-P384-CU-05` (source key C, exception `conflicting_key`).
- **Broader classification still required:** other keyed answer-exception categories also exist in the Master QB mapping, including `badge_explanation_mismatch`, `multiple_correct_options`, `possible_badge_error`, `badge_obscured`, `possible_book_error`, `explanation_result_conflicts_key` and `answer_ambiguous`. Their per-question reason counts overlap and must not be added as if they were unique records. A future correction must decide which source-answer states are safe to display rather than blanket-hiding every unverified key.
- **RU comparison:** the two current RU Library `source_conflict` rows have empty `correctOptionIds`, so they do not expose an option letter through the current summary logic. This does not resolve the separate Master QB metadata issue.
- **Test gap:** `tests/answer-summary.test.ts` passes 12/12, but its test named “unknown, missing or conflicting keys” uses unknown status and empty keys; it does not pass a real `conflicting_key` exception into the summary logic. The passing unit suite therefore does not cover this case.
- **Status:** **Deferred by owner on 2026-12-03.** This is a known limitation intentionally left for a later focused task. The current amber cue is not proof that the source answer is correct; do not describe this edge case as fixed.
- **Suggested follow-up:** expose the persisted answer-exception classification to the shared QuestionView/rendering path (or an equivalent safe derived state), define explicit show/hide treatment for answer-critical flags, and add regression fixtures from the actual Master QB conflict groups plus legitimate unverified source keys. Preserve amber display for source keys that remain acceptable to show.
- **No correction was made in this documentation task.** The existing implementation commit `cd46cd1` remains unchanged.

## Resolved / closed

### RUNTIME-003 — 1–2 second pause when navigating away from Store (resolved; owner-verified 2026-12-07)

- **First reported:** 2026-12-06, after the v0.2.2 APK checkpoint.
- **Owner verification:** on the installed v0.2.3 APK, the owner confirmed that the previous Store-to-other-route pause no longer occurs when no download is active (including the offline/no-download condition).
- **Correction:** the Store disk scan now yields during long object-tree walks; orphan sweeping is abort-safe and yields while removing; `storeDiskUsage()` is single-flight per data revision. Host regression coverage is `tests/store-scan-yield.test.ts`; source verification is recorded in the 2026-12-06 changelog entry.
- **Status:** Resolved — owner-verified for the non-download navigation scenario. This closure does **not** cover navigation while a Store download is active; that separate condition is tracked as RUNTIME-004.
- **Evidence limits:** the owner did not provide handset model/OS, profiler trace or a detailed route matrix. Record this as manual device smoke verification, not exhaustive performance certification.


### UI-002 — Gap under the Issue Report bottom sheet (resolved; owner-verified 2026-11-29)
- **First reported:** 2026-11-24 owner screenshots (Android, gesture navigation), form/edit state and "Report updated" confirmation.
- **Cause:** `KeyboardAvoidingView` padding outside the sheet surface inside an edge-to-edge Modal could remain non-zero after the keyboard hid (keyboard events are measured on the activity window, not the dialog).
- **Fix:** 2026-11-29, keyboard and safe-area spacing moved inside the sheet surface; the surface is anchored to the physical bottom. See CHANGELOG 2026-11-29 and commit `ad56158`.
- **Verification:** owner installed Android preview v0.1.14 (versionCode 14) and reports all checks pass; the bottom-gap symptom is no longer observed. EAS build `dccfc882-d3f2-4c94-92b6-7685cdfd4508` is FINISHED. This is owner-reported manual smoke QA; handset/OS and detailed test matrix were not supplied.

---

## Related documented limitations (reviewed 2026-12-04)

These are tracked in their owning documents rather than duplicated as new runtime defects:

- **Telegram direct-send deployment/real-delivery QA:** locally implemented and host-tested, but not deployed. No Neon project/migration, bot token/permissions, actual community delivery or physical-device send test has been completed. See `docs/backend/TELEGRAM_REPORT_DELIVERY.md` (deployment/remaining setup).
- **Latest question UI device QA:** the automatic answer summary (`cd46cd1`) and the 2026-12-03 Browse/Contents UX change have host verification only. Their updated UI has not yet been checked in a newly built APK on the owner's phone. The current v0.1.15 owner-reported smoke pass predates these later source commits. See `docs/QA_CHECKLIST.md`.
- **Library package media delivery:** Book Package Format 2 still accepts structured question/book payloads but no package-contained `assets/**` binaries. After the 2026-12-04 content migration, ASPECT figures are delivered as independent Store objects and resolved through SQLite overlay rows; they are no longer part of a static Metro image registry. That dedicated ASPECT delivery path does not provide a generic per-book asset directory for arbitrary local Format-2 ZIPs. Future generic per-book asset delivery and user-state sync compatibility remain unresolved. See `docs/library/BOOK_PACKAGE_FORMAT.md` and `docs/audits/LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md` (historical baseline).
- **Native package download verification:** host tests do not prove Android/iOS pause/resume, Files picker permissions, Hermes File API behavior, disk pressure or process-recreation behavior. iOS safely restarts when genuine native resume data is unavailable; an OS kill can occur before the JavaScript AppState checkpoint. See `docs/library/PACKAGE_MANAGEMENT.md`.
- **Production release:** the latest APK is an internal preview, not a production AAB or Play Store release. Production identity/listing, policy/data-safety material, final AAB and rollout remain open in `docs/ANDROID_RELEASE.md`.
- **ASPECT visual completion:** the 499 extracted original page crops remain intentionally excluded under ADR-043; 668 independently regenerated WebP assets are delivered as separate Store content objects and mapped through the SQLite overlay. Held/unresolved mappings and visual-dependent practice gates remain distinct from answer verification. Remaining original app-native visual recreation/placement review is a separate content phase, not an answer-summary defect. See the ASPECT figure-recreation and visual-integration audits.
- **Expo SDK patch-alignment note:** later package-management/current-state snapshots record eight pre-existing Expo patch-version mismatches, while an older handoff snapshot records an install-check pass. This is a documentation snapshot inconsistency, not a confirmed runtime defect. Re-run expo install --check against the current SDK before the next release; no dependency change was made here.
- **Historical ASPECT Library UX/runtime audit:** `docs/audits/ASPECT_LIBRARY_UX_RUNTIME_AUDIT_2026-11-17.md` is a historical audit, not a list of current unimplemented tasks. Publisher/brand presentation, session drawers, timed Custom Practice and the major query optimisations were implemented on 2026-11-18 (see `docs/CURRENT_STATE.md`, section “ASPECT Library UX, verification and performance — implemented 2026-11-18”). Its original device-level visual/TalkBack/light-dark coverage was not exhaustive. The current answer-summary conflict limitation is separately tracked as RUNTIME-002.

## Pending verification — Telegram direct send (2026-12-03)

No runtime observation yet: the feature has not run against a deployed relay, a real bot or a physical device. When tested, record: whether the community is a group or channel, bot permission result, document arrival, behavior on airplane mode, timeouts, and bulk send of more than 20 reports.

Last updated: 2026-12-07.
