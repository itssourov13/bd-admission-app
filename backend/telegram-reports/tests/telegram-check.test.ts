import test from "node:test";
import assert from "node:assert/strict";
import { checkTelegram } from "../src/telegramCheck.ts";
import { TOKEN } from "./support.ts";

const ENV = {
  TELEGRAM_BOT_TOKEN: TOKEN,
  TELEGRAM_CHAT_ID: "@BDAdmissionCommunity",
  TELEGRAM_THREAD_ID: "77"
};

type Reply = Response | Error;
interface SeenCall { url: string; init?: RequestInit }

function scriptedFetch(replies: Reply[]): { fetchFn: typeof fetch; calls: SeenCall[] } {
  const calls: SeenCall[] = [];
  let index = 0;
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    const next = replies[Math.min(index++, replies.length - 1)];
    if (next instanceof Error) throw next;
    if (!next) throw new Error("No scripted Telegram response remains");
    return next;
  }) as typeof fetch;
  return { fetchFn, calls };
}

const ok = (result: object) => new Response(JSON.stringify({ ok: true, result }), { status: 200 });
const failure = (status: number, description: string) => new Response(JSON.stringify({ ok: false, description }), { status });

const bot = { id: 456789, is_bot: true, username: "BDAdmissionTestBot" };
const supergroup = { id: -1001234567890, type: "supergroup", title: "BDAdmissionCommunity" };
const channel = { id: -1001234567890, type: "channel", title: "BDAdmissionCommunity" };
const member = { status: "member", user: bot };
const admin = { status: "administrator", can_post_messages: true, user: bot };

const method = (call: SeenCall) => new URL(call.url).pathname.split("/").at(-1);

test("telegram check rejects missing or malformed credentials without making a network request", async () => {
  const { fetchFn, calls } = scriptedFetch([]);
  const result = await checkTelegram({ TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: "not-a-chat" }, { fetchFn });
  assert.equal(result.ok, false);
  assert.deepEqual(result.lines.map((line) => line.label), ["configuration"]);
  assert.equal(calls.length, 0);
  assert.equal(JSON.stringify(result).includes(TOKEN), false);
});

test("telegram check verifies bot, supergroup and member permissions without posting by default", async () => {
  const { fetchFn, calls } = scriptedFetch([ok(bot), ok(supergroup), ok(member)]);
  const result = await checkTelegram(ENV, { fetchFn });
  assert.equal(result.ok, true);
  assert.deepEqual(calls.map(method), ["getMe", "getChat", "getChatMember"]);
  assert.equal(result.lines.find((line) => line.label === "bot may post (group)")?.ok, true);
  assert.match(result.lines.find((line) => line.label === "test document")?.detail ?? "", /skipped/);
  assert.equal(JSON.stringify(result).includes(TOKEN), false);
});

test("telegram check verifies channel administrator and Post messages permission", async () => {
  const { fetchFn, calls } = scriptedFetch([ok(bot), ok(channel), ok(admin)]);
  const result = await checkTelegram({ ...ENV, TELEGRAM_CHAT_ID: "-1001234567890" }, { fetchFn });
  assert.equal(result.ok, true);
  assert.deepEqual(calls.map(method), ["getMe", "getChat", "getChatMember"]);
  assert.equal(result.lines.find((line) => line.label === "bot may post (channel)")?.ok, true);
});

test("telegram check fails a channel admin without Post messages and never sends the optional test document", async () => {
  const { fetchFn, calls } = scriptedFetch([ok(bot), ok(channel), ok({ status: "administrator", can_post_messages: false, user: bot })]);
  const result = await checkTelegram({ ...ENV, TELEGRAM_CHAT_ID: "-1001234567890" }, { fetchFn, sendTest: true });
  assert.equal(result.ok, false);
  assert.deepEqual(calls.map(method), ["getMe", "getChat", "getChatMember"]);
  assert.equal(result.lines.find((line) => line.label === "test document")?.ok, false);
  assert.equal(result.lines.find((line) => line.label === "test document")?.detail.includes("skipped"), true);
});

test("telegram check rejects a private chat destination because this relay targets a community", async () => {
  const { fetchFn, calls } = scriptedFetch([ok(bot), ok({ id: 123, type: "private", username: "someone" })]);
  const result = await checkTelegram(ENV, { fetchFn, sendTest: true });
  assert.equal(result.ok, false);
  assert.deepEqual(calls.map(method), ["getMe", "getChat"]);
  assert.equal(result.lines.find((line) => line.label === "destination type")?.ok, false);
});

test("telegram check stops after getMe or getChat fails and reports safe diagnostics", async () => {
  const botFailure = scriptedFetch([failure(401, "Unauthorized")]);
  const failedBot = await checkTelegram(ENV, { fetchFn: botFailure.fetchFn });
  assert.equal(failedBot.ok, false);
  assert.deepEqual(botFailure.calls.map(method), ["getMe"]);

  const chatFailure = scriptedFetch([ok(bot), failure(400, "Chat not found")]);
  const failedChat = await checkTelegram(ENV, { fetchFn: chatFailure.fetchFn });
  assert.equal(failedChat.ok, false);
  assert.deepEqual(chatFailure.calls.map(method), ["getMe", "getChat"]);
  assert.equal(JSON.stringify([failedBot, failedChat]).includes(TOKEN), false);
});

test("telegram check does not send a test document when membership cannot be verified", async () => {
  const { fetchFn, calls } = scriptedFetch([ok(bot), ok(supergroup), failure(400, "bot is not a member")]);
  const result = await checkTelegram(ENV, { fetchFn, sendTest: true });
  assert.equal(result.ok, false);
  assert.deepEqual(calls.map(method), ["getMe", "getChat", "getChatMember"]);
  assert.match(result.lines.find((line) => line.label === "test document")?.detail ?? "", /skipped/);
});

test("telegram check requires restricted group members to have document permission", async () => {
  const { fetchFn, calls } = scriptedFetch([ok(bot), ok(supergroup), ok({ status: "restricted", can_send_documents: false })]);
  const result = await checkTelegram(ENV, { fetchFn });
  assert.equal(result.ok, false);
  assert.deepEqual(calls.map(method), ["getMe", "getChat", "getChatMember"]);
  assert.equal(result.lines.find((line) => line.label === "bot may post (group)")?.ok, false);
});

test("send-test posts one labelled JSON document only after permissions are verified", async () => {
  const fixedNow = new Date("2026-12-03T12:34:56.000Z");
  const { fetchFn, calls } = scriptedFetch([ok(bot), ok(supergroup), ok(member), ok({ message_id: 98765 })]);
  const result = await checkTelegram(ENV, { fetchFn, sendTest: true, now: () => fixedNow });

  assert.equal(result.ok, true);
  assert.deepEqual(calls.map(method), ["getMe", "getChat", "getChatMember", "sendDocument"]);
  const send = calls[3];
  assert.equal(send?.init?.method, "POST");
  assert.ok(send?.init?.body instanceof FormData);
  const form = send!.init!.body as FormData;
  assert.equal(form.get("chat_id"), "@BDAdmissionCommunity");
  assert.equal(form.get("message_thread_id"), "77");
  assert.equal(form.get("caption"), "BD Admission — relay setup check (test message, please ignore)");
  const file = form.get("document") as File;
  assert.equal(file.name, "bd-admission-relay-check.json");
  assert.deepEqual(JSON.parse(await file.text()), { check: "BD Admission report relay setup", at: fixedNow.toISOString() });
  assert.match(result.lines.find((line) => line.label === "test document (sendDocument)")?.detail ?? "", /98765/);
  assert.equal(JSON.stringify(result).includes(TOKEN), false);
});

test("send-test reports Telegram rejection without leaking the token", async () => {
  const { fetchFn } = scriptedFetch([ok(bot), ok(supergroup), ok(member), failure(403, "bot was blocked")]);
  const result = await checkTelegram(ENV, { fetchFn, sendTest: true });
  assert.equal(result.ok, false);
  assert.match(result.lines.find((line) => line.label === "test document (sendDocument)")?.detail ?? "", /telegram.*telegram_forbidden|rejected/i);
  assert.equal(JSON.stringify(result).includes(TOKEN), false);
});
