# Question Report Direct Telegram Send — Audit

**Date:** 2026-12-02
**Scope:** Audit and recommendations only. No app source, schema, dependencies, build configuration, release metadata or production behavior changed.
**Repository:** `/home/kali/gpt-workspace/bd-admission-app`
**Branch / baseline:** `feat/ju-final-import-readiness-2026-11-29` / `f3dd4c3`
**App baseline:** `0.1.15`, Android `versionCode 15`
**Requested destination:** [https://t.me/BDAdmissionCommunity](https://t.me/BDAdmissionCommunity)

## Executive decision

The owner’s observation is correct: the app currently saves question-issue reports offline and later hands a JSON file to Android’s native Sharesheet. It does not post directly to the supplied Telegram community. A dedicated **Send to Telegram** action is a useful addition, provided it is a distinct, explicitly user-triggered online operation.

**Recommended v1:** retain local SQLite as the source of truth; send a versioned `.json` attachment via a server-side Telegram Bot API relay using `sendDocument`; include a short, plain-text explanatory caption in that same Telegram message. Keep the existing manual Share action as a fallback. Do not ZIP a single JSON report and do not embed a Telegram bot token in the APK.

The later online app roadmap should be supported by a provider-neutral report-delivery boundary and stable report/delivery identifiers. This audit does not select a hosting provider or approve a backend implementation.

## 1. Repository and current implementation

### Baseline checks

- Git worktree was clean when inspected; branch and HEAD are recorded above.
- Current version is v0.1.15 / Android versionCode 15. The top-level current-state document records the owner's 2026-12-01 report that this APK was installed and the checks performed were working.
- Node available through Desktop Commander is 22.23.1.
- Existing report-related files and tests are present. This was a source audit, not a build or physical-device test.

### Confirmed current report flow

1. `QuestionCard` exposes a distinct issue-report action below Bookmark. Standard Exam's separate `Flag for review` remains unrelated.
2. `ReportIssueSheet` captures issue categories and a note. It saves through `useQuestionReporting` and the SQLite repository. The sheet explains that reports remain on this device unless the user shares them.
3. SQLite migration v13 created `question_issue_reports`; one canonical question has one report. The first question snapshot is retained when the report is later edited.
4. Profile → Reported questions lists reports and has **Share all as JSON**. Each report and its detail screen also have a manual Share action.
5. `shareIssueReports()` builds a versioned JSON document, writes UTF-8 to the app cache, and calls Expo Sharing's native share sheet. The user chooses Telegram/WhatsApp/another target and then the recipient and presses Send.
6. The existing `exportedAt` field means that the native share hand-off was opened. Code comments correctly state that this is not proof of recipient delivery.

### Existing JSON content

The current export contract is `bd-admission-question-issues`, schema version 1. The envelope includes app version/platform/language/database schema version and a report count. Each record includes report/question IDs, timestamps, originating surface, issue types, user note and the question snapshot.

The snapshot includes the question and options (including the stored correct-option markers), answer/content states, explanation, asset reference paths, appearances and source metadata. It is intentionally enough to understand the question as the user originally saw it.

The current export excludes profile name, phone number, device ID, selected answers, exam/session history and unrelated bookmarks. The free-text note is user-authored and is included.

**Limitation:** figure/image paths are references, not embedded image bytes. A report about a broken or misleading figure will identify the referenced asset path, but the file itself is not attached. An optional screenshot/asset attachment can be a later enhancement; it is not a reason to ZIP every v1 report.

## 2. Is direct send the right product improvement?

**Yes.** The existing manual share works, but it requires several user actions and target-app preparation. A separate direct-send path to the project’s fixed support destination reduces that friction.

Recommended placement:

- Report list: add a distinct top-level **Send unsent reports to Telegram** action (and optionally a per-report send icon).
- Report detail: add **Send to Telegram** beside the current manual Share action.
- Keep **Share JSON** unchanged as the fallback and for sending to another recipient/platform.
- Keep report creation and saving entirely offline. Do not attempt a network request from the question composer or make saving depend on connectivity.

A clear network requirement should be visible before the first send and in the offline/error state. Suggested Bangla copy:

- Button: **টেলিগ্রামে পাঠান**
- Internet note: **টেলিগ্রামে রিপোর্ট পাঠাতে ইন্টারনেট সংযোগ লাগবে। অফলাইনে রিপোর্ট এই ডিভাইসে সংরক্ষিত থাকবে।**
- Offline state: **রিপোর্ট সংরক্ষিত আছে। ইন্টারনেট সংযোগ হলে আবার পাঠাতে পারবেন।**

## 3. JSON vs ZIP

### Recommendation: send JSON directly

The app already has a tested, versioned JSON schema and a native JSON export path. A single report is one structured document; ZIP adds archive creation, extraction/handling and another failure surface without adding value.

Telegram's `sendDocument` method accepts general files and currently supports files up to 50 MB; it accepts a caption of up to 1,024 characters. A `.json` file can therefore be attached directly with a brief caption in one Telegram message. See the official Bot API method documentation: [sendDocument](https://core.telegram.org/bots/api#senddocument).

Use ZIP only when the report format genuinely contains multiple binary assets, such as a user-approved screenshot plus the JSON manifest and referenced image files. A future archive could contain `manifest.json`, `reports.json` and an `assets/` folder. That is a later multi-attachment feature, not the default report transport.

### Add an explanatory message?

**Yes, but make it the file caption in the same `sendDocument` call—not a second message.**

Suggested caption fields:

- “BD Admission App — Question issue report”
- Report ID and Question ID
- Issue category/categories
- Source paper/university/year when present
- “Full question snapshot and user note are attached in the JSON file.”

Do not duplicate the entire question/note into the caption. Keep the caption short and use plain text (no HTML/Markdown parse mode) so user-entered text cannot inject formatting or entities. Telegram documents a 0–1,024 character caption limit after entity parsing. One document + caption gives the moderator context while avoiding two separate posts and their possible partial-failure/duplication.

For a bulk submission, put several report records in one versioned JSON envelope and send one document, after showing the report count. Do not send one Telegram message per report in a loop; batching is kinder to the group and avoids unnecessary rate-limit exposure.

## 4. Recommended technical delivery design

### Do not call Telegram Bot API with a token from the Android client

Telegram's Bot API request URL contains the bot authentication token. Telegram explicitly warns that anyone holding the token can control the bot. An APK is distributed to user devices and can be inspected; obfuscation or build-time environment variables do not turn a bundled token into a secret.

Use a small HTTPS relay/backend:

```text
Android app
  ├─ SQLite report repository (offline source of truth)
  ├─ existing JSON serializer / versioned payload
  └─ ReportDeliveryService
         │ HTTPS, user-initiated request
         ▼
     Private relay endpoint
       ├─ validate schema / size / categories
       ├─ enforce fixed destination + abuse limits
       ├─ deduplicate delivery request
       └─ Telegram Bot API: sendDocument(JSON, caption)
                │
                ▼
       BDAdmissionCommunity
```

- Store the bot token and destination configuration only in server-side secrets/configuration.
- The relay must use HTTPS and call Telegram's Bot API with multipart form data for the file. The official API documents HTTPS requests, multipart file upload and a structured `ok` success response.
- Fix the destination server-side. Do not accept an arbitrary `chat_id` from the app request.
- Return a minimal response to the app: accepted/sent state, a server delivery ID and Telegram message reference where appropriate. Do not return the bot token or sensitive backend configuration.
- The endpoint should not be a generic unauthenticated public “send anything to Telegram” proxy.

Telegram references: [Bot API request authorization and multipart upload](https://core.telegram.org/bots/api#making-requests), [BotFather token security](https://core.telegram.org/bots/features#generating-an-authentication-token).

### Destination setup must be confirmed

The supplied `t.me/BDAdmissionCommunity` link could not be independently classified during this audit as a public group/supergroup versus a channel/private group. The backend setup must confirm the actual chat type and bot permissions before implementation.

- For a public supergroup or channel, `sendDocument` accepts the target username in `@username` form.
- For a private group, configure its numeric chat ID server-side and add the bot to the group.
- For a channel, the bot must have the channel posting right (`can_post_messages`). For a group/supergroup, ensure the bot is a member and is allowed to send documents/messages; do not grant broad admin rights without a reason.

The current `sendDocument` method documentation lists the accepted chat target and document/caption parameters. Telegram's member/administrator rights distinguish channel posting rights from group send permissions: [Bot API sendDocument](https://core.telegram.org/bots/api#senddocument), [administrator rights](https://core.telegram.org/bots/api#chatadministratorrights), [chat permissions](https://core.telegram.org/bots/api#chatpermissions).

### Consent and privacy

A Telegram community is not a private support inbox. Before the first direct send, show a confirmation that explains:

- the question snapshot, options/key markers, explanation, source references, selected issue types and the note will be posted to the named community;
- people who can view that community may see the report;
- no app profile name, phone number, device ID or exam history is included by the current export;
- a user-authored note may itself contain identifying information and should be checked before sending;
- Internet is required; the local report remains saved if send fails.

Do not silently upload on report save. A single explicit confirmation before sending is the right default; avoid showing an annoying confirmation for every retry once the user has explicitly reviewed the same unchanged payload. If the report changes, show the updated content/review confirmation again.

## 5. Delivery state, retry and duplicate prevention

Do not reuse `exportedAt` for Telegram delivery. It records a different event: opening the Android share sheet.

Recommended delivery semantics:

- Keep the local report even after sending. A successful Telegram post is not a reason to delete the source report.
- Record an explicit delivery state separately from manual export: `not_sent`, `sending`, `sent`, `retryable_failure` (or equivalent), plus a stable delivery ID / attempt metadata.
- Only mark the report as sent after the relay confirms Telegram returned a successful `sendDocument` result. A successful Bot API response means the message was posted; it does not mean community members read it.
- Preserve the last error in a user-safe form; do not expose internal tokens, URLs containing secrets or raw server stack traces.
- Generate a stable idempotency key for a submission (for example, report ID + report update version, or an explicit submission UUID). Persist the key and Telegram result at the relay so a network timeout followed by retry does not create a duplicate group post. The relay must own deduplication because the documented `sendDocument` contract does not provide a client idempotency key.
- If a report is edited after it was sent, treat the changed payload as a new revision/submission and label it as an update. Do not silently overwrite the earlier evidence.
- Apply server-side per-client rate limiting, payload-size limits and schema validation; keep the target chat fixed. Do not log complete report text or user notes by default.

Telegram currently documents a group message limit of no more than 20 messages per minute. Sending a single attachment per explicit action (or one combined batch file) avoids unnecessary bursts: [Telegram Bots FAQ — rate limits](https://core.telegram.org/bots/faq#my-bot-is-hitting-limits-how-do-i-avoid-this).

## 6. Performance and hang/query audit

### What the inspected source shows

- Report lookup when opening the composer is one asynchronous SQLite query by unique `question_id`.
- The reports screen calls `listIssueReports()` with its default maximum of 500 rows. That query is asynchronous and ordered by update time; `useQuery` preserves old data during refresh and discards out-of-order results.
- No `@react-native-community/netinfo` dependency is declared in the current package manifest. The delivery endpoint's real request result should be authoritative; a stale connectivity indicator must not be treated as proof that Telegram can be reached.
- The current report serializer uses `JSON.stringify(doc, null, 2)`, which creates a readable, pretty-printed document in JS memory.
- Manual share removes old matching cache exports, writes the JSON file, then opens the OS share sheet.
- The reports screen's displayed count is `reports.length` from the list query, so it can undercount if a user somehow accumulates more than the 500-row limit. “Share all” also means all reports in that loaded page, not necessarily every row beyond that limit.
- The snapshot includes asset paths but does not load those binary files while exporting.

### Risk assessment

No source evidence proves that SQLite lookup or JSON serialization currently hangs. For normal small report counts, the current asynchronous DB lookup and one-snapshot JSON creation are not inherently a reason to introduce ZIP. There is, however, a known, still-unmeasured WhatsApp target-preparation delay, already tracked as **RUNTIME-001** in `docs/RUNTIME_ISSUES.md`. The existing record correctly says it is an observation, not a reproduced app defect, and asks for timing separation.

A direct-send path removes the Android Sharesheet and WhatsApp's target-activity preparation from the path. It does not remove JSON serialization, file/request preparation, internet upload, relay processing or Telegram response time. Network latency is unavoidable.

### Performance requirements for implementation planning

1. A single-report action should serialize only that one report using its already-saved snapshot; it should not re-query the question or options.
2. Keep serialization and networking out of render functions. Use a dedicated async service, a per-operation busy guard and clear progress state.
3. Build one JSON attachment and one caption; one HTTPS request to the relay; one Bot API `sendDocument` call.
4. Use sensible request timeouts and distinguish offline, timeout/network, relay validation, Telegram permission and rate-limit failures. Keep the saved report available for retry.
5. For batch sending, query in pages/cursor batches or explicitly select a bounded set; do not silently assume the first 500 rows are every report. Show the count and payload size before sending a large batch.
6. Do not add a heavy archive/compression step for a single JSON document. Profile the current JSON/write stages separately if RUNTIME-001 remains important.

## 7. Offline-first now, online later

The current app architecture already treats local SQLite as the offline source of truth and has optional/injected network capabilities for other features. The reporting workflow should follow the same boundary:

- **Now:** create/edit/delete/list reports entirely offline. “Send to Telegram” is an optional online action. No connectivity must never block practice or report creation.
- **Delivery:** keep the report service independent of the Telegram SDK/API. Define a small delivery interface so the current adapter can call the private Telegram relay.
- **Later online app:** add a backend-backed adapter and/or durable SQLite outbox/sync worker. Use stable report IDs, payload schema versions, update revisions, consent and explicit delivery states. Sync should be additive and retryable; do not replace local reports with remote-only records.
- Avoid tying the report repository directly to a hosting provider, Telegram chat ID, Bot API URL or authentication implementation. The relay is a delivery adapter, not the future app's complete data backend.
- Keep the manual JSON export available for users who prefer another channel or need to submit reports while the backend is down.

This preserves the user's requested future online path without making the current offline product depend on a server.

## 8. Suggested implementation acceptance checklist for the Claude agent

This list is a set of audit recommendations, not an implementation performed or approved here.

- [ ] Keep report creation, editing, deletion and local list fully functional in airplane mode.
- [ ] Add a distinct Send to Telegram action on report detail and a batch/unsent action on the list; retain existing Share JSON.
- [ ] Confirm the exact target chat type, username/ID, bot membership and least-privilege send rights.
- [ ] Implement a private server-side relay; no Telegram bot token or unrestricted target ID in the APK.
- [ ] Send `.json` using Bot API `sendDocument` with a concise plain-text caption in the same message.
- [ ] Show clear internet requirement and first-send privacy/destination consent in Bangla and English.
- [ ] Store Telegram delivery state separately from `exportedAt`; mark sent only from a successful backend/API response.
- [ ] Implement relay-side idempotency, input validation, payload-size checks and rate limiting.
- [ ] Make timeout/offline/permission/rate-limit errors retryable without losing or duplicating reports.
- [ ] Add tests for payload schema and privacy exclusions, single and batch delivery, duplicate retry, edit-after-send, offline/error states and bot-relay response handling.
- [ ] Test real Android on Wi-Fi/mobile data and airplane mode; verify the posted file opens and its caption/JSON are readable in the intended community.
- [ ] Measure start/end timestamps for JSON build, HTTP upload, relay handling and Telegram response; compare single report vs batch.
- [ ] Verify the bulk report count/pagination behavior when more than 500 reports are stored.

## 9. Audit limits and conclusion

- The user-provided Telegram destination was not independently confirmed as a public group, supergroup, channel or private group. The owner/backend administrator must confirm it.
- No bot, bot token, server endpoint, Telegram group post or test delivery was created/performed.
- No Android device profiling or live send measurement was performed. RUNTIME-001 remains open and unmeasured.
- No app code, tests, schema, dependencies, APK, version or EAS config was changed.
- The full report recipient-side acceptance and permissions remain implementation/device-QA gates.

**Conclusion:** proceed with a separate, online-only **Send to Telegram** action using a private server relay + Bot API `sendDocument(JSON, caption)`. Keep the local report flow untouched and the manual Share JSON path as fallback. JSON is the right v1 attachment; ZIP is deferred until binary attachments are actually needed.

## Sources

- Telegram Bot API — [request authorization / HTTPS / multipart upload](https://core.telegram.org/bots/api#making-requests)
- Telegram Bot API — [sendDocument parameters, file size and caption](https://core.telegram.org/bots/api#senddocument)
- Telegram Bot Features — [BotFather token creation and security](https://core.telegram.org/bots/features#generating-an-authentication-token)
- Telegram Bot API — [ChatAdministratorRights](https://core.telegram.org/bots/api#chatadministratorrights) and [ChatPermissions](https://core.telegram.org/bots/api#chatpermissions)
- Telegram Bots FAQ — [rate limits](https://core.telegram.org/bots/faq#my-bot-is-hitting-limits-how-do-i-avoid-this)
- Expo SDK 57 — [Sharing](https://docs.expo.dev/versions/v57.0.0/sdk/sharing/) and [FileSystem legacy](https://docs.expo.dev/versions/v57.0.0/sdk/filesystem-legacy/)
