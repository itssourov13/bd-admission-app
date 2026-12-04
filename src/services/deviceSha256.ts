import * as Crypto from "expo-crypto";
import { sha256Bytes as sha256BytesJs, sha256Hex as sha256HexJs } from "./sha256";

/** Native (expo-crypto) SHA-256 with the dependency-free JS implementation as a fallback. Shared by the package manager and the Store. */
const toHex = (buffer: ArrayBuffer): string => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");

export async function sha256BytesNative(bytes: Uint8Array): Promise<string> {
  try { return toHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes as unknown as BufferSource)); }
  catch { return sha256BytesJs(bytes); }
}

export async function sha256TextNative(text: string): Promise<string> {
  try { return toHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(text) as unknown as BufferSource)); }
  catch { return sha256HexJs(text); }
}
