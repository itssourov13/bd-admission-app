// Content-addressed object storage over an injected file API (pure; the device binding lives in deviceStorage.ts).
// Layout: store/objects/<aa>/<sha256>.<ext>. Writes are temp-file + size check + move, so a crash never leaves a file `has()` accepts that is truncated.
import { OBJECT_EXTS, type ObjectExt, type ObjectRef } from "./types.ts";
import { SHA256_RE } from "./paths.ts";
import type { ObjectStorage } from "./installer.ts";

export interface FileEntry { name: string; isDir: boolean }
/** Synchronous file primitives relative to the app-private root (mirrors the Expo File/Directory API). */
export interface FileOps {
  ensureDir(rel: string): void;
  exists(rel: string): boolean;
  size(rel: string): number | null;
  write(rel: string, bytes: Uint8Array): void;
  move(from: string, to: string): void;
  read(rel: string): Promise<Uint8Array> | Uint8Array;
  remove(rel: string): void;
  list(rel: string): FileEntry[];
  uri(rel: string): string;
}

export const OBJECT_ROOT = "store/objects";

export interface ScannedObject { rel: string; sha256: string | null; ext: string | null; bytes: number; partial: boolean }

export interface DiskObjectStorage extends ObjectStorage {
  /** file:// URI the image component can load, or null when the object is not fully present. */
  uriOf(ref: Pick<ObjectRef, "sha256" | "ext" | "bytes">): string | null;
  /** Every file under the object root (used for accounting and orphan cleanup). */
  scan(): ScannedObject[];
  removeRel(rel: string): void;
}

function relOf(ref: Pick<ObjectRef, "sha256" | "ext">): string {
  if (!SHA256_RE.test(ref.sha256) || !(OBJECT_EXTS as readonly string[]).includes(ref.ext)) throw new Error("Unsafe object reference.");
  return `${OBJECT_ROOT}/${ref.sha256.slice(0, 2)}/${ref.sha256}.${ref.ext}`;
}

const NAME_RE = /^([0-9a-f]{64})\.([a-z]+)(\.part)?$/;

export function createObjectStorage(ops: FileOps): DiskObjectStorage {
  const safeRemove = (rel: string) => { try { if (ops.exists(rel)) ops.remove(rel); } catch { /* best effort */ } };
  return {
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
    scan() {
      const out: ScannedObject[] = [];
      let shards: FileEntry[] = [];
      try { shards = ops.exists(OBJECT_ROOT) ? ops.list(OBJECT_ROOT) : []; } catch { return out; }
      for (const shard of shards) {
        if (!shard.isDir) { out.push({ rel: `${OBJECT_ROOT}/${shard.name}`, sha256: null, ext: null, bytes: ops.size(`${OBJECT_ROOT}/${shard.name}`) ?? 0, partial: false }); continue; }
        let files: FileEntry[] = [];
        try { files = ops.list(`${OBJECT_ROOT}/${shard.name}`); } catch { continue; }
        for (const f of files) {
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
