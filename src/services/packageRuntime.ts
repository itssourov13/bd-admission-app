import { AppState, Platform } from "react-native";
import { inflateSync } from "fflate";
import * as Crypto from "expo-crypto";
import * as DocumentPicker from "expo-document-picker";
import { Directory, DownloadTask, File, Paths, type DownloadPauseState } from "expo-file-system";
import { sha256Bytes as sha256BytesJs, sha256Hex as sha256HexJs } from "./sha256";
import type { PackageDeps, PackageStore } from "./packageManager";
import { DEFAULT_ZIP_LIMITS } from "./packageArchive";
import { createResumableDownloader, type ResumeFs, type TaskLike, type CancelToken as ResumeCancelToken, type DownloadRequest as ResumeDownloadRequest, type DownloadOutcome } from "./downloadResume";

/**
 * Device adapters for the package manager (src/services/packageManager.ts): pure-JS inflate (fflate), native SHA-256 (expo-crypto,
 * with the dependency-free JS implementation as a fallback), an app-private package store under the document directory,
 * the system file picker and a resumable HTTPS download. Archives are moved as raw bytes through the Expo File API: no base64
 * round-trips, so a multi-megabyte package is held in memory once. Nothing here makes a network request unless the student asks.
 */
const SAFE_FILE = /^[A-Za-z0-9._-]+$/;
const SAFE_KEY = /^[A-Za-z0-9]{8,64}$/;

const packageDir = (): Directory => new Directory(Paths.document, "packages");

function ensureDir(dir: Directory): void {
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
}
function removeFile(file: File): void {
  try { if (file.exists) file.delete(); } catch { /* best effort */ }
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256BytesNative(bytes: Uint8Array): Promise<string> {
  try { return toHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes as unknown as BufferSource)); }
  catch { return sha256BytesJs(bytes); }
}

async function sha256TextNative(text: string): Promise<string> {
  try { return toHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(text) as unknown as BufferSource)); }
  catch { return sha256HexJs(text); }
}

export const packageStore: PackageStore = {
  async write(fileName, bytes) {
    if (!SAFE_FILE.test(fileName)) throw new Error("Unsafe package file name.");
    const dir = packageDir();
    ensureDir(dir);
    const tmp = new File(dir, `${fileName}.part`);
    const target = new File(dir, fileName);
    removeFile(tmp);
    tmp.create();
    tmp.write(bytes);
    // Verify what reached the disk before it can replace anything: a short write must never look like a stored package.
    if (tmp.size !== bytes.length) { removeFile(tmp); throw new Error("The package could not be written completely (is the device storage full?)."); }
    removeFile(target);
    tmp.move(target);
  },
  async read(fileName) {
    if (!SAFE_FILE.test(fileName)) throw new Error("Unsafe package file name.");
    return new File(packageDir(), fileName).bytes();
  },
  async remove(fileName) {
    if (!SAFE_FILE.test(fileName)) return;
    removeFile(new File(packageDir(), fileName));
  },
  async exists(fileName) {
    if (!SAFE_FILE.test(fileName)) return false;
    return new File(packageDir(), fileName).exists;
  }
};

/** Everything the package manager needs on a device; `dbVersion` is passed by the caller (the app's schema version). */
export function devicePackageDeps(dbVersion: number): PackageDeps {
  return {
    inflate: (compressed) => inflateSync(compressed),
    sha256: sha256TextNative,
    sha256Bytes: sha256BytesNative,
    store: packageStore,
    dbVersion
  };
}

/** Free bytes on the device's storage, or null when the platform does not report it. */
export function freeStorageBytes(): number | null {
  try { const n = Paths.availableDiskSpace; return Number.isFinite(n) && n >= 0 ? n : null; } catch { return null; }
}

export type PickResult = { kind: "picked"; name: string; bytes: Uint8Array } | { kind: "cancelled" } | { kind: "error"; message: string; tooLarge?: boolean };

/** Opens the system file picker and reads the chosen archive into memory (bounded by the archive size limit). */
export async function pickPackageFile(): Promise<PickResult> {
  let res: DocumentPicker.DocumentPickerResult;
  try {
    res = await DocumentPicker.getDocumentAsync({ type: ["application/zip", "application/x-zip-compressed", "application/octet-stream", "*/*"], copyToCacheDirectory: true, multiple: false });
  } catch (e) { return { kind: "error", message: e instanceof Error ? e.message : String(e) }; }
  if (res.canceled || !res.assets?.[0]) return { kind: "cancelled" };
  const asset = res.assets[0];
  const copy = new File(asset.uri);
  try {
    const size = asset.size ?? copy.size ?? 0;
    if (size > DEFAULT_ZIP_LIMITS.maxTotalBytes) return { kind: "error", message: "File is too large.", tooLarge: true };
    return { kind: "picked", name: asset.name, bytes: await copy.bytes() };
  } catch (e) { return { kind: "error", message: e instanceof Error ? e.message : String(e) }; }
  finally { removeFile(copy); }
}

/** A package download is bound to the catalogue's expected SHA-256 as well as its URL and size. */
export type DownloadRequest = ResumeDownloadRequest;
export type DownloadResult = DownloadOutcome;
export type CancelToken = ResumeCancelToken;

const downloadDir = (): Directory => new Directory(Paths.document, "package-downloads");
function ensureDownloadDir(): Directory {
  const dir = downloadDir();
  ensureDir(dir);
  return dir;
}
function downloadFile(key: string): File {
  if (!SAFE_KEY.test(key)) throw new Error("Invalid download key.");
  return new File(ensureDownloadDir(), `${key}.part`);
}
function resumeStateFile(key: string, slot: "main" | "tmp"): File {
  if (!SAFE_KEY.test(key)) throw new Error("Invalid download key.");
  return new File(ensureDownloadDir(), `${key}.resume.${slot}.json`);
}

const resumeFs: ResumeFs = {
  partSize(key) {
    if (!SAFE_KEY.test(key)) return 0;
    try { const f = new File(downloadDir(), `${key}.part`); return f.exists ? f.size : 0; } catch { return 0; }
  },
  partUri(key) { return downloadFile(key).uri; },
  async readPart(key) { return downloadFile(key).bytes(); },
  removePart(key) { if (SAFE_KEY.test(key)) removeFile(new File(downloadDir(), `${key}.part`)); },
  readState(key, slot) {
    if (!SAFE_KEY.test(key)) return null;
    try { const f = resumeStateFile(key, slot); return f.exists ? f.textSync() : null; } catch { return null; }
  },
  writeState(key, slot, text) {
    const f = resumeStateFile(key, slot);
    removeFile(f);
    f.create();
    f.write(text);
    if (f.size !== new TextEncoder().encode(text).length || f.textSync() !== text) throw new Error("Could not persist the download resume record.");
  },
  promoteState(key) {
    const tmp = resumeStateFile(key, "tmp");
    const main = resumeStateFile(key, "main");
    if (!tmp.exists) throw new Error("The temporary resume record is missing.");
    // Same-directory native move with overwrite is the atomic promotion boundary.
    tmp.moveSync(main, { overwrite: true });
  },
  removeState(key) {
    if (!SAFE_KEY.test(key)) return;
    removeFile(resumeStateFile(key, "tmp"));
    removeFile(resumeStateFile(key, "main"));
  }
};

const resumableDownloads = createResumableDownloader({
  platform: Platform.OS === "android" ? "android" : Platform.OS === "ios" ? "ios" : "other",
  fs: resumeFs,
  maxBytes: DEFAULT_ZIP_LIMITS.maxTotalBytes,
  createTask(url, key, options) {
    return new DownloadTask(url, downloadFile(key), options) as unknown as TaskLike;
  },
  restoreTask(state, options) {
    return DownloadTask.fromSavable(state as DownloadPauseState, options) as unknown as TaskLike;
  },
  async probe(url) {
    try {
      const res = await fetch(url, { method: "HEAD", redirect: "follow" });
      if (!res.ok) return null;
      return { etag: res.headers.get("etag"), lastModified: res.headers.get("last-modified") };
    } catch { return null; }
  }
});

let appStateSubscription: ReturnType<typeof AppState.addEventListener> | null = null;
/** Register once at the module-level job runtime, never from a screen effect. */
export function installPackageDownloadLifecycle(): void {
  if (appStateSubscription) return;
  appStateSubscription = AppState.addEventListener("change", (state) => {
    if (state !== "active") void resumableDownloads.checkpoint().catch(() => undefined);
  });
}

/** Persistent bytes that can actually be resumed, based on app-private document files and validated metadata. */
export function partialDownloadBytes(key: string): number {
  if (!SAFE_KEY.test(key)) return 0;
  return resumableDownloads.partialBytes(key);
}

/** Removal waits for the native task to settle before deleting its durable partial data. */
export function discardPartialDownload(key: string): Promise<void> {
  if (!SAFE_KEY.test(key)) return Promise.resolve();
  return resumableDownloads.discard(key);
}

export async function downloadPackage(
  req: DownloadRequest,
  onProgress?: (received: number, total: number) => void,
  token?: CancelToken
): Promise<DownloadResult> {
  if (!SAFE_KEY.test(req.key)) return { kind: "error", message: "Invalid download key.", partialBytes: 0, lifecycle: "non_resumable", resumable: false };
  ensureDownloadDir();
  return resumableDownloads.download(req, onProgress, token, undefined);
}

/** Fetches a remote catalogue index (JSON text). The caller parses/validates it. */
export async function fetchCatalogueText(url: string): Promise<string> {
  if (!/^https:\/\//i.test(url)) throw new Error("Only HTTPS catalogue links are allowed.");
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`The catalogue server answered ${res.status}.`);
  const text = await res.text();
  if (text.length > 2_000_000) throw new Error("The catalogue is unexpectedly large.");
  return text;
}
