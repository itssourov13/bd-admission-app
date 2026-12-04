// Retrying, size-bounded GET for Store objects (pure over an injected fetch; the device passes the global fetch).
import { STREAM_THRESHOLD_BYTES } from "./types.ts";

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

const SAFE_PATH = /^[A-Za-z0-9][A-Za-z0-9._@/-]*$/;
/** Largest body this client will buffer for a plain GET. Anything bigger must use createFetchRange (bounded slices written to a file). */
export const MAX_BUFFERED_BYTES = STREAM_THRESHOLD_BYTES;

export function createFetchBytes(opts: HttpClientOptions): (path: string, signal?: AbortSignal) => Promise<Uint8Array> {
  const attempts = opts.attempts ?? 3;
  const timeoutMs = opts.timeoutMs ?? 30000;
  const sleep = opts.sleep ?? defaultSleep;
  // Catalogue/manifest/pack/part/figure reads are small by contract; larger objects never go through here (file-backed ranged transfer).
  const maxBytes = opts.maxBytes ?? MAX_BUFFERED_BYTES;
  return async (path, signal) => {
    if (!SAFE_PATH.test(path) || path.includes("..")) throw new Error("Refusing an unsafe Store path.");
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

/** Retrying ranged GET used for large objects: one bounded slice per call (never the whole object), 206 only (or 200 when Range was ignored). */
export function createFetchRange(opts: HttpClientOptions): (path: string, start: number, endInclusive: number, signal?: AbortSignal) => Promise<{ status: number; bytes: Uint8Array }> {
  const attempts = opts.attempts ?? 4;
  const timeoutMs = opts.timeoutMs ?? 60000;
  const sleep = opts.sleep ?? defaultSleep;
  return async (path, start, endInclusive, signal) => {
    if (!SAFE_PATH.test(path) || path.includes("..")) throw new Error("Refusing an unsafe Store path.");
    if (!Number.isInteger(start) || !Number.isInteger(endInclusive) || start < 0 || endInclusive < start) throw new Error("Invalid byte range.");
    const url = `${opts.baseUrl}/${path}`;
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      if (signal?.aborted) throw new Error("Cancelled.");
      const ctl = new AbortController();
      const onAbort = () => ctl.abort();
      signal?.addEventListener("abort", onAbort, { once: true });
      const timer = setTimeout(() => ctl.abort(), timeoutMs);
      try {
        const res = await opts.fetchImpl(url, { signal: ctl.signal, headers: { ...(opts.headers?.() ?? {}), Range: `bytes=${start}-${endInclusive}` } });
        if (res.status === 206 || (res.ok && res.status === 200)) {
          // Range ignored on a big object: refuse BEFORE the body is buffered (a 200 may only carry a whole object that fits one slice).
          if (res.status === 200 && Number(res.headers.get("content-length") ?? "0") > endInclusive - start + 1) throw new HttpError(416, "The server does not support range requests for large files.");
          const buf = await res.arrayBuffer();
          // A body larger than the slice means the server ignored Range for a big object: refuse rather than buffer it.
          if (buf.byteLength > endInclusive - start + 1 && res.status === 206) throw new HttpError(502, "The server sent more than the requested range.");
          return { status: res.status, bytes: new Uint8Array(buf) };
        }
        const err = new HttpError(res.status, `The Store server answered ${res.status}.`);
        if (res.status >= 500 || res.status === 429) lastError = err; else throw err;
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
