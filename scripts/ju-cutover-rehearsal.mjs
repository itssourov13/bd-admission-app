#!/usr/bin/env node
// RETIRED (2026-12-04). One-off tool for the JU collection replacement; it read the app repository git history of data/question-packs,
// which no longer exists here: canonical content now lives in the bd-admission-content repository and the app downloads signed content
// through the Store. The record of what it did is docs/JU_COLLECTION_MIGRATION.md; the code stays available in git history
// (git show ee00137:scripts/ju-cutover-rehearsal.mjs).
console.error("scripts/ju-cutover-rehearsal.mjs is retired: the JU cutover is complete and content moved to bd-admission-content. See docs/JU_COLLECTION_MIGRATION.md.");
process.exit(1);
