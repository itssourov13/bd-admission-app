import type { PackageReader } from "./bookPackage.ts";

/**
 * Minimal read-only ZIP reader for book packages (docs/library/BOOK_PACKAGE_FORMAT.md). It exposes the archive through the
 * same `PackageReader` the installer already uses, so a bundled folder, a downloaded archive and a future catalogue download
 * share one verify-then-install path. Supports stored (0) and deflate (8) entries; the inflate implementation is injected so
 * the app can use any pure-JS inflater and tests can use node:zlib. Hardened against zip bombs and path tricks; the
 * installer's manifest checksums remain the integrity authority.
 *
 * Format policy (ZIP32 only): every record is bounds-checked before it is read, every 16/32-bit "use ZIP64" sentinel is refused,
 * as are the ZIP64 locator/end record, ZIP64 extra fields, multi-disk archives and entries whose data would run into the central
 * directory. Nothing is ever read outside the archive; a malformed archive fails with `ZipFormatError`, never with a TypeError.
 */
export type Inflate = (compressed: Uint8Array) => Uint8Array;

export interface ZipLimits { maxEntries: number; maxEntryBytes: number; maxTotalBytes: number }
export const DEFAULT_ZIP_LIMITS: ZipLimits = { maxEntries: 200, maxEntryBytes: 64 * 1024 * 1024, maxTotalBytes: 512 * 1024 * 1024 };

interface Entry { name: string; method: number; compressedSize: number; size: number; offset: number; dataStart: number }

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_EOCD = 0x06054b50;
const SIG_ZIP64_LOCATOR = 0x07064b50;
const SIG_ZIP64_EOCD = 0x06064b50;
const EOCD_SIZE = 22;
const CENTRAL_SIZE = 46;
const LOCAL_SIZE = 30;
const MAX_COMMENT = 0xffff;
/** ZIP32 "the real value is in the ZIP64 record" sentinels. */
const S16 = 0xffff;
const S32 = 0xffffffff;

const u16 = (b: Uint8Array, o: number): number => b[o]! | (b[o + 1]! << 8);
const u32 = (b: Uint8Array, o: number): number => (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0;
const SAFE_NAME = /^(?!\/)(?!.*(^|\/)\.\.(\/|$))[A-Za-z0-9_\-./]+$/;

export class ZipFormatError extends Error {}

/** Throws unless [pos, pos + len) lies inside [0, limit). The only way bytes are ever read from the archive. */
function need(limit: number, pos: number, len: number, what: string): void {
  if (!Number.isInteger(pos) || pos < 0 || pos + len > limit) throw new ZipFormatError(`Truncated ZIP: ${what} lies outside the archive.`);
}

/** True when an extra-field block carries a ZIP64 extended-information field (header id 0x0001). */
function hasZip64Extra(bytes: Uint8Array, start: number, length: number): boolean {
  let p = start;
  const end = start + length;
  while (p + 4 <= end) {
    const id = u16(bytes, p);
    const size = u16(bytes, p + 2);
    if (id === 0x0001) return true;
    p += 4 + size;
  }
  if (p > end) throw new ZipFormatError("Corrupt extra field in central directory entry.");
  return false;
}

export function openZip(bytes: Uint8Array, inflate: Inflate, limits: ZipLimits = DEFAULT_ZIP_LIMITS): PackageReader & { names(): string[] } {
  if (bytes.length < EOCD_SIZE) throw new ZipFormatError("Not a ZIP archive (no end-of-central-directory record).");

  // Locate the end record: scan backwards over at most the maximum comment; the record whose comment ends exactly at EOF wins.
  let eocd = -1;
  let overlong = false;
  let trailing = false;
  for (let i = bytes.length - EOCD_SIZE; i >= Math.max(0, bytes.length - EOCD_SIZE - MAX_COMMENT); i--) {
    if (u32(bytes, i) !== SIG_EOCD) continue;
    const end = i + EOCD_SIZE + u16(bytes, i + 20);
    if (end === bytes.length) { eocd = i; break; }
    if (end > bytes.length) overlong = true; else trailing = true;
  }
  if (eocd < 0) {
    if (overlong) throw new ZipFormatError("Truncated ZIP: the end-of-central-directory comment runs past the end of the archive.");
    if (trailing) throw new ZipFormatError("Unexpected data after the end-of-central-directory record.");
    throw new ZipFormatError("Not a ZIP archive (no end-of-central-directory record).");
  }

  // ZIP64 is refused explicitly: the locator sits immediately before the end record, and any sentinel means the real value is elsewhere.
  if (eocd >= 20 && u32(bytes, eocd - 20) === SIG_ZIP64_LOCATOR) throw new ZipFormatError("ZIP64 archives are not supported (ZIP64 end-of-central-directory locator).");
  const diskNo = u16(bytes, eocd + 4), cdDisk = u16(bytes, eocd + 6);
  const entriesOnDisk = u16(bytes, eocd + 8), total = u16(bytes, eocd + 10);
  const cdSize = u32(bytes, eocd + 12), cdOffset = u32(bytes, eocd + 16);
  if (diskNo === S16 || cdDisk === S16 || entriesOnDisk === S16 || total === S16 || cdSize === S32 || cdOffset === S32) throw new ZipFormatError("ZIP64 archives are not supported.");
  if (diskNo !== 0 || cdDisk !== 0 || entriesOnDisk !== total) throw new ZipFormatError("Multi-disk ZIP archives are not supported.");
  if (total > limits.maxEntries) throw new ZipFormatError(`Archive has too many entries (${total}).`);
  // The central directory must lie wholly before the end record (sums of two u32 are exact in a double).
  if (cdOffset + cdSize > eocd) throw new ZipFormatError("Corrupt central directory.");
  const cdEnd = cdOffset + cdSize;
  // The central directory must end exactly where the end record starts; a ZIP64 end record in that gap marks a ZIP64 archive.
  if (cdEnd !== eocd) {
    if (cdEnd + 4 <= eocd && u32(bytes, cdEnd) === SIG_ZIP64_EOCD) throw new ZipFormatError("ZIP64 archives are not supported (ZIP64 end-of-central-directory record).");
    throw new ZipFormatError("Corrupt central directory (unexpected data before the end record).");
  }

  const entries = new Map<string, Entry>();
  let p = cdOffset;
  let declared = 0;
  for (let n = 0; n < total; n++) {
    if (p + CENTRAL_SIZE > cdEnd) throw new ZipFormatError("Truncated ZIP: central directory entry lies outside the central directory.");
    if (u32(bytes, p) !== SIG_CENTRAL) throw new ZipFormatError("Corrupt central directory entry.");
    const flags = u16(bytes, p + 8);
    const method = u16(bytes, p + 10);
    const compressedSize = u32(bytes, p + 20);
    const size = u32(bytes, p + 24);
    const nameLen = u16(bytes, p + 28), extraLen = u16(bytes, p + 30), commentLen = u16(bytes, p + 32);
    const entryDisk = u16(bytes, p + 34);
    const offset = u32(bytes, p + 42);
    const next = p + CENTRAL_SIZE + nameLen + extraLen + commentLen;
    if (next > cdEnd) throw new ZipFormatError("Truncated ZIP: central directory entry name or fields run past the central directory.");
    if (compressedSize === S32 || size === S32 || offset === S32 || entryDisk === S16) throw new ZipFormatError("ZIP64 archives are not supported (entry size or offset sentinel).");
    if (hasZip64Extra(bytes, p + CENTRAL_SIZE + nameLen, extraLen)) throw new ZipFormatError("ZIP64 archives are not supported (ZIP64 extra field).");
    if (entryDisk !== 0) throw new ZipFormatError("Multi-disk ZIP archives are not supported.");
    const name = new TextDecoder("utf-8").decode(bytes.subarray(p + CENTRAL_SIZE, p + CENTRAL_SIZE + nameLen));
    p = next;
    if (name.endsWith("/")) continue;
    if (flags & 1) throw new ZipFormatError("Encrypted entries are not supported.");
    if (!SAFE_NAME.test(name)) throw new ZipFormatError(`Unsafe entry name: ${name}`);
    if (entries.has(name)) throw new ZipFormatError(`Duplicate entry: ${name}`);
    if (size > limits.maxEntryBytes) throw new ZipFormatError(`Entry too large: ${name}`);
    declared += size;
    if (declared > limits.maxTotalBytes) throw new ZipFormatError("Archive expands beyond the allowed size.");
    if (method === 0 && compressedSize !== size) throw new ZipFormatError(`Size mismatch for stored entry ${name}.`);

    // The local header and the entry data must lie wholly before the central directory, and the local name must agree with the central one.
    need(cdOffset, offset, LOCAL_SIZE, `local header of ${name}`);
    if (u32(bytes, offset) !== SIG_LOCAL) throw new ZipFormatError(`Corrupt local header for ${name}.`);
    const localName = u16(bytes, offset + 26), localExtra = u16(bytes, offset + 28);
    const dataStart = offset + LOCAL_SIZE + localName + localExtra;
    need(cdOffset, offset + LOCAL_SIZE, localName + localExtra, `local header fields of ${name}`);
    if (localName !== nameLen || new TextDecoder("utf-8").decode(bytes.subarray(offset + LOCAL_SIZE, offset + LOCAL_SIZE + localName)) !== name) throw new ZipFormatError(`Local header name differs from the central directory for ${name}.`);
    need(cdOffset, dataStart, compressedSize, `data of ${name}`);
    entries.set(name, { name, method, compressedSize, size, offset, dataStart });
  }
  if (p !== cdEnd) throw new ZipFormatError("Corrupt central directory (size does not match its entries).");

  // Some JS engines reject the `fatal` option; the manifest checksums remain the integrity authority either way.
  let decoder: TextDecoder;
  try { decoder = new TextDecoder("utf-8", { fatal: true }); } catch { decoder = new TextDecoder("utf-8"); }
  return {
    names: () => [...entries.keys()],
    async readText(path: string): Promise<string> {
      const e = entries.get(path);
      if (!e) throw new Error(`missing ${path}`);
      const raw = bytes.subarray(e.dataStart, e.dataStart + e.compressedSize);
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
