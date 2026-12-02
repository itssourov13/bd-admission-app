# Neon vs Supabase — Future Backend Architecture Audit

**Audit date:** 2026-12-02
**Repository:** /home/kali/gpt-workspace/bd-admission-app
**Branch / baseline:** feat/ju-final-import-readiness-2026-11-29 / 8deb200
**App baseline:** 0.1.15 / Android versionCode 15
**Scope:** Read-only source and documentation audit, provider research, and future architecture recommendation. No app source, database, provider project, credentials, deployment or release artifact was changed.

## Executive recommendation

**Recommend Neon as BD Admission's primary future cloud backend. Do not start a separate Supabase project for the same application data.**

Keep the existing mobile SQLite database as the offline runtime store. Use Neon PostgreSQL as the future canonical cloud database for account-linked user data, sync metadata, content catalogue/publication metadata and operational records. Use Neon Functions for server-side API/business logic, Managed Better Auth for future accounts, and Neon Object Storage for versioned book archives and large assets.

This recommendation is based on the app's actual roadmap and the owner's stated intention to use Neon, not simply on the fact that Neon is already familiar. Neon now offers enough backend primitives to cover the planned first-party services while retaining standard interfaces (PostgreSQL, Node.js, Better Auth, S3 API). Its Free tier is also stronger for database and object-storage capacity than Supabase's current Free plan.

**Important trade-off:** Supabase is currently the more established, integrated BaaS for mobile developers, especially when built-in Realtime, direct client SDK usage, RLS-backed CRUD, and mature Expo tutorials are priorities. Neon Realtime is explicitly marked **Beta** on Neon's current pricing page. Do not make correctness-critical offline sync depend on Neon Realtime today.

## 1. What the app actually needs

### Current source state confirmed

- The app is Expo SDK 57 / React Native 0.86 and remains local-first.
- SQLite migration version is **v17**. The local database holds question content, source/provenance, bookmarks, practice sessions/answers, profile and marking preferences, question reports, Library progress and package catalogue/install metadata.
- The local user profile is currently a singleton row (user_profile.id = 1); there is no implemented account/authentication or cloud learner-data sync system.
- The generated content seed is approximately **42.12 MiB** with 183 bundled entries / 17,123 question rows at the current documented checkpoint. The app has 668 WebP visual files in its offline asset pipeline.
- The Library package manager supports local ZIP import, validation, hash checking, install/update/remove and offline archive retention. The ASPECT Master QB catalogue currently has no remote download URL configured; the student path is local ZIP import.
- An optional HTTPS JSON catalogue can already be refreshed, and package download infrastructure supports durable local storage and resumable downloads.
- There is no general-purpose online backend configured for user accounts, data sync or content publishing.
- Existing question reporting is offline SQLite with a JSON Sharesheet export. Direct Telegram delivery is a separate follow-on feature in the audit dated 2026-12-02.

### Future capability map

The likely backend requirements are:

1. Optional sign-in/account identity and secure session management.
2. Sync of learner-owned data across devices: bookmarks, preferences, report records, Library reading progress and selected practice/history data.
3. A future content publishing/admin path with versioned question-bank and book catalogues.
4. Object/file storage for versioned ZIP packages, book assets, generated media and possibly user uploads.
5. Server-side API/functions for Telegram report delivery, authenticated sync, package access and future business logic.
6. A safe dev/staging/production workflow for an agent-driven repository.
7. A no-cost development/early usage path, with predictable upgrade options.

Realtime UI updates may become useful later, but no present source requirement establishes that live collaborative editing, chat or instant multi-user presence is a core product need.

## 2. Current provider comparison (checked 2026-12-02)

### Neon

Neon's backend announcement states that its backend primitives reached GA on **2026-09-17**. The current platform includes Lakebase PostgreSQL, Managed Better Auth, Node.js Functions, S3-compatible Object Storage and AI Gateway. The current Neon pricing page additionally lists Realtime as **Beta**.

Current Free-plan figures published by Neon:

| Resource | Free allowance |
|---|---:|
| Projects | 100 |
| PostgreSQL storage | 1 GB per project |
| Compute | 100 CU-hours per project/month |
| Maximum autoscale size | 2 CU |
| Branches | 10 per project |
| Managed Better Auth | Included; up to 60,000 MAU |
| Object Storage | 5 GB per project |
| Functions | Included; 1 million invocations/month |
| Function capacity allowance | 10 active + 400 waiting capacity-hours/month |
| Instant restore | 6-hour window |

Neon Functions run JavaScript/TypeScript on Node.js, in the same region as the associated database branch. Neon documents API handlers, webhook handlers, WebSockets, SSE and long-running request work as supported uses. This makes a Telegram relay and future authenticated API a natural fit.

Managed Better Auth stores identity/session state in the PostgreSQL backend. Better Auth's Expo integration documents native Expo use with secure session storage, deep-link OAuth handling and authenticated requests. Neon documents the use of Better Auth JWTs with its Data API and PostgreSQL RLS.

Neon Object Storage implements the S3 wire protocol, supports standard S3 clients and branches with the database. This can hold versioned Library ZIPs and assets without storing binary data in PostgreSQL.

**Main strengths for BD Admission**
- Strong PostgreSQL-first fit for the stated long-term database direction.
- More Free PostgreSQL storage than Supabase (1 GB vs 500 MB).
- More Free object storage (5 GB vs Supabase 1 GB).
- Managed auth, Node.js functions and S3 object storage now sit within one Neon backend platform.
- Functions and database can share a Singapore region when that region is available for the selected deployment.
- Branch-per-feature/preview workflow aligns with Claude Code and local Git feature branches.
- Standard PostgreSQL, Node.js, Better Auth and S3 interfaces provide a relatively portable foundation.

**Main trade-offs**
- Neon Realtime is currently marked Beta, not a mature GA substitute for Supabase Realtime.
- Neon's expanded backend services reached GA recently (September 2026); the PostgreSQL service is established, but the newer auth/functions/storage product surface has a shorter operating history than Supabase's integrated BaaS.
- Better Auth + Expo integration is available, but it is a more composable setup than the one-vendor Supabase client path; it needs a compatibility proof with this app's Expo SDK 57 / React Native version before adoption.
- Neon Functions run next to the database rather than being a global edge runtime. For this app, Singapore co-location is appropriate to test, but measure real Dhaka-device latency rather than assuming it is faster.
- Function usage has active/waiting capacity-hour quotas in addition to invocation counts. Monitor those rather than relying on the 1M invocation figure alone.

Official sources:
- https://neon.com/pricing
- https://neon.com/blog/neon-backend-is-ga
- https://neon.com/functions
- https://neon.com/auth
- https://neon.com/object-storage
- https://neon.com/docs/guides/data-api/access-control
- https://better-auth.com/docs/integrations/expo

### Supabase

Supabase is a more integrated BaaS product. It provides PostgreSQL, Auth, Storage, Realtime, Data API and globally distributed Deno-based Edge Functions with a cohesive SDK/documentation experience.

Current Free-plan figures published by Supabase:

| Resource | Free allowance |
|---|---:|
| Active projects | 2 |
| PostgreSQL database size | 500 MB per project |
| Auth | 50,000 monthly active users |
| File storage | 1 GB |
| Egress | 5 GB |
| Cached egress | 5 GB |
| Edge Function invocations | 500,000/month |
| Realtime messages | 2 million/month |
| Realtime peak connections | 200 |
| Free-plan inactivity | Project may pause after 7 days with too little activity |
| Database branching | Not included on Free |
| Automatic database backups | Not included on Free |

Supabase's current pricing page lists Pro from **US$25/month**, before any applicable additional usage or add-ons. Supabase's Free project pausing documentation was updated in October 2026 and confirms the 7-day inactivity behavior.

**Main strengths for BD Admission**
- More integrated Auth + Postgres RLS + Storage + Realtime + Edge Functions experience.
- First-party React Native / Expo Auth and client documentation.
- Mature Realtime functionality with documented quotas and patterns.
- Stronger turnkey path if the product needs direct mobile client queries, realtime database change feeds, presence, broadcast and integrated RLS policies with minimal custom API work.
- The Supabase ecosystem has extensive tutorials and third-party integrations. PowerSync's Supabase integration is explicitly documented.

**Main trade-offs**
- Smaller Free database (500 MB) and object storage (1 GB) than the current Neon Free plan.
- Free projects can pause after 7 days of low activity; this is inconvenient for an early production app that may have uneven usage.
- Only two active Free projects, and Free does not include database branching.
- Supabase-specific client, Storage, Auth, Realtime and Edge Function usage makes a later switch of the full backend more involved. PostgreSQL data itself remains portable, but the surrounding product services need separate migration.
- Edge Functions use the Deno-based runtime and have platform limits; this is not necessarily a drawback, but it is another runtime to target if the app's server-side codebase is standard Node.js/TypeScript.

Official sources:
- https://supabase.com/pricing
- https://supabase.com/docs/guides/functions
- https://supabase.com/docs/guides/realtime/limits
- https://supabase.com/kb/faqs/platform/free-project-pausing
- https://supabase.com/docs/guides/auth/architecture
- https://supabase.com/docs/guides/deployment/going-into-prod
- https://supabase.com/blog/react-native-offline-first-watermelon-db

## 3. Fit against BD Admission's roadmap

| Requirement | Neon | Supabase | Audit result |
|---|---|---|---|
| Standard PostgreSQL database | Yes | Yes | Tie |
| Free database capacity | 1 GB/project | 500 MB/project | Neon |
| Free object/file capacity | 5 GB S3 storage | 1 GB Storage | Neon |
| Expo authentication path | Better Auth Expo integration | First-party Supabase Expo guides | Supabase is simpler/more mature |
| Server-side Telegram/API logic | Node.js Functions in DB region | Deno Edge Functions | Both suitable |
| Built-in Realtime | Beta | Mature GA Realtime | Supabase |
| Branch-per-feature free workflow | 10 Neon branches/project | No Free branching | Neon |
| Offline SQLite sync | Requires sync architecture | Requires sync architecture | Neither automatic |
| PowerSync / PostgreSQL sync option | Neon explicitly listed as supported PostgreSQL host | Native Supabase integration documented | Both; Supabase is more turnkey |
| Future ZIP/book asset storage | S3-compatible Neon Object Storage | Integrated Storage/CDN | Both |
| Idle free project behavior | Compute scales/suspends to zero; project is not documented as 7-day paused | Project can pause after 7 days of inactivity | Neon for intermittent usage |
| Component portability | PostgreSQL + Node + Better Auth + S3 standards | PostgreSQL plus more Supabase-specific service APIs | Neon |
| Integrated mobile BaaS breadth | Growing; Realtime still Beta | Broader/more mature today | Supabase |

## 4. Offline-first architecture: neither provider replaces SQLite

Do not interpret "Neon is the cloud database" as "move all app data access from SQLite to remote PostgreSQL."

The current architecture and user experience rely on:
- immediate local question lookup and offline practice;
- a local question/content database;
- locally stored user preferences and learner state;
- downloaded/offline book packages and assets;
- safe, restart-aware package import and upgrade.

The correct architecture is a two-layer system:

    Neon cloud backend
      PostgreSQL: accounts + cloud state
      Functions: API + business logic
      Better Auth: identity + sessions
      Object Storage: ZIPs + assets
                    |
                    | HTTPS / authenticated sync
                    | pull/push by cursor + outbox
                    v
      BD Admission Android / iOS app
      Local SQLite remains operational
      Question banks + learner state
      Downloaded packages + local files

The cloud database is the cross-device and service-side canonical layer. The mobile SQLite database remains the local operational store. A device must still be able to open the app, practise, read installed books and create a report when the backend is unavailable.

### Suggested cloud data boundaries

**PostgreSQL**
- User/account mapping and account settings.
- Per-user cloud sync records (bookmarks, preferences, report metadata, reading progress and selected practice history).
- Device/sync cursors and upload idempotency keys.
- Versioned catalogue and publication metadata.
- Content publishing state, package manifest/checksum, rights/provenance and release history.
- Telegram delivery state and safe operational metadata.

**Object Storage**
- Versioned book ZIPs or split content packages.
- Original app-owned book/diagram assets and thumbnails.
- Other large binary content.

**Local SQLite**
- Existing question/option/source tables and local query path.
- Active practice sessions and answer writes.
- Installed question/book content.
- Local reading progress and learner state, with sync added later.
- Pending outbox operations until cloud acknowledgement.

Do not upload the 42 MiB bundled database to every user. Keep package distribution versioned and hash-verified using the existing package contract. Publish small metadata/manifests in PostgreSQL and store package archives/assets in object storage.

## 5. Recommended Neon architecture

### Platform

- **Primary database:** Neon PostgreSQL.
- **Region:** prefer AWS Singapore (ap-southeast-1) when available for the database and matching Neon Functions deployment. Confirm in the current Console during project creation and benchmark from an actual Bangladesh mobile network before finalizing.
- **Server/API runtime:** Neon Functions using Node.js + TypeScript; Hono is a suitable HTTP router where helpful.
- **Identity:** Neon Managed Better Auth when account login is introduced. Verify Expo SDK 57 compatibility in a small isolated branch before app-wide adoption.
- **Files:** Neon Object Storage through its S3-compatible API for book archives/assets.
- **Access:** Neon Data API for carefully selected JWT/RLS-backed user-facing operations where it fits; use Functions for privileged/domain operations. Do not expose the database owner connection string to the mobile app.
- **Environment workflow:** separate dev/staging/production branches or projects and deploy migrations deliberately. Never run test writes against production user data.

### Initial Telegram report integration

Use a Neon Function for the HTTPS report endpoint:
1. Validate a versioned report payload and request identity/rate limits.
2. Enforce the one fixed Telegram destination on the server.
3. Record the idempotency/submission key in Postgres.
4. Call Telegram Bot API using a server-side secret.
5. Store the result/message reference and return a minimal status.
6. Keep the full local report in SQLite and preserve the manual JSON Sharesheet path.

This first feature should not create a general account requirement. Anonymous/unauthenticated delivery can be evaluated with abuse controls; when accounts exist, the delivery policy can incorporate a verified account or app-issued anonymous installation identity. Do not trust a static client API key as a secret.

### Future sync

Start with a clear provider-neutral sync boundary, not a broad database rewrite:
- Stable IDs for cloud-synced records.
- Per-record updated_at / revision or version.
- A local durable outbox for pending mutations.
- A server sync cursor for incremental pull.
- Tombstones for deletes so removed records are propagated.
- Explicit conflict rules per entity; do not blindly apply last-write-wins to exam attempts/results without examining their semantics.
- Idempotent push operations so an app retry after a timeout cannot duplicate records.
- Account linking/merge rules before enabling cross-device sync.
- Sync only required learner data; do not sync the entire question bank by default.

### Real-time / PowerSync

Do not make the initial implementation dependent on Neon Realtime while the product is marked Beta.

If later requirements justify true live cross-device SQLite sync, evaluate PowerSync as a separate phase. Its current documentation lists Neon as a supported PostgreSQL provider and describes streaming Postgres changes into client SQLite, with local writes queued for upload. This means choosing Neon does not close the door on a managed SQLite sync engine. However, the current app has its own expo-sqlite adapter/repositories and schema v17; PowerSync adoption would require a compatibility/migration proof, not a drop-in switch.

For the first sync release, an HTTPS pull/push API with an outbox and cursor is likely simpler than immediately replatforming the local DB layer.

## 6. Why not Supabase for this app?

Supabase would be the stronger recommendation if the top priority were:
- getting a fully integrated BaaS online immediately;
- relying on built-in mature Realtime for interactive features;
- using Supabase Auth and client SDK directly throughout the Expo app;
- avoiding custom sync/API composition even at the cost of stronger provider coupling.

That is not the app's immediate need. The app is intentionally offline-first; core flows must not depend on realtime network connectivity. A custom, durable synchronization API is required whichever provider is selected. Neon can host that API and the PostgreSQL state; PowerSync remains an optional later solution.

Starting with Supabase and later moving the same product to Neon would mean migrating more than PostgreSQL tables: auth users/password/session state, file objects and permissions, database policies/JWT claims, Edge Functions, Realtime dependencies and any Supabase-specific client calls must also be addressed separately. Starting with Neon now avoids intentionally creating that second migration for the stated long-term Neon direction.

## 7. Risks and controls for the Neon recommendation

1. **Newer backend service surface:** Neon Backend GA was announced 2026-09-17; Managed Better Auth, Functions and Object Storage are new compared with the mature Neon PostgreSQL core. Validate each service with a small staging vertical slice before making it critical to the app.
2. **Realtime Beta:** do not base sync correctness, report delivery or critical notification state on Realtime Beta. Use durable Postgres state plus an explicit sync cursor/outbox.
3. **Free compute quota:** 100 CU-hours per project/month is not unlimited always-on compute. Auto-suspend reduces idle use but can add cold-start latency. Monitor compute usage and function active/waiting capacity hours.
4. **Storage growth:** 1 GB PostgreSQL is adequate for early account/metadata/sync state, but not a reason to place ZIPs, diagrams or videos in database rows. Keep binaries in object storage and retain cleanup/retention policies.
5. **Backups and recovery:** Neon Free's six-hour instant-restore window is not a substitute for a long-term independent backup/export policy. Test restore/export and protect production user data before public launch.
6. **Auth integration:** validate Better Auth, Expo deep links, SecureStore and session renewal against Expo SDK 57 / React Native 0.86. Do not enable mandatory login for the current offline app.
7. **Security model:** use PostgreSQL grants and RLS for user-owned rows exposed through the Data API; privileged Functions must validate JWT/session and ownership. Keep owner/database credentials server-side.
8. **Regional performance:** Singapore is a practical first candidate for Bangladesh users, but measure API round-trip, database cold start, file download and mobile-network reliability on real networks. Do not infer the whole app's latency from a provider benchmark.

## 8. Decision and next steps

### Recommended choice

**Neon is the preferred primary cloud backend for BD Admission. Supabase should remain an alternative, not a second database or parallel backend.**

### Suggested phases

**Phase 0 — now**
- Do not migrate local SQLite.
- Use Neon as the selected future backend direction.
- For the Direct Telegram report feature, evaluate a Neon Function + Postgres idempotency state + server-side Telegram secret.
- Keep the report locally saved and manual JSON share available.

**Phase 1 — first general online capability**
- Create a dedicated Neon project in Singapore if available.
- Set up separate dev/staging and production branches.
- Implement Better Auth in a small Expo SDK 57 compatibility spike.
- Design the cloud schema and authenticated API contract before syncing user data.
- Keep the mobile app fully usable without an account.

**Phase 2 — user data sync**
- Add local outbox, server cursor, stable IDs, tombstones and entity-specific conflict rules.
- Start with low-risk state (preferences, bookmarks, reading progress and reports).
- Rehearse restore, duplicate retry, account linking and cross-device merge.

**Phase 3 — online content/books**
- PostgreSQL holds catalogue/manifest/publication metadata and version records.
- Object Storage holds signed/controlled download targets for versioned ZIPs/assets.
- Continue using the existing app-side hash validation, preview/confirm, SQLite import and offline archive retention.

**Phase 4 — optional real-time sync**
- Evaluate PowerSync with Neon against the existing SQLite schema and app repositories.
- Consider Neon Realtime only after its Beta status changes and the feature provides material value.

### Provisioning status

This audit does not create or configure a Neon project, database, function, bucket, auth provider, Telegram bot or API secret. No Supabase/Neon resources were changed. The recommendation is an architecture direction, not a claim that the online backend is already implemented.

## 9. Final conclusion

Neon wins for BD Admission's stated long-term plan because the app needs a portable PostgreSQL core, backend APIs, identity, object storage for downloadable content and agent-friendly environment branches, while keeping mobile SQLite as the offline store. Neon now provides those primitives in one platform and has stronger current Free database/object-storage allowances.

Supabase remains objectively stronger for an integrated mobile BaaS and mature built-in Realtime. If the product roadmap changes to prioritize realtime-first features and direct Supabase SDK usage over a PostgreSQL-first custom API, re-evaluate. With the roadmap and source state inspected today, however, **choose Neon and do not split the backend across Neon + Supabase.**

## Sources (official documentation / product material)

### Neon
- https://neon.com/pricing
- https://neon.com/blog/neon-backend-is-ga
- https://neon.com/blog/neon-free-plan-1-gb-per-project
- https://neon.com/functions
- https://neon.com/auth
- https://neon.com/object-storage
- https://neon.com/docs/guides/data-api/access-control
- https://neon.com/demos/regional-latency

### Supabase
- https://supabase.com/pricing
- https://supabase.com/docs/guides/functions
- https://supabase.com/docs/guides/realtime/limits
- https://supabase.com/kb/faqs/platform/free-project-pausing
- https://supabase.com/docs/guides/auth/architecture
- https://supabase.com/docs/guides/deployment/going-into-prod
- https://supabase.com/blog/react-native-offline-first-watermelon-db

### Expo and SQLite sync
- https://better-auth.com/docs/integrations/expo
- https://powersync.com/sync-postgres
