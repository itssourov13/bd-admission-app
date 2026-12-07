<div align="center">

<img src="docs/assets/brand/readme-banner.png" alt="BD Admission banner: app name, the tagline Prepare smarter. Move forward., and three app screens (Store, Home and Flash Questions)" width="100%" />

# BD Admission

**Offline-first admission preparation for Bangladesh.**<br />
Practise university and medical admission questions in Bangla or English, with or without an internet connection.

[![Platform](https://img.shields.io/badge/platform-Android-3DDC84?logo=android&logoColor=white)](docs/ANDROID_RELEASE.md)
[![Expo SDK](https://img.shields.io/badge/Expo_SDK-57-000020?logo=expo&logoColor=white)](https://docs.expo.dev/)
[![React Native](https://img.shields.io/badge/React_Native-0.86-61DAFB?logo=react&logoColor=black)](https://reactnative.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![SQLite](https://img.shields.io/badge/storage-SQLite_offline-003B57?logo=sqlite&logoColor=white)](docs/ARCHITECTURE.md)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

[Product overview](docs/APP_OVERVIEW.md) · [Current state](docs/CURRENT_STATE.md) · [Architecture](docs/ARCHITECTURE.md) · [Releases](docs/ANDROID_RELEASE.md) · [Changelog](docs/CHANGELOG.md)

</div>

---

## App preview

<div align="center">
<table>
<tr>
<td align="center" valign="top">
<img src="docs/assets/showcase/01-home.jpg" width="260" alt="Home screen: the hero with Start practising and Take a mock exam buttons, and an empty Browse questions area that invites the learner to open the Store" /><br />
<b>Home</b><br /><sub>Practice and mock-exam actions. The empty catalogue is intentional: collections are downloaded from the Store, never pre-filled with sample questions.</sub>
</td>
<td align="center" valign="top">
<img src="docs/assets/showcase/02-store.jpg" width="260" alt="Store screen: the offline shelf summary, search, category filters and installed university collections with Open and Remove actions" /><br />
<b>Store</b><br /><sub>Signed question collections and books that work offline once installed. The installed count belongs to the capture device.</sub>
</td>
<td align="center" valign="top">
<img src="docs/assets/showcase/03-publications.jpg" width="260" alt="Publisher page for ASPECT listing two installed university question banks with their verification and practice-ready labels" /><br />
<b>Publications</b><br /><sub>Publisher libraries with edition, language and verification labels on every question bank.</sub>
</td>
</tr>
</table>
<table>
<tr>
<td align="center" valign="top">
<img src="docs/assets/showcase/04-flash.jpg" width="260" alt="Flash Question practice: a Bangla multiple-choice question with four options, a countdown timer, progress bar and Skip button" /><br />
<b>Flash Questions</b><br /><sub>One timed question at a time, 30 seconds by default, with a configurable duration.</sub>
</td>
<td align="center" valign="top">
<img src="docs/assets/showcase/05-standard-exam.jpg" width="260" alt="Standard Exam: answered counter, exam countdown, a scrollable question list with a figure-based question and a Submit button" /><br />
<b>Standard Exam</b><br /><sub>Timed exam sessions with a question navigator, review flags and a result summary.</sub>
</td>
</tr>
</table>
<sub>Genuine Android captures with the system status bar removed. Question text and counts are content installed on the capture device, not product-wide claims.</sub>
</div>

## Contents

- [Features](#features)
- [Question collections](#question-collections)
- [Publications and ASPECT Library](#publications-and-aspect-library)
- [Content integrity](#content-integrity)
- [Offline-first architecture](#offline-first-architecture)
- [Android preview status](#android-preview-status)
- [Tech stack](#tech-stack)
- [Development setup](#development-setup)
- [Tests and quality gates](#tests-and-quality-gates)
- [Documentation](#documentation)
- [License and content rights](#license-and-content-rights)

## Features

| | |
|---|---|
| **Offline-first** | Question banks, practice sessions, bookmarks, profile and history live in a local SQLite database. No account is needed, and core journeys never require a connection. |
| **Signed Store** | Browse signed offers and install, update or remove question collections and books. Installed content keeps working offline, including after a restart. |
| **Flash Questions** | Timed, one-question-at-a-time practice with instant feedback and persistent history. |
| **Standard Exam** | Exam sessions use a paper's own pattern only when a complete, sourced configuration exists. Otherwise the app offers an explicit, unscored Custom Practice. Marking profiles, review flags and result summaries are included. |
| **Custom Practice** | Build sessions from any subject or scope without presenting them as an official pattern. |
| **Publications and books** | A separate library for publisher question banks and books, with reading, chapter search and versioned package install. |
| **Bilingual** | Bangla and English interface, mathematical notation and question figures. |
| **Light and dark themes** | One design system and shared tokens across both themes. |
| **Local profile** | Edit your name inline and choose a profile photo from the gallery. Both stay on the device; the photo is stored privately and never included in reports, exports or network requests. |
| **Issue reporting** | Report a problem on any question, review reports later in Profile and share a privacy-bounded JSON export. |

## Question collections

The app covers Varsity (university) and Medical admission categories; Engineering is shown as Coming Soon. Question content is not stored in this repository or bundled in the app. It lives in the separate `bd-admission-content` repository and reaches the device through the signed Store, so a fresh install starts with an empty catalogue and an **Open Store** entry point.

University collections are organised by institution, paper, session and unit with subject filters, source provenance and local figures. Published collections have included Rajshahi University, Jahangirnagar University, University of Chittagong, HSTU and University of Dhaka material; what is installable at any time depends on what the Store currently offers. Exact per-collection counts and verification states change as content is published, so they are kept in [CURRENT_STATE.md](docs/CURRENT_STATE.md) and [APP_OVERVIEW.md](docs/APP_OVERVIEW.md) rather than repeated here.

## Publications and ASPECT Library

The Library is a separate area for publisher question banks and books. Practice from a book stays scoped to that book and does not inherit university exam rules.

- **ASPECT Master Question Bank (Science, 2026)** is a 14,564-question publication delivered as a package. Its answer-status mapping, practice gate and figure coverage are tracked on separate axes; see the [answer-status reconciliation](docs/audits/ASPECT_MASTER_QB_ANSWER_STATUS_RECONCILIATION_2026-11-29.md) and the [visual integration record](docs/audits/ASPECT_MASTER_QB_VISUAL_INTEGRATION_2026-11-30.md).
- **RU-V printed source sets** are a standalone publication and are never merged into the university question pool ([import notes](docs/RUV_ASPECT_IMPORT.md)).
- Package downloads are resumable and checksum-gated, and installed books and figures work offline.

## Content integrity

Accuracy matters more than volume for exam preparation.

- **Verification is explicit.** Answer verification, content verification, practice gating and distribution rights are tracked separately. Unverified or candidate keys are never shown as official.
- **No invented exam rules.** Question quotas, durations and marking values come from sources. When a paper has no usable configuration, the app falls back to Custom Practice.
- **Provenance is preserved.** Questions keep their source, paper, session, unit and page metadata where known.
- **Learner data is protected.** Content installs and updates never overwrite bookmarks, profile data, practice history or issue reports.

See [EXAM_RULE_RESEARCH.md](docs/EXAM_RULE_RESEARCH.md), [QUESTION_DATA_SCHEMA.md](docs/QUESTION_DATA_SCHEMA.md) and [QUESTION_IMPORT_WORKFLOW.md](docs/QUESTION_IMPORT_WORKFLOW.md).

## Offline-first architecture

```mermaid
flowchart LR
    A["bd-admission-content<br/>canonical packs, books, figures"] --> P["bdc build --sign<br/>signed catalogue, manifests, objects"]
    P -. "optional HTTPS" .-> C["Store catalogue and object downloads"]
    C --> D["App-private verified files"]
    C --> E[("On-device SQLite")]
    D --> E
    E --> F["Repositories and services"]
    F --> G["Home · Library · Store · Profile · practice and exams"]
    U["Learner data<br/>bookmarks · history · reports · profile"] --- E
```

SQLite is the source of truth for installed content and learner data. The Store is optional: app startup, Home, practice, exams and reading never require it, and downloaded objects are SHA-256 verified before use. Existing installs keep their learner data across content installs, updates and removals. The app only knows the public `EXPO_PUBLIC_STORE_BASE_URL` and trusted public keys; signing keys and credentials never belong in this repository. Details: [ARCHITECTURE.md](docs/ARCHITECTURE.md), [Store runtime](docs/store/RUNTIME.md), [Store publishing](docs/store/PUBLISHING.md) and [content root](docs/store/CONTENT_ROOT.md).

## Android preview status

Builds are internal EAS **preview APKs** for `com.admissionbd.app`. The latest build is **v0.2.3** (versionCode 23), which finished, was installed and was owner-checked on 2026-12-07. The owner confirmed the previous Store navigation pause is fixed when no download is active; two new issues remain open for the next update: the Profile photo crop flow lacks a visible Save action, and active Store downloads cause app-wide responsiveness drops. This is an internal preview, **not a Google Play production release**, and no Play submission has been made. Build links and verification notes are in [ANDROID_RELEASE.md](docs/ANDROID_RELEASE.md); open observations are in [RUNTIME_ISSUES.md](docs/RUNTIME_ISSUES.md).

## Tech stack

| Layer | Technology |
|---|---|
| App framework | React Native 0.86, React 19, Expo SDK 57 |
| Navigation | Expo Router (file-based) |
| Language | TypeScript |
| Styling | NativeWind with shared theme and brand tokens |
| Storage | `expo-sqlite` as the local source of truth, plus app-private files for downloaded objects and the profile photo |
| Content pipeline | Node.js scripts that validate packs, build the seed and publish the signed Store tree |
| Builds | EAS Build (Android preview / internal distribution) |

<details>
<summary><strong>Project structure</strong></summary>

```text
bd-admission-app/
├── app/                    # Expo Router routes (tabs: Home, Library, Store, Profile)
├── src/
│   ├── components/         # Shared UI and common components
│   ├── features/           # Feature modules (profile, reports, practice, ...)
│   ├── db/                 # SQLite schema, migrations and seed sync
│   ├── repositories/       # Data access
│   ├── services/           # Domain logic (Store runtime, profile photo, ...)
│   ├── i18n/               # Bangla / English translations
│   ├── settings/           # Theme, haptics and preferences
│   └── types/              # Shared types
├── scripts/                # Content build, publisher, validation and asset tooling
├── tests/                  # Node test runner suites
└── docs/                   # Product, engineering and release documentation
```

Production content lives in the sibling `bd-admission-content` repository, not here.

</details>

## Development setup

**Prerequisites:** Node.js **22.23.1** (see `.nvmrc`) and pnpm **11.10.0**.

```sh
nvm use 22.23.1
pnpm install --frozen-lockfile
pnpm start          # builds the content seed if needed, then starts Expo
pnpm android        # native Android run
```

Read the [Android build guide](docs/ANDROID_BUILD_GUIDE.md) and the [local preview guide](docs/EXPO_LOCAL_PREVIEW.md) before building. The Store client is configured at build time with `EXPO_PUBLIC_STORE_BASE_URL` and `EXPO_PUBLIC_STORE_PUBLIC_KEYS`; no production host is included by default.

## Tests and quality gates

The automated suites run on the Node test runner (`pnpm test`) and cover migrations, repositories, practice and exam logic, Store delivery, the profile photo service and UI structure rules. Before a change is committed, run on Node 22.23.1:

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm content:check
pnpm question-assets:check
git diff --check
```

`pnpm packs:validate` validates question packs against the schema. Host checks are not device verification: manual Android checks are tracked in [QA_CHECKLIST.md](docs/QA_CHECKLIST.md), and a feature stays *Implemented, pending owner verification* until it is checked on a physical device.

## Documentation

| Area | Documents |
|---|---|
| Product | [App overview](docs/APP_OVERVIEW.md) · [Project context](docs/PROJECT_CONTEXT.md) · [Current state](docs/CURRENT_STATE.md) · [Branding](docs/BRANDING.md) · [README visuals](docs/README_VISUALS.md) |
| Engineering | [Architecture](docs/ARCHITECTURE.md) · [Decisions](docs/DECISIONS.md) · [Startup performance](docs/STARTUP_PERFORMANCE.md) · [Package management](docs/library/PACKAGE_MANAGEMENT.md) · [Store runtime](docs/store/RUNTIME.md) · [Store backend](docs/store/BACKEND.md) · [Store publishing](docs/store/PUBLISHING.md) |
| Content | [Data schema](docs/QUESTION_DATA_SCHEMA.md) · [Import workflow](docs/QUESTION_IMPORT_WORKFLOW.md) · [Visual assets](docs/QUESTION_VISUAL_ASSETS.md) · [Quality audit](docs/QUESTION_QUALITY_AUDIT.md) · [Exam-rule research](docs/EXAM_RULE_RESEARCH.md) |
| Release and QA | [Android releases](docs/ANDROID_RELEASE.md) · [Build guide](docs/ANDROID_BUILD_GUIDE.md) · [QA checklist](docs/QA_CHECKLIST.md) · [Runtime issues](docs/RUNTIME_ISSUES.md) · [Changelog](docs/CHANGELOG.md) |
| Handoff | [Task state](docs/TASK_STATE.md) · [Handoff](docs/HANDOFF.md) |

## License and content rights

Original application source code and project-authored materials are licensed under [Apache-2.0](LICENSE).

Admission question content, institutional names and logos, publisher material and other third-party works keep their own rights and are not covered by that licence. See [NOTICE](NOTICE) and the [licensing notes](docs/LICENSING.md).

<div align="center">
<sub>Built for students preparing for admission in Bangladesh.</sub>
</div>
