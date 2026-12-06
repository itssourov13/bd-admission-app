<div align="center">

<img src="docs/assets/brand/readme-banner.png" alt="BD Admission — Prepare smarter. Move forward." width="100%" />

# BD Admission

**Offline-first admission preparation for Bangladesh.**<br />
Practice university and medical admission questions in Bangla or English — with or without an internet connection.

[![Platform](https://img.shields.io/badge/platform-Android-3DDC84?logo=android&logoColor=white)](docs/ANDROID_RELEASE.md)
[![Expo SDK](https://img.shields.io/badge/Expo_SDK-57-000020?logo=expo&logoColor=white)](https://docs.expo.dev/)
[![React Native](https://img.shields.io/badge/React_Native-0.86-61DAFB?logo=react&logoColor=black)](https://reactnative.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![SQLite](https://img.shields.io/badge/storage-SQLite_offline-003B57?logo=sqlite&logoColor=white)](docs/ARCHITECTURE.md)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

[Product overview](docs/APP_OVERVIEW.md) · [Current state](docs/CURRENT_STATE.md) · [Architecture](docs/ARCHITECTURE.md) · [Releases](docs/ANDROID_RELEASE.md) · [Changelog](docs/CHANGELOG.md)

</div>

---

## Contents

- [App preview](#app-preview)
- [Features](#features)
- [Content coverage](#content-coverage)
- [Content integrity](#content-integrity)
- [Android preview releases](#android-preview-releases)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Quality gates](#quality-gates)
- [Documentation](#documentation)
- [License](#license)

## App preview

<p align="center">
  <img src="docs/assets/showcase/01-home-screen.jpg" alt="BD Admission home screen and offline question catalogue" width="24%" />
  <img src="docs/assets/showcase/02-varsity-screen.jpg" alt="University question-bank catalogue including Rajshahi University" width="24%" />
  <img src="docs/assets/showcase/03-flash-screen.jpg" alt="Timed Flash Question practice screen" width="24%" />
  <img src="docs/assets/showcase/04-custom-practice-screen.jpg" alt="Scrollable subject-based Custom Practice screen" width="24%" />
</p>
<p align="center"><sub>Home · Varsity catalogue · Flash Questions · Custom Practice</sub></p>

## Features

| | |
|---|---|
| **📴 Offline-first** | Question banks, practice sessions, bookmarks, profile and history live in a local SQLite database. No account or connection required. |
| **🛍️ Online/Offline Store** | Browse signed content offers and install/update/remove university collections and publications. Once installed, content and supported figures work offline. Downloads require a build configured with a Store HTTPS endpoint and trusted public key; no production host is included by default. |
| **🏛️ University + Medical** | Institution-based catalogues with papers, sessions, units and subject filters. |
| **⚡ Flash Questions** | Timed, one-question-at-a-time practice with instant feedback and persistent history. |
| **📝 Standard Exam** | Paper-specific exam patterns where a complete, sourced configuration exists; configurable marking profiles; review flags and result summaries. |
| **🎯 Custom Practice** | Build sessions from any subject or scope without pretending to follow an official pattern. |
| **📚 Publications & Books** | A separate publication library with book reading, chapter search, test templates and versioned ZIP package install/offline management. |
| **🌐 Bilingual** | Bangla and English interface, mathematical notation and bundled question figures. |
| **🌙 Light & dark themes** | Shared design tokens across both themes. |
| **🚩 Issue reporting** | Report content problems on any question, edit them later in Profile, and share a privacy-bounded JSON export. |

## Content coverage

Canonical question packs, books and figures live in the separate `bd-admission-content` repository (not in this app repository); tooling finds it through `CONTENT_ROOT` or the sibling checkout. Production builds ship an empty question-content seed (bundle=none); collections are delivered by the signed Online/Offline Store and installed into local SQLite, so they work offline after installation and restart. Collections are acquired on demand through the optional signed Online/Offline Store when its HTTPS base URL and trusted public key are configured. Existing installations adopt previously bundled content without rewriting question or learner-owned records. Local SQLite remains the operational source for practice and installed content.

| Collection | Scope |
|---|---|
| **Rajshahi University (RU)** | Science units with source provenance, figures and explanation coverage |
| **University of Chittagong (CU)** | A Unit — Science historical collection |
| **Jahangirnagar University (JU)** | Consolidated JU question bank |
| **HSTU** | Admission question bank with explanations |
| **University of Dhaka (DU)** | Admission question bank |
| **ASPECT Library** | RU-V historical printed sets remain a standalone publication; the separate ASPECT Master QB is a full 14,564-question book offered through the package catalogue and local ZIP import (not bundled in the question seed) |

Exact per-collection paper, question, option and verification counts change as content is imported, so they are kept in [CURRENT_STATE.md](docs/CURRENT_STATE.md) and [APP_OVERVIEW.md](docs/APP_OVERVIEW.md) rather than here.

## Content integrity

Accuracy matters more than volume for exam preparation. The project follows a few firm rules:

- **Verification states are explicit.** Answer verification and content verification are tracked separately. Unverified or candidate keys are never presented as official.
- **No invented exam rules.** Question quotas, durations, subject distributions and marking values come from sources. When a paper has no usable configuration, the app offers Custom Practice instead.
- **Provenance is preserved.** Every question keeps its source, paper, session and unit metadata.
- **User data is protected.** Content updates never overwrite bookmarks, profile settings, practice history or issue reports.

See [EXAM_RULE_RESEARCH.md](docs/EXAM_RULE_RESEARCH.md), [QUESTION_DATA_SCHEMA.md](docs/QUESTION_DATA_SCHEMA.md), [QUESTION_IMPORT_WORKFLOW.md](docs/QUESTION_IMPORT_WORKFLOW.md), and the [ASPECT answer-status reconciliation](docs/audits/ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md).

**ASPECT Master QB (v3):** Muse-based mapping currently identifies 14,165 verified answers and 399 evidence-backed answer exceptions; content status and practice gating are independent (13,230 gate-open / 1,334 blocked). The v3 package is acquired separately through the Library package catalogue/local ZIP workflow, not bundled into the question seed. Its download path uses a resumable, checksum-gated lifecycle. The 499 original source image crops remain paused and excluded; no question is practice-ready solely because its gate is open.

## Android preview releases

Builds are internal EAS **preview APKs** for `com.admissionbd.app`. The v0.2.2 APK is built, installed and owner-checked; the owner reports the previously raised issues pass on device. It is not a Google Play release.

| Version | Status | Link |
|---|---|---|
| **v0.2.2** (versionCode 22) | Built, installed and owner-checked | [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/a05faa81-1bce-4bcb-acc2-67d6c7b6ad63) |
| **v0.2.1** (versionCode 21) | EAS accepted; build in progress (APK pending) | [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/7e3ebbee-1ef9-45ad-88d8-aa8a4eec0a36) |
| **v0.2.0** (versionCode 20) | Built; internal APK available | [Download APK](https://expo.dev/artifacts/eas/Fzk4iD9VDHdF49cVIEuxyWsQTi1wBuF2O32QbUuILyw.apk) · [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/3a3d3c48-bf6a-49f7-ab75-8d53092e6ca4) |
| **v0.1.14** (versionCode 14) | Built, installed and owner-checked | [Download APK](https://expo.dev/artifacts/eas/h88cTwcEB06zeI78bAEoaKCHha8bKBb0_xzFXQn1PnM.apk) · [EAS build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/dccfc882-d3f2-4c94-92b6-7685cdfd4508) |
| **v0.1.12** (versionCode 12) | Built, installed and owner-checked | [Download APK](https://expo.dev/artifacts/eas/TMGMPfAQMCOrlZ4hKHmZSx-iDDCLjN57_FwM5zGA66Y.apk) · [Build page](https://expo.dev/accounts/sk_king13/projects/bd-admission-app/builds/32339eb3-cef2-45fa-b268-2917fecd82be) |

EAS artifacts expire. The v0.1.14 APK link is valid until about 2026-12-13 04:56 Asia/Dhaka. Full release history, scope and verification notes are in [ANDROID_RELEASE.md](docs/ANDROID_RELEASE.md). Open runtime observations are tracked in [RUNTIME_ISSUES.md](docs/RUNTIME_ISSUES.md).

## Tech stack

| Layer | Technology |
|---|---|
| App framework | React Native 0.86 · React 19 · Expo SDK 57 |
| Navigation | Expo Router (file-based) |
| Language | TypeScript |
| Styling | NativeWind with shared theme and brand tokens |
| Storage | `expo-sqlite`, the local source of truth |
| Content pipeline | Node.js build scripts that validate packs and generate the seed |
| Builds | EAS Build (Android preview / internal distribution) |

## Content repository and Store delivery

The canonical content source is the sibling repository `bd-admission-content` (private-intended; local commits only). Its `bdc` CLI validates, builds, signs, verifies, uploads and publishes the signed Store tree (reusing this repository's publisher). The app downloads and verifies offers, installs them into SQLite and app-private storage, and then works offline, including after restart. Configure builds with the public `EXPO_PUBLIC_STORE_BASE_URL` and `EXPO_PUBLIC_STORE_PUBLIC_KEYS` only; never put signing keys, database URLs or storage credentials in this repository. See `docs/store/CONTENT_ROOT.md`, `docs/store/ARCHITECTURE.md` and `docs/HANDOFF.md`.

## Architecture

```mermaid
flowchart LR
    A["bd-admission-content<br/>canonical packs, books, figures"] --> B["scripts/build-content.mjs<br/>production bundle=none"]
    A --> P["bdc build --sign<br/>signed catalogue + manifests + objects"]
    P -. "optional HTTPS" .-> C["Store catalogue / object downloads"]
    C --> D["App-private content-addressed files"]
    B --> E[("On-device SQLite")]
    D --> E
    E --> F["Repositories & services"]
    F --> G["Home · Store · Varsity · Medical · Flash · Exam · Library · Profile"]
    U["Learner data<br/>bookmarks · history · reports"] --- E
```

Content sync and Store installation are recoverable and preserve user-owned tables. The signed publisher tree is static and optional; app startup never requires a Store network request. Details are in [ARCHITECTURE.md](docs/ARCHITECTURE.md), [DECISIONS.md](docs/DECISIONS.md), [Store runtime](docs/store/RUNTIME.md), [Store backend/hosting](docs/store/BACKEND.md), [Store publishing](docs/store/PUBLISHING.md) and [STARTUP_PERFORMANCE.md](docs/STARTUP_PERFORMANCE.md).

<details>
<summary><strong>Project structure</strong></summary>

```text
bd-admission-app/
├── app/                    # Expo Router routes
├── src/
│   ├── components/         # Shared UI and common components
│   ├── features/           # Feature modules (reports, practice, …)
│   ├── db/                 # SQLite schema, migrations and seed sync
│   ├── repositories/       # Data access
│   ├── services/           # Domain logic
│   ├── content/            # Content manifest and helpers
│   ├── i18n/               # Bangla / English translations
│   ├── settings/           # Theme, haptics and preferences
│   └── types/              # Shared types (question-pack schema, …)
├── (no data/)              # Production content lives in the sibling bd-admission-content repository
├── scripts/                # Content build, validation and asset tooling
├── tests/                  # Node test runner suites
└── docs/                   # Product, engineering and release documentation
```

</details>

## Getting started

**Prerequisites:** Node.js **22.23.1** and pnpm **11.10.0**. Running the TypeScript test files needs Node 22.23.1.

```sh
nvm use 22.23.1
pnpm install
pnpm start          # builds the content seed if needed, then starts Expo
pnpm android        # native Android run
```

| Script | Purpose |
|---|---|
| `pnpm test` | Run the automated test suites |
| `pnpm typecheck` | TypeScript `--noEmit` |
| `pnpm lint` | Expo ESLint configuration |
| `pnpm content:build` / `content:check` | Generate / verify the bundled SQLite seed |
| `pnpm packs:validate` | Validate question packs against the schema |
| `pnpm question-assets:check` | Verify question figure references |
| `pnpm doctor` | Expo Doctor project health check |

Before preparing content or a release, read the [development notes](docs/APP_OVERVIEW.md), the [Android build guide](docs/ANDROID_BUILD_GUIDE.md) and the [local preview guide](docs/EXPO_LOCAL_PREVIEW.md).

## Quality gates

A release candidate must pass all of the following on Node 22.23.1:

1. `pnpm typecheck`
2. `pnpm lint`
3. `pnpm test`
4. `pnpm packs:validate` and `pnpm content:check`
5. `pnpm question-assets:check`
6. `git diff --check`

Manual device checks are recorded in [QA_CHECKLIST.md](docs/QA_CHECKLIST.md). Features stay *Implemented — Pending Owner Verification* until they are checked on a physical device.

## Documentation

| Area | Documents |
|---|---|
| Product | [App overview](docs/APP_OVERVIEW.md) · [Project context](docs/PROJECT_CONTEXT.md) · [Current state](docs/CURRENT_STATE.md) · [Branding](docs/BRANDING.md) |
| Engineering | [Architecture](docs/ARCHITECTURE.md) · [Decisions](docs/DECISIONS.md) · [Startup performance](docs/STARTUP_PERFORMANCE.md) · [Implementation log](docs/implementation/IMPLEMENTATION_LOG.md) · [Package management](docs/library/PACKAGE_MANAGEMENT.md) · [Store runtime](docs/store/RUNTIME.md) · [Store backend](docs/store/BACKEND.md) · [Store publishing](docs/store/PUBLISHING.md) |
| Content | [Data schema](docs/QUESTION_DATA_SCHEMA.md) · [Import workflow](docs/QUESTION_IMPORT_WORKFLOW.md) · [Visual assets](docs/QUESTION_VISUAL_ASSETS.md) · [Quality audit](docs/QUESTION_QUALITY_AUDIT.md) · [Exam-rule research](docs/EXAM_RULE_RESEARCH.md) · [JU migration](docs/JU_COLLECTION_MIGRATION.md) · [ASPECT import](docs/RUV_ASPECT_IMPORT.md) · [Master QB answer-status reconciliation](docs/audits/ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md) |
| Release & QA | [Android releases](docs/ANDROID_RELEASE.md) · [Build guide](docs/ANDROID_BUILD_GUIDE.md) · [QA checklist](docs/QA_CHECKLIST.md) · [Runtime issues](docs/RUNTIME_ISSUES.md) · [Changelog](docs/CHANGELOG.md) |
| Handoff | [Task state](docs/TASK_STATE.md) · [Handoff](docs/HANDOFF.md) |

## License

Original application source code and project-authored materials are licensed under [Apache-2.0](LICENSE).

Admission question content, institutional names and logos, and other third-party materials keep their own rights. See [NOTICE](NOTICE) and the [licensing notes](docs/LICENSING.md).

<div align="center">
<sub>Built for students preparing for admission in Bangladesh.</sub>
</div>


## ASPECT Master QB visual assets

The ASPECT Master QB v3 visual collection is delivered through the Store as 668 lossless WebP figure objects (662 placed / 6 held) and installed offline into app-private storage; it is not bundled in the APK. Question-specific stem, option and explanation visuals are resolved through an asset overlay, so mapped visuals remain available in Browse Question even when a question is practice-blocked; existing practice and exam eligibility rules are unchanged. Six suspicious option placements remain held rather than attached to an incorrect option. Integration details and verification evidence are in [`docs/audits/ASPECT_MASTER_QB_VISUAL_INTEGRATION_2026-11-30.md`](docs/audits/ASPECT_MASTER_QB_VISUAL_INTEGRATION_2026-11-30.md). The owner installed v0.1.15 and reports an overall app QA pass; a per-placement audit of all 668 images and a separately enumerated airplane-mode matrix are not claimed. See [`docs/QA_CHECKLIST.md`](docs/QA_CHECKLIST.md) and [`docs/audits/LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md`](docs/audits/LIBRARY_PACKAGE_ASSET_LIMITATIONS_2026-12-01.md).
