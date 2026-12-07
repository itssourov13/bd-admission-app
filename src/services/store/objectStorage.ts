// Content-addressed object storage over an injected file API (pure; the device binding lives in deviceStorage.ts).
// Layout: store/objects/<aa>/<sha256>.<ext>. Writes are temp-file + size check + move, so a crash never leaves a file `has()` accepts that is truncated.
import { OBJECT_EXTS, type ObjectExt, type ObjectRef } from "./types.ts";
import { SHA256_RE } from "./paths.ts";
import type { ObjectStorage } from "./installer.ts";
import { Sha256Stream } from "../sha256.ts";

export interface FileEntry { name: string; isDir: boolean }
/** Synchronous file primitives relative to the app-private root (mirrors the Expo File/Directory API). */
export interface FileOps {
  ensureDir(rel: string): void;
  exists(rel: string): boolean;
  size(rel: string): number | null;
  write(rel: string, bytes: Uint8Array): void;
  move(from: string, to: string): void;
  read(rel: string): Promise<Uint8Array> | Uint8Array;
  /** Bounded read of `length` bytes at `offset` (a file handle on the device). Required for streaming verification of large objects. */
  readRange?(rel: string, offset: number, length: number): Promise<Uint8Array> | Uint8Array;
  /** Writes `bytes` at `offset` (a file handle on the device); the file is created when absent. Required for ranged large-object downloads. */
  writeAt?(rel: string, offset: number, bytes: Uint8Array): void;
  remove(rel: string): void;
  list(rel: string): FileEntry[];
  uri(rel: string): string;
}

export const OBJECT_ROOT = "store/objects";
/** Chunk size of the streaming hash: constant memory however large the object is. */
export const HASH_CHUNK_BYTES = 1024 * 1024;

export interface ScannedObject { rel: string; sha256: string | null; ext: string | null; bytes: number; partial: boolean }

export interface DiskObjectStorage extends ObjectStorage {
  /** file:// URI the image component can load, or null when the object is not fully present. */
  uriOf(ref: Pick<ObjectRef, "sha256" | "ext" | "bytes">): string | null;
  /** Streaming SHA-256 of a stored file (constant memory), or null when it is absent or has a different size. */
  hashStored(ref: ObjectRef): Promise<string | null>;
  /** Large-object staging: the resumable download target (`<object>.part`), its current length and its streaming hash. */
  partRel(ref: ObjectRef): string;
  partBytes(ref: ObjectRef): number;
  /** Appends one verified-length chunk at exactly the current end of the part file (a gap or overlap is refused, so a part is always contiguous). */
  appendPart(ref: ObjectRef, offset: number, bytes: Uint8Array): void;
  hashPart(ref: ObjectRef): Promise<string | null>;
  /** Moves a fully verified part file into place (atomic). The caller must have proven size and hash first. */
  commitPart(ref: ObjectRef): Promise<void>;
  discardPart(ref: ObjectRef): Promise<void>;
  /** Every file under the object root (used for accounting and orphan cleanup). Walks in slices that yield to the UI (RUNTIME-003). */
  scan(): Promise<ScannedObject[]>;
  removeRel(rel: string): void;
}

function relOf(ref: Pick<ObjectRef, "sha256" | "ext">): string {
  if (!SHA256_RE.test(ref.sha256) || !(OBJECT_EXTS as readonly string[]).includes(ref.ext)) throw new Error("Unsafe object reference.");
  return `${OBJECT_ROOT}/${ref.sha256.slice(0, 2)}/${ref.sha256}.${ref.ext}`;
}

const NAME_RE = /^([0-9a-f]{64})\.([a-z]+)(\.part)?$/;

const yieldToEventLoop = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
/** Synchronous native file calls per uninterrupted run of the object-tree walk (each object costs ~3: path resolve, exists, size). */
export const SCAN_SLICE = 32;

export function createObjectStorage(ops: FileOps): DiskObjectStorage {
  const safeRemove = (rel: string) => { try { if (ops.exists(rel)) ops.remove(rel); } catch { /* best effort */ } };
  /** Streams a file through SHA-256 in HASH_CHUNK_BYTES slices, yielding to the UI between slices. */
  const hashFile = async (rel: string, bytes: number): Promise<string> => {
    const sha = new Sha256Stream();
    if (!ops.readRange) { sha.update(await ops.read(rel)); return sha.digestHex(); }
    for (let offset = 0, n = 0; offset < bytes; offset += HASH_CHUNK_BYTES, n++) {
      const chunk = await ops.readRange(rel, offset, Math.min(HASH_CHUNK_BYTES, bytes - offset));
      if (chunk.length === 0) throw new Error("Unexpected end of file.");
      sha.update(chunk);
      if (n % 4 === 3) await yieldToEventLoop();
    }
    return sha.digestHex();
  };
  return {
    async hashStored(ref) {
      try { const rel = relOf(ref); return ops.size(rel) === ref.bytes ? await hashFile(rel, ref.bytes) : null; } catch { return null; }
    },
    partRel(ref) { return `${relOf(ref)}.part`; },
    partBytes(ref) { try { return ops.size(`${relOf(ref)}.part`) ?? 0; } catch { return 0; } },
    appendPart(ref, offset, bytes) {
      if (!ops.writeAt) throw new Error("This device storage cannot append to a file.");
      const rel = `${relOf(ref)}.part`;
      const have = ops.size(rel) ?? 0;
      if (have !== offset) throw new Error(`The partial download is ${have} bytes, expected ${offset}.`);
      if (offset + bytes.length > ref.bytes) throw new Error("The server sent more data than the file contains.");
      ops.ensureDir(`${OBJECT_ROOT}/${ref.sha256.slice(0, 2)}`);
      ops.writeAt(rel, offset, bytes);
      if (ops.size(rel) !== offset + bytes.length) throw new Error("The file could not be written completely (is the device storage full?).");
    },
    async hashPart(ref) {
      try { const rel = `${relOf(ref)}.part`; const n = ops.size(rel); return n === ref.bytes ? await hashFile(rel, n) : null; } catch { return null; }
    },
    async commitPart(ref) {
      const rel = relOf(ref); const tmp = `${rel}.part`;
      if (ops.size(tmp) !== ref.bytes) throw new Error("The downloaded file is incomplete.");
      ops.ensureDir(`${OBJECT_ROOT}/${ref.sha256.slice(0, 2)}`);
      safeRemove(rel);
      ops.move(tmp, rel);
    },
    async discardPart(ref) { try { safeRemove(`${relOf(ref)}.part`); } catch { /* best effort */ } },
    async has(ref) {
      try { return ops.size(relOf(ref)) === ref.bytes; } catch { return false; }
    },
    async write(ref, bytes) {
      const rel = relOf(ref);
      ops.ensureDir(`${OBJECT_ROOT}/${ref.sha256.slice(0, 2)}`);
      const tmp = `${rel}.part`;
      safeRemove(tmp);
      try {
        ops.write(tmp, bytes);
        // What reached the disk is checked before it can replace anything: a short write (full storage) must never look stored.
        if (ops.size(tmp) !== bytes.length) throw new Error("The file could not be written completely (is the device storage full?).");
        safeRemove(rel);
        ops.move(tmp, rel);
      } catch (e) { safeRemove(tmp); throw e; }
    },
    async read(ref) { return ops.read(relOf(ref)); },
    async remove(ref) { safeRemove(relOf(ref)); },
    uriOf(ref) {
      try { const rel = relOf(ref); return ops.size(rel) === ref.bytes ? ops.uri(rel) : null; } catch { return null; }
    },
    async scan() {
      const out: ScannedObject[] = [];
      let shards: FileEntry[] = [];
      try { shards = ops.exists(OBJECT_ROOT) ? ops.list(OBJECT_ROOT) : []; } catch { return out; }
      // Every ops.* call is a synchronous native call on the JS thread (Expo File/Directory). A whole-tree walk in one turn starves touch
      // handling and navigation (RUNTIME-003), so hand the thread back every SCAN_SLICE native stats.
      let work = 0;
      const slice = async () => { if (++work % SCAN_SLICE === 0) await yieldToEventLoop(); };
      for (const shard of shards) {
        await slice();
        if (!shard.isDir) { out.push({ rel: `${OBJECT_ROOT}/${shard.name}`, sha256: null, ext: null, bytes: ops.size(`${OBJECT_ROOT}/${shard.name}`) ?? 0, partial: false }); continue; }
        let files: FileEntry[] = [];
        try { files = ops.list(`${OBJECT_ROOT}/${shard.name}`); } catch { continue; }
        for (const f of files) {
          await slice();
          const rel = `${OBJECT_ROOT}/${shard.name}/${f.name}`;
          const m = NAME_RE.exec(f.name);
          out.push({ rel, sha256: m && m[1]!.startsWith(shard.name) ? m[1]! : null, ext: m ? (m[2] as ObjectExt) : null, bytes: ops.size(rel) ?? 0, partial: !!m?.[3] });
        }
      }
      return out;
    },
    removeRel(rel) {
      if (!rel.startsWith(`${OBJECT_ROOT}/`) || rel.includes("..")) return;
      safeRemove(rel);
    }
  };
}
