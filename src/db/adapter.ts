import type { SqlDb, SqlParam, ContentMemo } from "./types.ts";

/** The subset of expo-sqlite's SQLiteDatabase (and of the node:sqlite test adapter) the app needs. */
export interface RawDb {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: SqlParam[]): Promise<{ changes: number }>;
  getAllAsync<T>(sql: string, params: SqlParam[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, params: SqlParam[]): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

/**
 * Tables whose rows decide what the catalogue/pool aggregates (Home totals, university cards, paper counts, practice pools) show.
 * A write statement touching any of them advances the content epoch, which retires every memoised aggregate (src/db/queryMemo.ts).
 * User data (bookmarks, sessions, answers, profile) is deliberately absent: answering a question must not recompute the catalogue.
 */
const CONTENT_TABLES = /\b(questions|question_options|question_appearances|exam_papers|exam_rules|institutions|content_books|content_units|content_unit_questions)\b/i;
const WRITE_VERB = /\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP)\b/i;
const writeVerdicts = new Map<string, boolean>();

/** True when this statement may change catalogue content. Over-approximating is safe (a spurious bump only drops a cache). */
export function mutatesContent(sql: string): boolean {
  const known = writeVerdicts.get(sql);
  if (known !== undefined) return known;
  const verdict = WRITE_VERB.test(sql) && CONTENT_TABLES.test(sql);
  if (writeVerdicts.size > 512) writeVerdicts.clear();
  writeVerdicts.set(sql, verdict);
  return verdict;
}

/**
 * Wraps one connection so transactions are strictly serialized and isolated:
 * - only one transaction runs at a time (a second caller waits instead of nesting and failing);
 * - statements issued outside the active transaction wait for it to finish;
 * - statements inside the task go through the `tx` handle on the same connection (foreign keys stay enforced).
 * It also counts content writes (the "content epoch") so expensive read-only aggregates can be memoised safely.
 */
export function createSqlDb(raw: RawDb): SqlDb {
  let active: Promise<void> | null = null;
  let epoch = 0;
  /** A content write happened inside the running transaction (set by `bump`, consumed when the transaction ends). */
  let dirtyInTx = false;
  const cache: ContentMemo["cache"] = new Map();
  const memo: ContentMemo = { epoch: () => epoch, cache };
  const bump = () => { epoch++; if (active) dirtyInTx = true; };
  /**
   * A content write advances the epoch twice: BEFORE it runs (retires entries whose load is already in flight against the old rows) and again
   * when it SETTLES (retires an entry that a reader started between the first bump and the write actually landing, whose query may still have
   * seen the old rows). The second bump is attached before the caller's own continuation, so no read issued after `await write` can capture
   * a stale epoch. A failed write bumps too (over-approximating only drops a cache).
   */
  const tracked = <T>(run: () => Promise<T>): Promise<T> => {
    bump();
    const done = run();
    done.then(bump, bump);
    return done;
  };

  const direct = {
    // Multi-statement exec is used for schema/bulk work: anything but a PRAGMA is treated as a possible content write.
    execAsync: (sql: string) => (/^\s*PRAGMA\b/i.test(sql) ? raw.execAsync(sql) : tracked(() => raw.execAsync(sql))),
    runAsync: (sql: string, params: SqlParam[] = []) => (mutatesContent(sql) ? tracked(() => raw.runAsync(sql, params)) : raw.runAsync(sql, params)),
    getAllAsync: <T>(sql: string, params: SqlParam[] = []) => raw.getAllAsync<T>(sql, params),
    getFirstAsync: <T>(sql: string, params: SqlParam[] = []) => raw.getFirstAsync<T>(sql, params)
  };

  // A read inside a transaction sees uncommitted rows, so the tx handle never offers the memo.
  const txHandle: SqlDb = {
    ...direct,
    withTransactionAsync: () => Promise.reject(new Error("Nested transactions are not supported."))
  };

  return {
    // The wait loop and the statement/transaction start must not be separated by an await:
    // otherwise two callers could both observe "idle" and start overlapping transactions.
    execAsync: async (sql) => { while (active) await active; return direct.execAsync(sql); },
    runAsync: async (sql, params) => { while (active) await active; return direct.runAsync(sql, params); },
    getAllAsync: async <T>(sql: string, params?: SqlParam[]) => { while (active) await active; return direct.getAllAsync<T>(sql, params); },
    getFirstAsync: async <T>(sql: string, params?: SqlParam[]) => { while (active) await active; return direct.getFirstAsync<T>(sql, params); },
    contentMemo: memo,
    async withTransactionAsync(task) {
      while (active) await active;
      let release!: () => void;
      active = new Promise<void>((resolve) => { release = resolve; });
      dirtyInTx = false;
      try {
        await raw.withTransactionAsync(() => task(txHandle));
      } finally {
        // Commit or rollback is the moment the rows outside readers see actually change (they were held back during the transaction), so a
        // transaction that wrote catalogue content retires the memo once more. A transaction that only touched user data (answers, sessions,
        // bookmarks) does not: answering a question must never drop the catalogue cache.
        if (dirtyInTx) epoch++;
        dirtyInTx = false;
        active = null;
        release();
      }
    }
  };
}
