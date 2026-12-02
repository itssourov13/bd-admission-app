import test from "node:test";
import assert from "node:assert/strict";
import { processSend, type ProcessDeps } from "../src/service.ts";
import { createHandler } from "../src/handler.ts";
import { MemoryStore, type FinishOutcome, type ItemKey } from "../src/store.ts";
import { validateSendRequest, type ValidRequest } from "../src/validate.ts";
import { INSTALL, TOKEN, config, fakeTelegram, report, sendRequest, tgError, tgOk, uuid } from "./support.ts";
import { RELAY_REPORTS_PATH, MAX_REQUEST_BYTES } from "../../../src/services/telegramReports/contract.ts";
import type { IssueReport } from "../../../src/services/issueReports.ts";

const NOW = new Date("2026-12-03T12:00:00.000Z");

function valid(reports: IssueReport[], over: Parameters<typeof sendRequest>[1] = {}): ValidRequest {
  const v = validateSendRequest(sendRequest(reports, over));
  assert.ok(v.ok, v.ok ? "" : v.reason);
  return v.value;
}
function deps(over: Partial<ProcessDeps> & { tg: ReturnType<typeof fakeTelegram> }): ProcessDeps & { logs: Record<string, unknown>[] } {
  const logs: Record<string, unknown>[] = [];
  return { store: new MemoryStore(), config: config(), fetchFn: over.tg.fetchFn, now: () => NOW, log: (e) => logs.push(e), ...over, logs };
}
const resultOf = (r: Awaited<ReturnType<typeof processSend>>) => { assert.equal(r.kind, "ok"); return r.kind === "ok" ? r.response.results : []; };
const summary = (r: Awaited<ReturnType<typeof processSend>>) => resultOf(r).map((x) => [x.reportId, x.outcome, x.code, x.retryable]);

test("a first send posts ONE JSON document to the configured chat and reports the Telegram message id", async () => {
  const tg = fakeTelegram([tgOk(77)]);
  const d = deps({ tg });
  const out = await processSend(d, valid([report(1, { details: "note" }), report(2)]));
  assert.deepEqual(resultOf(out).map((x) => [x.reportId, x.outcome, x.messageId]), [["rep1abc", "sent", 77], ["rep2abc", "sent", 77]]);
  assert.equal(tg.calls.length, 1);
  assert.ok(tg.calls[0].url.endsWith("/sendDocument") && tg.calls[0].url.includes(`/bot${TOKEN}/`));
  const [doc] = await tg.documents();
  assert.equal(doc.chat, "@BDAdmissionCommunity");
  assert.match(doc.fileName, /^bd-admission-question-issues-20261203-120000\.json$/);
  const body = JSON.parse(doc.json);
  assert.equal(body.format, "bd-admission-question-issues");
  assert.equal(body.reportCount, 2);
  assert.equal(body.reports[0].details, "note");
  assert.match(doc.caption, /2 question issue reports/);
  assert.equal(doc.thread, null);
  assert.ok(!JSON.stringify(d.logs).includes(TOKEN) && !JSON.stringify(d.logs).includes("note"), "logs carry neither the token nor report content");
});

test("a topic id from the configuration is sent as message_thread_id", async () => {
  const tg = fakeTelegram([tgOk(1)]);
  await processSend(deps({ tg, config: config({ TELEGRAM_THREAD_ID: "314" }) }), valid([report(1)]));
  assert.equal((await tg.documents())[0].thread, "314");
});

test("duplicate protection: re-sending a delivered revision posts nothing and answers 'duplicate'", async () => {
  const tg = fakeTelegram([tgOk(77)]);
  const d = deps({ tg });
  await processSend(d, valid([report(1)]));
  const again = await processSend(d, valid([report(1)], { requestId: uuid(2) }));
  assert.deepEqual(resultOf(again).map((x) => [x.outcome, x.messageId, x.retryable]), [["duplicate", 77, false]]);
  assert.equal(tg.calls.length, 1, "Telegram was contacted exactly once");
});

test("an edited report is posted again as an explicit update; the unchanged one is not", async () => {
  const tg = fakeTelegram([tgOk(1), tgOk(2)]);
  const d = deps({ tg });
  await processSend(d, valid([report(1), report(2)]));
  const edited = report(1, { updatedAt: report(1).updatedAt + 60_000, details: "now with a note" });
  const req = valid([edited, report(2)]);
  req.items[0].isUpdate = true;
  const out = await processSend(d, req);
  assert.deepEqual(resultOf(out).map((x) => [x.reportId, x.outcome]), [["rep1abc", "sent"], ["rep2abc", "duplicate"]]);
  assert.equal(tg.calls.length, 2);
  const docs = await tg.documents();
  assert.match(docs[1].caption, /UPDATE of an earlier report/);
  assert.equal(JSON.parse(docs[1].json).reportCount, 1, "only the report that needs posting is in the document");
});

test("Telegram refusals are failures that may be retried; setup problems are marked not retryable", async () => {
  for (const [status, desc, code, retryable] of [
    [429, "Too Many Requests: retry after 5", "telegram_rate_limited", true],
    [400, "Bad Request: chat not found", "telegram_bad_request", false],
    [401, "Unauthorized", "telegram_unauthorized", false],
    [403, "Forbidden: bot was kicked", "telegram_forbidden", false],
    [413, "Request Entity Too Large", "telegram_too_large", true]
  ] as const) {
    const tg = fakeTelegram([tgError(status, desc, status === 429 ? { parameters: { retry_after: 5 } } : {})]);
    const d = deps({ tg });
    assert.deepEqual(summary(await processSend(d, valid([report(1)]))), [["rep1abc", "failed", code, retryable]], `HTTP ${status}`);
    // The failure is recorded as definite, so the next attempt may claim it and succeed.
    const retry = fakeTelegram([tgOk(5)]);
    assert.deepEqual(summary(await processSend({ ...d, fetchFn: retry.fetchFn }, valid([report(1)], { requestId: uuid(2) }))), [["rep1abc", "sent", null, false]]);
  }
});

test("an ambiguous result (5xx or timeout) is 'uncertain': plain retries post nothing, an explicit resend does", async () => {
  const tg = fakeTelegram([tgError(502, "Bad Gateway"), tgOk(31)]);
  const d = deps({ tg });
  assert.deepEqual(summary(await processSend(d, valid([report(1)]))), [["rep1abc", "uncertain", "telegram_ambiguous", false]]);
  assert.deepEqual(summary(await processSend(d, valid([report(1)], { requestId: uuid(2) }))), [["rep1abc", "uncertain", "telegram_ambiguous", false]]);
  assert.equal(tg.calls.length, 1, "no second post without confirmation");
  const forced = await processSend(d, valid([report(1)], { requestId: uuid(3), allowResendUncertain: true }));
  assert.deepEqual(resultOf(forced).map((x) => [x.outcome, x.messageId]), [["sent", 31]]);
  assert.equal(tg.calls.length, 2);
});

test("network errors: a connection that never opened is a failure, anything after the upload began is uncertain", async () => {
  const refused = fakeTelegram([() => { throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } }); }]);
  assert.deepEqual(summary(await processSend(deps({ tg: refused }), valid([report(1)]))), [["rep1abc", "failed", "telegram_unreachable", true]]);
  const timeout = fakeTelegram([() => { throw new DOMException("timed out", "TimeoutError"); }]);
  assert.deepEqual(summary(await processSend(deps({ tg: timeout }), valid([report(1)]))), [["rep1abc", "uncertain", "telegram_ambiguous", false]]);
  const reset = fakeTelegram([() => { throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } }); }]);
  assert.deepEqual(summary(await processSend(deps({ tg: reset }), valid([report(1)]))), [["rep1abc", "uncertain", "telegram_ambiguous", false]]);
});

test("a mixed batch posts only what this request owns and answers every item in order", async () => {
  const tg = fakeTelegram([tgOk(10), tgOk(11)]);
  const d = deps({ tg });
  await processSend(d, valid([report(2)]));
  const out = await processSend(d, valid([report(1), report(2), report(3)], { requestId: uuid(2) }));
  assert.deepEqual(resultOf(out).map((x) => [x.reportId, x.outcome]), [["rep1abc", "sent"], ["rep2abc", "duplicate"], ["rep3abc", "sent"]]);
  assert.equal(JSON.parse((await tg.documents())[1].json).reportCount, 2);
});

test("a revision another live request holds is answered 'in_progress' without posting", async () => {
  const tg = fakeTelegram([tgOk(1)]);
  const store = new MemoryStore();
  await store.claim(INSTALL, [{ reportId: "rep1abc", revision: report(1).updatedAt, isUpdate: false, questionId: "q" }], uuid(9), false, 90, NOW);
  assert.deepEqual(summary(await processSend(deps({ tg, store }), valid([report(1)]))), [["rep1abc", "in_progress", "in_progress", true]]);
  assert.equal(tg.calls.length, 0);
});

test("per-installation rate limit answers before any Telegram call", async () => {
  const tg = fakeTelegram([tgOk(1)]);
  const d = deps({ tg, config: config({ RELAY_PER_INSTALL_PER_HOUR: "1" }) });
  await processSend(d, valid([report(1)]));
  const out = await processSend(d, valid([report(2)], { requestId: uuid(2) }));
  assert.equal(out.kind, "rate_limited");
  assert.equal(tg.calls.length, 1);
});

test("if recording the outcome fails the real result is still returned and no duplicate can follow", async () => {
  class FlakyStore extends MemoryStore {
    override async finish(_i: string, _k: readonly ItemKey[], _o: FinishOutcome, _n: Date): Promise<void> { throw new Error("db down"); }
  }
  const tg = fakeTelegram([tgOk(5), tgOk(6)]);
  const d = deps({ tg, store: new FlakyStore() });
  assert.deepEqual(resultOf(await processSend(d, valid([report(1)]))).map((x) => x.outcome), ["sent"]);
  assert.ok(d.logs.some((l) => l.evt === "record_failed"));
  // The claim is still "sending": a retry is held, never re-posted, until the lease turns it into "uncertain".
  assert.deepEqual(summary(await processSend(d, valid([report(1)], { requestId: uuid(2) }))), [["rep1abc", "in_progress", "in_progress", true]]);
  assert.equal(tg.calls.length, 1);
});

// ---- HTTP handler -------------------------------------------------------------------------------------------------

function api(over: { env?: Record<string, string | undefined>; tg?: ReturnType<typeof fakeTelegram>; store?: MemoryStore } = {}) {
  const logs: Record<string, unknown>[] = [];
  const tg = over.tg ?? fakeTelegram([tgOk(42)]);
  const store = over.store ?? new MemoryStore();
  const handle = createHandler({ env: () => over.env ?? { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: "@BDAdmissionCommunity" }, store: () => store, fetchFn: tg.fetchFn, now: () => NOW, log: (e) => logs.push(e) });
  const post = (body: unknown, path = RELAY_REPORTS_PATH) => handle(new Request(`https://relay.example${path}`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
  return { handle, post, logs, tg, store };
}

test("handler: end to end through HTTP, response JSON is no-store and never contains the token", async () => {
  const a = api();
  const res = await a.post(sendRequest([report(1)]));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const text = await res.text();
  const json = JSON.parse(text);
  assert.deepEqual([json.ok, json.results[0].outcome, json.results[0].messageId], [true, "sent", 42]);
  assert.ok(!text.includes(TOKEN) && !JSON.stringify(a.logs).includes(TOKEN));
});

test("handler: health, routing and method checks", async () => {
  const a = api();
  const health = await a.handle(new Request("https://relay.example/health"));
  assert.deepEqual(await health.json(), { ok: true, configured: true });
  assert.deepEqual(await (await api({ env: {} }).handle(new Request("https://relay.example/health"))).json(), { ok: true, configured: false });
  assert.equal((await a.post({}, "/elsewhere")).status, 404);
  assert.equal((await a.handle(new Request(`https://relay.example${RELAY_REPORTS_PATH}`))).status, 405);
});

test("handler: not configured -> 503 not_configured; bad JSON or shape -> 400 with a reason; oversize -> 413", async () => {
  const unconfigured = await api({ env: { TELEGRAM_BOT_TOKEN: "bad" } }).post(sendRequest([report(1)]));
  assert.equal(unconfigured.status, 503);
  assert.equal((await unconfigured.json()).code, "not_configured");
  const a = api();
  const notJson = await a.post("{nope");
  assert.deepEqual([notJson.status, (await notJson.json()).reason], [400, "not_json"]);
  const wrong = await a.post({ apiVersion: 1 });
  assert.equal(wrong.status, 400);
  const huge = await a.post("x".repeat(MAX_REQUEST_BYTES + 10));
  assert.equal(huge.status, 413);
  assert.equal(a.tg.calls.length, 0, "nothing reached Telegram for any rejected request");
});

test("handler: rate limit -> 429 with Retry-After", async () => {
  const a = api({ env: { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: "@BDAdmissionCommunity", RELAY_PER_INSTALL_PER_HOUR: "1" } });
  assert.equal((await a.post(sendRequest([report(1)]))).status, 200);
  const limited = await a.post(sendRequest([report(2)], { requestId: uuid(2) }));
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
  assert.equal((await limited.json()).code, "rate_limited");
});

test("handler: an unexpected store error becomes a bare 500 that leaks neither message nor secrets", async () => {
  class Broken extends MemoryStore { override async admit(): Promise<never> { throw new Error(`postgres://user:secret@host/db ${TOKEN}`); } }
  const a = api({ store: new Broken() });
  const res = await a.post(sendRequest([report(1)]));
  const text = await res.text();
  assert.equal(res.status, 500);
  assert.deepEqual(JSON.parse(text), { ok: false, code: "server_error" });
  assert.ok(!JSON.stringify(a.logs).includes("secret") && !JSON.stringify(a.logs).includes(TOKEN));
});
