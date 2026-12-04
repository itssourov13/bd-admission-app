#!/usr/bin/env node
// Verifies the Telegram bot and destination before `neon deploy`. Never prints the token.
//   node --env-file=.env.production scripts/telegram-check.mjs               read-only checks
//   node --env-file=.env.production scripts/telegram-check.mjs --send-test   also posts ONE labelled test document
import { checkTelegram } from "../src/telegramCheck.ts";

const result = await checkTelegram(process.env, { sendTest: process.argv.includes("--send-test") });
for (const l of result.lines) console.log(`${l.ok ? "PASS" : "FAIL"}  ${l.label}: ${l.detail}`);
console.log(result.ok ? "\nTelegram setup looks usable." : "\nTelegram setup is NOT ready; fix the FAIL lines above.");
process.exit(result.ok ? 0 : 1);
