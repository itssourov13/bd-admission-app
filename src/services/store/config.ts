// Store runtime configuration parsing (pure; the app passes process.env values and __DEV__). See docs/store/BACKEND.md.
import { base64Decode } from "./encoding.ts";
import type { TrustedKey } from "./types.ts";

export interface StoreRuntimeConfig {
  /** Base URL of the published tree (no trailing slash), or null when the Store has no backend configured. */
  baseUrl: string | null;
  trustedKeys: TrustedKey[];
  /** Development builds without any trusted key accept an unsigned catalogue (flagged as unverified). Never true in production. */
  allowUnsigned: boolean;
  /** Human-readable configuration problems (surfaced in diagnostics, never thrown). */
  problems: string[];
}

export function parseStoreConfig(env: { baseUrl?: string | undefined; publicKeys?: string | undefined }, opts: { dev: boolean }): StoreRuntimeConfig {
  const problems: string[] = [];
  let baseUrl: string | null = null;
  const rawUrl = env.baseUrl?.trim();
  if (rawUrl) {
    const url = rawUrl.replace(/\/+$/, "");
    if (/^https:\/\/[^\s/]+(\/[^\s]*)?$/i.test(url) || (opts.dev && /^http:\/\/[^\s/]+(\/[^\s]*)?$/i.test(url))) baseUrl = url;
    else problems.push(opts.dev ? "EXPO_PUBLIC_STORE_BASE_URL must be an http(s) URL." : "EXPO_PUBLIC_STORE_BASE_URL must be an https URL.");
  }
  const trustedKeys: TrustedKey[] = [];
  const rawKeys = env.publicKeys?.trim();
  if (rawKeys) {
    try {
      const parsed: unknown = JSON.parse(rawKeys);
      if (!Array.isArray(parsed)) throw new Error("not an array");
      for (const k of parsed) {
        const keyId = (k as { keyId?: unknown })?.keyId;
        const publicKey = (k as { publicKey?: unknown })?.publicKey;
        const bytes = typeof publicKey === "string" ? base64Decode(publicKey) : null;
        if (typeof keyId === "string" && keyId.length > 0 && keyId.length <= 64 && bytes && bytes.length === 32) trustedKeys.push({ keyId, publicKey: publicKey as string });
        else problems.push("EXPO_PUBLIC_STORE_PUBLIC_KEYS contains an invalid key entry (needs keyId and a base64 32-byte publicKey).");
      }
    } catch { problems.push('EXPO_PUBLIC_STORE_PUBLIC_KEYS must be JSON: [{"keyId","publicKey"}].'); }
  }
  // A production build with a backend but no valid key can never verify a catalogue: report it instead of silently trusting.
  if (baseUrl && trustedKeys.length === 0 && !opts.dev) problems.push("A Store URL is set but no trusted public key is configured; the catalogue will be refused.");
  return { baseUrl, trustedKeys, allowUnsigned: opts.dev && trustedKeys.length === 0, problems };
}
