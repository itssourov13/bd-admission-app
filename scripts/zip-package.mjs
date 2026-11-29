#!/usr/bin/env node
// Packs a book package folder (manifest.json, book.json, units.json, questions/part-NNNN.json) into a deterministic ZIP:
// sorted entries, fixed timestamps, raw deflate. Same folder => byte-identical archive. reports/ is not shipped to devices.
//   node scripts/zip-package.mjs <packageDir> <out.zip>
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { pathToFileURL } from "node:url";

const SHIPPED = /^(manifest\.json|book\.json|units\.json|questions\/part-\d{4}\.json)$/;
const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });

export function buildZip(files) {
  const DOS_TIME = 0, DOS_DATE = (1 << 5) | 1 | ((2026 - 1980) << 9);
  const chunks = [], central = [];
  let offset = 0;
  for (const { name, data } of files) {
    const nameBuf = Buffer.from(name, "utf8");
    const comp = deflateRawSync(data, { level: 9 });
    const useDeflate = comp.length < data.length;
    const body = useDeflate ? comp : data;
    const method = useDeflate ? 8 : 0;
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
  }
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
  const zip = buildZip(files);
  writeFileSync(out, zip);
  console.log(JSON.stringify({ out, entries: files.length, bytes: zip.length, sha256: createHash("sha256").update(zip).digest("hex") }));
}
