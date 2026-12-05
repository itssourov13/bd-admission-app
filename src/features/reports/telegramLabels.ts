import type { TranslationKey } from "@/i18n";
import type { DeliveryInfo, DeliveryRow } from "../../services/telegramReports/state.ts";
import type { SendSummary } from "../../services/telegramReports/deliveryService.ts";

/** Presentation mapping for Telegram delivery state: pure, so it is unit-tested without React Native. */

export type StatusTone = "ok" | "warn" | "bad" | "muted";

export function deliveryStatus(info: DeliveryInfo, row: DeliveryRow | null): { key: TranslationKey; date: number | null; tone: StatusTone } {
  switch (info.view) {
    case "sent": return { key: "telegram.status.sent", date: row?.sentAt ?? null, tone: "ok" };
    case "sent_edited": return { key: "telegram.status.sentEdited", date: row?.sentAt ?? null, tone: "warn" };
    case "sending": return { key: "telegram.status.sending", date: null, tone: "muted" };
    case "failed": return { key: "telegram.status.failed", date: null, tone: "bad" };
    case "uncertain": return { key: info.needsConfirmResend ? "telegram.status.uncertain" : "telegram.status.interrupted", date: null, tone: "warn" };
    default: return { key: "telegram.status.notSent", date: null, tone: "muted" };
  }
}

/** One short sentence for the result of a send: whole-request problems first when nothing got through. */
export function summaryMessage(s: SendSummary): { key: TranslationKey; n: number } {
  const n = s.sent;
  if (s.status === "not_configured") return { key: "telegram.result.notConfigured", n };
  if (s.status === "nothing_to_send") return { key: "telegram.result.nothing", n };
  if (s.sent > 0 && s.failed === 0 && s.uncertain === 0) return { key: "telegram.result.done", n };
  if (s.sent === 0 && s.issue) {
    switch (s.issue) {
      case "offline": return { key: "telegram.result.offline", n };
      case "rate_limited": return { key: "telegram.result.rateLimited", n };
      case "not_configured": return { key: "telegram.result.relayNotReady", n };
      case "timeout": return { key: "telegram.result.timeout", n };
      case "rejected": return { key: "telegram.result.rejected", n };
      default: return { key: "telegram.result.server", n };
    }
  }
  if (s.sent > 0) return { key: "telegram.result.partial", n };
  if (s.uncertain > 0) return { key: "telegram.result.uncertain", n };
  return { key: "telegram.result.failed", n };
}
