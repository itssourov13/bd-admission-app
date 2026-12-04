#!/usr/bin/env node
// Packs a book package folder (manifest.json, book.json, units.json, questions/part-NNNN.json) into a deterministic ZIP:
// sorted entries, fixed timestamps, raw deflate. Same folder => byte-identical archive. reports/ is not shipped to devices.
//   node scripts/zip-package.mjs <packageDir> <out.zip>
// The writer emits plain ZIP32 only. Any value that would need ZIP64 (or collide with a ZIP64 "see extra record" sentinel) is refused
// with a ZipOverflowError instead of being silently truncated, and the reader (src/services/packageArchive.ts) rejects ZIP64 explicitly.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { pathToFileURL } from "node:url";

const SHIPPED = /^(manifest\.json|book\.json|units\.json|questions\/part-\d{4}\.json)$/;
const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });

/** Largest value a ZIP32 field may carry: the all-ones value (0xFFFF / 0xFFFFFFFF) is reserved as the ZIP64 sentinel. */
export const ZIP32_MAX_ENTRIES = 0xfffe;
export const ZIP32_MAX_NAME_BYTES = 0xfffe;
export const ZIP32_MAX_VALUE = 0xfffffffe;

export class ZipOverflowError extends Error {}

/** Throws unless 0 <= value <= max (exactly representable integers only). */
export function assertZip32(what, value, max = ZIP32_MAX_VALUE) {
  if (!Number.isInteger(value) || value < 0 || value > max) throw new ZipOverflowError(`${what} (${value}) exceeds the ZIP32 limit (${max}); ZIP64 is not supported.`);
  return value;
}

export function buildZip(files) {
  assertZip32("entry count", files.length, ZIP32_MAX_ENTRIES);
  const DOS_TIME = 0, DOS_DATE = (1 << 5) | 1 | ((2026 - 1980) << 9);
  const chunks = [], central = [];
  let offset = 0, centralBytes = 0;
  for (const { name, data } of files) {
    const nameBuf = Buffer.from(name, "utf8");
    assertZip32(`name length of ${name.slice(0, 40)}`, nameBuf.length, ZIP32_MAX_NAME_BYTES);
    assertZip32(`size of ${name}`, data.length); // checked before compressing so a huge input fails fast
    const comp = deflateRawSync(data, { level: 9 });
    const useDeflate = comp.length < data.length;
    const body = useDeflate ? comp : data;
    const method = useDeflate ? 8 : 0;
    assertZip32(`compressed size of ${name}`, body.length);
    assertZip32(`local header offset of ${name}`, offset);
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(DOS_TIME, 10); lh.writeUInt16LE(DOS_DATE, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nameBuf.length, 26);
    chunks.push(lh, nameBuf, body);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(method, 10);
    ch.writeUInt16LE(DOS_TIME, 12); ch.writeUInt16LE(DOS_DATE, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(offset, 42);
    central.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + body.length;
    centralBytes += ch.length + nameBuf.length;
    assertZip32("archive size before the central directory", offset);
    assertZip32("central directory size", centralBytes);
  }
  assertZip32("archive size", offset + centralBytes + 22);
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, cd, end]);
}

export function collectPackageFiles(dir) {
  return walk(dir).map((p) => relative(dir, p).split("\\").join("/")).filter((n) => SHIPPED.test(n)).sort()
    .map((name) => ({ name, data: readFileSync(join(dir, name)) }));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dir, out] = process.argv.slice(2);
  if (!dir || !out) { console.error("usage: zip-package.mjs <packageDir> <out.zip>"); process.exit(2); }
  const files = collectPackageFiles(dir);
  if (!files.some((f) => f.name === "manifest.json")) { console.error("manifest.json missing"); process.exit(1); }
  let zip;
  try { zip = buildZip(files); } catch (e) { if (e instanceof ZipOverflowError) { console.error(`zip-package: ${e.message}`); process.exit(1); } throw e; }
  writeFileSync(out, zip);
  console.log(JSON.stringify({ out, entries: files.length, bytes: zip.length, sha256: createHash("sha256").update(zip).digest("hex") }));
}
