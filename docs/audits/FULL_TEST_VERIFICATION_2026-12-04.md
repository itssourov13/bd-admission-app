# Full test verification — 2026-12-04

## Scope and baseline

Read-only host verification of the BD Admission app, canonical content repository and Telegram reporting relay after the content-repository migration.

| Repository | Branch | Verified baseline |
|---|---|---|
| bd-admission-app | feat/external-content-root-2026-12-04 | badd83e |
| bd-admission-content | main | 6e4b668 |

Runtime: Node v22.23.1, pnpm 11.10.0. The shell default was Node v24, so each test/gate command explicitly prepended the Node 22.23.1 nvm binary directory to PATH.

## Test results

| Suite | Command | Total | Passed | Failed | Skipped | Exit |
|---|---|---:|---:|---:|---:|---:|
| App root | pnpm test | 721 | 720 | 0 | 1 | 0 |
| Content CLI | pnpm test | 23 | 23 | 0 | 0 | 0 |
| Content figure-master authoring | python3 -m unittest discover -s tools/authoring/figure-masters -p 'test_*.py' -v | 8 | 8 | 0 | 0 | 0 |
| Telegram relay backend | pnpm test in backend/telegram-reports | 61 | 61 | 0 | 0 | 0 |
| **Combined** | | **813** | **812** | **0** | **1** | |

The only skipped app test is “RU-V ASPECT pack: validates and dry-runs into an isolated database” (tests/ruv-aspect-dry-run.test.ts), skipped because its external RU-V staging pack is not present. This is an explicit fixture-dependent skip, not a failed assertion. The ASPECT Master QB v3 ZIP was present; the app package-manager suite ran its real-package preview/install/reinstall/offline reinstall/integrity scenarios.

## App quality gates

All commands exited 0 under Node 22.23.1 / pnpm 11.10.0:

- pnpm typecheck
- pnpm lint
- pnpm packs:validate — 182 packs / 15,295 questions / 0 errors / 709 warnings
- pnpm content:check — 183 source packs validated, 0 bundled questions; generated content was up to date
- pnpm question-assets:check — 737 assets scanned; 730 references / 729 unique; 6 held; 668 overlay asset records checksum-verified
- git diff --check

Non-fatal Node warnings appeared during content:check: Node's experimental SQLite warning and a module-type reparse warning for src/services/libraryPackValidator.ts. The check still exited 0.

## Content repository checks

- pnpm test: 23/23 Node CLI tests passed (tools/tests/cli.test.mjs, s3.test.mjs, upload.test.mjs).
- Python figure-master authoring tests: 8/8 passed (tools/authoring/figure-masters/test_sync_manifest.py).
- pnpm validate (bdc validate): validation passed for 9 offers / 862 objects.

## Telegram relay backend checks

- pnpm test: 61/61 passed across the backend test suite.
- pnpm typecheck: tsc --noEmit passed.

## Logs

The test runner logs were kept outside Git in /tmp:

- App: /tmp/bd-admission-app-full-test-20261204.log
- Content CLI: /tmp/bd-admission-content-cli-test-20261204.log
- Content Python: /tmp/bd-admission-content-python-test-20261204.log; verbose unittest confirmation was also shown by the executed command
- Telegram backend: /tmp/bd-admission-telegram-backend-test-20261204.log
- Content validation: /tmp/bd-admission-content-validate-20261204.log
- App quality gates: /tmp/bd-admission-app-{typecheck,lint,packs-validate,content-check,assets-check,diff-check}-20261204.log

## Integrity and limitations

Before this documentation update, both repositories were confirmed at the baseline commits above with clean worktrees. After test execution, both worktrees were checked again; tests had not modified tracked or untracked project files. git diff --check passed.

This report documents host-side automated verification only. It does not claim an EAS build, APK/AAB artifact, physical Android installation, visual QA, Store install on a device, airplane-mode/offline device QA, production provisioning or push. Those remain separate owner/release actions.
