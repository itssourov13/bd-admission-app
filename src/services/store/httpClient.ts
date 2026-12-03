// Retrying, size-bounded GET for Store objects (pure over an injected fetch; the device passes the global fetch).
import { MAX_OBJECT_BYTES } from "./types.ts";

export interface HttpClientOptions {
  baseUrl: string;
  fetchImpl: (url: string, init: { signal?: AbortSignal; headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer>; headers: { get(name: string): string | null } }>;
  /** Attempts per request (default 3). Only network errors, timeouts and 5xx/429 are retried; 4xx is final. */
  attempts?: number;
  timeoutMs?: number;
  backoffMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /** Optional auth hook (entitled content, ADR-054). */
  headers?: () => Record<string, string>;
  maxBytes?: number;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createFetchBytes(opts: HttpClientOptions): (path: string, signal?: AbortSignal) => Promise<Uint8Array> {
  const attempts = opts.attempts ?? 3;
  const timeoutMs = opts.timeoutMs ?? 30000;
  const sleep = opts.sleep ?? defaultSleep;
  const maxBytes = opts.maxBytes ?? MAX_OBJECT_BYTES;
  return async (path, signal) => {
    if (!/^[A-Za-z0-9][A-Za-z0-9._@/-]*$/.test(path) || path.includes("..")) throw new Error("Refusing an unsafe Store path.");
    const url = `${opts.baseUrl}/${path}`;
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      if (signal?.aborted) throw new Error("Cancelled.");
      const ctl = new AbortController();
      const onAbort = () => ctl.abort();
      signal?.addEventListener("abort", onAbort, { once: true });
      const timer = setTimeout(() => ctl.abort(), timeoutMs);
      try {
        const res = await opts.fetchImpl(url, { signal: ctl.signal, headers: { ...(opts.headers?.() ?? {}) } });
        if (!res.ok) {
          const err = new HttpError(res.status, `The Store server answered ${res.status}.`);
          if (res.status >= 500 || res.status === 429) { lastError = err; } else throw err;
        } else {
          const declared = Number(res.headers.get("content-length") ?? "0");
          if (declared > maxBytes) throw new HttpError(413, "The file is unexpectedly large.");
          const buf = await res.arrayBuffer();
          if (buf.byteLength > maxBytes) throw new HttpError(413, "The file is unexpectedly large.");
          return new Uint8Array(buf);
        }
      } catch (e) {
        if (signal?.aborted) throw new Error("Cancelled.");
        if (e instanceof HttpError && e.status < 500 && e.status !== 429) throw e;
        lastError = e;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      }
      if (attempt < attempts) await sleep((opts.backoffMs ?? 600) * attempt);
    }
    throw lastError instanceof Error ? lastError : new Error("Network error.");
  };
}
