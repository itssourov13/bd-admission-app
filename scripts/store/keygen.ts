// Generates an Ed25519 signing key pair for the Store catalogue.
//   node scripts/store/keygen.ts --key-id prod-2026 --secret-out ~/.secrets/store-prod.key
// The secret key file is written with mode 0600 and must never be committed. The public key goes into the app's trusted keys
// (EXPO_PUBLIC_STORE_PUBLIC_KEYS) and into `store:verify --public-key`.
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { generateKeyPair } from "../../src/services/store/signature.ts";
import { parseArgs, str } from "./cli.ts";

const args = parseArgs(process.argv.slice(2));
const keyId = str(args, "key-id");
const out = str(args, "secret-out");
if (!keyId || !out) { console.error("usage: node scripts/store/keygen.ts --key-id <id> --secret-out <file> [--force]"); process.exit(2); }
const target = resolve(out);
if (existsSync(target) && !args.flags.has("force")) { console.error(`${target} exists; pass --force to overwrite (this invalidates catalogues signed with the old key).`); process.exit(1); }
const kp = generateKeyPair();
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, `${kp.secretKey}\n`, { mode: 0o600 });
chmodSync(target, 0o600);
console.log(`Secret key written to ${target} (mode 600). Keep it offline/secret.`);
console.log(`keyId:     ${keyId}`);
console.log(`publicKey: ${kp.publicKey}`);
console.log(`App trusted-keys value: ${JSON.stringify([{ keyId, publicKey: kp.publicKey }])}`);
