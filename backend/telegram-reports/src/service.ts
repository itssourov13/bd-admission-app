import type { ItemResult, SendResponse } from "../../../src/services/telegramReports/contract.ts";
import { issueExportFileName } from "../../../src/services/issueReports.ts";
import { buildCaption, buildDocument } from "./caption.ts";
import type { RelayConfig } from "./config.ts";
import type { Claim, DeliveryStore } from "./store.ts";
import { sendDocument } from "./telegram.ts";
import type { ValidRequest } from "./validate.ts";

export interface ProcessDeps {
  store: DeliveryStore;
  config: RelayConfig;
  fetchFn: typeof fetch;
  now: () => Date;
  log: (event: Record<string, unknown>) => void;
}

export type ProcessResult =
  | { kind: "rate_limited"; retryAfterSeconds: number }
  | { kind: "ok"; response: SendResponse };

/** Codes meaning the relay's own Telegram setup is wrong (token/permissions/chat), not a transient problem. */
const SETUP_PROBLEMS = new Set(["telegram_unauthorized", "telegram_forbidden", "telegram_not_found", "telegram_bad_request"]);

/**
 * One send request, exactly-once per report revision:
 *   admit (rate limit) -> claim every revision atomically -> post ONE document for the revisions this request owns ->
 *   record the outcome. Already-delivered revisions are answered as `duplicate` and never reposted.
 * Never stores or logs report content.
 */
export async function processSend(deps: ProcessDeps, req: ValidRequest): Promise<ProcessResult> {
  const { store, config } = deps;
  const decision = await store.admit(req.installId, { perInstallPerHour: config.perInstallPerHour, globalPerHour: config.globalPerHour }, req.items.length, req.requestId, deps.now());
  if (!decision.allowed) return { kind: "rate_limited", retryAfterSeconds: decision.retryAfterSeconds };

  const questionById = new Map(req.reports.map((r) => [r.reportId, r.questionId]));
  const claims = await store.claim(
    req.installId, req.items.map((i) => ({ ...i, questionId: questionById.get(i.reportId) ?? "" })), req.requestId,
    req.allowResendUncertain, config.leaseSeconds, deps.now()
  );
  const claimOf = new Map<string, Claim>(claims.map((c) => [c.reportId, c]));
  const owned = req.items.filter((i) => claimOf.get(i.reportId)?.state === "claimed");
  const results = new Map<string, ItemResult>();

  for (const item of req.items) {
    const c = claimOf.get(item.reportId);
    const base = { reportId: item.reportId, revision: item.revision };
    if (!c) results.set(item.reportId, { ...base, outcome: "rejected", messageId: null, code: "not_claimed", retryable: true });
    else if (c.state === "sent") results.set(item.reportId, { ...base, outcome: "duplicate", messageId: c.messageId, code: null, retryable: false });
    else if (c.state === "in_progress") results.set(item.reportId, { ...base, outcome: "in_progress", messageId: null, code: "in_progress", retryable: true });
    else if (c.state === "uncertain") results.set(item.reportId, { ...base, outcome: "uncertain", messageId: null, code: c.code ?? "earlier_uncertain", retryable: false });
  }

  if (owned.length > 0) {
    const ownedIds = new Set(owned.map((i) => i.reportId));
    const reports = req.reports.filter((r) => ownedIds.has(r.reportId));
    const updates = new Set(owned.filter((i) => i.isUpdate).map((i) => i.reportId));
    const now = deps.now();
    const { json } = buildDocument(req, reports, now.getTime());
    const outcome = await sendDocument({
      fetchFn: deps.fetchFn, botToken: config.botToken, chatId: config.chatId, threadId: config.threadId,
      fileName: issueExportFileName(now.getTime()), json, caption: buildCaption(req, reports, updates), timeoutMs: config.telegramTimeoutMs
    }).catch((): { kind: "ambiguous"; code: string } => ({ kind: "ambiguous", code: "telegram_ambiguous" }));
    const keys = owned.map((i) => ({ reportId: i.reportId, revision: i.revision }));
    // Recording failures must not hide a real outcome: if the post succeeded but this write fails, the lease expiry turns
    // the revision into "uncertain" later (never a duplicate), and the client still learns the truth right now.
    const record = (p: Promise<void>) => p.catch(() => deps.log({ evt: "record_failed", requestId: req.requestId }));
    if (outcome.kind === "sent") {
      await record(store.finish(req.installId, keys, { kind: "sent", messageId: outcome.messageId }, deps.now()));
      for (const k of keys) results.set(k.reportId, { ...k, outcome: "sent", messageId: outcome.messageId, code: null, retryable: false });
    } else if (outcome.kind === "rejected") {
      await record(store.finish(req.installId, keys, { kind: "failed", code: outcome.code }, deps.now()));
      for (const k of keys) results.set(k.reportId, { ...k, outcome: "failed", messageId: null, code: outcome.code, retryable: !SETUP_PROBLEMS.has(outcome.code) });
    } else {
      await record(store.finish(req.installId, keys, { kind: "uncertain", code: outcome.code }, deps.now()));
      for (const k of keys) results.set(k.reportId, { ...k, outcome: "uncertain", messageId: null, code: outcome.code, retryable: false });
    }
    deps.log({ evt: "telegram", requestId: req.requestId, items: keys.length, outcome: outcome.kind, code: outcome.kind === "sent" ? null : outcome.code });
  }

  return { kind: "ok", response: { ok: true, requestId: req.requestId, results: req.items.map((i) => results.get(i.reportId)!) } };
}
