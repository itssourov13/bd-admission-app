
// Background warm-up of the catalogue aggregates the first screens need (pool index, Home totals, Varsity university cards, Varsity eligible count).
//
// Those aggregates are cached until content changes (src/db/queryMemo.ts), but the FIRST computation after launch or after a Store install
// is the expensive one (the pool index: ~100 ms of SQL plus row marshalling on a laptop, several times that on a phone) and used to land on
// the student's first tap. Running it shortly after startup / after a Store change, while the student is still looking at the screen, moves
// that cost off the critical path. The order matters: the pool index is built ONCE first (every later step is then a cheap loop over it);
// it never competes with a Store transfer (`isBusy`), waits for the UI to be idle before each step (`whenIdle`: on a device, after running
// animations and interactions), and swallows every failure (a missed warm-up only means the screen computes the value itself).
import type { SqlDb } from "../db/types.ts";
import { catalogueSize, countEligible, eligibleTotal, listInstitutions } from "../repositories/content.ts";
import { loadPoolIndex } from "../repositories/poolIndex.ts";

const DELAY_MS = 1200;
let timer: ReturnType<typeof setTimeout> | null = null;
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

export async function warmCatalogue(db: SqlDb, isBusy: () => boolean = () => false, whenIdle: () => Promise<void> = tick): Promise<void> {
  const steps: (() => Promise<unknown> | null)[] = [
    () => loadPoolIndex(db),
    () => catalogueSize(db),
    () => eligibleTotal(db),
    () => listInstitutions(db, "varsity"),
    () => countEligible(db, { category: "varsity" })
  ];
  for (const step of steps) {
    if (isBusy()) return;
    try { await whenIdle(); } catch { return; }
    if (isBusy()) return;
    try { await step(); } catch { return; }
  }
}

/** Debounced: repeated Store changes within the delay cause one warm-up. */
export function scheduleCatalogueWarmup(db: SqlDb, isBusy?: () => boolean, delayMs: number = DELAY_MS, whenIdle?: () => Promise<void>): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; void warmCatalogue(db, isBusy, whenIdle); }, delayMs);
}
