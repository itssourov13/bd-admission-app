/**
 * Telegram Bot API `sendDocument` (multipart/form-data) with an outcome model built for exactly-once behaviour:
 *   sent       Telegram answered ok:true (message posted; says nothing about anyone reading it)
 *   rejected   Telegram answered with an error, or the connection never got going: nothing was posted. Safe to retry.
 *   ambiguous  timeout / connection dropped / 5xx after the upload began: the message MAY have been posted.
 * The bot token appears only in the request URL and is never logged, returned or placed in an error value.
 */

export type TelegramOutcome =
  | { kind: "sent"; messageId: number }
  | { kind: "rejected"; code: string; retryAfterSeconds: number | null }
  | { kind: "ambiguous"; code: string };

export interface TelegramCall {
  fetchFn: typeof fetch;
  botToken: string;
  chatId: string;
  threadId: number | null;
  fileName: string;
  json: string;
  caption: string;
  timeoutMs: number;
}

/** Errors that prove the TCP/TLS connection was never established, so no bytes of the document can have been accepted. */
const NEVER_CONNECTED = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH", "CERT_HAS_EXPIRED", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "ERR_TLS_CERT_ALTNAME_INVALID"]);

function causeCode(e: unknown): string | null {
  const cause = (e as { cause?: { code?: unknown } } | null)?.cause;
  return cause && typeof cause.code === "string" ? cause.code : null;
}

function classifyStatus(status: number): string {
  if (status === 400) return "telegram_bad_request";
  if (status === 401) return "telegram_unauthorized";
  if (status === 403) return "telegram_forbidden";
  if (status === 404) return "telegram_not_found";
  if (status === 413) return "telegram_too_large";
  return "telegram_error";
}

export async function sendDocument(call: TelegramCall): Promise<TelegramOutcome> {
  const form = new FormData();
  form.append("chat_id", call.chatId);
  if (call.threadId !== null) form.append("message_thread_id", String(call.threadId));
  form.append("caption", call.caption);
  form.append("disable_notification", "false");
  form.append("document", new Blob([call.json], { type: "application/json" }), call.fileName);
  try {
    const res = await call.fetchFn(`https://api.telegram.org/bot${call.botToken}/sendDocument`, { method: "POST", body: form, signal: AbortSignal.timeout(call.timeoutMs) });
    type TgPayload = { ok?: boolean; description?: string; result?: { message_id?: number }; parameters?: { retry_after?: number } };
    const payload: TgPayload | null = await res.json().then((v: unknown) => (typeof v === "object" ? (v as TgPayload | null) : null), () => null);
    if (res.ok && payload?.ok === true && Number.isSafeInteger(payload.result?.message_id)) return { kind: "sent", messageId: payload.result!.message_id! };
    if (res.status === 429) return { kind: "rejected", code: "telegram_rate_limited", retryAfterSeconds: Number.isFinite(payload?.parameters?.retry_after) ? Number(payload!.parameters!.retry_after) : null };
    // 4xx = Telegram refused the request, nothing posted. 5xx or a 2xx we cannot read = it may have been posted.
    if (res.status >= 400 && res.status < 500) return { kind: "rejected", code: classifyStatus(res.status), retryAfterSeconds: null };
    return { kind: "ambiguous", code: "telegram_ambiguous" };
  } catch (e) {
    const code = causeCode(e);
    if (code && NEVER_CONNECTED.has(code)) return { kind: "rejected", code: "telegram_unreachable", retryAfterSeconds: null };
    return { kind: "ambiguous", code: "telegram_ambiguous" };
  }
}
