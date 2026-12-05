/**
 * Relay configuration, read from the function's environment. The bot token and the destination live ONLY here (Neon Function
 * environment variables); nothing about them ever reaches the app, and the app cannot choose a destination.
 */
export interface RelayConfig {
  botToken: string;
  /** "@PublicGroupUsername" or a numeric chat id (private group/channel). */
  chatId: string;
  /** Forum-topic id when the community uses topics; null otherwise. */
  threadId: number | null;
  /** Requests allowed per installation per rolling hour. */
  perInstallPerHour: number;
  /** Requests allowed across everyone per rolling hour (circuit breaker against a flood). */
  globalPerHour: number;
  /** How long a claimed report may stay "sending" before it is treated as uncertain. */
  leaseSeconds: number;
  telegramTimeoutMs: number;
}

const BOT_TOKEN_RE = /^\d{5,15}:[A-Za-z0-9_-]{30,}$/;
const CHAT_ID_RE = /^(@[A-Za-z][A-Za-z0-9_]{4,31}|-?\d{5,20})$/;

function intOr(value: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

/** Returns null when the relay is not (correctly) configured; the handler then answers 503 `not_configured`. */
export function loadConfig(env: Record<string, string | undefined>): RelayConfig | null {
  const botToken = env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
  const chatId = env.TELEGRAM_CHAT_ID?.trim() ?? "";
  if (!BOT_TOKEN_RE.test(botToken) || !CHAT_ID_RE.test(chatId)) return null;
  const thread = env.TELEGRAM_THREAD_ID?.trim();
  return {
    botToken,
    chatId,
    threadId: thread && /^\d{1,12}$/.test(thread) ? Number(thread) : null,
    perInstallPerHour: intOr(env.RELAY_PER_INSTALL_PER_HOUR, 20, 1, 1000),
    globalPerHour: intOr(env.RELAY_GLOBAL_PER_HOUR, 300, 1, 100000),
    leaseSeconds: intOr(env.RELAY_LEASE_SECONDS, 90, 30, 600),
    telegramTimeoutMs: intOr(env.RELAY_TELEGRAM_TIMEOUT_MS, 25000, 5000, 60000)
  };
}
