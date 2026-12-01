// Real-database migration rehearsal. Usage: node scripts/dev/migrate-rehearsal.ts <v14-seed.db> [workdir]
// Works on an ISOLATED COPY; the source file is never opened for writing. Learner rows are synthetic (a seed holds none).
import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDbAt } from "../../tests/helpers.ts";
import { LATEST_VERSION, migrate } from "../../src/db/schema.ts";

const src = process.argv[2];
const sha = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex");
const dir = process.argv[3] ?? mkdtempSync(join(tmpdir(), "mig-"));
const copy = join(dir, "work.db");
const srcHashBefore = sha(src);
copyFileSync(src, copy);
console.log("source sha256", srcHashBefore, "copy sha256", sha(copy));
const db = openDbAt(copy);
const uv = async () => Number((await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version"))!.user_version);
console.log("user_version before", await uv());
const tables = (await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")).map((t) => t.name);
// synthetic learner rows so preservation is proven on this DB shape (sessions/results tables if present)
const has = (t: string) => tables.includes(t);
const q = await db.getFirstAsync<{ id: string }>("SELECT id FROM questions ORDER BY id LIMIT 1");
if (has("bookmarks") && q) await db.runAsync("INSERT OR REPLACE INTO bookmarks (question_id, created_at) VALUES (?, 12345)", [q.id]);

async function snapshot(cols: Record<string, string[]> = {}) {
  const out: Record<string, { n: number; h: string }> = {};
  for (const t of tables) {
    const c = cols[t] ? cols[t].join(", ") : "*";
    const rows = await db.getAllAsync<Record<string, unknown>>(`SELECT ${c} FROM "${t}" ORDER BY rowid`);
    out[t] = { n: rows.length, h: createHash("sha256").update(JSON.stringify(rows)).digest("hex").slice(0, 16) };
  }
  return out;
}
const before = await snapshot();
const cols: Record<string, string[]> = {};
for (const t of tables) cols[t] = (await db.getAllAsync<{ name: string }>(`PRAGMA table_info("${t}")`)).map((c) => c.name);
let t0 = performance.now();
const v = await migrate(db);
console.log("migrated to", v, "latest", LATEST_VERSION, "ms", Math.round(performance.now() - t0));
const after = await snapshot(cols); // only the ORIGINAL columns of each original table
let diffs = 0;
for (const t of tables) if (before[t].n !== after[t].n || before[t].h !== after[t].h) { diffs++; console.log("DIFF", t, before[t], after[t]); }
console.log("pre-existing tables compared", tables.length, "differences", diffs);
console.log("quick_check", JSON.stringify(await db.getAllAsync("PRAGMA quick_check")));
console.log("foreign_key_check", JSON.stringify(await db.getAllAsync("PRAGMA foreign_key_check")));
const newT = (await db.getAllAsync<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")).map((t) => t.name).filter((n) => !tables.includes(n));
console.log("new tables", newT.join(", "));
for (const n of newT) console.log("  rows", n, (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM "${n}"`))!.n);
console.log("defaults: practice_gate", JSON.stringify(await db.getAllAsync("SELECT practice_gate, COUNT(*) AS n FROM questions GROUP BY 1")), "role non-null units", (await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM content_units WHERE role IS NOT NULL"))!.n);
console.log("library: books", JSON.stringify(await db.getAllAsync("SELECT id, install_state FROM content_books ORDER BY id LIMIT 8")), "books total", (await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM content_books"))!.n, "units", (await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM content_units"))!.n, "memberships", (await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM content_unit_questions"))!.n);
console.log("by category", JSON.stringify(await db.getAllAsync("SELECT category, answer_status, COUNT(*) AS n FROM questions GROUP BY 1,2")));
const mid = await snapshot(cols);
await migrate(db);
console.log("rerun idempotent: version", await uv(), "state equal", JSON.stringify(mid) === JSON.stringify(await snapshot(cols)));
db.raw.close();
console.log("copy sha256 after", sha(copy), "source sha256 after", sha(src), "source untouched", sha(src) === srcHashBefore);
