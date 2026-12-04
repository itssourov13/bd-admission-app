import { MAX_REQUEST_BYTES, RELAY_REPORTS_PATH, type RelayError } from "../../../src/services/telegramReports/contract.ts";
import { loadConfig, type RelayConfig } from "./config.ts";
import { processSend } from "./service.ts";
import type { DeliveryStore } from "./store.ts";
import { validateSendRequest } from "./validate.ts";

export interface HandlerDeps {
  /** Read lazily so a missing/changed secret is picked up on the next request after a redeploy. */
  env: () => Record<string, string | undefined>;
  store: () => DeliveryStore;
  fetchFn?: typeof fetch;
  now?: () => Date;
  log?: (event: Record<string, unknown>) => void;
}

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extra } });
}
function error(status: number, code: RelayError["code"], extra: Partial<RelayError> & { reason?: string } = {}): Response {
  const headers: Record<string, string> = extra.retryAfterSeconds ? { "Retry-After": String(extra.retryAfterSeconds) } : {};
  return json(status, { ok: false, code, ...extra }, headers);
}

const byteLength = (s: string) => new TextEncoder().encode(s).length;

/** Fetch-style handler (the shape Neon Functions expect): `export default { fetch: createHandler(deps) }`. */
export function createHandler(deps: HandlerDeps): (request: Request) => Promise<Response> {
  const log = deps.log ?? ((e) => console.log(JSON.stringify(e)));
  return async (request) => {
    const url = new URL(request.url);
    try {
      if (request.method === "GET" && url.pathname === "/health") {
        return json(200, { ok: true, configured: loadConfig(deps.env()) !== null });
      }
      if (url.pathname !== RELAY_REPORTS_PATH) return error(404, "invalid_request", { reason: "not_found" });
      if (request.method !== "POST") return error(405, "invalid_request", { reason: "method_not_allowed" });
      const config: RelayConfig | null = loadConfig(deps.env());
      if (!config) return error(503, "not_configured");

      const declared = Number(request.headers.get("content-length") ?? 0);
      if (declared > MAX_REQUEST_BYTES) return error(413, "payload_too_large");
      const text = await request.text();
      if (byteLength(text) > MAX_REQUEST_BYTES) return error(413, "payload_too_large");
      let body: unknown;
      try { body = JSON.parse(text); } catch { return error(400, "invalid_request", { reason: "not_json" }); }
      const valid = validateSendRequest(body);
      if (!valid.ok) return error(400, "invalid_request", { reason: valid.reason });

      const result = await processSend({ store: deps.store(), config, fetchFn: deps.fetchFn ?? fetch, now: deps.now ?? (() => new Date()), log }, valid.value);
      if (result.kind === "rate_limited") return error(429, "rate_limited", { retryAfterSeconds: result.retryAfterSeconds });
      return json(200, result.response);
    } catch (e) {
      // Name only: messages can carry connection strings or URLs.
      log({ evt: "unhandled", name: e instanceof Error ? e.name : "unknown" });
      return error(500, "server_error");
    }
  };
}
