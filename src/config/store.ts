import { parseStoreConfig } from "../services/store/config.ts";

/**
 * Online/Offline Store backend (docs/store/BACKEND.md). Both values are public by nature (a URL and PUBLIC keys):
 *   EXPO_PUBLIC_STORE_BASE_URL     https base of the published tree, e.g. https://cdn.example.com/bd-admission
 *   EXPO_PUBLIC_STORE_PUBLIC_KEYS  JSON [{"keyId":"prod-2026","publicKey":"<base64 ed25519>"}]
 * Unset = the Store is "not configured": installed content keeps working offline and the Store screen explains that nothing can be
 * downloaded. The app only contacts the backend while the Store is open or when the student starts a download.
 */
export const STORE_CONFIG = parseStoreConfig(
  { baseUrl: process.env.EXPO_PUBLIC_STORE_BASE_URL, publicKeys: process.env.EXPO_PUBLIC_STORE_PUBLIC_KEYS },
  { dev: typeof __DEV__ !== "undefined" && __DEV__ === true }
);
