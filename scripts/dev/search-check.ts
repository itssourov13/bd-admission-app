// Real-package search check. Usage: node scripts/dev/search-check.ts <packageDir>
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { openMemoryDb } from "../../tests/helpers.ts";
import { migrate } from "../../src/db/schema.ts";
import { installBookPackage } from "../../src/services/bookPackage.ts";
import { sha256Hex } from "../../src/services/sha256.ts";
import { ensureBookSearchIndex, searchBooks } from "../../src/repositories/bookSearch.ts";

const dir = process.argv[2];
const db = openMemoryDb();
await migrate(db);
const r = await installBookPackage(db, { readText: (p: string) => readFile(join(dir, p), "utf8") }, sha256Hex);
const bookId = (await db.getFirstAsync<{ id: string }>("SELECT id FROM content_books LIMIT 1"))!.id;
console.log("installed", r.ok, r.questions, bookId);
let t = performance.now();
const idx = await ensureBookSearchIndex(db, bookId);
console.log("index build ms", Math.round(performance.now() - t), JSON.stringify(idx));
t = performance.now();
console.log("index fresh-check ms", Math.round(performance.now() - t), JSON.stringify(await ensureBookSearchIndex(db, bookId)));
console.log("db pages MB", ((await db.getFirstAsync<{ p: number }>("PRAGMA page_count"))!.p * (await db.getFirstAsync<{ s: number }>("PRAGMA page_size"))!.s / 1048576).toFixed(1));
for (const q of ["ভর", "নিউটন", "তাপমাত্রা", "অ্যানথ্রাসিন", "newton", "H2SO4", "অ্যান", "তাপমাত্রা ভর", "sin"]) {
  t = performance.now();
  const res = await searchBooks(db, q, { bookId, limit: 20 });
  const ms = Math.round((performance.now() - t) * 10) / 10;
  const first = res.hits[0];
  console.log(`\n[${q}] mode=${res.mode} hits=${res.hits.length} ms=${ms}`);
  if (first) console.log("  top:", first.questionId, first.unitTitle, "p", first.sourcePage, "|", first.snippet.map((s) => (s.hit ? `[${s.text}]` : s.text)).join("").slice(0, 140));
  // validation: every returned hit must really contain the term (any indexed field), not just count rows
  let ok = 0;
  const term = q.split(/\s+/)[0].toLowerCase();
  for (const h of res.hits) {
    const row = await db.getFirstAsync<{ x: string }>("SELECT lower(q.text || ' ' || COALESCE(q.explanation,'') || ' ' || COALESCE((SELECT group_concat(text,' ') FROM question_options WHERE question_id=q.id),'') || ' ' || COALESCE(u.title,'') || ' ' || COALESCE(u.title_bn,'')) AS x FROM questions q JOIN content_unit_questions c ON c.question_id=q.id JOIN content_units u ON u.id=c.unit_id WHERE q.id=? LIMIT 1", [h.questionId]);
    if (row && row.x.includes(term)) ok++;
  }
  console.log(`  validated ${ok}/${res.hits.length} contain "${term}"`);
}
