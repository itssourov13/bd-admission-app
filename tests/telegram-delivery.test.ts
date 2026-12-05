import test from "node:test";
import assert from "node:assert/strict";
import { freshDb, syntheticPack } from "./helpers.ts";
import { LATEST_VERSION } from "../src/db/schema.ts";
import { importQuestionPack } from "../src/services/importer.ts";
import { loadQuestions } from "../src/repositories/content.ts";
import { deleteIssueReport, getIssueReport, listIssueReports, markIssueReportsExported, saveIssueReport, updateIssueReport } from "../src/repositories/issueReports.ts";
import {
  acceptTelegramConsent, claimForSending, countDeliveries, getOrCreateInstallId, hasAcceptedTelegramConsent, loadDeliveries
} from "../src/repositories/telegramDelivery.ts";
import { sendReportsToTelegram, type TelegramSendDeps } from "../src/services/telegramReports/deliveryService.ts";
import { chunkReports, deliveryInfoOf, pendingForBulk, SENDING_STALE_MS } from "../src/services/telegramReports/state.ts";
import type { FetchLike } from "../src/services/telegramReports/client.ts";
import type { SendRequest, ItemOutcome } from "../src/services/telegramReports/contract.ts";
import { MAX_ITEMS_PER_REQUEST, uuidV4FromBytes } from "../src/services/telegramReports/contract.ts";
import { relayEndpointFrom } from "../src/services/telegramReports/endpoint.ts";

const META = { appVersion: "0.1.15", platform: "android", language: "en" as const, dbSchemaVersion: LATEST_VERSION };
const ENDPOINT = "https://relay.example.test/v1/reports";

async function seeded(count: number) {
  const db = await freshDb();
  assert.equal((await importQuestionPack(db, syntheticPack({}, count))).ok, true);
  const questions = await loadQuestions(db, Array.from({ length: count }, (_, i) => `q-syn-${i + 1}`));
  const reports = [];
  for (let i = 0; i < count; i++) {
    reports.push(await saveIssueReport(db, { question: questions[i], issueTypes: ["answer_key"], details: `note ${i}`, surface: "browse", now: 1000 + i }));
  }
  return { db, reports };
}

interface Relay { requests: SendRequest[]; fetchFn: FetchLike }
/** A mock relay: `respond` decides the per-item outcome (or an HTTP-level reply) for each request. */
function relay(respond: (req: SendRequest, call: number) => { status?: number; body?: unknown } | "throw" | ItemOutcome): Relay {
  const requests: SendRequest[] = [];
  const fetchFn: FetchLike = async (_url, init) => {
    const req = JSON.parse(init.body) as SendRequest;
    requests.push(req);
    const r = respond(req, requests.length);
    if (r === "throw") throw new Error("Network request failed");
    if (typeof r === "string") {
      const results = req.items.map((i) => ({ reportId: i.reportId, revision: i.revision, outcome: r, messageId: r === "sent" || r === "duplicate" ? 55 : null, code: r === "failed" ? "telegram_error" : r === "uncertain" ? "telegram_ambiguous" : null, retryable: true }));
      return { status: 200, text: async () => JSON.stringify({ ok: true, requestId: req.requestId, results }) };
    }
    return { status: r.status ?? 200, text: async () => JSON.stringify(r.body ?? {}) };
  };
  return { requests, fetchFn };
}

function deps(db: Awaited<ReturnType<typeof freshDb>>, fetchFn: FetchLike, clock: { t: number }): TelegramSendDeps {
  let n = 0;
  return { db, endpoint: ENDPOINT, fetchFn, now: () => clock.t, newUuid: () => uuidV4FromBytes(new Uint8Array(16).fill(++n)), meta: META };
}

test("migration v18: tables exist, reports untouched, deleting a report removes its delivery row", async () => {
  const { db, reports } = await seeded(2);
  assert.equal(LATEST_VERSION >= 18, true);
  assert.equal(await countDeliveries(db), 0);
  const clock = { t: 5000 };
  const r = relay(() => "sent");
  await sendReportsToTelegram(deps(db, r.fetchFn, clock), [reports[0]]);
  assert.equal(await countDeliveries(db), 1);
  await deleteIssueReport(db, reports[0].id);
  assert.equal(await countDeliveries(db), 0, "ON DELETE CASCADE");
  assert.equal((await listIssueReports(db)).length, 1);
});

test("send: success records sent revision, keeps the report local and leaves exportedAt (share sheet) alone", async () => {
  const { db, reports } = await seeded(1);
  const clock = { t: 9000 };
  const r = relay(() => "sent");
  const s = await sendReportsToTelegram(deps(db, r.fetchFn, clock), reports);
  assert.equal(s.status, "done");
  assert.equal(s.sent, 1);
  assert.equal(r.requests.length, 1);
  assert.equal(r.requests[0].items[0].revision, reports[0].updatedAt);
  assert.equal(r.requests[0].items[0].isUpdate, false);
  assert.equal(r.requests[0].allowResendUncertain, false);
  const row = (await loadDeliveries(db, [reports[0].id])).get(reports[0].id)!;
  assert.equal(row.status, "sent");
  assert.equal(row.sentRevision, reports[0].updatedAt);
  assert.equal(row.sentAt, 9000);
  assert.equal(row.messageId, 55);
  const stored = (await getIssueReport(db, reports[0].id))!;
  assert.equal(stored.exportedAt, null, "Telegram delivery must not set the share-sheet marker");
  assert.equal(deliveryInfoOf(stored, row, clock.t).view, "sent");
  // a second tap does nothing and sends nothing
  const again = await sendReportsToTelegram(deps(db, r.fetchFn, clock), [stored]);
  assert.equal(again.status, "nothing_to_send");
  assert.equal(r.requests.length, 1);
});

test("manual share marker and Telegram state are independent in both directions", async () => {
  const { db, reports } = await seeded(1);
  await markIssueReportsExported(db, [reports[0].id], 7777);
  const after = (await getIssueReport(db, reports[0].id))!;
  assert.equal(after.exportedAt, 7777);
  assert.equal(after.updatedAt, reports[0].updatedAt, "manual export must not create a new revision");
  assert.equal(deliveryInfoOf(after, (await loadDeliveries(db)).get(after.id) ?? null, 8000).view, "not_sent");
});

test("editing a delivered report makes a new revision that is sent as an update", async () => {
  const { db, reports } = await seeded(1);
  const clock = { t: 10_000 };
  const r = relay(() => "sent");
  await sendReportsToTelegram(deps(db, r.fetchFn, clock), reports);
  const edited = (await updateIssueReport(db, reports[0].id, ["option"], "changed", 20_000))!;
  const row = (await loadDeliveries(db)).get(edited.id)!;
  assert.equal(deliveryInfoOf(edited, row, 21_000).view, "sent_edited");
  assert.equal(pendingForBulk([edited], new Map([[edited.id, row]]), 21_000).length, 1);
  clock.t = 22_000;
  const s = await sendReportsToTelegram(deps(db, r.fetchFn, clock), [edited]);
  assert.equal(s.sent, 1);
  assert.equal(r.requests[1].items[0].isUpdate, true);
  assert.equal(r.requests[1].items[0].revision, 20_000);
  const row2 = (await loadDeliveries(db)).get(edited.id)!;
  assert.equal(row2.sentRevision, 20_000);
  assert.equal(row2.attempts, 2);
});

test("failed (offline) is recorded as retryable and a retry succeeds", async () => {
  const { db, reports } = await seeded(1);
  const clock = { t: 1000 };
  const down = relay(() => "throw");
  const s = await sendReportsToTelegram(deps(db, down.fetchFn, clock), reports);
  assert.equal(s.sent, 0);
  assert.equal(s.failed, 1);
  assert.equal(s.issue, "offline");
  const row = (await loadDeliveries(db)).get(reports[0].id)!;
  assert.equal(row.status, "failed");
  assert.equal(row.errorCode, "offline");
  assert.equal(pendingForBulk(reports, new Map([[reports[0].id, row]]), clock.t).length, 1);
  const up = relay(() => "sent");
  assert.equal((await sendReportsToTelegram(deps(db, up.fetchFn, clock), reports)).sent, 1);
});

test("uncertain: relay 'maybe posted' needs explicit confirmation before a second send; a 5xx is a safe plain retry", async () => {
  const { db, reports } = await seeded(2);
  const clock = { t: 1000 };
  const amb = relay(() => "uncertain");
  const s = await sendReportsToTelegram(deps(db, amb.fetchFn, clock), reports);
  assert.equal(s.uncertain, 2);
  const rows = await loadDeliveries(db);
  assert.equal(deliveryInfoOf(reports[0], rows.get(reports[0].id)!, clock.t).needsConfirmResend, true);
  assert.equal(pendingForBulk(reports, rows, clock.t).length, 0, "bulk send never includes ones that need confirmation");
  const blocked = relay(() => "sent");
  const noConfirm = await sendReportsToTelegram(deps(db, blocked.fetchFn, clock), reports);
  assert.equal(noConfirm.status, "nothing_to_send");
  assert.equal(blocked.requests.length, 0, "no network call without confirmation");
  const confirmed = await sendReportsToTelegram(deps(db, blocked.fetchFn, clock), [reports[0]], { allowConfirmedResend: true });
  assert.equal(confirmed.sent, 1);
  assert.equal(blocked.requests[0].allowResendUncertain, true);

  // server error -> uncertain but safe to retry without a confirmation prompt (relay deduplicates per revision)
  const { db: db2, reports: rs2 } = await seeded(1);
  const bad = relay(() => ({ status: 502, body: {} }));
  const s2 = await sendReportsToTelegram(deps(db2, bad.fetchFn, clock), rs2);
  assert.equal(s2.uncertain, 1);
  assert.equal(s2.issue, "server_error");
  const rows2 = await loadDeliveries(db2);
  assert.equal(deliveryInfoOf(rs2[0], rows2.get(rs2[0].id)!, clock.t).needsConfirmResend, false);
  assert.equal(pendingForBulk(rs2, rows2, clock.t).length, 1);
});

test("interrupted sends recover: a stale 'sending' claim is retryable, a fresh one is not (double tap)", async () => {
  const { db, reports } = await seeded(1);
  const first = await claimForSending(db, reports, 1000);
  assert.equal(first.length, 1);
  assert.equal((await claimForSending(db, reports, 1500)).length, 0, "fresh claim blocks a second tap");
  const rows = await loadDeliveries(db);
  const stale = 1000 + SENDING_STALE_MS + 1;
  assert.equal(deliveryInfoOf(reports[0], rows.get(reports[0].id)!, stale).view, "uncertain");
  assert.equal((await claimForSending(db, reports, stale)).length, 1, "stale claim can be taken over");
  assert.equal((await loadDeliveries(db)).get(reports[0].id)!.attempts, 2);
});

test("bulk: 45 reports go out in chunks of at most 20; a rate limit mid-way is reported honestly and the rest stays retryable", async () => {
  const { db, reports } = await seeded(45);
  const clock = { t: 100_000 };
  const r = relay((_req, call) => (call === 2 ? { status: 429, body: { ok: false, code: "rate_limited", retryAfterSeconds: 120 } } : "sent"));
  const progress: number[] = [];
  const s = await sendReportsToTelegram(deps(db, r.fetchFn, clock), reports, { onProgress: (d) => progress.push(d) });
  assert.equal(r.requests.length, 2, "stops after the rate limit");
  assert.ok(r.requests.every((q) => q.items.length <= MAX_ITEMS_PER_REQUEST));
  assert.equal(s.sent, 20);
  assert.equal(s.failed, 25);
  assert.equal(s.issue, "rate_limited");
  assert.equal(s.retryAfterSeconds, 120);
  assert.deepEqual(progress, [20, 40]);
  const rows = await loadDeliveries(db);
  assert.equal(pendingForBulk(reports, rows, clock.t).length, 25, "exactly the unsent ones remain pending");
  assert.equal([...rows.values()].filter((x) => x.status === "sending").length, 0, "nothing is left stuck in sending");
  // a later bulk send finishes the rest without re-sending the 20
  const r2 = relay(() => "sent");
  const s2 = await sendReportsToTelegram(deps(db, r2.fetchFn, clock), pendingForBulk(reports, rows, clock.t));
  assert.equal(s2.sent, 25);
  assert.equal(r2.requests.flatMap((q) => q.items).length, 25);
});

test("chunking also respects the byte budget", async () => {
  const { reports } = await seeded(6);
  const all = chunkReports(reports, META, 1);
  assert.equal(all.length, 1);
  const tiny = chunkReports(reports, META, 1, MAX_ITEMS_PER_REQUEST, 1);
  assert.equal(tiny.length, 6, "one oversize report per request, never dropped");
  assert.equal(tiny.flat().length, 6);
});

test("not configured: nothing is claimed or sent, and no delivery state is created", async () => {
  const { db, reports } = await seeded(1);
  const r = relay(() => "sent");
  const s = await sendReportsToTelegram({ ...deps(db, r.fetchFn, { t: 1 }), endpoint: null }, reports);
  assert.equal(s.status, "not_configured");
  assert.equal(r.requests.length, 0);
  assert.equal(await countDeliveries(db), 0);
});

test("install id is stable and consent is remembered", async () => {
  const db = await freshDb();
  assert.equal(await hasAcceptedTelegramConsent(db), false);
  const a = await getOrCreateInstallId(db, () => uuidV4FromBytes(new Uint8Array(16).fill(1)));
  const b = await getOrCreateInstallId(db, () => uuidV4FromBytes(new Uint8Array(16).fill(2)));
  assert.equal(a, b);
  await acceptTelegramConsent(db, 123);
  await acceptTelegramConsent(db, 456);
  assert.equal(await hasAcceptedTelegramConsent(db), true);
});

test("relay endpoint parsing: https only, path normalised, unset hides the feature", () => {
  assert.equal(relayEndpointFrom(undefined), null);
  assert.equal(relayEndpointFrom(""), null);
  assert.equal(relayEndpointFrom("http://insecure.example"), null);
  assert.equal(relayEndpointFrom("https://x.example/"), "https://x.example/v1/reports");
  assert.equal(relayEndpointFrom("https://x.example/fn"), "https://x.example/fn/v1/reports");
  assert.equal(relayEndpointFrom("https://x.example/fn/v1/reports"), "https://x.example/fn/v1/reports");
});
