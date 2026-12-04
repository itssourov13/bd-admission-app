import pg from "pg";
import { attachDatabasePool } from "@neon/functions";
import { createHandler } from "../src/handler.ts";
import { PgStore, dbFromPool, type Db } from "../src/pgStore.ts";

/**
 * Neon Function entry point (`export default { fetch }`, the web-standard handler shape Neon Functions run on Node.js 24).
 * DATABASE_URL (pooled) is injected by Neon. The pool lives at module scope so an isolate reuses it across requests; keep it
 * small because every isolate keeps its own. attachDatabasePool stops an idle-connection drop from crashing the isolate.
 */
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
attachDatabasePool(pool);
let store: PgStore | null = null;

const handler = {
  fetch: createHandler({
    env: () => process.env,
    store: () => (store ??= new PgStore(dbFromPool(pool as unknown as Parameters<typeof dbFromPool>[0]) as Db))
  })
};

export default handler;
