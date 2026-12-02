import { relayEndpointFrom } from "../services/telegramReports/endpoint.ts";

/**
 * Direct Telegram delivery of question reports (docs/backend/TELEGRAM_REPORT_DELIVERY.md). Set EXPO_PUBLIC_TELEGRAM_REPORT_URL at build time
 * to the deployed Neon Function URL (public by nature: it holds no secret; the bot token lives only in the function). Unset = the
 * send buttons are hidden and only the manual JSON share exists. The app never contacts the relay unless the person taps Send.
 */
export const TELEGRAM_RELAY_ENDPOINT: string | null = relayEndpointFrom(process.env.EXPO_PUBLIC_TELEGRAM_REPORT_URL);
