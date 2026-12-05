# Direct Telegram question reporting

Status (2026-12-04, after deployment): **app and relay code are implemented; production migration is applied; Neon Function is deployed and healthy; Telegram bot preflight and EAS Preview configuration are verified.** The token is stored only as a write-only Neon Function secret and in the ignored local `.env.production` file; it is not in Git or the app. No public test document or real user report has been sent yet.

Target community: <https://t.me/BDAdmissionCommunity>. Read-only Bot API checks identify it as the supergroup `BD Admission | Community & Support`; `@BDAdmissionReportBot` is an administrator and the bot can post there. The check confirms bot/chat permissions, not that a document has been delivered.

## What the student gets

A saved question report (Profile → Reported questions) can be sent straight to the BD Admission community in addition to the existing manual JSON Share. Reports are still created, edited and stored offline in SQLite; sending is a deliberate, later action.

- **Report detail**: "Send this report to the community" button, a delivery status line, and a privacy note. After an edit of an already-sent report the button becomes "Send the edited report again". When the relay holds the report as "maybe delivered", the button reads "Send again (asks first)" and a confirmation dialog warns that a second message may appear.
- **Report list**: a bulk "Send N to community" button covering only pending reports (never sent, edited since sent, or failed), a note stating that already-sent reports are not sent again, a line counting unconfirmed reports that are left out, a per-report paper-plane button, and a per-report status line.
- **First send**: a one-time privacy dialog says what is posted (question, options, explanation, chosen issue types, note, app version, random installation id, as a JSON file), that community members can see it, and that name, answers, exam history and bookmarks are never sent. Declining sends nothing.
- If `EXPO_PUBLIC_TELEGRAM_REPORT_URL` is unset (or not https) every send control is hidden and only the manual share exists.

## Architecture and request flow

```
Android app (SQLite: reports + local delivery state)
   │  tap Send → consent (once) → claim reports as "sending" locally
   │  POST https://<neon-function>/v1/reports   (JSON: export document + items[reportId, revision, isUpdate])
   ▼
Neon Function  backend/telegram-reports/functions/reports.ts
   │  validate → rate limit → claim (installId, reportId, revision) in Neon Postgres
   │  Telegram Bot API sendDocument (complete report JSON as attachment + short caption)
   ▼
Telegram community chat (chat id/username is server configuration only)
```

- **Idempotency unit** is one report *revision*: `(installId, reportId, revision)` where `revision` is the report's `updatedAt`. Once the relay has recorded a revision as `sent`, repeated submissions return the prior result without posting another message. If delivery remains genuinely ambiguous, the student can explicitly choose **Send anyway**; that deliberate override may produce a duplicate. An edited report is a new revision and is posted as an explicit update.
- **Neon PostgreSQL** stores only delivery metadata (`telegram_report_items`: installation id, report id, revision, question id, status, attempts, Telegram message id, error code, lease and timestamps; `telegram_report_requests`: per-request rows for hourly rate limiting), not the report content.
- **The bot token and destination are server-side only.** The app cannot choose a destination.
- The relay URL is public by nature and holds no secret.

### Wire contract

`src/services/telegramReports/contract.ts` is the single definition shared by app, relay and tests. Limits: 20 items and 256 KiB per request; caption 1,024 characters. The `document` field is the existing `bd-admission-question-issues` schema version 1 export, unchanged.

### Local delivery state (SQLite migration v18)

Tables `telegram_report_deliveries` (one row per report, `ON DELETE CASCADE`) and `telegram_report_meta` (random installation id, consent time). `question_issue_reports` and its `exported_at` are untouched: `exported_at` still means only "the Android Sharesheet was opened" and is never used as Telegram state, in either direction.

| Local status | Meaning | UI |
| --- | --- | --- |
| *(no row)* | never attempted | Not sent |
| `sending` | claimed, request in flight | Sending… (after 2 minutes without an answer it is shown as interrupted and can be claimed again) |
| `sent` | relay confirmed Telegram accepted it | Sent: date |
| `failed` | definitely not delivered (offline, rate limit, rejected, not attempted) | Could not be sent. Try again |
| `uncertain` | delivery cannot be ruled out | see below |
| `sent` older revision + edited report | an earlier revision was delivered | Edited since sent; new version can be sent |

**Uncertain delivery.** A timeout, dropped connection after upload, 5xx or unreadable answer is recorded as `uncertain` with a code. Because the relay deduplicates per revision, a plain retry is safe and is allowed ("The send was interrupted. Try again"). Only when the relay itself reports `telegram_ambiguous`, `lease_expired` or `earlier_uncertain` (Telegram may already have posted it) does the app require an explicit "Send anyway" confirmation, and the bulk action never includes those reports.

**Bulk sends** are chunked to the relay limits (20 items / byte budget, in list order). If a chunk hits a rate limit, offline state or server error, later chunks are not attempted: they are released as retryable `failed` (never left stuck in `sending`) and the result says "N sent; the others failed or are unconfirmed" rather than claiming success. The list shows the latest 500 reports and states when more exist.

## Neon setup

Neon project `bd-admission` is connected. Production branch `br-delicate-wind-bi4stdkv` / database `bd_admission` has migration `001_telegram_report_relay.sql` applied and verified. The relay Function `tgreports` is deployed on Node.js 24: deployment #2 is `completed`, with `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` and the four relay-limit/timeout settings stored as Neon Function secrets. `GET https://br-delicate-wind-bi4stdkv-tgreports.compute.c-5.ap-southeast-1.aws.neon.tech/health` returned HTTP 200 and `{"ok":true,"configured":true}`. The function URL is configured only in EAS Preview as the public build-time `EXPO_PUBLIC_TELEGRAM_REPORT_URL`.

1. Neon project is already provisioned: `bd-admission`; use production branch `br-delicate-wind-bi4stdkv` for the relay.
2. Migration is already applied and verified. The repeatable local command remains:
   ```bash
   cd backend/telegram-reports
   pnpm install
   neon env pull                         # writes DATABASE_URL / DATABASE_URL_UNPOOLED
   node --env-file=.env.local scripts/migrate.mjs --dry-run   # lists, changes nothing
   node --env-file=.env.local scripts/migrate.mjs
   ```
   `migrations/001_telegram_report_relay.sql` creates the relay's delivery, claim and rate-limit tables.
3. After configuring the bot (next section), deploy `tgreports` with Node.js 24 using `neon deploy --env .env.production` or the connected Neon Function deployment integration.
4. Retrieve the invocation URL from Neon (do not guess it), then check `GET <url>/health`.

## Telegram bot and community setup

1. In Telegram, talk to **@BotFather** → `/newbot`; copy the token (treat it as a password).
2. Add the bot to the community.
   - **Channel**: add it as an administrator with *Post messages*.
   - **Group / supergroup**: add it as a member; if members are restricted from sending files, make it an administrator or grant it permission to send media/documents. If the group uses topics, set `TELEGRAM_THREAD_ID`.
3. `TELEGRAM_CHAT_ID` is `@BDAdmissionCommunity` if that is a public username, otherwise the numeric id (e.g. `-100…`).
4. The ignored local file `backend/telegram-reports/.env.production` has already been created with mode 0600 and destination `@BDAdmissionCommunity`. Fill only `TELEGRAM_BOT_TOKEN` locally; never paste it into ChatGPT or commit the file.
5. Verify before deploying (never prints the token):
   ```bash
   node --env-file=.env.production scripts/telegram-check.mjs               # bot identity, chat type, posting permission
   node --env-file=.env.production scripts/telegram-check.mjs --send-test   # additionally posts ONE labelled test document
   ```
   This determines whether the community is a group or channel.

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | function (secret) | Bot API token |
| `TELEGRAM_CHAT_ID` | function | `@username` or numeric chat id of the destination |
| `TELEGRAM_THREAD_ID` | function, optional | forum topic id |
| `RELAY_PER_INSTALL_PER_HOUR` / `RELAY_GLOBAL_PER_HOUR` | function, optional | abuse limits (defaults 20 / 300) |
| `RELAY_LEASE_SECONDS`, `RELAY_TELEGRAM_TIMEOUT_MS` | function, optional | claim lease (default 90 s) and Bot API timeout (default 25 s) |
| `DATABASE_URL` | injected by Neon at runtime | pooled Postgres connection |
| `DATABASE_URL_UNPOOLED` | local, for migrations only | direct connection |
| `EXPO_PUBLIC_TELEGRAM_REPORT_URL` | EAS Preview (configured) | deployed function base URL (https); unset hides Send |

## Local development and testing

Use Node 22.23.1 (`.nvmrc`).

```bash
# app side
pnpm typecheck && pnpm lint
node --test tests/telegram-labels.test.ts tests/telegram-delivery.test.ts   # presentation + SQLite delivery flow, mocked relay
pnpm test                                                                     # whole app suite

# relay side
cd backend/telegram-reports && pnpm install
pnpm typecheck && pnpm test && pnpm bundle:check
```

The backend is excluded from the root `tsconfig.json` and ESLint config; it has its own `package.json`, lockfile and `pnpm-workspace.yaml` and is not part of the app workspace.

To try the app against a local/dev relay, set `EXPO_PUBLIC_TELEGRAM_REPORT_URL` in the environment before starting Expo or building. Android release builds need the variable at build time (it is inlined).

## Deployment checklist

1. Neon production DB migration applied/verified. 2. Owner creates BotFather bot, adds it to the community with Post Messages permission, and fills the ignored local `.env.production`. 3. Read-only `telegram-check` passes; owner approves one labelled test document and it arrives. 4. Deploy `tgreports`, retrieve its invocation URL, and verify `/health`. 5. Set EAS Preview `EXPO_PUBLIC_TELEGRAM_REPORT_URL`. 6. Bump app patch version and Android versionCode, then run the Preview APK cloud build. 7. On a device: save a report offline, go online, send, confirm the document arrives and state becomes "Sent". 8. Edit and resend to confirm update behaviour; send the same revision again and confirm no duplicate.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| No send buttons in the app | `EXPO_PUBLIC_TELEGRAM_REPORT_URL` unset/not https at build time |
| "The sending service is not ready yet" | relay returns `not_configured`: token or chat id missing/malformed |
| Every send fails with a Telegram error | bot not in the chat or lacks post/send-media permission; run `telegram-check` |
| "Too many sends" | per-install (20/h) or global (300/h) limit; wait for the stated time or raise the env var |
| Status "interrupted" | app was closed or lost signal mid-send; Try again (safe, deduplicated) |
| Status "not sure it arrived" | relay reported an ambiguous Telegram result; confirm in the community before choosing Send anyway |

## Token rotation

1. In @BotFather: `/revoke` for the bot to issue a new token (the old one stops working immediately).
2. Update `TELEGRAM_BOT_TOKEN` in `.env.production`, run `telegram-check`, then `neon deploy --env .env.production`.
3. No app release is needed; the app never holds the token. If the token leaked, also review recent community posts.

## Fit with the Neon-based future

The relay is additive and optional: practice, bookmarks, exams, Library packages and manual JSON export work without it and without internet. It deliberately reuses the planned Neon stack (Neon Functions + Postgres) but does not touch question-pack storage, catalogue or auth; those remain separate future work.

## Local verification — 2026-12-03

- Root app suite: `pnpm test` on Node `22.23.1` / pnpm `11.10.0` — **474 total / 473 passed / 0 failed / 1 skipped / 0 cancelled**, exit `0`. The skipped case is the RU-V ASPECT isolated staging/dry-run test because the external staging pack is absent. Full log: `/tmp/test-rerun-20261203.log`.
- Focused Telegram app tests: `22/22` passed. Root TypeScript passed and the final root lint run recorded `EXIT 0`.
- Relay backend tests: `61/61` passed in an earlier session; they were not rerun as part of this documentation-only verification follow-up.
- The first root-suite attempt ending at test 308 with `EXIT 143` was interrupted by an explicit `pkill -f "node --test"` while the test worker was active; no test assertion failure was recorded. A fresh full run then completed successfully.
- These are local automated checks only. They do not establish Neon deployment, bot permissions, real Telegram delivery or physical-device behavior.

## Completion status

| Item | Status |
| --- | --- |
| App UI, labels, hook, local SQLite state, consent, tests | Implemented and tested locally |
| Relay code, migration, setup scripts (61 backend tests from earlier sessions) | Implemented, tested locally; not re-run in this session (no backend change) |
| Neon production project + relay DB migration | **Done; migration verified** |
| Neon Function deployment | **Done; deployment #2 completed; `/health` configured=true** |
| Bot token / destination permissions | **Verified by read-only `telegram-check`; token remains outside Git and app** |
| EAS Preview relay URL | **Configured and included in v0.2.0 build environment** |
| Public test document / real delivery | **Not performed; owner approval is still needed for a visible test post** |
| On-device UI check | **Not performed; host has no ADB/attached handset** |

## Remaining setup

The v0.2.0 internal APK build is accepted by EAS and currently queued. Once the build finishes, install it over the existing app and verify report consent, send success, delivery status, edit/resend and duplicate suppression. Before public end-to-end acceptance, approve one labelled test document; until that happens, Bot API preflight and `/health` are not proof of real document delivery.
