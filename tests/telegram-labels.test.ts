import test from "node:test";
import assert from "node:assert/strict";
import type { TranslationKey } from "../src/i18n/translations.ts";
import { translations } from "../src/i18n/translations.ts";
import { deliveryStatus, summaryMessage } from "../src/features/reports/telegramLabels.ts";
import { deliveryInfoOf, SENDING_STALE_MS, type DeliveryRow } from "../src/services/telegramReports/state.ts";
import type { SendSummary } from "../src/services/telegramReports/deliveryService.ts";

const T0 = 1_700_000_000_000;

function row(over: Partial<DeliveryRow> = {}): DeliveryRow {
  return { reportId: "r1", revision: 100, status: "sent", attempts: 1, lastAttemptAt: T0, errorCode: null, sentRevision: 100, sentAt: T0, messageId: 7, updatedAt: T0, ...over };
}
function status(r: DeliveryRow | null, updatedAt = 100, now = T0 + 1000) {
  return deliveryStatus(deliveryInfoOf({ updatedAt }, r, now), r);
}
function summary(over: Partial<SendSummary> = {}): SendSummary {
  return { status: "done", sent: 0, alreadyDelivered: 0, failed: 0, uncertain: 0, skipped: 0, issue: null, retryAfterSeconds: null, ...over };
}

test("status: never attempted -> not sent (muted)", () => {
  assert.deepEqual(status(null), { key: "telegram.status.notSent", date: null, tone: "muted" });
});

test("status: delivered current revision -> sent with its date", () => {
  assert.deepEqual(status(row()), { key: "telegram.status.sent", date: T0, tone: "ok" });
});

test("status: fresh sending vs stale sending (interrupted)", () => {
  const sending = row({ status: "sending", sentRevision: null, sentAt: null, lastAttemptAt: T0 });
  assert.equal(status(sending, 100, T0 + 1000).key, "telegram.status.sending");
  assert.equal(status(sending, 100, T0 + SENDING_STALE_MS + 1).key, "telegram.status.interrupted");
});

test("status: failed is a plain retry, uncertain depends on the relay code", () => {
  assert.deepEqual(status(row({ status: "failed", errorCode: "offline", sentRevision: null, sentAt: null })), { key: "telegram.status.failed", date: null, tone: "bad" });
  // 5xx / timeout: delivery unknown but the relay deduplicates, so it is shown as a retry, not a "may double post" warning
  assert.equal(status(row({ status: "uncertain", errorCode: "timeout", sentRevision: null, sentAt: null })).key, "telegram.status.interrupted");
  // the relay itself says it may have posted: warn about a duplicate
  for (const code of ["telegram_ambiguous", "lease_expired", "earlier_uncertain"]) {
    assert.deepEqual(status(row({ status: "uncertain", errorCode: code, sentRevision: null, sentAt: null })), { key: "telegram.status.uncertain", date: null, tone: "warn" }, code);
  }
});

test("status: edited after a successful delivery -> sent_edited with the original send date", () => {
  assert.deepEqual(status(row(), 250), { key: "telegram.status.sentEdited", date: T0, tone: "warn" });
  // edited, and the previous revision was never delivered -> simply not sent
  assert.equal(status(row({ status: "failed", sentRevision: null, sentAt: null, errorCode: "offline" }), 250).key, "telegram.status.notSent");
});

test("summary: whole success and 'nothing to send' / 'not configured'", () => {
  assert.deepEqual(summaryMessage(summary({ sent: 3 })), { key: "telegram.result.done", n: 3 });
  assert.deepEqual(summaryMessage(summary({ sent: 2, alreadyDelivered: 1 })), { key: "telegram.result.done", n: 2 });
  assert.equal(summaryMessage(summary({ status: "nothing_to_send" })).key, "telegram.result.nothing");
  assert.equal(summaryMessage(summary({ status: "not_configured", skipped: 2 })).key, "telegram.result.notConfigured");
});

test("summary: partial success never reads as full success", () => {
  assert.deepEqual(summaryMessage(summary({ sent: 20, failed: 25, issue: "rate_limited" })), { key: "telegram.result.partial", n: 20 });
  assert.equal(summaryMessage(summary({ sent: 1, failed: 1 })).key, "telegram.result.partial");
  assert.equal(summaryMessage(summary({ sent: 1, uncertain: 1 })).key, "telegram.result.partial");
});

test("summary: service-level problems when nothing got through", () => {
  const cases: [SendSummary["issue"], TranslationKey][] = [
    ["offline", "telegram.result.offline"], ["rate_limited", "telegram.result.rateLimited"], ["not_configured", "telegram.result.relayNotReady"],
    ["timeout", "telegram.result.timeout"], ["rejected", "telegram.result.rejected"], ["server_error", "telegram.result.server"]
  ];
  for (const [issue, key] of cases) assert.equal(summaryMessage(summary({ failed: 2, issue })).key, key, String(issue));
});

test("summary: no request-level issue -> uncertain or failed", () => {
  assert.equal(summaryMessage(summary({ uncertain: 2 })).key, "telegram.result.uncertain");
  assert.equal(summaryMessage(summary({ failed: 2 })).key, "telegram.result.failed");
});

test("every Telegram label key exists in Bangla and English with matching placeholders", () => {
  const keys = Object.keys(translations).filter((k) => k.startsWith("telegram.")) as TranslationKey[];
  assert.ok(keys.length >= 30);
  const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  for (const k of keys) {
    const entry = translations[k] as { bn: string; en: string };
    assert.ok(entry.bn.trim() && entry.en.trim(), k);
    assert.equal(placeholders(entry.bn), placeholders(entry.en), `${k}: placeholders differ between bn and en`);
    assert.ok(!entry.bn.includes("\uFFFD") && !entry.en.includes("\uFFFD"), `${k}: replacement character`);
  }
  const used: TranslationKey[] = [
    "telegram.status.notSent", "telegram.status.sending", "telegram.status.sent", "telegram.status.sentEdited", "telegram.status.failed",
    "telegram.status.uncertain", "telegram.status.interrupted", "telegram.result.done", "telegram.result.partial", "telegram.result.nothing",
    "telegram.result.notConfigured", "telegram.result.relayNotReady", "telegram.result.offline", "telegram.result.rateLimited",
    "telegram.result.timeout", "telegram.result.server", "telegram.result.rejected", "telegram.result.uncertain", "telegram.result.failed"
  ];
  for (const k of used) assert.ok(k in translations, k);
});
