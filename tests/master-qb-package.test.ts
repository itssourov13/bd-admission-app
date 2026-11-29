// Real ASPECT Master QB v3 package round trip (package -> SQLite). The package lives in the external data workspace, so the
// test is skipped where that workspace is absent (CI). Override the location with BD_MASTER_QB_PACKAGE.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { freshDb } from "./helpers.ts";
import { installBookPackage } from "../src/services/bookPackage.ts";
import { sha256Hex } from "../src/services/sha256.ts";

const DIR = process.env.BD_MASTER_QB_PACKAGE ?? "/home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026/package-v3/aspect-master-qb-2026";
const BOOK_ID = "aspect-varsity-solution-master-qb-science-2026";
const present = existsSync(join(DIR, "manifest.json"));

test("Master QB package: owner-confirmed rights, Muse-derived verification statuses, full round trip", { skip: present ? false : "external package not present", timeout: 300_000 }, async () => {
  const manifest = JSON.parse(await readFile(join(DIR, "manifest.json"), "utf8"));
  assert.equal(manifest.rights.licenseStatus, "licensed");
  assert.equal(manifest.rights.distributable, true);
  assert.equal(manifest.rights.reviewedOn, "2026-11-29");

  const db = await freshDb();
  const r = await installBookPackage(db, { readText: (p) => readFile(join(DIR, p), "utf8") }, sha256Hex);
  assert.deepEqual(r.errors, []);
  assert.equal(r.ok, true);
  const n = async (sql: string): Promise<number> => Number((await db.getFirstAsync<{ n: number }>(sql))?.n ?? 0);

  assert.equal(await n("SELECT COUNT(*) AS n FROM questions"), 14564);
  assert.equal(await n("SELECT COUNT(*) AS n FROM question_options"), 58917);
  assert.equal(await n("SELECT COUNT(*) AS n FROM content_units"), 744);
  assert.equal(await n("SELECT COUNT(*) AS n FROM question_provenance"), 14564);
  assert.equal(await n("SELECT COUNT(*) AS n FROM questions WHERE practice_gate = 'open'"), 13230);
  assert.equal(await n("SELECT COUNT(*) AS n FROM questions WHERE practice_gate <> 'open'"), 1334);
  assert.equal(await n("SELECT SUM(explanation IS NOT NULL AND explanation <> '') AS n FROM questions"), 10641);

  // Statuses come from Muse's per-question evidence (not the licence): 399 evidence-backed answer exceptions stay unverified.
  assert.equal(await n("SELECT COUNT(*) AS n FROM questions WHERE answer_status = 'verified'"), 14165);
  assert.equal(await n("SELECT COUNT(*) AS n FROM questions WHERE answer_status <> 'verified'"), 399);
  assert.equal(await n("SELECT COUNT(*) AS n FROM questions WHERE content_status = 'verified'"), 14104);
  assert.equal(await n("SELECT COUNT(*) AS n FROM questions WHERE answer_status = 'verified' AND content_status = 'verified' AND practice_gate = 'open'"), 13230);
  assert.equal(await n("SELECT COUNT(*) AS n FROM questions WHERE answer_status = 'verified' AND (SELECT COUNT(*) FROM question_options o WHERE o.question_id = questions.id AND o.is_correct = 1) <> 1"), 0);
  const book = await db.getFirstAsync<Record<string, unknown>>("SELECT license_status, verification_status, rights_holder, rights_reviewed_on, license_note FROM content_books WHERE id = ?", [BOOK_ID]);
  assert.equal(book?.license_status, "licensed");
  assert.equal(book?.verification_status, "unverified", "book-level status stays unverified: per-question statuses carry the review");
  assert.equal(book?.rights_holder, null, "no rights holder is invented");
  assert.equal(book?.rights_reviewed_on, "2026-11-29");
  assert.match(String(book?.license_note), /does not verify/);

  const fk = await db.getAllAsync("PRAGMA foreign_key_check");
  assert.equal(fk.length, 0);
});
