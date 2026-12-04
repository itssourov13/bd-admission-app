import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { buildIssueExport, type IssueReport, type QuestionSnapshot } from "../../../src/services/issueReports.ts";
import { RELAY_API_VERSION, type SendRequest } from "../../../src/services/telegramReports/contract.ts";
import type { Db } from "../src/pgStore.ts";
import { loadConfig, type RelayConfig } from "../src/config.ts";

export const INSTALL = "3f1c2a9e-7b64-4d0a-9c1e-5a8b2d4f6e01";
export const OTHER_INSTALL = "9d2e7c41-0a55-4b8f-8e3a-1c6f7b2a9d02";
export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const TOKEN = "123456789:AAH-test_token_value_0123456789abcdefghij";

export const META = { appVersion: "0.1.15", platform: "android", language: "bn" as const, dbSchemaVersion: 18 };

export function snapshot(id: string, over: Partial<QuestionSnapshot> = {}): QuestionSnapshot {
  return {
    id, text: `Synthetic question ${id}`, type: "single_choice", category: "varsity", subject: "Synthetic", topic: null,
    answerStatus: "unverified", contentStatus: "unverified", explanation: null, assetPaths: [], explanationAssetPaths: [],
    options: [{ key: "a", text: "A", order: 1, isCorrect: false, assetPaths: [] }, { key: "b", text: "B", order: 2, isCorrect: true, assetPaths: [] }],
    appearances: [], source: null, ...over
  };
}

export function report(n: number, over: Partial<IssueReport> = {}): IssueReport {
  const base = Date.UTC(2026, 11, 3, 10, 0, 0) + n * 1000;
  return {
    id: `rep${n}abc`, questionId: `q-syn-${n}`, issueTypes: ["answer_key"], details: "", surface: "flash",
    snapshot: snapshot(`q-syn-${n}`), createdAt: base, updatedAt: base, exportedAt: null, ...over
  };
}

export function sendRequest(reports: IssueReport[], over: Partial<SendRequest> = {}): SendRequest {
  return {
    apiVersion: RELAY_API_VERSION, installId: INSTALL, requestId: uuid(1), allowResendUncertain: false,
    document: buildIssueExport(reports, META, Date.UTC(2026, 11, 3, 12)),
    items: reports.map((r) => ({ reportId: r.id, revision: r.updatedAt, isUpdate: false })), ...over
  };
}

export const config = (over: Record<string, string> = {}): RelayConfig =>
  loadConfig({ TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: "@BDAdmissionCommunity", ...over })!;

type Exec = { query: PGlite["query"]; exec: PGlite["exec"] };

/** Real PostgreSQL (PGlite, WASM) with the relay's migration applied: the production SQL runs here unchanged. */
export async function pgliteDb(migrate = true): Promise<{ pg: PGlite; db: Db }> {
  const pg = new PGlite();
  const wrap = (t: Exec) => async (text: string, params?: unknown[]) => {
    if (!params || params.length === 0) {
      const results = await t.exec(text);
      return { rows: (results.at(-1)?.rows ?? []) as Record<string, unknown>[] };
    }
    return { rows: (await t.query(text, params)).rows as Record<string, unknown>[] };
  };
  const db: Db = {
    query: wrap(pg),
    transaction: (fn) => pg.transaction((tx) => fn({ query: wrap(tx as unknown as Exec) }))
  };
  if (migrate) await db.query(readFileSync(new URL("../migrations/001_telegram_report_relay.sql", import.meta.url), "utf8"));
  return { pg, db };
}

export interface SentDocument { chat: string; caption: string; fileName: string; json: string; thread: string | null }
export interface FakeTelegram {
  fetchFn: typeof fetch;
  calls: { url: string; form: FormData | null }[];
  documents(): Promise<SentDocument[]>;
}

/** Answers consumed in order; the last one repeats. A step may throw to simulate a network failure. */
export function fakeTelegram(script: ((url: string) => Response | Promise<Response>)[]): FakeTelegram {
  const calls: FakeTelegram["calls"] = [];
  let i = 0;
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, form: init?.body instanceof FormData ? init.body : null });
    return script[Math.min(i++, script.length - 1)](url);
  }) as typeof fetch;
  return {
    fetchFn, calls,
    documents: async () => Promise.all(calls.filter((c) => c.form).map(async (c) => {
      const doc = c.form!.get("document") as File;
      return { chat: String(c.form!.get("chat_id")), caption: String(c.form!.get("caption")), fileName: doc.name, json: await doc.text(), thread: c.form!.get("message_thread_id") as string | null };
    }))
  };
}

export const tgOk = (messageId: number) => () => new Response(JSON.stringify({ ok: true, result: { message_id: messageId } }), { status: 200 });
export const tgError = (status: number, description: string, extra: object = {}) => () => new Response(JSON.stringify({ ok: false, description, ...extra }), { status });
