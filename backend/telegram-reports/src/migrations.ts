import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Db } from "./pgStore.ts";

/**
 * Forward-only SQL migrations for the relay's own Postgres tables. Each `migrations/NNN_name.sql` file is applied once, in
 * name order, inside one transaction together with its `schema_migrations` row, so a failure leaves nothing half-applied.
 * The files are idempotent (IF NOT EXISTS), so a database that already has the tables simply records them.
 */

export interface MigrationFile { name: string; sql: string }

const FILE_RE = /^\d{3}_[a-z0-9_]+\.sql$/;
const CREATE_MIGRATIONS_TABLE = "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())";

export async function loadMigrationFiles(dir: string): Promise<MigrationFile[]> {
  const names = (await readdir(dir)).filter((n) => FILE_RE.test(n)).sort();
  return Promise.all(names.map(async (name) => ({ name, sql: await readFile(join(dir, name), "utf8") })));
}

export interface MigrationReport { applied: string[]; alreadyApplied: string[] }

export async function applyMigrations(db: Db, files: readonly MigrationFile[], opts: { dryRun?: boolean } = {}): Promise<MigrationReport> {
  // A dry run must be genuinely read-only: even creating schema_migrations would modify the target database.
  const existence = await db.query("SELECT to_regclass('schema_migrations') AS table_name");
  const hasTrackingTable = existence.rows[0]?.table_name != null;
  if (!hasTrackingTable && !opts.dryRun && files.length > 0) await db.query(CREATE_MIGRATIONS_TABLE);

  const done = new Set(
    hasTrackingTable
      ? (await db.query("SELECT name FROM schema_migrations")).rows.map((r) => String(r.name))
      : []
  );
  const report: MigrationReport = { applied: [], alreadyApplied: [] };
  for (const file of files) {
    if (done.has(file.name)) { report.alreadyApplied.push(file.name); continue; }
    if (!opts.dryRun) {
      await db.transaction(async (tx) => {
        await tx.query(file.sql);
        await tx.query("INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT (name) DO NOTHING", [file.name]);
      });
    }
    report.applied.push(file.name);
  }
  return report;
}
