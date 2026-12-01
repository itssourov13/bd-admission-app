import type { PackageReader } from "./bookPackage.ts";

/**
 * Minimal read-only ZIP reader for book packages (docs/library/BOOK_PACKAGE_FORMAT.md). It exposes the archive through the
 * same `PackageReader` the installer already uses, so a bundled folder, a downloaded archive and a future catalogue download
 * share one verify-then-install path. Supports stored (0) and deflate (8) entries; the inflate implementation is injected so
 * the app can use any pure-JS inflater and tests can use node:zlib. Hardened against zip bombs and path tricks; the
 * installer's manifest checksums remain the integrity authority.
 */
export type Inflate = (compressed: Uint8Array) => Uint8Array;

export interface ZipLimits { maxEntries: number; maxEntryBytes: number; maxTotalBytes: number }
export const DEFAULT_ZIP_LIMITS: ZipLimits = { maxEntries: 200, maxEntryBytes: 64 * 1024 * 1024, maxTotalBytes: 512 * 1024 * 1024 };

interface Entry { name: string; method: number; compressedSize: number; size: number; offset: number }

const u16 = (b: Uint8Array, o: number): number => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number): number => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const SAFE_NAME = /^(?!\/)(?!.*(^|\/)\.\.(\/|$))[A-Za-z0-9_\-./]+$/;

export class ZipFormatError extends Error {}

export function openZip(bytes: Uint8Array, inflate: Inflate, limits: ZipLimits = DEFAULT_ZIP_LIMITS): PackageReader & { names(): string[] } {
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (u32(bytes, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ZipFormatError("Not a ZIP archive (no end-of-central-directory record).");
  const total = u16(bytes, eocd + 10);
  const cdSize = u32(bytes, eocd + 12);
  const cdOffset = u32(bytes, eocd + 16);
  if (total === 0xffff || cdOffset === 0xffffffff) throw new ZipFormatError("ZIP64 archives are not supported.");
  if (total > limits.maxEntries) throw new ZipFormatError(`Archive has too many entries (${total}).`);
  if (cdOffset + cdSize > eocd) throw new ZipFormatError("Corrupt central directory.");

  const entries = new Map<string, Entry>();
  let p = cdOffset;
  let declared = 0;
  for (let n = 0; n < total; n++) {
    if (u32(bytes, p) !== 0x02014b50) throw new ZipFormatError("Corrupt central directory entry.");
    const flags = u16(bytes, p + 8);
    const method = u16(bytes, p + 10);
    const compressedSize = u32(bytes, p + 20);
    const size = u32(bytes, p + 24);
    const nameLen = u16(bytes, p + 28), extraLen = u16(bytes, p + 30), commentLen = u16(bytes, p + 32);
    const offset = u32(bytes, p + 42);
    const name = new TextDecoder("utf-8").decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/")) continue;
    if (flags & 1) throw new ZipFormatError("Encrypted entries are not supported.");
    if (!SAFE_NAME.test(name)) throw new ZipFormatError(`Unsafe entry name: ${name}`);
    if (entries.has(name)) throw new ZipFormatError(`Duplicate entry: ${name}`);
    if (size > limits.maxEntryBytes) throw new ZipFormatError(`Entry too large: ${name}`);
    declared += size;
    if (declared > limits.maxTotalBytes) throw new ZipFormatError("Archive expands beyond the allowed size.");
    entries.set(name, { name, method, compressedSize, size, offset });
  }

  // Some JS engines reject the `fatal` option; the manifest checksums remain the integrity authority either way.
  let decoder: TextDecoder;
  try { decoder = new TextDecoder("utf-8", { fatal: true }); } catch { decoder = new TextDecoder("utf-8"); }
  return {
    names: () => [...entries.keys()],
    async readText(path: string): Promise<string> {
      const e = entries.get(path);
      if (!e) throw new Error(`missing ${path}`);
      if (u32(bytes, e.offset) !== 0x04034b50) throw new ZipFormatError(`Corrupt local header for ${path}.`);
      const start = e.offset + 30 + u16(bytes, e.offset + 26) + u16(bytes, e.offset + 28);
      const raw = bytes.subarray(start, start + e.compressedSize);
      if (raw.length !== e.compressedSize) throw new ZipFormatError(`Truncated entry ${path}.`);
      let out: Uint8Array;
      if (e.method === 0) out = raw;
      else if (e.method === 8) out = inflate(raw);
      else throw new ZipFormatError(`Unsupported compression method ${e.method} for ${path}.`);
      if (out.length !== e.size) throw new ZipFormatError(`Size mismatch for ${path}.`);
      return decoder.decode(out);
    }
  };
}
