import { loadConfig } from "./config.ts";
import { sendDocument } from "./telegram.ts";

/**
 * Pre-deploy check of the Telegram setup (`pnpm telegram:check`). Read-only by default: getMe, getChat and the bot's own
 * membership. `sendTest` additionally posts one clearly labelled JSON document through the same sendDocument code the relay
 * uses, and only after the destination and posting permission checks pass. The token never appears in any result.
 */

export interface CheckLine { ok: boolean; label: string; detail: string }
export interface CheckResult { ok: boolean; lines: CheckLine[] }

type Json = Record<string, unknown>;

async function call(fetchFn: typeof fetch, token: string, method: string, params: Record<string, string>): Promise<{ ok: boolean; status: number; body: Json | null }> {
  try {
    const res = await fetchFn(`https://api.telegram.org/bot${token}/${method}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(15000) });
    let body: Json | null = null;
    try { body = (await res.json()) as Json; } catch { body = null; }
    return { ok: res.ok && body?.ok === true, status: res.status, body };
  } catch {
    return { ok: false, status: 0, body: null };
  }
}

const describe = (r: { status: number; body: Json | null }) =>
  r.status === 0 ? "network error (no answer from api.telegram.org)" : `Telegram answered ${r.status}${typeof r.body?.description === "string" ? `: ${r.body.description}` : ""}`;

export async function checkTelegram(env: Record<string, string | undefined>, opts: { fetchFn?: typeof fetch; sendTest?: boolean; now?: () => Date } = {}): Promise<CheckResult> {
  const fetchFn = opts.fetchFn ?? fetch;
  const lines: CheckLine[] = [];
  const push = (ok: boolean, label: string, detail: string) => { lines.push({ ok, label, detail }); return ok; };

  const config = loadConfig(env);
  if (!config) {
    push(false, "configuration", "TELEGRAM_BOT_TOKEN must look like 123456789:AA… and TELEGRAM_CHAT_ID must be @PublicUsername or a numeric id (-100… for channels and supergroups).");
    return { ok: false, lines };
  }
  push(true, "configuration", `token format ok; destination ${config.chatId}${config.threadId !== null ? ` (topic ${config.threadId})` : ""}`);

  const me = await call(fetchFn, config.botToken, "getMe", {});
  if (!me.ok) { push(false, "bot token (getMe)", describe(me)); return { ok: false, lines }; }
  const bot = (me.body?.result ?? {}) as Json;
  push(true, "bot token (getMe)", `@${String(bot.username ?? "?")}`);

  const chat = await call(fetchFn, config.botToken, "getChat", { chat_id: config.chatId });
  if (!chat.ok) { push(false, "destination (getChat)", `${describe(chat)}. Add the bot to the chat first.`); return { ok: false, lines }; }
  const info = (chat.body?.result ?? {}) as Json;
  const type = String(info.type ?? "?");
  push(true, "destination (getChat)", `${type} “${String(info.title ?? info.username ?? "")}”`);
  if (type !== "group" && type !== "supergroup" && type !== "channel") {
    push(false, "destination type", "The configured destination must be a Telegram group, supergroup or channel.");
    if (opts.sendTest) push(false, "test document", "skipped because the destination type is not a community chat");
    return { ok: false, lines };
  }

  let canPost = true;
  const member = await call(fetchFn, config.botToken, "getChatMember", { chat_id: config.chatId, user_id: String(bot.id ?? "") });
  if (!member.ok) {
    canPost = false;
    push(false, "bot membership (getChatMember)", describe(member));
  } else {
    const m = (member.body?.result ?? {}) as Json;
    const status = String(m.status ?? "?");
    if (type === "channel") {
      canPost = (status === "administrator" || status === "creator") && m.can_post_messages !== false;
      push(canPost, "bot may post (channel)", `status ${status}; a channel bot must be an administrator with “Post messages”`);
    } else {
      canPost = status === "administrator" || status === "creator" || status === "member" || (status === "restricted" && m.can_send_documents === true);
      push(canPost, "bot may post (group)", `status ${status}`);
    }
  }

  if (opts.sendTest && canPost) {
    const now = (opts.now ?? (() => new Date()))();
    const out = await sendDocument({
      fetchFn, botToken: config.botToken, chatId: config.chatId, threadId: config.threadId, fileName: "bd-admission-relay-check.json",
      json: JSON.stringify({ check: "BD Admission report relay setup", at: now.toISOString() }, null, 2),
      caption: "BD Admission — relay setup check (test message, please ignore)", timeoutMs: config.telegramTimeoutMs
    });
    push(out.kind === "sent", "test document (sendDocument)", out.kind === "sent" ? `posted, message id ${out.messageId}` : `${out.kind}: ${out.code}`);
  } else if (opts.sendTest) {
    push(false, "test document", "skipped because bot membership or posting permission was not verified");
  } else {
    push(true, "test document", "skipped (run with --send-test to post one labelled test document)");
  }
  return { ok: lines.every((l) => l.ok), lines };
}
