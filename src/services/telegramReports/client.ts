import { MAX_ITEMS_PER_REQUEST, RELAY_API_VERSION, type ItemResult, type RelayError, type SendItem, type SendRequest } from "./contract.ts";
import type { IssueExportDocument } from "../issueReports.ts";
import type { RecordedOutcome } from "../../repositories/telegramDelivery.ts";

/**
 * Networking for one relay request, with no React Native or SQLite imports. It turns every possible result into a per-item
 * RecordedOutcome, keeping "definitely not delivered" (failed) apart from "may have been delivered" (uncertain):
 *   - the relay answered with per-item results     -> those results
 *   - the relay refused the whole request (4xx)    -> failed (nothing was posted)
 *   - timeout / dropped after the upload started / 5xx / unreadable answer -> uncertain
 *   - the connection failed almost immediately     -> failed ("offline"): the upload cannot have completed
 * A wrong label is never dangerous: the relay deduplicates per report revision, so retrying is always safe.
 */

export const REQUEST_TIMEOUT_MS = 45_000;
/** A network error this quickly means the request never got going (no signal, DNS, refused). */
export const FAST_FAIL_MS = 1_500;

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
  status: number;
  headers?: { get(name: string): string | null };
  text(): Promise<string>;
}>;

export interface RelayCallInput {
  endpoint: string;
  fetchFn: FetchLike;
  installId: string;
  requestId: string;
  allowResendUncertain: boolean;
  document: IssueExportDocument;
  items: SendItem[];
  timeoutMs?: number;
  now: () => number;
}

export interface ItemDelivery {
  reportId: string;
  revision: number;
  outcome: RecordedOutcome;
  /** The relay confirmed this revision had been delivered by an earlier request (nothing new was posted). */
  duplicate: boolean;
}

export interface RelayCallResult {
  items: ItemDelivery[];
  /** Whole-request problem worth telling the person about (offline, rate limit, relay not set up). */
  requestIssue: "offline" | "rate_limited" | "not_configured" | "rejected" | "timeout" | "server_error" | null;
  retryAfterSeconds: number | null;
  /** True when later chunks should not be attempted right now. */
  stop: boolean;
}

function allItems(items: readonly SendItem[], outcome: RecordedOutcome): ItemDelivery[] {
  return items.map((i) => ({ reportId: i.reportId, revision: i.revision, outcome, duplicate: false }));
}

function isItemResult(v: unknown): v is ItemResult {
  const r = v as Partial<ItemResult> | null;
  return !!r && typeof r === "object" && typeof r.reportId === "string" && typeof r.revision === "number" && typeof r.outcome === "string";
}

function mapResult(r: ItemResult): ItemDelivery {
  const code = typeof r.code === "string" && r.code ? r.code.slice(0, 64) : null;
  const base = { reportId: r.reportId, revision: r.revision };
  switch (r.outcome) {
    case "sent": return { ...base, outcome: { kind: "sent", messageId: r.messageId }, duplicate: false };
    case "duplicate": return { ...base, outcome: { kind: "sent", messageId: r.messageId }, duplicate: true };
    case "failed": return { ...base, outcome: { kind: "failed", code: code ?? "failed" }, duplicate: false };
    case "rejected": return { ...base, outcome: { kind: "failed", code: code ?? "rejected" }, duplicate: false };
    case "in_progress": return { ...base, outcome: { kind: "uncertain", code: "in_progress" }, duplicate: false };
    default: return { ...base, outcome: { kind: "uncertain", code: code ?? "telegram_ambiguous" }, duplicate: false };
  }
}

function parseError(text: string): RelayError | null {
  try {
    const v = JSON.parse(text) as Partial<RelayError> | null;
    return v && v.ok === false && typeof v.code === "string" ? (v as RelayError) : null;
  } catch {
    return null;
  }
}

/** Never throws. */
export async function callRelay(input: RelayCallInput): Promise<RelayCallResult> {
  const { items } = input;
  if (items.length === 0 || items.length > MAX_ITEMS_PER_REQUEST) {
    return { items: allItems(items, { kind: "failed", code: "bad_chunk" }), requestIssue: "rejected", retryAfterSeconds: null, stop: false };
  }
  const body: SendRequest = {
    apiVersion: RELAY_API_VERSION, installId: input.installId, requestId: input.requestId,
    allowResendUncertain: input.allowResendUncertain, document: input.document, items
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? REQUEST_TIMEOUT_MS);
  const started = input.now();
  try {
    const res = await input.fetchFn(input.endpoint, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body), signal: controller.signal
    });
    const text = await res.text();
    if (res.status === 200) {
      try {
        const parsed = JSON.parse(text) as { ok?: boolean; results?: unknown };
        if (parsed.ok === true && Array.isArray(parsed.results)) {
          const byKey = new Map<string, ItemDelivery>();
          for (const r of parsed.results) if (isItemResult(r)) byKey.set(`${r.reportId}:${r.revision}`, mapResult(r));
          const out = items.map((i) => byKey.get(`${i.reportId}:${i.revision}`) ?? { reportId: i.reportId, revision: i.revision, outcome: { kind: "uncertain", code: "bad_response" } as RecordedOutcome, duplicate: false });
          return { items: out, requestIssue: null, retryAfterSeconds: null, stop: false };
        }
      } catch {
        // fall through: unreadable 200 body
      }
      return { items: allItems(items, { kind: "uncertain", code: "bad_response" }), requestIssue: "server_error", retryAfterSeconds: null, stop: true };
    }
    const err = parseError(text);
    const retryHeader = Number(res.headers?.get("retry-after") ?? NaN);
    const retryAfter = err?.retryAfterSeconds ?? (Number.isFinite(retryHeader) ? retryHeader : null);
    if (res.status === 429 || err?.code === "rate_limited") {
      return { items: allItems(items, { kind: "failed", code: "rate_limited" }), requestIssue: "rate_limited", retryAfterSeconds: retryAfter, stop: true };
    }
    if (err?.code === "not_configured") {
      return { items: allItems(items, { kind: "failed", code: "relay_not_configured" }), requestIssue: "not_configured", retryAfterSeconds: null, stop: true };
    }
    if (res.status === 400 || res.status === 413) {
      return { items: allItems(items, { kind: "failed", code: err?.code === "payload_too_large" || res.status === 413 ? "payload_too_large" : "rejected" }), requestIssue: "rejected", retryAfterSeconds: null, stop: false };
    }
    return { items: allItems(items, { kind: "uncertain", code: "server_error" }), requestIssue: "server_error", retryAfterSeconds: retryAfter, stop: true };
  } catch (e) {
    const aborted = controller.signal.aborted || (e instanceof Error && e.name === "AbortError");
    if (aborted) return { items: allItems(items, { kind: "uncertain", code: "timeout" }), requestIssue: "timeout", retryAfterSeconds: null, stop: true };
    if (input.now() - started < FAST_FAIL_MS) {
      return { items: allItems(items, { kind: "failed", code: "offline" }), requestIssue: "offline", retryAfterSeconds: null, stop: true };
    }
    return { items: allItems(items, { kind: "uncertain", code: "network_dropped" }), requestIssue: "offline", retryAfterSeconds: null, stop: true };
  } finally {
    clearTimeout(timer);
  }
}
