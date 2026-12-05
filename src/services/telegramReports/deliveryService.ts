import type { SqlDb } from "../../db/types.ts";
import type { IssueExportMeta, IssueReport } from "../issueReports.ts";
import { claimForSending, getOrCreateInstallId, recordOutcome, releaseUnattempted } from "../../repositories/telegramDelivery.ts";
import { callRelay, type FetchLike, type RelayCallResult } from "./client.ts";
import { chunkReports, prepareChunk } from "./state.ts";

/**
 * Orchestrates "send these reports to the Telegram community": claim locally, send in bounded chunks, record every outcome.
 * No React, no Expo imports: the fetch implementation, clock and id generator are injected, so the whole flow runs in tests
 * against a real SQLite database and a mocked relay.
 */

export interface TelegramSendDeps {
  db: SqlDb;
  /** Full relay URL (…/v1/reports), or null when this build has no relay configured. */
  endpoint: string | null;
  fetchFn: FetchLike;
  now: () => number;
  /** Random UUID v4. */
  newUuid: () => string;
  meta: IssueExportMeta;
  timeoutMs?: number;
}

export type SendIssue = RelayCallResult["requestIssue"];

export interface SendSummary {
  status: "not_configured" | "nothing_to_send" | "done";
  /** Reports newly confirmed delivered by this call (including ones the relay said were already delivered). */
  sent: number;
  /** Of `sent`, how many the relay recognised as already delivered earlier (retry after an uncertain result). */
  alreadyDelivered: number;
  failed: number;
  uncertain: number;
  /** Reports not started because they were already delivered, mid-send or need explicit confirmation. */
  skipped: number;
  issue: SendIssue;
  retryAfterSeconds: number | null;
}

const EMPTY: SendSummary = { status: "done", sent: 0, alreadyDelivered: 0, failed: 0, uncertain: 0, skipped: 0, issue: null, retryAfterSeconds: null };

export interface SendOptions {
  /** Set only when the person chose "Send again anyway" for reports the relay holds as "maybe delivered". */
  allowConfirmedResend?: boolean;
  onProgress?: (processed: number, total: number) => void;
}

export async function sendReportsToTelegram(deps: TelegramSendDeps, reports: readonly IssueReport[], options: SendOptions = {}): Promise<SendSummary> {
  if (!deps.endpoint) return { ...EMPTY, status: "not_configured", skipped: reports.length };
  if (reports.length === 0) return { ...EMPTY, status: "nothing_to_send" };
  const { db } = deps;
  const claimed = await claimForSending(db, reports, deps.now(), options.allowConfirmedResend === true);
  const summary: SendSummary = { ...EMPTY, skipped: reports.length - claimed.length };
  if (claimed.length === 0) return { ...summary, status: "nothing_to_send" };

  const installId = await getOrCreateInstallId(db, deps.newUuid);
  const updates = new Set(claimed.filter((c) => c.isUpdate).map((c) => c.report.id));
  const chunks = chunkReports(claimed.map((c) => c.report), deps.meta, deps.now());
  const total = claimed.length;
  let processed = 0;

  for (let ci = 0; ci < chunks.length; ci++) {
    const chunk = chunks[ci];
    const prepared = prepareChunk(chunk, updates, deps.meta, deps.now());
    const result = await callRelay({
      endpoint: deps.endpoint, fetchFn: deps.fetchFn, installId, requestId: deps.newUuid(),
      allowResendUncertain: options.allowConfirmedResend === true, document: prepared.document, items: prepared.items,
      timeoutMs: deps.timeoutMs, now: deps.now
    });
    for (const item of result.items) {
      await recordOutcome(db, item.reportId, item.revision, item.outcome, deps.now());
      if (item.outcome.kind === "sent") { summary.sent += 1; if (item.duplicate) summary.alreadyDelivered += 1; }
      else if (item.outcome.kind === "failed") summary.failed += 1;
      else summary.uncertain += 1;
    }
    processed += chunk.length;
    options.onProgress?.(processed, total);
    if (result.requestIssue) { summary.issue = result.requestIssue; summary.retryAfterSeconds = result.retryAfterSeconds; }
    if (result.stop) {
      // Remaining chunks were claimed but never attempted: release them as retryable instead of leaving them "sending".
      const rest = chunks.slice(ci + 1).flat();
      await releaseUnattempted(db, rest.map((r) => ({ reportId: r.id, revision: r.updatedAt })), "not_attempted", deps.now());
      summary.failed += rest.length;
      break;
    }
  }
  return summary;
}
