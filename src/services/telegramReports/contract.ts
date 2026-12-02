import type { IssueExportDocument } from "../issueReports.ts";

/**
 * Wire contract between the app and the Telegram report relay (backend/telegram-reports). Pure types and constants, no React
 * Native imports, so the app, the relay and the tests all share one definition. See docs/backend/TELEGRAM_REPORT_DELIVERY.md.
 *
 * Idempotency unit = one report REVISION: (installId, reportId, revision). `revision` is the report's `updatedAt` (epoch ms) at
 * the moment of sending. A retry of the same revision can never post a second message; an edited report is a new revision and
 * is posted as an explicit update.
 */
export const RELAY_API_VERSION = 1;
export const RELAY_REPORTS_PATH = "/v1/reports";

/** Hard limits enforced by the relay; the app chunks bulk sends to stay inside them. */
export const MAX_ITEMS_PER_REQUEST = 20;
export const MAX_REQUEST_BYTES = 256 * 1024;
/** Telegram caps a document caption at 1,024 characters. */
export const TELEGRAM_CAPTION_MAX = 1024;

export interface SendItem {
  reportId: string;
  /** The report's `updatedAt` when it was sent. */
  revision: number;
  /** True when an earlier revision of this report was already delivered. Only changes the caption. */
  isUpdate: boolean;
}

export interface SendRequest {
  apiVersion: typeof RELAY_API_VERSION;
  /** Random per-installation id (UUID v4), generated locally; used for abuse limits and idempotency scoping. Not a user id. */
  installId: string;
  /** Random per-HTTP-request id for log correlation only (not an idempotency key). */
  requestId: string;
  /** Set only after the person explicitly chose "Send again anyway" for an uncertain item. */
  allowResendUncertain: boolean;
  /** The standard export document (schema unchanged from the manual share). */
  document: IssueExportDocument;
  items: SendItem[];
}

/** Per-item outcome. `duplicate` = this revision had already been delivered (nothing new was posted). */
export type ItemOutcome = "sent" | "duplicate" | "in_progress" | "uncertain" | "failed" | "rejected";

export interface ItemResult {
  reportId: string;
  revision: number;
  outcome: ItemOutcome;
  /** Telegram message id when known (sent / duplicate). */
  messageId: number | null;
  /** Short machine-readable reason for failed / uncertain / rejected. Never a secret or a stack trace. */
  code: string | null;
  /** Whether trying again can succeed without further action from the person. */
  retryable: boolean;
}

export interface SendResponse {
  ok: true;
  requestId: string;
  results: ItemResult[];
}

export type RelayErrorCode = "invalid_request" | "payload_too_large" | "rate_limited" | "not_configured" | "server_error";

export interface RelayError {
  ok: false;
  code: RelayErrorCode;
  retryAfterSeconds?: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** RFC 4122 v4 from any 16 random bytes (injected so it is testable and works with expo-crypto). */
export function uuidV4FromBytes(bytes: ArrayLike<number>): string {
  const b = Array.from({ length: 16 }, (_, i) => (bytes[i] ?? 0) & 0xff);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
