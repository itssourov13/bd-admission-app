// Local reference server for a published Store tree (development/testing). Static files with Range, ETag, CORS and no-store catalogue.
//   node scripts/store/serve.ts --dir dist/store --port 8787
// Point the app at it with EXPO_PUBLIC_STORE_BASE_URL=http://<LAN-ip>:8787 (Android emulator: http://10.0.2.2:8787).
import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";
import { parseArgs, str } from "./cli.ts";

const args = parseArgs(process.argv.slice(2));
const dir = resolve(str(args, "dir", "dist/store")!);
const port = Number(str(args, "port", "8787"));
const host = str(args, "host", "0.0.0.0")!;
const TYPES: Record<string, string> = { ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".zip": "application/zip" };
if (!existsSync(dir)) { console.error(`${dir} does not exist; run store:build first.`); process.exit(1); }

export const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, "");
  const file = join(dir, rel);
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405).end(); return; }
  if (file !== dir && !file.startsWith(dir + sep)) { res.writeHead(403).end(); return; }
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end("not found"); return; }
  const size = statSync(file).size;
  const immutable = rel.startsWith(`v1${sep}objects${sep}`) || rel.startsWith(`v1${sep}manifests${sep}`);
  const etag = `"${size}-${Math.floor(statSync(file).mtimeMs)}"`;
  const headers: Record<string, string | number> = { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream", "Accept-Ranges": "bytes", ETag: etag, "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-store" };
  if (req.headers["if-none-match"] === etag) { res.writeHead(304, headers).end(); return; }
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end || start >= size) { res.writeHead(416, { "Content-Range": `bytes */${size}` }).end(); return; }
    res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
    if (req.method === "HEAD") { res.end(); return; }
    createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...headers, "Content-Length": size });
  if (req.method === "HEAD") { res.end(); return; }
  createReadStream(file).pipe(res);
});
server.listen(port, host, () => console.log(`Serving ${dir} at http://${host}:${port}/v1/catalogue.json`));
