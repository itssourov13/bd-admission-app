import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createResumableDownloader,
  ifRangeHeader,
  parseResumeRecord,
  type DownloadRequest,
  type PauseState,
  type ResumeDeps,
  type ResumeFs,
  type TaskLike,
  type TaskOptions,
  type Validator
} from "../src/services/downloadResume.ts";

type Behavior = "pending" | "network-error" | "complete" | "resume-error" | "resume-complete";
const bytes = (...xs: number[]) => new Uint8Array(xs);
const request: DownloadRequest = {
  url: "https://cdn.example.test/master-qb.zip",
  key: "0123456789abcdef0123456789abcdef",
  expectedBytes: 8,
  sha256: "a".repeat(64)
};

class FakeFs implements ResumeFs {
  parts = new Map<string, Uint8Array>();
  states = new Map<string, string>();
  failWrites = false;
  partSize(key: string) { return this.parts.get(key)?.length ?? 0; }
  partUri(key: string) { return `file:///documents/package-downloads/${key}.part`; }
  async readPart(key: string) { const v = this.parts.get(key); if (!v) throw new Error("missing part"); return v.slice(); }
  removePart(key: string) { this.parts.delete(key); }
  readState(key: string, slot: "main" | "tmp") { return this.states.get(`${key}:${slot}`) ?? null; }
  writeState(key: string, slot: "main" | "tmp", text: string) {
    if (this.failWrites) throw new Error("simulated persistent-storage failure");
    this.states.set(`${key}:${slot}`, text);
  }
  promoteState(key: string) {
    const tmp = this.states.get(`${key}:tmp`);
    if (tmp == null) throw new Error("missing tmp");
    this.states.set(`${key}:main`, tmp);
    this.states.delete(`${key}:tmp`);
  }
  removeState(key: string) {
    this.states.delete(`${key}:main`);
    this.states.delete(`${key}:tmp`);
  }
  saveRecord(key: string, patch: Partial<Record<string, unknown>> = {}) {
    const rec = {
      v: 1, key, url: request.url, expectedBytes: request.expectedBytes, binding: request.sha256,
      phase: "interrupted", offset: 6, validator: { etag: '"v1"', lastModified: null },
      pause: null, platform: "android", savedAt: 10, ...patch
    };
    this.states.set(`${key}:main`, JSON.stringify(rec));
  }
}

class FakeTask implements TaskLike {
  state = "idle";
  pauseCalls = 0;
  savableCalls = 0;
  cancelCalls = 0;
  released = false;
  readonly mode: "fresh" | "restored";
  private readonly fs: FakeFs;
  private readonly key: string;
  private readonly options: TaskOptions;
  private readonly behavior: Behavior;
  private readonly resumePayload: string;
  private readonly restoreState?: PauseState;
  private settle: ((v: unknown | null) => void) | null = null;
  constructor(fs: FakeFs, key: string, mode: "fresh" | "restored", options: TaskOptions, behavior: Behavior, resumePayload = "opaque-resume-data", restoreState?: PauseState) {
    this.fs = fs; this.key = key; this.mode = mode; this.options = options;
    this.behavior = behavior; this.resumePayload = resumePayload; this.restoreState = restoreState;
  }
  emitProgress(bytesWritten: number, totalBytes: number) {
    this.options.onProgress?.({ bytesWritten, totalBytes });
  }
  async downloadAsync(): Promise<unknown | null> {
    this.state = "active";
    if (this.behavior === "network-error") {
      this.fs.parts.set(this.key, bytes(1, 2, 3, 4, 5, 6));
      this.state = "error";
      throw new Error("Network connection reset");
    }
    if (this.behavior === "complete") {
      const full = bytes(1, 2, 3, 4, 5, 6, 7, 8);
      this.fs.parts.set(this.key, full);
      this.state = "completed";
      return { size: full.length };
    }
    this.options.onProgress?.({ bytesWritten: 4, totalBytes: 8 });
    return new Promise((resolve) => { this.settle = resolve; });
  }
  async resumeAsync(): Promise<unknown | null> {
    this.state = "active";
    if (this.behavior === "resume-error") {
      this.state = "error";
      throw new Error("HTTP 416");
    }
    if (this.behavior === "resume-complete") {
      const full = bytes(1, 2, 3, 4, 5, 6, 7, 8);
      this.fs.parts.set(this.key, full);
      this.state = "completed";
      return { size: full.length };
    }
    return new Promise((resolve) => { this.settle = resolve; });
  }
  async pauseAsync() {
    assert.equal(this.state, "active");
    this.pauseCalls++;
    this.state = "paused";
    if (this.mode === "fresh") {
      if (this.fs.parts.get(this.key) == null) this.fs.parts.set(this.key, bytes(1, 2, 3, 4));
    }
    this.settle?.(null);
  }
  cancel() {
    this.cancelCalls++;
    if (["completed", "cancelled", "error"].includes(this.state)) return;
    this.state = "cancelled";
    this.settle?.(null);
  }
  savable(): PauseState {
    this.savableCalls++;
    assert.equal(this.state, "paused", "savable is paused-only");
    return {
      url: request.url,
      fileUri: this.fs.partUri(this.key),
      isDirectory: false,
      headers: undefined,
      resumeData: this.resumePayload
    };
  }
  release() { this.released = true; }
}

function harness(platform: "android" | "ios" = "android", behaviors: Behavior[] = ["pending"]) {
  const fs = new FakeFs();
  const tasks: FakeTask[] = [];
  const restored: PauseState[] = [];
  const probes: Array<Validator | null> = [];
  let createIndex = 0;
  let restoreIndex = 0;
  const deps: ResumeDeps = {
    platform, fs, maxBytes: 1024, backoffBytes: 2,
    createTask(url, key, options) {
      const behavior = behaviors[createIndex++] ?? "pending";
      const t = new FakeTask(fs, key, "fresh", options, behavior, platform === "android" ? String(fs.partSize(key)) : "opaque-ios-resume-data");
      tasks.push(t);
      return t;
    },
    restoreTask(state, options) {
      restored.push(state);
      const behavior = behaviors[createIndex++] ?? "resume-complete";
      const t = new FakeTask(fs, request.key, "restored", options, behavior, "opaque-restored-data", state);
      tasks.push(t);
      restoreIndex++;
      return t;
    },
    async probe() { return probes.length ? probes.shift()! : null; }
  };
  return { fs, tasks, restored, downloader: createResumableDownloader(deps), probes, get restoreCount() { return restoreIndex; } };
}

test("explicit cancel pauses once, saves only after paused, and retains a validated partial", async () => {
  const h = harness("android");
  const token = { cancelled: false, onCancel: undefined as (() => void) | undefined };
  const promise = h.downloader.download(request, undefined, token);
  await new Promise((r) => setImmediate(r));
  token.cancelled = true;
  token.onCancel?.();
  const out = await promise;
  assert.equal(out.kind, "cancelled");
  assert.equal(out.lifecycle, "paused");
  assert.equal(out.resumable, true);
  assert.equal(h.tasks[0].pauseCalls, 1);
  assert.equal(h.tasks[0].savableCalls, 1);
  assert.equal(h.downloader.partialBytes(request.key), 4);
  assert.equal(h.tasks[0].released, true);
});

test("savable is never called after a network error", async () => {
  const h = harness("android", ["network-error"]);
  const out = await h.downloader.download(request);
  assert.equal(out.kind, "error");
  assert.equal(out.resumable, true);
  assert.equal(h.tasks[0].state, "error");
  assert.equal(h.tasks[0].savableCalls, 0);
  assert.equal(h.downloader.partialBytes(request.key), 6);
});

test("Android process-relaunch recovery uses actual file length and backs off an unconfirmed tail", async () => {
  const h = harness("android", ["network-error", "resume-complete"]);
  const first = await h.downloader.download(request);
  assert.equal(first.kind, "error");
  let restoredState: PauseState | null = null;
  const relaunched = createResumableDownloader({
    platform: "android", fs: h.fs, maxBytes: 1024, backoffBytes: 2,
    createTask: (url, key, options) => new FakeTask(h.fs, key, "fresh", options, "complete"),
    restoreTask: (state, options) => {
      restoredState = state;
      const t = new FakeTask(h.fs, request.key, "restored", options, "resume-complete", "opaque-restored-data", state);
      h.tasks.push(t); return t;
    },
    probe: async () => ({ etag: '"v1"', lastModified: null })
  });
  const out = await relaunched.download(request);
  assert.equal(out.kind, "ok");
  assert.equal(out.resumed, true);
  assert.equal(h.tasks.at(-1)?.released, true);
  assert.equal(restoredState?.resumeData, "4", "unconfirmed tail is backed off from the on-disk length");
  assert.equal(parseResumeRecord(h.fs.readState(request.key, "main"))?.phase, "completed");
  // The resumed task is supplied a pause state with the native on-disk offset, backed off by 2 bytes.
  const rec = parseResumeRecord(h.fs.readState(request.key, "main"));
  assert.equal(rec?.offset, 8);
});

test("HTTP 416 on a restored Android task gets exactly one restart from byte zero", async () => {
  const h = harness("android", ["resume-error", "complete"]);
  h.fs.parts.set(request.key, bytes(1, 2, 3, 4, 5, 6));
  h.fs.saveRecord(request.key);
  const out = await h.downloader.download(request);
  assert.equal(out.kind, "ok");
  assert.equal(h.tasks.length, 2);
  assert.equal(h.tasks[0].state, "error");
  assert.equal(h.tasks[1].mode, "fresh");
});

test("validator mismatch discards the old partial and starts a fresh transfer", async () => {
  const h = harness("android", ["complete"]);
  h.fs.parts.set(request.key, bytes(1, 2, 3));
  h.fs.saveRecord(request.key, { offset: 3, validator: { etag: '"old"', lastModified: null } });
  h.probes.push({ etag: '"new"', lastModified: null }, null);
  const out = await h.downloader.download(request);
  assert.equal(out.kind, "ok");
  assert.equal(h.tasks.length, 1);
  assert.equal(h.tasks[0].mode, "fresh");
});

test("iOS pause stores opaque native resume data even though no destination partial file exists", async () => {
  const h = harness("ios");
  h.fs.removePart(request.key);
  const promise = h.downloader.download(request);
  await new Promise((r) => setImmediate(r));
  // The native iOS session owns the partial payload; the destination file is not created until completion.
  h.tasks[0].emitProgress(4, 8);
  await h.downloader.checkpoint();
  const out = await promise;
  assert.equal(out.kind, "cancelled");
  assert.equal(out.resumable, true);
  assert.equal(h.tasks[0].savableCalls, 1);
  const rec = parseResumeRecord(h.fs.readState(request.key, "main"));
  assert.equal(rec?.pause?.resumeData, "opaque-ios-resume-data");
  const next = createResumableDownloader({
    platform: "ios", fs: h.fs, maxBytes: 1024,
    createTask: (url, key, options) => new FakeTask(h.fs, key, "fresh", options, "complete"),
    restoreTask: (state, options) => {
      const t = new FakeTask(h.fs, request.key, "restored", options, "resume-complete", "opaque-restored-data", state);
      h.tasks.push(t); return t;
    },
    probe: async () => null
  });
  const resumed = await next.download(request);
  assert.equal(resumed.kind, "ok");
  assert.equal(resumed.resumed, true);
});

test("a failed resume-record write is never reported as resumable", async () => {
  const h = harness("android");
  h.fs.failWrites = true;
  const promise = h.downloader.download(request);
  await new Promise((r) => setImmediate(r));
  const tokenTask = h.tasks[0];
  // Directly pause as if the owner requested cancellation.
  // The task itself is reachable through the returned lifecycle only in this test harness; use the downloader checkpoint.
  await h.downloader.checkpoint();
  const out = await promise;
  assert.equal(out.kind, "cancelled");
  assert.equal(out.resumable, false);
  assert.equal(tokenTask.savableCalls, 1);
  assert.equal(h.downloader.partialBytes(request.key), 0);
});

test("background checkpoint is idempotent across repeated AppState transitions", async () => {
  const h = harness("android");
  const promise = h.downloader.download(request);
  await new Promise((r) => setImmediate(r));
  await Promise.all([h.downloader.checkpoint(), h.downloader.checkpoint(), h.downloader.checkpoint()]);
  const out = await promise;
  assert.equal(out.kind, "cancelled");
  assert.equal(h.tasks[0].pauseCalls, 1);
  assert.equal(h.tasks[0].savableCalls, 1);
});

test("discard waits for the native operation to settle before deleting partial/state files", async () => {
  const h = harness("android");
  const promise = h.downloader.download(request);
  await new Promise((r) => setImmediate(r));
  const removing = h.downloader.discard(request.key);
  const out = await promise;
  await removing;
  assert.equal(out.kind, "cancelled");
  assert.equal(h.tasks[0].cancelCalls, 1);
  assert.equal(h.fs.partSize(request.key), 0);
  assert.equal(h.fs.readState(request.key, "main"), null);
});

test("a new download requested during discard waits and does not deadlock", async () => {
  const h = harness("android", ["pending", "complete"]);
  const first = h.downloader.download(request);
  await new Promise((r) => setImmediate(r));
  const removing = h.downloader.discard(request.key);
  const second = h.downloader.download(request);
  await first;
  await removing;
  const out = await second;
  assert.equal(out.kind, "ok");
  assert.equal(h.tasks.length, 2);
});

test("duplicate download requests share one in-flight transfer", async () => {
  const h = harness("android");
  const a = h.downloader.download(request);
  await new Promise((r) => setImmediate(r));
  const b = h.downloader.download(request);
  assert.equal(h.tasks.length, 1);
  await h.downloader.checkpoint();
  const [ra, rb] = await Promise.all([a, b]);
  assert.equal(ra.kind, "cancelled");
  assert.equal(rb.kind, "cancelled");
});

test("a completed download remains completed even if cancellation arrives afterwards", async () => {
  const h = harness("android", ["complete"]);
  const token = { cancelled: false, onCancel: undefined as (() => void) | undefined };
  const out = await h.downloader.download(request, undefined, token);
  token.cancelled = true;
  token.onCancel?.();
  assert.equal(out.kind, "ok");
  assert.equal(h.downloader.lifecycle(request.key), "completed");
});

test("invalid URL and stale or corrupt metadata cannot be trusted", async () => {
  const h = harness("android", ["complete"]);
  h.fs.parts.set(request.key, bytes(1, 2, 3));
  h.fs.states.set(`${request.key}:main`, "{broken");
  const out = await h.downloader.download({ ...request, url: "http://not-https.test/file" });
  assert.equal(out.kind, "error");
  assert.equal(h.downloader.partialBytes(request.key), 0);
  assert.equal(parseResumeRecord("{broken"), null);
});

test("a temporary-slot record left by a crash is recovered ahead of an older main record", () => {
  const h = harness("android");
  h.fs.saveRecord(request.key, { savedAt: 10, offset: 2 });
  h.fs.parts.set(request.key, bytes(1, 2, 3, 4, 5, 6));
  const newer = {
    v: 1, key: request.key, url: request.url, expectedBytes: request.expectedBytes, binding: request.sha256,
    phase: "interrupted", offset: 5, validator: { etag: null, lastModified: null }, pause: null, platform: "android", savedAt: 20
  };
  h.fs.states.set(`${request.key}:tmp`, JSON.stringify(newer));
  assert.equal(h.downloader.partialBytes(request.key), 6);
});

test("a different expected SHA-256 never reuses an existing partial download", async () => {
  const h = harness("android", ["complete"]);
  h.fs.parts.set(request.key, bytes(1, 2, 3));
  h.fs.saveRecord(request.key, { offset: 3, binding: "b".repeat(64) });
  const out = await h.downloader.download({ ...request, sha256: "c".repeat(64) });
  assert.equal(out.kind, "ok");
  assert.equal(h.tasks.length, 1);
  assert.equal(h.tasks[0].mode, "fresh");
});

test("weak ETags are never used with If-Range; Last-Modified is the safe fallback", () => {
  assert.deepEqual(ifRangeHeader({ etag: 'W/"weak"', lastModified: "Wed, 21 Oct 2015 07:28:00 GMT" }), {
    "If-Range": "Wed, 21 Oct 2015 07:28:00 GMT"
  });
  assert.equal(ifRangeHeader({ etag: 'W/"weak"', lastModified: null }), undefined);
  assert.deepEqual(ifRangeHeader({ etag: '"strong"', lastModified: null }), { "If-Range": '"strong"' });
});
