import type { SqlDb } from "../db/types.ts";
import type { CatalogueEntry } from "./bookCatalogue.ts";
import { installArchive, previewPackage, reinstallFromStore, PackageError, type InstallOutcome, type PackageDeps, type PackageErrorCode, type PackagePreview, type PackageProgress, type PackageSource } from "./packageManager.ts";

/**
 * Package job controller (docs/library/PACKAGE_MANAGEMENT.md): ONE module-level, single-flight job that owns acquiring a package
 * (file picker / HTTPS download / stored copy), previewing it, waiting for the student's confirmation and installing it.
 * It lives outside React, so leaving the screen never abandons an install; any screen re-attaches by subscribing to its state.
 * Platform pieces (picker, download, free space) are injected, so the same controller is exercised in Node tests.
 */
export type JobPhase = "idle" | "acquiring" | "preview" | "installing" | "done" | "error";
export type JobMode = "import" | "download" | "reinstall";

export interface JobState {
  phase: JobPhase;
  mode: JobMode | null;
  /** Book the job was started for (null for a generic file import before the package is read). */
  bookId: string | null;
  /** Download bytes received / expected (0 = unknown). */
  received: number;
  total: number;
  /** True when the download continued an earlier partial file. */
  resumedDownload: boolean;
  preview: PackagePreview | null;
  progress: PackageProgress | null;
  outcome: InstallOutcome | null;
  error: { code: PackageErrorCode; message: string } | null;
  /** The current step can still be cancelled safely (false once the database transaction is running). */
  cancellable: boolean;
  /** An interrupted download for this book can be resumed. */
  partialBytes: number;
  /** Increments on every state change (cheap change detection for subscribers). */
  revision: number;
}

export type JobPickResult = { kind: "picked"; name: string; bytes: Uint8Array } | { kind: "cancelled" } | { kind: "error"; message: string; tooLarge?: boolean };
export type JobDownloadResult =
  | { kind: "ok"; bytes: Uint8Array; resumed: boolean }
  | { kind: "cancelled"; partialBytes: number }
  | { kind: "error"; message: string; partialBytes: number };
export interface JobCancelToken { cancelled: boolean; onCancel?: () => void }

export interface JobEnv {
  /** Current database, or null before startup has finished. */
  db(): SqlDb | null;
  deps(): PackageDeps;
  pick(): Promise<JobPickResult>;
  download(req: { url: string; key: string; expectedBytes?: number; sha256?: string }, onProgress: (received: number, total: number) => void, token: JobCancelToken): Promise<JobDownloadResult>;
  freeBytes(): number | null;
  partialBytes(key: string): number;
  discardPartial(key: string): void | Promise<void>;
  /** Progress notifications are throttled to this many milliseconds (default 120). */
  progressIntervalMs?: number;
  now?: () => number;
}

const IDLE: Omit<JobState, "revision"> = {
  phase: "idle", mode: null, bookId: null, received: 0, total: 0, resumedDownload: false, preview: null, progress: null, outcome: null, error: null, cancellable: false, partialBytes: 0
};

/** The resume key for a catalogue entry: stable across attempts of the same archive. */
export const downloadKey = (entry: Pick<CatalogueEntry, "archiveSha256">): string => entry.archiveSha256.slice(0, 32);

export interface PackageJobs {
  getState(): JobState;
  subscribe(listener: () => void): () => void;
  /** Opens the system picker. `expectedBookId` (from a book's own page) makes a different book's file an error. */
  startImport(expectedBookId?: string | null): Promise<boolean>;
  startDownload(entry: CatalogueEntry): Promise<boolean>;
  /** Installs the previewed package. */
  confirm(): Promise<boolean>;
  startReinstall(bookId: string): Promise<boolean>;
  cancel(): void;
  /** Leaves a finished/failed/previewed job and releases the held archive bytes. */
  reset(): void;
  /** Prepares the idle state for a book (looks for a resumable download). */
  focusBook(entry: CatalogueEntry | null): void;
}

export function createPackageJobs(env: JobEnv): PackageJobs {
  let state: JobState = { ...IDLE, revision: 0 };
  const listeners = new Set<() => void>();
  let heldBytes: Uint8Array | null = null;
  let heldSource: PackageSource = "import";
  let heldExpectedSha: string | undefined;
  let token: JobCancelToken = { cancelled: false };
  let busy = false;
  const interval = env.progressIntervalMs ?? 120;
  const clock = env.now ?? Date.now;
  let lastEmit = 0;

  const emit = () => { for (const l of [...listeners]) { try { l(); } catch { /* a faulty subscriber must not break the job */ } } };
  const set = (patch: Partial<Omit<JobState, "revision">>, force = true) => {
    state = { ...state, ...patch, revision: state.revision + 1 };
    if (force) { lastEmit = clock(); emit(); return; }
    const at = clock();
    if (at - lastEmit >= interval) { lastEmit = at; emit(); }
  };
  const fail = (code: PackageErrorCode, message: string, extra: Partial<JobState> = {}) => {
    heldBytes = null;
    set({ phase: "error", error: { code, message }, cancellable: false, progress: null, ...extra });
  };
  const requireDb = (): SqlDb | null => {
    const db = env.db();
    if (!db) fail("unknown", "The library is not ready yet. Please try again in a moment.");
    return db;
  };

  /** Common tail of acquisition: hold the bytes and show the preview (never installs by itself). */
  async function presentPreview(db: SqlDb, bytes: Uint8Array, expectedBookId: string | null, expectedSha?: string): Promise<void> {
    let preview: PackagePreview;
    try { preview = await previewPackage(db, bytes, env.deps()); }
    catch (e) { const err = e instanceof PackageError ? e : new PackageError("unknown", e instanceof Error ? e.message : String(e)); fail(err.code, err.message); return; }
    if (expectedBookId && preview.bookId !== expectedBookId) {
      fail("invalid", `This file is a different book (“${preview.title}”), not the one you are installing.`, { preview });
      return;
    }
    if (expectedSha && preview.archiveSha256 !== expectedSha.toLowerCase()) {
      fail("archive_checksum", "The file does not match the expected checksum and was discarded.");
      return;
    }
    if (preview.relation === "downgrade") {
      fail("downgrade", `Version ${preview.installedVersion} is already installed; this package is the older version ${preview.contentVersion}.`, { preview });
      return;
    }
    heldBytes = bytes;
    set({ phase: "preview", preview, bookId: preview.bookId, cancellable: false, error: null, progress: null });
  }

  const begin = (mode: JobMode, bookId: string | null): boolean => {
    if (busy || state.phase === "installing" || state.phase === "acquiring") return false;
    busy = true;
    heldBytes = null;
    token = { cancelled: false };
    set({ ...IDLE, phase: "acquiring", mode, bookId, cancellable: true, partialBytes: 0 });
    return true;
  };

  return {
    getState: () => state,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },

    focusBook(entry) {
      if (busy || state.phase === "installing" || state.phase === "acquiring" || state.phase === "preview") return;
      const partial = entry ? env.partialBytes(downloadKey(entry)) : 0;
      if (state.phase !== "idle" || state.partialBytes !== partial || state.bookId !== (entry?.bookId ?? null)) {
        state = { ...IDLE, bookId: entry?.bookId ?? null, partialBytes: partial, revision: state.revision + 1 };
        emit();
      }
    },

    async startImport(expectedBookId = null) {
      if (!begin("import", expectedBookId)) return false;
      try {
        const db = requireDb();
        if (!db) return true;
        const picked = await env.pick();
        if (picked.kind === "cancelled" || token.cancelled) { set({ ...IDLE, bookId: expectedBookId }); return true; }
        if (picked.kind === "error") { fail(picked.tooLarge ? "invalid" : "storage", picked.tooLarge ? "That file is too large to be a book package." : picked.message); return true; }
        heldSource = "import"; heldExpectedSha = undefined;
        await presentPreview(db, picked.bytes, expectedBookId);
      } finally { busy = false; }
      return true;
    },

    async startDownload(entry) {
      if (!begin("download", entry.bookId)) return false;
      try {
        const db = requireDb();
        if (!db) return true;
        if (!entry.downloadUrl) { fail("unsupported", "This book has no download link. Import its package file instead."); return true; }
        const free = env.freeBytes();
        if (free != null && free < entry.archiveBytes * 3) { fail("storage", "Not enough free storage to download this package."); return true; }
        const result = await env.download({ url: entry.downloadUrl, key: downloadKey(entry), expectedBytes: entry.archiveBytes, sha256: entry.archiveSha256 },
          (received, total) => set({ received, total: total || entry.archiveBytes }, false), token);
        if (result.kind === "cancelled") { set({ ...IDLE, bookId: entry.bookId, partialBytes: result.partialBytes }); return true; }
        if (result.kind === "error") { fail("network", result.message, { partialBytes: result.partialBytes }); return true; }
        set({ resumedDownload: result.resumed, received: result.bytes.length, total: result.bytes.length });
        heldSource = "catalogue"; heldExpectedSha = entry.archiveSha256;
        const actual = await env.deps().sha256Bytes(result.bytes);
        if (actual !== entry.archiveSha256.toLowerCase()) {
          await env.discardPartial(downloadKey(entry));
          fail("archive_checksum", "The downloaded file does not match the expected checksum and was discarded.", { partialBytes: 0 });
          return true;
        }
        // The complete ZIP is now held in memory and its checksum is verified. Remove only the resumable temporary copy;
        // the package manager will persist the durable offline archive after the student confirms installation.
        await env.discardPartial(downloadKey(entry));
        await presentPreview(db, result.bytes, entry.bookId, entry.archiveSha256);
      } finally { busy = false; }
      return true;
    },

    async confirm() {
      const db = env.db();
      if (!db || state.phase !== "preview" || !heldBytes || !state.preview || busy) return false;
      busy = true;
      const bytes = heldBytes;
      token = { cancelled: false };
      set({ phase: "installing", cancellable: true, progress: { phase: "reading", done: 0, total: 1 }, error: null });
      try {
        const outcome = await installArchive(db, bytes, env.deps(), {
          source: heldSource,
          expectedArchiveSha256: heldExpectedSha,
          signal: token,
          freeBytes: env.freeBytes(),
          onProgress: (p) => set({ progress: p, cancellable: p.phase === "reading" || p.phase === "verifying" }, p.phase === "finishing")
        });
        heldBytes = null;
        if (outcome.ok) set({ phase: "done", outcome, cancellable: false, progress: null, error: null });
        else if (outcome.error?.code === "cancelled") set({ ...IDLE, bookId: state.bookId, mode: null });
        else set({ phase: "error", outcome, error: outcome.error ?? { code: "unknown", message: "Installation failed." }, cancellable: false, progress: null });
      } catch (e) {
        fail("unknown", e instanceof Error ? e.message : String(e));
      } finally { busy = false; }
      return true;
    },

    async startReinstall(bookId) {
      if (!begin("reinstall", bookId)) return false;
      const db = env.db();
      if (!db) { requireDb(); busy = false; return true; }
      set({ phase: "installing", cancellable: true, progress: { phase: "reading", done: 0, total: 1 } });
      try {
        const outcome = await reinstallFromStore(db, bookId, env.deps(),
          (p) => set({ progress: p, cancellable: p.phase === "reading" || p.phase === "verifying" }, p.phase === "finishing"),
          { signal: token, freeBytes: env.freeBytes() });
        if (outcome.ok) set({ phase: "done", outcome, cancellable: false, progress: null });
        else if (outcome.error?.code === "cancelled") set({ ...IDLE, bookId });
        else set({ phase: "error", outcome, error: outcome.error ?? { code: "unknown", message: "Reinstall failed." }, cancellable: false, progress: null });
      } catch (e) {
        fail("unknown", e instanceof Error ? e.message : String(e));
      } finally { busy = false; }
      return true;
    },

    cancel() {
      if (state.phase === "acquiring" || (state.phase === "installing" && state.cancellable)) {
        token.cancelled = true;
        token.onCancel?.();
      }
    },

    reset() {
      if (state.phase === "acquiring" || state.phase === "installing") return;
      heldBytes = null;
      busy = false;
      set({ ...IDLE });
    }
  };
}
