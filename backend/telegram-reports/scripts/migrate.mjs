#!/usr/bin/env node
// Applies backend/telegram-reports/migrations/*.sql to the Neon database. Safe to run repeatedly.
//   DATABASE_URL_UNPOOLED=postgres://… pnpm migrate          (direct connection; falls back to DATABASE_URL)
//   node --env-file=.env.local scripts/migrate.mjs --dry-run  (list what would be applied, change nothing)
// Get the connection string with `neon env pull` (writes .env/.env.local) or `neon connection-string`.
import { fileURLToPath } from "node:url";
import pg from "pg";
import { applyMigrations, loadMigrationFiles } from "../src/migrations.ts";
import { dbFromPool } from "../src/pgStore.ts";

const dryRun = process.argv.includes("--dry-run");
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL_UNPOOLED (preferred) or DATABASE_URL, e.g. run `neon env pull` and pass --env-file=.env.local.");
  process.exit(2);
}

const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  const files = await loadMigrationFiles(fileURLToPath(new URL("../migrations/", import.meta.url)));
  const report = await applyMigrations(dbFromPool(pool), files, { dryRun });
  for (const n of report.alreadyApplied) console.log(`= ${n} (already applied)`);
  for (const n of report.applied) console.log(`${dryRun ? "~ would apply" : "+ applied"} ${n}`);
  if (report.applied.length === 0) console.log("Database is up to date.");
} catch (e) {
  // Name and message only: never print the connection string.
  console.error(`Migration failed: ${e instanceof Error ? e.message : String(e)}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
