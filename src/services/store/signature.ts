import nacl from "tweetnacl";
import { utf8 } from "../sha256.ts";
import { base64Decode, base64Encode } from "./encoding.ts";
import { validateCatalogue } from "./validators.ts";
import { STORE_FORMAT, type SignedEnvelope, type StoreCatalogue, type TrustedKey } from "./types.ts";

export type EnvelopeFailure = "malformed" | "unsigned" | "unknown_key" | "bad_signature" | "invalid_catalogue" | "rollback";

export interface EnvelopeResult {
  ok: boolean;
  /** true when an Ed25519 signature was checked and matched a trusted key. */
  verified: boolean;
  catalogue: StoreCatalogue | null;
  failure?: EnvelopeFailure;
  errors: string[];
}

export interface VerifyOptions {
  trustedKeys: readonly TrustedKey[];
  /** Highest catalogueVersion this device has already accepted; lower values are refused (rollback / replay protection). */
  minCatalogueVersion?: number;
  /** Development only: accept an unsigned envelope when no trusted key is configured. Never true when keys exist. */
  allowUnsignedWithoutKeys?: boolean;
}

function fail(failure: EnvelopeFailure, ...errors: string[]): EnvelopeResult {
  return { ok: false, verified: false, catalogue: null, failure, errors };
}

/**
 * Verifies a catalogue envelope. The signature covers the exact `payload` text, so there is no canonicalisation step to get wrong.
 * Order: envelope shape -> signature (against the trusted key named by keyId) -> payload parse -> catalogue schema -> rollback check.
 */
export function verifyEnvelope(text: string | unknown, options: VerifyOptions): EnvelopeResult {
  let env: unknown = text;
  if (typeof text === "string") {
    try { env = JSON.parse(text); } catch { return fail("malformed", "catalogue.json is not valid JSON"); }
  }
  if (env === null || typeof env !== "object" || Array.isArray(env)) return fail("malformed", "envelope: expected an object");
  const e = env as Partial<SignedEnvelope>;
  if (e.format !== STORE_FORMAT || e.type !== "store-envelope" || typeof e.payload !== "string" || e.payload.length === 0 || e.payload.length > 8 * 1024 * 1024) {
    return fail("malformed", "envelope: unsupported format or missing payload");
  }
  let verified = false;
  if (options.trustedKeys.length > 0) {
    const s = e.signature;
    if (!s || s.alg !== "ed25519" || typeof s.keyId !== "string" || typeof s.sig !== "string") return fail("unsigned", "envelope is not signed but this app requires a signature");
    const key = options.trustedKeys.find((k) => k.keyId === s.keyId);
    if (!key) return fail("unknown_key", `envelope is signed by an unknown key (${s.keyId})`);
    const pub = base64Decode(key.publicKey);
    const sig = base64Decode(s.sig);
    if (!pub || pub.length !== nacl.sign.publicKeyLength || !sig || sig.length !== nacl.sign.signatureLength) return fail("bad_signature", "malformed key or signature");
    if (!nacl.sign.detached.verify(utf8(e.payload), sig, pub)) return fail("bad_signature", "signature does not match the catalogue");
    verified = true;
  } else if (!options.allowUnsignedWithoutKeys) {
    return fail("unsigned", "no trusted publisher key is configured; refusing the catalogue");
  }
  let parsed: unknown;
  try { parsed = JSON.parse(e.payload); } catch { return fail("malformed", "signed payload is not valid JSON"); }
  const v = validateCatalogue(parsed);
  if (!v.ok || !v.value) return { ok: false, verified, catalogue: null, failure: "invalid_catalogue", errors: v.errors };
  if (options.minCatalogueVersion !== undefined && v.value.catalogueVersion < options.minCatalogueVersion) {
    return { ok: false, verified, catalogue: null, failure: "rollback", errors: [`catalogue version ${v.value.catalogueVersion} is older than the accepted ${options.minCatalogueVersion}`] };
  }
  return { ok: true, verified, catalogue: v.value, errors: [] };
}

/** Publisher side: signs the payload text with an Ed25519 secret key (64 bytes, base64). */
export function signPayload(payload: string, keyId: string, secretKeyB64: string): SignedEnvelope {
  const secret = base64Decode(secretKeyB64);
  if (!secret || secret.length !== nacl.sign.secretKeyLength) throw new Error("Invalid secret key (expected base64 of 64 bytes).");
  const sig = nacl.sign.detached(utf8(payload), secret);
  return { format: STORE_FORMAT, type: "store-envelope", payload, signature: { alg: "ed25519", keyId, sig: base64Encode(sig) } };
}

export function unsignedEnvelope(payload: string): SignedEnvelope {
  return { format: STORE_FORMAT, type: "store-envelope", payload };
}

/** Publisher side: new Ed25519 key pair (base64). The secret key must never be committed or shipped in the app. */
export function generateKeyPair(): { publicKey: string; secretKey: string } {
  const kp = nacl.sign.keyPair();
  return { publicKey: base64Encode(kp.publicKey), secretKey: base64Encode(kp.secretKey) };
}
