import type { IssueExportDocument, IssueExportMeta, IssueReport } from "../issueReports.ts";
import { buildIssueExport } from "../issueReports.ts";
import { MAX_ITEMS_PER_REQUEST, MAX_REQUEST_BYTES, type SendItem } from "./contract.ts";

/**
 * Local Telegram delivery state (pure logic; SQL lives in src/repositories/telegramDelivery.ts, networking in client.ts).
 * Deliberately separate from `exportedAt`, which only records that the OS share sheet was opened.
 */

export type DeliveryStatus = "sending" | "sent" | "failed" | "uncertain";

/** What the learner sees. `sent_edited` = an earlier revision was delivered and the report changed since. */
export type DeliveryView = "not_sent" | "sending" | "sent" | "sent_edited" | "failed" | "uncertain";

export interface DeliveryRow {
  reportId: string;
  /** Revision (report.updatedAt) of the latest attempt. */
  revision: number;
  status: DeliveryStatus;
  attempts: number;
  lastAttemptAt: number;
  errorCode: string | null;
  /** Revision most recently confirmed as delivered, if any. Survives later attempts for newer revisions. */
  sentRevision: number | null;
  sentAt: number | null;
  messageId: number | null;
  updatedAt: number;
}

/** A send that never reported back (app killed, no signal mid-upload) is shown as uncertain after this long. */
export const SENDING_STALE_MS = 2 * 60 * 1000;

/** Codes for which the relay itself says delivery cannot be ruled out; a plain retry will not resend them. */
export const RELAY_UNCERTAIN_CODES: ReadonlySet<string> = new Set(["telegram_ambiguous", "lease_expired", "earlier_uncertain"]);

export interface DeliveryInfo {
  view: DeliveryView;
  code: string | null;
  /** The relay holds this revision as "maybe delivered": resending needs the person's explicit confirmation. */
  needsConfirmResend: boolean;
}

export function deliveryInfoOf(report: Pick<IssueReport, "updatedAt">, row: DeliveryRow | null, now: number): DeliveryInfo {
  const none: DeliveryInfo = { view: "not_sent", code: null, needsConfirmResend: false };
  if (!row) return none;
  if (row.revision === report.updatedAt) {
    if (row.status === "sent") return { view: "sent", code: null, needsConfirmResend: false };
    if (row.status === "sending") {
      return now - row.lastAttemptAt > SENDING_STALE_MS
        ? { view: "uncertain", code: "interrupted", needsConfirmResend: false }
        : { view: "sending", code: null, needsConfirmResend: false };
    }
    const code = row.errorCode;
    if (row.status === "uncertain") return { view: "uncertain", code, needsConfirmResend: code !== null && RELAY_UNCERTAIN_CODES.has(code) };
    return { view: "failed", code, needsConfirmResend: false };
  }
  // The report was edited after the recorded attempt.
  return row.sentRevision !== null ? { view: "sent_edited", code: null, needsConfirmResend: false } : none;
}

/** A report can be started now unless it is current, mid-send, or held as "maybe delivered" without the person's go-ahead. */
export function isSendable(info: DeliveryInfo, allowConfirmedResend: boolean): boolean {
  switch (info.view) {
    case "not_sent": case "sent_edited": case "failed": return true;
    case "uncertain": return !info.needsConfirmResend || allowConfirmedResend;
    case "sent": case "sending": return false;
  }
}

/** Reports the list screen's bulk action covers (never includes ones that need an explicit "send again anyway"). */
export function pendingForBulk(reports: readonly IssueReport[], rows: ReadonlyMap<string, DeliveryRow>, now: number): IssueReport[] {
  return reports.filter((r) => isSendable(deliveryInfoOf(r, rows.get(r.id) ?? null, now), false));
}

export function utf8Length(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i++; } // surrogate pair = one 4-byte code point
    else n += 3;
  }
  return n;
}

/** Soft ceiling for the serialized document inside one request, leaving room for the envelope and item list. */
export const CHUNK_DOCUMENT_BUDGET_BYTES = MAX_REQUEST_BYTES - 24 * 1024;

/** Splits reports (in the given order) into requests that stay within the relay's item and byte limits. */
export function chunkReports(reports: readonly IssueReport[], meta: IssueExportMeta, now: number, maxItems = MAX_ITEMS_PER_REQUEST, budget = CHUNK_DOCUMENT_BUDGET_BYTES): IssueReport[][] {
  const chunks: IssueReport[][] = [];
  let current: IssueReport[] = [];
  let bytes = 0;
  for (const r of reports) {
    const size = utf8Length(JSON.stringify(buildIssueExport([r], meta, now).reports[0]));
    if (current.length > 0 && (current.length >= maxItems || bytes + size > budget)) {
      chunks.push(current);
      current = [];
      bytes = 0;
    }
    current.push(r);
    bytes += size;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

export interface PreparedChunk { document: IssueExportDocument; items: SendItem[] }

/** Builds one request body from already-saved snapshots (no question or option reload). */
export function prepareChunk(reports: readonly IssueReport[], updates: ReadonlySet<string>, meta: IssueExportMeta, now: number): PreparedChunk {
  return {
    document: buildIssueExport(reports, meta, now),
    items: reports.map((r) => ({ reportId: r.id, revision: r.updatedAt, isUpdate: updates.has(r.id) }))
  };
}
