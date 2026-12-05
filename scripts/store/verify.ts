// Independently re-verifies a published Store tree using only its files and the trusted public key(s).
//   node scripts/store/verify.ts --dir dist/store --public-key <b64> --key-id prod-2026
//   node scripts/store/verify.ts --dir dist/store --unsigned-ok          (development trees)
import { resolve } from "node:path";
import { verifyStore } from "./lib.ts";
import { parseArgs, str } from "./cli.ts";

const args = parseArgs(process.argv.slice(2));
const dir = resolve(str(args, "dir", "dist/store")!);
const publicKey = str(args, "public-key") ?? process.env.STORE_PUBLIC_KEY;
const keyId = str(args, "key-id") ?? process.env.STORE_SIGNING_KEY_ID;
const trustedKeys = publicKey && keyId ? [{ keyId, publicKey }] : [];
if (trustedKeys.length === 0 && !args.flags.has("unsigned-ok")) {
  console.error("Provide --public-key and --key-id to verify the signature, or --unsigned-ok for an unsigned development tree.");
  process.exit(2);
}
const res = verifyStore({ dir, trustedKeys, requireSignature: trustedKeys.length > 0 });
for (const w of res.warnings) console.warn(`warning: ${w}`);
for (const e of res.errors) console.error(`error: ${e}`);
console.log(`${res.ok ? "VERIFIED" : "FAILED"}: ${dir} — catalogue v${res.catalogueVersion ?? "?"}, ${res.offers} offers, ${res.objects} objects checked, ${res.signed ? "signature OK" : "unsigned"}`);
process.exit(res.ok ? 0 : 1);
