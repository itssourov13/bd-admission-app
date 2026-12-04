import { RELAY_REPORTS_PATH } from "./contract.ts";

/**
 * Turns the configured relay address (EXPO_PUBLIC_TELEGRAM_REPORT_URL: the Neon Function's https base URL, or the full
 * …/v1/reports URL) into the request endpoint. Returns null when unset or not https, which hides every "send" control:
 * the manual JSON share always remains available.
 */
export function relayEndpointFrom(raw: string | undefined | null): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!/^https:\/\/[^\s/?#]+[^\s?#]*$/.test(value)) return null;
  const base = value.replace(/\/+$/, "");
  return base.endsWith(RELAY_REPORTS_PATH) ? base : `${base}${RELAY_REPORTS_PATH}`;
}
