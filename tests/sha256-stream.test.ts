import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import test from "node:test";
import { Sha256Stream, sha256Bytes, sha256Hex } from "../src/services/sha256.ts";

const ref = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

test("incremental SHA-256 equals node:crypto for every chunking, including block and padding boundaries", () => {
  for (const n of [0, 1, 55, 56, 57, 63, 64, 65, 119, 120, 127, 128, 129, 1000, 65537]) {
    const data = randomBytes(n);
    assert.equal(sha256Bytes(data), ref(data), `one-shot ${n}`);
    for (const step of [1, 7, 63, 64, 65, 4096]) {
      const s = new Sha256Stream();
      for (let i = 0; i < data.length; i += step) s.update(data.subarray(i, Math.min(data.length, i + step)));
      assert.equal(s.digestHex(), ref(data), `chunked ${n}/${step}`);
    }
  }
  assert.equal(sha256Hex("আমার"), createHash("sha256").update("আমার", "utf8").digest("hex"));
});

test("a digest can be taken once; further updates are refused", () => {
  const s = new Sha256Stream().update(new Uint8Array([1]));
  s.digestHex();
  assert.throws(() => s.update(new Uint8Array([2])));
  assert.throws(() => s.digestHex());
});

test("constant-memory hashing of a large stream matches node:crypto (64 MiB in 1 MiB chunks)", () => {
  const chunk = randomBytes(1 << 20);
  const s = new Sha256Stream(); const c = createHash("sha256");
  for (let i = 0; i < 64; i++) { s.update(chunk); c.update(chunk); }
  assert.equal(s.digestHex(), c.digest("hex"));
});
