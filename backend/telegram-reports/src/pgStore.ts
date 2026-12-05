import type { Claim, ClaimItem, DeliveryStore, FinishOutcome, ItemKey, RateDecision, RateLimits } from "./store.ts";

/** Minimal surface shared by node-postgres (Pool / PoolClient) and PGlite, so the same SQL is tested for real. */
export interface Queryable {
  query(text: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}
export interface Db extends Queryable {
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
}

const RELAY_UNCERTAIN = new Set(["telegram_ambiguous", "lease_expired"]);

/** Wraps a node-postgres Pool: `transaction` checks out one client for BEGIN … COMMIT. */
export function dbFromPool(pool: { query: Queryable["query"]; connect(): Promise<Queryable & { release(): void }> }): Db {
  return {
    query: (text, params) => pool.query(text, params),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const out = await fn(client);
        await client.query("COMMIT");
        return out;
      } catch (e) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw e;
      } finally {
        client.release();
      }
    }
  };
}

export class PgStore implements DeliveryStore {
  // Explicit fields (not parameter properties): Node's built-in type stripping, used by the tests, does not support the latter.
  private readonly db: Db;
  private readonly random: () => number;

  constructor(db: Db, random: () => number = Math.random) {
    this.db = db;
    this.random = random;
  }

  async admit(installId: string, limits: RateLimits, itemCount: number, requestId: string, now: Date): Promise<RateDecision> {
    const hourAgo = new Date(now.getTime() - 3_600_000);
    // Count and insert run in ONE transaction behind a transaction-scoped advisory lock, so concurrent requests are admitted one at a time:
    // each sees every earlier admission and the per-installation / global caps cannot be exceeded by a SELECT/INSERT race.
    // The lock is global because the global breaker needs a single serialisation point; it is held only for these two statements.
    const decision = await this.db.transaction<RateDecision>(async (tx) => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bd_admission_telegram_report_admit'))");
      const { rows } = await tx.query(
        `SELECT count(*) FILTER (WHERE install_id = $1) AS mine, count(*) AS total,
                min(created_at) FILTER (WHERE install_id = $1) AS oldest_mine, min(created_at) AS oldest
           FROM telegram_report_requests WHERE created_at > $2`,
        [installId, hourAgo]
      );
      const r = rows[0] ?? {};
      const mine = Number(r.mine ?? 0), total = Number(r.total ?? 0);
      const overMine = mine >= limits.perInstallPerHour;
      if (overMine || total >= limits.globalPerHour) {
        const oldest = new Date((overMine ? r.oldest_mine : r.oldest) as Date | string).getTime();
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((oldest + 3_600_000 - now.getTime()) / 1000)) };
      }
      await tx.query("INSERT INTO telegram_report_requests (install_id, request_id, item_count, created_at) VALUES ($1, $2, $3, $4)", [installId, requestId, itemCount, now]);
      return { allowed: true, retryAfterSeconds: 0 };
    });
    if (decision.allowed && this.random() < 0.05) await this.db.query("DELETE FROM telegram_report_requests WHERE created_at < $1", [new Date(now.getTime() - 2 * 86_400_000)]).catch(() => undefined);
    return decision;
  }

  async claim(installId: string, items: readonly ClaimItem[], requestId: string, allowResend: boolean, leaseSeconds: number, now: Date): Promise<Claim[]> {
    const leaseUntil = new Date(now.getTime() + leaseSeconds * 1000);
    return this.db.transaction(async (tx) => {
      // A request that died while "sending" may or may not have posted: never silently treat that as failed.
      await tx.query(
        "UPDATE telegram_report_items SET status = 'uncertain', error_code = 'lease_expired', lease_until = NULL, updated_at = $2 WHERE install_id = $1 AND status = 'sending' AND lease_until < $2",
        [installId, now]
      );
      const out: Claim[] = [];
      for (const it of items) {
        const won = await tx.query(
          `INSERT INTO telegram_report_items AS t (install_id, report_id, revision, question_id, status, attempts, request_id, is_update, lease_until, created_at, updated_at)
           VALUES ($1, $2, $3, $4, 'sending', 1, $5, $6, $7, $8, $8)
           ON CONFLICT (install_id, report_id, revision) DO UPDATE
             SET status = 'sending', attempts = t.attempts + 1, request_id = EXCLUDED.request_id, is_update = EXCLUDED.is_update,
                 lease_until = EXCLUDED.lease_until, error_code = NULL, updated_at = EXCLUDED.updated_at
             WHERE t.status = 'failed' OR (t.status = 'uncertain' AND $9::boolean)
           RETURNING report_id`,
          [installId, it.reportId, it.revision, it.questionId, requestId, it.isUpdate, leaseUntil, now, allowResend]
        );
        if (won.rows.length > 0) { out.push({ reportId: it.reportId, revision: it.revision, state: "claimed", messageId: null, code: null }); continue; }
        const cur = (await tx.query(
          "SELECT status, telegram_message_id, error_code FROM telegram_report_items WHERE install_id = $1 AND report_id = $2 AND revision = $3",
          [installId, it.reportId, it.revision]
        )).rows[0];
        const messageId = cur?.telegram_message_id == null ? null : Number(cur.telegram_message_id);
        const base = { reportId: it.reportId, revision: it.revision, messageId };
        if (cur?.status === "sent") out.push({ ...base, state: "sent", code: null });
        else if (cur?.status === "sending") out.push({ ...base, state: "in_progress", code: null });
        else out.push({ ...base, state: "uncertain", code: typeof cur?.error_code === "string" && RELAY_UNCERTAIN.has(cur.error_code) ? cur.error_code : "earlier_uncertain" });
      }
      return out;
    });
  }

  async finish(installId: string, keys: readonly ItemKey[], outcome: FinishOutcome, now: Date): Promise<void> {
    if (keys.length === 0) return;
    await this.db.transaction(async (tx) => {
      for (const k of keys) {
        if (outcome.kind === "sent") {
          await tx.query(
            "UPDATE telegram_report_items SET status = 'sent', telegram_message_id = $4, error_code = NULL, lease_until = NULL, sent_at = $5, updated_at = $5 WHERE install_id = $1 AND report_id = $2 AND revision = $3 AND status IN ('sending', 'uncertain')",
            [installId, k.reportId, k.revision, outcome.messageId, now]
          );
        } else {
          await tx.query(
            "UPDATE telegram_report_items SET status = $4, error_code = $5, lease_until = NULL, updated_at = $6 WHERE install_id = $1 AND report_id = $2 AND revision = $3 AND status = 'sending'",
            [installId, k.reportId, k.revision, outcome.kind, outcome.code, now]
          );
        }
      }
    });
  }
}
