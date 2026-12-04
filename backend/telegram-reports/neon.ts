import { defineConfig } from "@neon/config/v1";

/**
 * One Neon Function: the Telegram report relay. DATABASE_URL is injected by Neon at runtime (docs/backend/TELEGRAM_REPORT_DELIVERY.md).
 * The bot token and destination are deploy-time secrets: export them in your shell (or a .env file passed with
 * `neon deploy --env .env.production`) and they are uploaded as function environment variables. They never enter the app.
 */
export default defineConfig({
  functions: {
    tgreports: {
      name: "BD Admission Telegram report relay",
      source: "./functions/reports.ts",
      env: {
        TELEGRAM_BOT_TOKEN: { value: process.env.TELEGRAM_BOT_TOKEN, required: true },
        TELEGRAM_CHAT_ID: { value: process.env.TELEGRAM_CHAT_ID, required: true },
        TELEGRAM_THREAD_ID: { value: process.env.TELEGRAM_THREAD_ID, required: false },
        RELAY_PER_INSTALL_PER_HOUR: { value: process.env.RELAY_PER_INSTALL_PER_HOUR, required: false },
        RELAY_GLOBAL_PER_HOUR: { value: process.env.RELAY_GLOBAL_PER_HOUR, required: false }
      }
    }
  }
});
