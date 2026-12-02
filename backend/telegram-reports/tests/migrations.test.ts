import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyMigrations, loadMigrationFiles, type MigrationFile } from "../src/migrations.ts";
import { pgliteDb } from "./support.ts";

test("loadMigrationFiles sorts valid migration names and ignores unrelated files", async () => {
  const dir = await mkdtemp(join(tmpdir(), "bd-admission-migrations-"));
  try {
    await writeFile(join(dir, "010_second_step.sql"), "SELECT 10;");
    await writeFile(join(dir, "002_first_step.sql"), "SELECT 2;");
    await writeFile(join(dir, "README.md"), "not a migration");
    await writeFile(join(dir, "11_invalid_width.sql"), "SELECT 11;");
    const files = await loadMigrationFiles(dir);
    assert.deepEqual(files.map((f) => f.name), ["002_first_step.sql", "010_second_step.sql"]);
    assert.equal(files[0]?.sql, "SELECT 2;");
    assert.equal(files[1]?.sql, "SELECT 10;");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("dry-run reports pending migrations without changing the database", async () => {
  const { pg, db } = await pgliteDb(false);
  try {
    const pending: MigrationFile[] = [{
      name: "001_probe.sql",
      sql: "CREATE TABLE migration_dry_run_probe (id integer PRIMARY KEY);"
    }];
    const result = await applyMigrations(db, pending, { dryRun: true });
    assert.deepEqual(result, { applied: ["001_probe.sql"], alreadyApplied: [] });

    const tracking = await db.query("SELECT to_regclass('schema_migrations') AS table_name");
    const probe = await db.query("SELECT to_regclass('migration_dry_run_probe') AS table_name");
    assert.equal(tracking.rows[0]?.table_name, null, "dry-run must not create the migration tracking table");
    assert.equal(probe.rows[0]?.table_name, null, "dry-run must not execute migration SQL");
  } finally {
    await pg.close();
  }
});

test("applyMigrations applies in order, records each file and is idempotent", async () => {
  const { pg, db } = await pgliteDb(false);
  try {
    const files: MigrationFile[] = [
      { name: "001_probe.sql", sql: "CREATE TABLE migration_probe (id integer PRIMARY KEY); INSERT INTO migration_probe VALUES (1);" },
      { name: "002_probe_more.sql", sql: "INSERT INTO migration_probe VALUES (2);" }
    ];
    const first = await applyMigrations(db, files);
    assert.deepEqual(first, { applied: ["001_probe.sql", "002_probe_more.sql"], alreadyApplied: [] });

    const rows = await db.query("SELECT id FROM migration_probe ORDER BY id");
    assert.deepEqual(rows.rows.map((r) => Number(r.id)), [1, 2]);

    const second = await applyMigrations(db, files);
    assert.deepEqual(second, { applied: [], alreadyApplied: ["001_probe.sql", "002_probe_more.sql"] });
    const after = await db.query("SELECT count(*)::int AS count FROM migration_probe");
    assert.equal(Number(after.rows[0]?.count), 2, "already-applied SQL must not run again");
  } finally {
    await pg.close();
  }
});

test("a failed migration rolls back its SQL and does not record the migration as applied", async () => {
  const { pg, db } = await pgliteDb(false);
  try {
    const broken: MigrationFile = {
      name: "001_broken.sql",
      sql: "CREATE TABLE migration_rollback_probe (id integer PRIMARY KEY); INSERT INTO missing_migration_table VALUES (1);"
    };
    await assert.rejects(() => applyMigrations(db, [broken]));

    const table = await db.query("SELECT to_regclass('migration_rollback_probe') AS table_name");
    const recorded = await db.query("SELECT name FROM schema_migrations WHERE name = $1", ["001_broken.sql"]);
    assert.equal(table.rows[0]?.table_name, null, "DDL from a failed migration must roll back");
    assert.deepEqual(recorded.rows, [], "failed migration must not be marked applied");
  } finally {
    await pg.close();
  }
});

test("migration SQL remains the source read by the loader", async () => {
  const dir = new URL("../migrations/", import.meta.url);
  const sql = await readFile(new URL("001_telegram_report_relay.sql", dir), "utf8");
  const files = await loadMigrationFiles(new URL("../migrations/", import.meta.url).pathname);
  assert.equal(files.find((f) => f.name === "001_telegram_report_relay.sql")?.sql, sql);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS telegram_report_items/);
});
