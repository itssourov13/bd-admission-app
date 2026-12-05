import type { SqlDb } from "../db/types.ts";
import type { DeliveryRow, DeliveryStatus } from "../services/telegramReports/state.ts";
import { SENDING_STALE_MS, deliveryInfoOf, isSendable } from "../services/telegramReports/state.ts";
import type { IssueReport } from "../services/issueReports.ts";

/**
 * Local Telegram delivery state (migration v18). Kept apart from src/repositories/issueReports.ts on purpose: creating,
 * editing, deleting and exporting reports never needs this module, and it never writes to question_issue_reports.
 */

interface Row {
  report_id: string;
  revision: number;
  status: string;
  attempts: number;
  last_attempt_at: number;
  error_code: string | null;
  sent_revision: number | null;
  sent_at: number | null;
  telegram_message_id: number | null;
  updated_at: number;
}

const COLUMNS = "report_id, revision, status, attempts, last_attempt_at, error_code, sent_revision, sent_at, telegram_message_id, updated_at";
const ID_CHUNK = 400;
const KEY_INSTALL_ID = "install_id";
const KEY_CONSENT_AT = "consent_accepted_at";

function toRow(r: Row): DeliveryRow {
  const status: DeliveryStatus = r.status === "sent" || r.status === "failed" || r.status === "uncertain" ? r.status : "sending";
  return {
    reportId: r.report_id,
    revision: Number(r.revision),
    status,
    attempts: Number(r.attempts),
    lastAttemptAt: Number(r.last_attempt_at),
    errorCode: r.error_code,
    sentRevision: r.sent_revision === null ? null : Number(r.sent_revision),
    sentAt: r.sent_at === null ? null : Number(r.sent_at),
    messageId: r.telegram_message_id === null ? null : Number(r.telegram_message_id),
    updatedAt: Number(r.updated_at)
  };
}

/** Delivery rows for the given reports (or all of them), keyed by report id. Reports never attempted have no entry. */
export async function loadDeliveries(db: SqlDb, reportIds?: readonly string[]): Promise<Map<string, DeliveryRow>> {
  const out = new Map<string, DeliveryRow>();
  if (!reportIds) {
    for (const r of await db.getAllAsync<Row>(`SELECT ${COLUMNS} FROM telegram_report_deliveries`)) out.set(r.report_id, toRow(r));
    return out;
  }
  for (let i = 0; i < reportIds.length; i += ID_CHUNK) {
    const chunk = reportIds.slice(i, i + ID_CHUNK);
    if (chunk.length === 0) continue;
    const rows = await db.getAllAsync<Row>(`SELECT ${COLUMNS} FROM telegram_report_deliveries WHERE report_id IN (${chunk.map(() => "?").join(",")})`, chunk);
    for (const r of rows) out.set(r.report_id, toRow(r));
  }
  return out;
}

export interface ClaimedSend {
  report: IssueReport;
  /** An earlier revision of this report was delivered, so this send is an update. */
  isUpdate: boolean;
}

/**
 * Atomically marks reports as "sending" for their CURRENT revision, skipping any that are already delivered, genuinely mid-send
 * (another tap or screen) or held as "maybe delivered" without `allowConfirmedResend`. This local claim is the first layer of
 * duplicate protection; the relay's per-revision idempotency is the second. Returns only what the caller may send.
 */
export async function claimForSending(db: SqlDb, reports: readonly IssueReport[], now: number, allowConfirmedResend = false): Promise<ClaimedSend[]> {
  const claimed: ClaimedSend[] = [];
  await db.withTransactionAsync(async (tx) => {
    const rows = await loadDeliveries(tx, reports.map((r) => r.id));
    for (const report of reports) {
      const row = rows.get(report.id) ?? null;
      if (!isSendable(deliveryInfoOf(report, row, now), allowConfirmedResend)) continue;
      const isUpdate = row !== null && row.sentRevision !== null;
      // The stale-"sending" condition makes an interrupted attempt claimable again; a fresh "sending" row is never taken over.
      const res = await tx.runAsync(
        `INSERT INTO telegram_report_deliveries (${COLUMNS}) VALUES (?, ?, 'sending', 1, ?, NULL, NULL, NULL, NULL, ?)
         ON CONFLICT(report_id) DO UPDATE SET revision = excluded.revision, status = 'sending', attempts = telegram_report_deliveries.attempts + 1,
           last_attempt_at = excluded.last_attempt_at, error_code = NULL, updated_at = excluded.updated_at
         WHERE telegram_report_deliveries.status != 'sending' OR telegram_report_deliveries.last_attempt_at < ?`,
        [report.id, report.updatedAt, now, now, now - SENDING_STALE_MS]
      );
      if (res.changes > 0) claimed.push({ report, isUpdate });
    }
  });
  return claimed;
}

export type RecordedOutcome =
  | { kind: "sent"; messageId: number | null }
  | { kind: "failed"; code: string }
  | { kind: "uncertain"; code: string };

/**
 * Stores the result for one report revision. Only touches the row while it still describes that revision and is "sending", so a
 * late response can never overwrite the result of a newer attempt, and a deleted report (row cascaded away) is simply ignored.
 */
export async function recordOutcome(db: SqlDb, reportId: string, revision: number, outcome: RecordedOutcome, now: number): Promise<void> {
  if (outcome.kind === "sent") {
    // A confirmed delivery is recorded even if the report was edited (and a newer attempt started) while the request was in flight.
    await db.runAsync(
      `UPDATE telegram_report_deliveries SET sent_revision = ?, sent_at = ?, telegram_message_id = COALESCE(?, telegram_message_id), updated_at = ?
       WHERE report_id = ? AND (sent_revision IS NULL OR sent_revision < ?)`,
      [revision, now, outcome.messageId, now, reportId, revision]
    );
    await db.runAsync("UPDATE telegram_report_deliveries SET status = 'sent', error_code = NULL, updated_at = ? WHERE report_id = ? AND revision = ?", [now, reportId, revision]);
    return;
  }
  await db.runAsync(
    "UPDATE telegram_report_deliveries SET status = ?, error_code = ?, updated_at = ? WHERE report_id = ? AND revision = ? AND status = 'sending'",
    [outcome.kind, outcome.code, now, reportId, revision]
  );
}

/** Aborting before a request was made (e.g. an earlier chunk hit the rate limit): the report was never attempted. */
export async function releaseUnattempted(db: SqlDb, claims: readonly { reportId: string; revision: number }[], code: string, now: number): Promise<void> {
  for (const c of claims) await recordOutcome(db, c.reportId, c.revision, { kind: "failed", code }, now);
}

export async function countDeliveries(db: SqlDb, status?: DeliveryStatus): Promise<number> {
  const r = status
    ? await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM telegram_report_deliveries WHERE status = ?", [status])
    : await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM telegram_report_deliveries");
  return Number(r?.n ?? 0);
}

// ---- installation id and first-send consent ------------------------------------------------------------------

async function getMeta(db: SqlDb, key: string): Promise<string | null> {
  const r = await db.getFirstAsync<{ value: string }>("SELECT value FROM telegram_report_meta WHERE key = ?", [key]);
  return r?.value ?? null;
}

/** Returns the stored random installation id, creating it with `make()` on first use (INSERT OR IGNORE, so a race keeps one). */
export async function getOrCreateInstallId(db: SqlDb, make: () => string): Promise<string> {
  const existing = await getMeta(db, KEY_INSTALL_ID);
  if (existing) return existing;
  await db.runAsync("INSERT OR IGNORE INTO telegram_report_meta (key, value) VALUES (?, ?)", [KEY_INSTALL_ID, make()]);
  const stored = await getMeta(db, KEY_INSTALL_ID);
  if (!stored) throw new Error("The installation id was not persisted.");
  return stored;
}

export async function hasAcceptedTelegramConsent(db: SqlDb): Promise<boolean> {
  return (await getMeta(db, KEY_CONSENT_AT)) !== null;
}

export async function acceptTelegramConsent(db: SqlDb, now: number): Promise<void> {
  await db.runAsync("INSERT OR IGNORE INTO telegram_report_meta (key, value) VALUES (?, ?)", [KEY_CONSENT_AT, String(now)]);
}
