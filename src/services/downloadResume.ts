/**
 * Resumable package download (docs/library/PACKAGE_MANAGEMENT.md, "Download resume architecture").
 *
 * Verified against the installed expo-file-system 57.0.7 (src/NetworkTasks.ts, Android FileSystemDownloadTask.kt, iOS FileSystemDownloadTask.swift):
 *  - `DownloadTask.savable()` is legal ONLY in state `paused`; an errored/cancelled/killed task can never be saved.
 *  - Android: `pauseAsync()` cancels the OkHttp call and returns the destination file's on-disk length as `resumeData`. `resumeAsync()`
 *    sends `Range: bytes=<offset>-`; on HTTP 206 it truncates the file to the offset and appends (a file SHORTER than the offset would be
 *    zero-extended, so the offset must never exceed the real length); on HTTP 200 (Range ignored) it rewrites from byte zero; HTTP 416 is
 *    an error. No validator is sent, so we add `If-Range` ourselves.
 *  - iOS: the partial data lives in NSURLSession's own temporary file; the destination file exists only after completion. `resumeData`
 *    is opaque base64 and cannot be synthesised, so iOS resumes ONLY from a pause state that was really produced and persisted.
 * A network error or process kill therefore never yields a savable task. This module keeps its own atomic resume record and, on Android,
 * rebuilds a paused task from the partial file's real length (what the native pause() would have produced). Where an offset cannot be
 * proven (iOS without native resume data, damaged/mismatched record, changed resource, wrong size) it restarts from byte zero.
 * No guarantee is made that every process kill is checkpointed: a kill leaves whatever file and record survived, and recovery uses only that.
 *
 * Everything platform-specific is injected, so the state machine is exercised deterministically in Node tests.
 */
export type DownloadLifecycle =
  | "idle" | "downloading" | "pausing" | "paused" | "network_interrupted" | "recoverable_error" | "completed" | "cancelled" | "non_resumable";

export interface PauseState { url: string; fileUri: string; isDirectory: boolean; headers?: Record<string, string>; resumeData?: string }
export interface TaskLike {
  readonly state: string;
  downloadAsync(): Promise<unknown | null>;
  resumeAsync(): Promise<unknown | null>;
  pauseAsync(): Promise<void>;
  cancel(): void;
  savable(): PauseState;
  /** Releases the native handle (Expo requires it once a task is finished with). */
  release?(): void;
}
export interface TaskOptions { onProgress?: (p: { bytesWritten: number; totalBytes: number }) => void }
export interface Validator { etag: string | null; lastModified: string | null }

/** Storage primitives. All are synchronous and may throw; state is written to a temporary slot first and then promoted over the main one. */
export interface ResumeFs {
  partSize(key: string): number;
  partUri(key: string): string;
  readPart(key: string): Promise<Uint8Array>;
  removePart(key: string): void;
  readState(key: string, slot: "main" | "tmp"): string | null;
  writeState(key: string, slot: "main" | "tmp", text: string): void;
  /** Replaces the main record by the temporary one (same-directory move with overwrite). */
  promoteState(key: string): void;
  /** Removes both slots. */
  removeState(key: string): void;
}
export interface ResumeDeps {
  platform: "android" | "ios" | "other";
  fs: ResumeFs;
  /** New download into the key's part file. `headers` carries nothing on a fresh start. */
  createTask(url: string, key: string, options: TaskOptions): TaskLike;
  /** Paused task from a saved state (Android: synthesised from the on-disk length; iOS: the genuine saved native state). */
  restoreTask(state: PauseState, options: TaskOptions): TaskLike;
  /** Best-effort HEAD request; null when the server is unreachable or reports no validator. */
  probe(url: string): Promise<Validator | null>;
  maxBytes: number;
  now?: () => number;
  /** Android: how far below the on-disk length an unconfirmed offset is moved back (guards a torn tail after an OS crash). */
  backoffBytes?: number;
}

export interface DownloadRequest { url: string; key: string; expectedBytes?: number; /** Expected archive SHA-256; stored so a record can only continue the same archive. */ sha256?: string }
export interface CancelToken { cancelled: boolean; onCancel?: () => void }
export type DownloadOutcome =
  | { kind: "ok"; bytes: Uint8Array; resumed: boolean }
  | { kind: "cancelled"; partialBytes: number; lifecycle: DownloadLifecycle; resumable: boolean }
  | { kind: "error"; message: string; partialBytes: number; lifecycle: DownloadLifecycle; resumable: boolean };

type Phase = "downloading" | "paused" | "interrupted" | "completed" | "rejected";
export interface ResumeRecord {
  v: 1; key: string; url: string; expectedBytes: number; binding: string; phase: Phase; offset: number;
  validator: Validator; pause: PauseState | null; platform: string; savedAt: number;
}

export interface ResumableDownloader {
  download(req: DownloadRequest, onProgress?: (received: number, total: number) => void, token?: CancelToken, onLifecycle?: (l: DownloadLifecycle) => void): Promise<DownloadOutcome>;
  /** Bytes a later download() can continue from (0 = none), from the persisted record and the real files only. */
  partialBytes(key: string): number;
  lifecycle(key: string): DownloadLifecycle;
  /** Cancels an active transfer, waits until it has settled, then deletes the partial data. Never races the native task. */
  discard(key: string): Promise<void>;
  /** App left the foreground: pauses every active transfer once; resolves after the native pause AND the record write have finished. */
  checkpoint(): Promise<void>;
  hasActive(): boolean;
}

interface Active {
  key: string; task: TaskLike | null; pausing: Promise<void> | null; stopRequested: boolean; discarding: boolean;
  lifecycle: DownloadLifecycle; lastBytes: number; notify?: (l: DownloadLifecycle) => void; promise: Promise<DownloadOutcome>;
}

const isPhase = (p: unknown): p is Phase => p === "downloading" || p === "paused" || p === "interrupted" || p === "completed" || p === "rejected";
const isStr = (x: unknown): x is string => typeof x === "string";
const nonNegInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0 && Number.isSafeInteger(x);

function parsePause(p: unknown): PauseState | null {
  if (!p || typeof p !== "object") return null;
  const s = p as Partial<PauseState>;
  if (!isStr(s.url) || !isStr(s.fileUri) || s.isDirectory !== false || !isStr(s.resumeData) || s.resumeData.length === 0) return null;
  if (s.headers != null && (typeof s.headers !== "object" || Object.values(s.headers).some((v) => !isStr(v)))) return null;
  return { url: s.url, fileUri: s.fileUri, isDirectory: false, ...(s.headers ? { headers: { ...s.headers } } : {}), resumeData: s.resumeData };
}

/** Strict parse: anything that is not exactly a version-1 record is rejected (and therefore never trusted). */
export function parseResumeRecord(text: string | null): ResumeRecord | null {
  if (!text) return null;
  try {
    const r = JSON.parse(text) as Partial<ResumeRecord>;
    if (!r || r.v !== 1 || !isStr(r.key) || !isStr(r.url) || !isPhase(r.phase) || !isStr(r.platform)) return null;
    if (!nonNegInt(r.offset) || !nonNegInt(r.expectedBytes) || (r.expectedBytes > 0 && r.offset > r.expectedBytes)) return null;
    if (!isStr(r.binding) || typeof r.savedAt !== "number" || !Number.isFinite(r.savedAt)) return null;
    const v = r.validator;
    if (!v || typeof v !== "object" || (v.etag != null && !isStr(v.etag)) || (v.lastModified != null && !isStr(v.lastModified))) return null;
    if (r.pause != null && parsePause(r.pause) == null) return null;
    return { v: 1, key: r.key, url: r.url, expectedBytes: r.expectedBytes, binding: r.binding, phase: r.phase, offset: r.offset,
      validator: { etag: v.etag ?? null, lastModified: v.lastModified ?? null }, pause: r.pause ? parsePause(r.pause) : null, platform: r.platform, savedAt: r.savedAt };
  } catch { return null; }
}

/** `If-Range` needs a STRONG validator: a weak ETag can never satisfy it, so Last-Modified is used instead (or nothing). */
export function ifRangeHeader(v: Validator | null): Record<string, string> | undefined {
  if (v?.etag && !v.etag.startsWith("W/")) return { "If-Range": v.etag };
  if (v?.lastModified) return { "If-Range": v.lastModified };
  return undefined;
}
/** True only on positive evidence of change (both sides know the same validator and it differs). Missing information is not a change. */
export function validatorChanged(saved: Validator, fresh: Validator | null): boolean {
  if (!fresh) return false;
  if (saved.etag && fresh.etag) return saved.etag !== fresh.etag;
  if (saved.lastModified && fresh.lastModified) return saved.lastModified !== fresh.lastModified;
  return false;
}

const HARD_HTTP = /HTTP (400|401|403|404|410|451)\b/;
/** Errors that mean "this resume point/data is not acceptable"; one restart from byte zero is allowed, never more. */
const RESUME_REJECTED = /HTTP 416\b|resume data|InvalidResumeData|cannot resume|does not match resume/i;
const NETWORK = /network|timeout|timed out|connect|resolve|socket|reset|abort|ssl|unexpected end|software caused|interrupted|closed|offline|eof|HTTP 5\d\d|HTTP (408|429)\b/i;
const DEFAULT_BACKOFF = 256 * 1024;

type Plan =
  | { mode: "restart" }
  | { mode: "complete"; rec: ResumeRecord; size: number }
  | { mode: "resume"; rec: ResumeRecord; offset: number; reported: number };

export function createResumableDownloader(deps: ResumeDeps): ResumableDownloader {
  const { fs } = deps;
  const clock = deps.now ?? Date.now;
  const backoff = deps.backoffBytes ?? DEFAULT_BACKOFF;
  const active = new Map<string, Active>();
  const discards = new Map<string, Promise<void>>();
  const native = deps.platform === "android";

  /** Newest valid record of the two slots (a crash between the two writes leaves the newer one in `tmp`). */
  const loadRecord = (key: string): ResumeRecord | null => {
    let main: ResumeRecord | null = null, tmp: ResumeRecord | null = null;
    try { main = parseResumeRecord(fs.readState(key, "main")); } catch { main = null; }
    try { tmp = parseResumeRecord(fs.readState(key, "tmp")); } catch { tmp = null; }
    if (main && main.key !== key) main = null;
    if (tmp && tmp.key !== key) tmp = null;
    if (main && tmp) return tmp.savedAt >= main.savedAt ? tmp : main;
    return main ?? tmp;
  };

  /** True only when the record was written AND reads back identically; a failed write is never reported as resumable. */
  const saveRecord = (rec: ResumeRecord): boolean => {
    try {
      fs.writeState(rec.key, "tmp", JSON.stringify(rec));
      fs.promoteState(rec.key);
      const back = parseResumeRecord(fs.readState(rec.key, "main"));
      return !!back && back.savedAt === rec.savedAt && back.phase === rec.phase && back.offset === rec.offset && back.key === rec.key;
    } catch { return false; }
  };
  const wipe = (key: string): void => { try { fs.removeState(key); } catch { /* best effort */ } try { fs.removePart(key); } catch { /* best effort */ } };
  const sizeOf = (key: string): number => { try { const n = fs.partSize(key); return Number.isFinite(n) && n > 0 ? n : 0; } catch { return 0; } };

  /** Decides, from persisted evidence only, how this download may continue. `req` is absent for read-only inspection. */
  function plan(key: string, req: DownloadRequest | null, rec: ResumeRecord | null): Plan {
    if (!rec || rec.key !== key || rec.phase === "rejected") return { mode: "restart" };
    if (req) {
      if (rec.url !== req.url) return { mode: "restart" };
      if (req.expectedBytes && rec.expectedBytes && rec.expectedBytes !== req.expectedBytes) return { mode: "restart" };
      if (req.sha256 && rec.binding !== req.sha256.toLowerCase()) return { mode: "restart" };
    }
    const size = sizeOf(key);
    const expected = req?.expectedBytes || rec.expectedBytes;
    if (expected > 0 && size > expected) return { mode: "restart" };
    // Fully received (even if the record was not updated before a kill): no network is needed, the caller still verifies the SHA-256.
    if (expected > 0 && size === expected) return { mode: "complete", rec, size };
    if (native) {
      if (size <= 0 || size < rec.offset) return { mode: "restart" };
      const offset = rec.phase === "paused" ? rec.offset : Math.max(0, size - backoff);
      return offset > 0 ? { mode: "resume", rec, offset, reported: Math.min(size, expected || size) } : { mode: "restart" };
    }
    // iOS/other: only genuine native resume data that was persisted can continue; a file length is meaningless there.
    const pause = rec.pause;
    if (rec.phase !== "paused" || !pause || (req && pause.url !== req.url) || pause.fileUri !== fs.partUri(key)) return { mode: "restart" };
    return rec.offset > 0 ? { mode: "resume", rec, offset: rec.offset, reported: rec.offset } : { mode: "resume", rec, offset: 0, reported: 0 };
  }

  const classify = (message: string, allowRestart: boolean): DownloadLifecycle =>
    HARD_HTTP.test(message) || (!allowRestart && /HTTP 416\b/.test(message)) ? "non_resumable" : NETWORK.test(message) ? "network_interrupted" : "recoverable_error";

  function requestPause(a: Active): Promise<void> {
    if (a.discarding) return Promise.resolve();
    a.stopRequested = true;
    if (a.pausing) return a.pausing;
    const t = a.task;
    if (!t || t.state !== "active") return Promise.resolve();
    a.lifecycle = "pausing"; a.notify?.("pausing");
    a.pausing = t.pauseAsync().then(() => undefined, () => undefined);
    return a.pausing;
  }

  const live = (a: Active): boolean => !a.discarding && active.get(a.key) === a;
  const release = (t: TaskLike | null): void => { try { t?.release?.(); } catch { /* already released */ } };

  async function run(a: Active, req: DownloadRequest, onProgress: ((r: number, t: number) => void) | undefined, allowRestart: boolean): Promise<DownloadOutcome> {
    const key = req.key;
    const binding = req.sha256?.toLowerCase() ?? "";
    const progress = (p: { bytesWritten: number; totalBytes: number }) => { a.lastBytes = p.bytesWritten; onProgress?.(p.bytesWritten, p.totalBytes > 0 ? p.totalBytes : req.expectedBytes ?? 0); };
    const gone = (): DownloadOutcome => ({ kind: "cancelled", partialBytes: 0, lifecycle: "cancelled", resumable: false });
    /** What a later attempt can really continue from, judged by the persisted state (not by what this run believes). */
    const durable = (): { partialBytes: number; resumable: boolean } => {
      const p = plan(key, req, loadRecord(key));
      return p.mode === "resume" ? { partialBytes: p.reported, resumable: true } : p.mode === "complete" ? { partialBytes: p.size, resumable: true } : { partialBytes: 0, resumable: false };
    };

    const rec0 = loadRecord(key);
    const p0 = plan(key, req, rec0);
    if (p0.mode === "complete") {
      a.lifecycle = "completed"; a.notify?.("completed");
      if (p0.size > deps.maxBytes || (req.expectedBytes && p0.size !== req.expectedBytes)) {
        wipe(key);
        return { kind: "error", message: "The saved download does not match the expected archive size.", partialBytes: 0, lifecycle: "non_resumable", resumable: false };
      }
      const bytes = await fs.readPart(key);
      if (bytes.length !== p0.size) {
        wipe(key);
        return { kind: "error", message: "The saved download could not be read completely.", partialBytes: 0, lifecycle: "recoverable_error", resumable: false };
      }
      return { kind: "ok", bytes, resumed: true };
    }

    let task: TaskLike | null = null;
    let resumed = false;
    let validator: Validator = { etag: null, lastModified: null };
    let startOffset = 0;

    if (p0.mode === "resume") {
      const saved = p0.rec.validator;
      const fresh = saved.etag || saved.lastModified ? await deps.probe(req.url) : null;
      if (!live(a)) return gone();
      // Probe failure is not evidence of change; the saved validator still goes out as If-Range, so the server itself guards the splice.
      if (!validatorChanged(saved, fresh)) {
        if (a.stopRequested) return { kind: "cancelled", ...durable(), lifecycle: "paused" };
        validator = saved; startOffset = p0.offset;
        const headers = ifRangeHeader(saved);
        task = native
          ? deps.restoreTask({ url: req.url, fileUri: fs.partUri(key), isDirectory: false, resumeData: String(p0.offset), ...(headers ? { headers } : {}) }, { onProgress: progress })
          : deps.restoreTask(p0.rec.pause as PauseState, { onProgress: progress });
        resumed = true;
      }
    }
    if (!task) {
      wipe(key);
      const probed = await deps.probe(req.url);
      if (!live(a)) return gone();
      validator = probed ?? { etag: null, lastModified: null };
      if (a.stopRequested) return gone();
      task = deps.createTask(req.url, key, { onProgress: progress });
    }

    a.task = task; a.lifecycle = "downloading"; a.notify?.("downloading"); a.lastBytes = startOffset;
    const base: ResumeRecord = { v: 1, key, url: req.url, expectedBytes: req.expectedBytes ?? 0, binding, phase: "downloading", offset: startOffset, validator, pause: null, platform: deps.platform, savedAt: clock() };
    // If this write fails the run continues, but nothing is ever reported resumable that the record cannot back up (see durable()).
    saveRecord(base);
    const stamp = (over: Partial<ResumeRecord>): ResumeRecord => ({ ...base, ...over, savedAt: Math.max(clock(), base.savedAt + 1) });

    try {
      let file: unknown | null;
      try {
        file = await (resumed ? task.resumeAsync() : task.downloadAsync());
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (!live(a)) return gone();
        if (resumed && allowRestart && RESUME_REJECTED.test(message)) {
          release(task); task = null; a.task = null; a.pausing = null;
          wipe(key);
          if (a.stopRequested) return gone();
          return await run(a, req, onProgress, false); // exactly one restart from byte zero
        }
        const lifecycle = classify(message, allowRestart);
        a.lifecycle = lifecycle; a.notify?.(lifecycle);
        const size = sizeOf(key);
        if (lifecycle === "non_resumable") { wipe(key); return { kind: "error", message, partialBytes: 0, lifecycle, resumable: false }; }
        // An errored task can never be saved (savable() is paused-only). On Android the record carries the real on-disk length instead.
        if (native && size > 0) saveRecord(stamp({ phase: "interrupted", offset: size }));
        else wipe(key); // iOS has no native resume data after an error: the next attempt starts from zero
        const d = durable();
        if (!d.resumable) wipe(key);
        return { kind: "error", message, partialBytes: d.partialBytes, lifecycle, resumable: d.resumable };
      }

      if (!live(a)) return gone();

      if (!file) {
        // Paused: the native pause has finished; only now may a snapshot be taken.
        await a.pausing;
        if (!live(a)) return gone();
        let pause: PauseState | null = null;
        // savable() is deliberately called only after the JS DownloadTask has reached paused.
        if (task.state === "paused") { try { pause = parsePause(task.savable()); } catch { pause = null; } }
        const size = sizeOf(key);
        if (!pause || (native && size <= 0)) {
          const lifecycle: DownloadLifecycle = "recoverable_error";
          a.lifecycle = lifecycle; a.notify?.(lifecycle);
          const d = durable();
          return { kind: "cancelled", partialBytes: d.partialBytes, lifecycle, resumable: d.resumable };
        }
        const saved = saveRecord(stamp({ phase: "paused", offset: native ? size : a.lastBytes, pause }));
        const d = durable();
        if (!saved && !d.resumable) wipe(key);
        a.lifecycle = d.resumable ? "paused" : "recoverable_error";
        return { kind: "cancelled", partialBytes: d.partialBytes, lifecycle: d.resumable ? "paused" : "recoverable_error", resumable: d.resumable };
      }

      // Completed. Even when a cancel arrived at the same moment, a finished archive is kept, never discarded or treated as paused.
      const size = sizeOf(key);
      const expected = req.expectedBytes ?? 0;
      if (size > deps.maxBytes) { wipe(key); return { kind: "error", message: "The downloaded file is too large.", partialBytes: 0, lifecycle: "non_resumable", resumable: false }; }
      if (expected > 0 && size !== expected) { wipe(key); return { kind: "error", message: `The downloaded file has ${size} bytes but ${expected} were expected; it was discarded.`, partialBytes: 0, lifecycle: "non_resumable", resumable: false }; }
      const bytes = await fs.readPart(key);
      if (!live(a)) return gone();
      if (bytes.length !== size) { wipe(key); return { kind: "error", message: "The downloaded file could not be read completely.", partialBytes: 0, lifecycle: "recoverable_error", resumable: false }; }
      // The archive stays on disk (phase "completed") until the controller has verified the SHA-256; the controller then discards it.
      saveRecord(stamp({ phase: "completed", offset: size, pause: null }));
      a.lifecycle = "completed";
      return { kind: "ok", bytes, resumed };
    } finally {
      release(task);
      if (a.task === task) a.task = null;
    }
  }

  function quarantine(key: string): void {
    // If deletion fails halfway, a "rejected" record guarantees the leftover file is never interpreted as a valid archive.
    const rec = loadRecord(key);
    if (rec) saveRecord({ ...rec, phase: "rejected", pause: null, savedAt: Math.max(clock(), rec.savedAt + 1) });
  }

  return {
    download(req, onProgress, token, onLifecycle) {
      const deleting = discards.get(req.key);
      if (deleting) return deleting.then(() => this.download(req, onProgress, token, onLifecycle));
      if (!/^https:\/\//i.test(req.url)) return Promise.resolve({ kind: "error", message: "Only HTTPS links are allowed.", partialBytes: 0, lifecycle: "non_resumable", resumable: false });
      const running = active.get(req.key);
      if (running && !running.discarding) return running.promise; // a second tap can never start a second transfer
      const a: Active = { key: req.key, task: null, pausing: null, stopRequested: false, discarding: false, lifecycle: "downloading", lastBytes: 0, notify: onLifecycle, promise: Promise.resolve(null as never) };
      if (token) token.onCancel = () => { void requestPause(a); };
      if (token?.cancelled) a.stopRequested = true;
      active.set(req.key, a);
      a.promise = Promise.resolve().then(() => (a.discarding ? ({ kind: "cancelled", partialBytes: 0, lifecycle: "cancelled", resumable: false } as DownloadOutcome) : run(a, req, onProgress, true)))
        .catch((e): DownloadOutcome => {
          const d = plan(req.key, req, loadRecord(req.key));
          return { kind: "error", message: e instanceof Error ? e.message : String(e), partialBytes: d.mode === "resume" ? d.reported : 0, lifecycle: "recoverable_error", resumable: d.mode === "resume" };
        })
        .finally(() => { if (active.get(req.key) === a) active.delete(req.key); if (token && token.onCancel) token.onCancel = undefined; });
      return a.promise;
    },
    partialBytes(key) {
      const p = plan(key, null, loadRecord(key));
      return p.mode === "resume" ? p.reported : p.mode === "complete" ? p.size : 0;
    },
    lifecycle(key) {
      const a = active.get(key);
      if (a && !a.discarding) return a.lifecycle;
      const rec = loadRecord(key);
      if (rec?.phase === "rejected") return "non_resumable";
      const p = plan(key, null, rec);
      if (p.mode === "complete") return "completed";
      if (p.mode === "resume") return p.rec.phase === "paused" ? "paused" : "network_interrupted";
      return "idle";
    },
    discard(key) {
      const previous = discards.get(key);
      if (previous) return previous;
      // Install the barrier before yielding. A new download for this key waits until deletion settles.
      const step = Promise.resolve().then(async () => {
        const a = active.get(key);
        if (a) {
          a.discarding = true; a.stopRequested = true;
          try { a.task?.cancel(); } catch { /* already finished */ }
          await a.promise.catch(() => undefined); // native operation has settled before files are touched
        }
        quarantine(key);
        wipe(key);
      });
      discards.set(key, step);
      void step.finally(() => { if (discards.get(key) === step) discards.delete(key); }).catch(() => undefined);
      return step;
    },
    async checkpoint() {
      const list = [...active.values()].filter((a) => !a.discarding);
      for (const a of list) void requestPause(a);
      // Resolves when each run has finished writing its record (the run itself awaits the native pause first).
      await Promise.allSettled(list.map((a) => a.promise));
    },
    hasActive: () => active.size > 0
  };
}
