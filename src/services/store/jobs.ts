// Store job controller (docs/store/RUNTIME.md). ONE module-level controller owns every Store operation, so leaving a screen never abandons a
// download, and any screen re-attaches by subscribing to its state. Pure: the database, device adapters and clock are injected.
//
//  * One operation runs at a time (SQLite has one writer and the installer is per-offer atomic); further requests wait in a FIFO queue.
//  * Cancelling the running operation aborts its network transfer through an AbortSignal; the installer keeps verified objects, so the
//    offer is left resumable ("paused"), never half-visible. Cancelling a queued request just removes it.
//  * A finished operation always refreshes the dynamic asset index (so figures appear/disappear immediately) before subscribers are told.
import type { SqlDb } from "../../db/types.ts";
import { installOffer, removeOffer, syncCatalogue, type StoreDeps, type StoreProgress, type StoreResult } from "./installer.ts";

export type StoreOp = "install" | "remove";
/** What just changed, so housekeeping can be scoped: an operation touches one offer's files; a catalogue sync touches no files at all. */
export interface StoreChange { kind: "operation" | "catalogue"; offerId?: string }
export type JobPhase = StoreProgress["phase"] | "waiting" | "removing";

export interface ActiveJob {
  offerId: string;
  op: StoreOp;
  phase: JobPhase;
  done: number;
  total: number;
  bytesDone: number;
  bytesTotal: number;
  /** The student asked to stop; the transfer is winding down. */
  cancelling: boolean;
}

export interface OfferOutcome { ok: boolean; action: StoreResult["action"]; code?: string; message?: string; at: number }

export type CatalogueStatus = "unconfigured" | "idle" | "syncing" | "ok" | "offline" | "rejected";
export interface CatalogueState { status: CatalogueStatus; at: number | null; version: number | null; verified: boolean; error: string | null }

export interface StoreJobsState {
  active: ActiveJob | null;
  /** Offer ids waiting for the running operation to finish, in order. */
  queue: readonly string[];
  /** Latest finished result per offer (kept until dismissed or superseded). */
  outcomes: Readonly<Record<string, OfferOutcome>>;
  catalogue: CatalogueState;
  /** Bumps whenever installed content/offers may have changed (screens reload their SQLite queries on it). */
  dataRevision: number;
  /** Bumps on every change of anything above. */
  revision: number;
}

export interface JobsEnv {
  db(): SqlDb | null;
  /** True when a backend base URL is configured. */
  configured(): boolean;
  /** Fresh device dependencies for one operation (signal/onProgress are added by the controller). */
  deps(): StoreDeps;
  /** Called after any operation or catalogue sync: rebuild the asset index, re-check files. Must not throw. */
  afterChange?(db: SqlDb, change: StoreChange): Promise<void>;
  now?: () => number;
  progressIntervalMs?: number;
}

export interface StoreJobs {
  getState(): StoreJobsState;
  subscribe(listener: () => void): () => void;
  /** Install, update, resume or reinstall (the installer decides which from the offer's local state). */
  install(offerId: string): boolean;
  remove(offerId: string): boolean;
  /** Stops the offer's running transfer (resumable) or removes it from the queue. */
  cancel(offerId: string): void;
  dismiss(offerId: string): void;
  /** Re-fetches the catalogue. `minAgeMs` skips the request when the last successful sync is newer. Resolves once finished. */
  refreshCatalogue(opts?: { minAgeMs?: number }): Promise<CatalogueState>;
  /** Resolves when the queue and any catalogue sync are idle (tests, shutdown). */
  idle(): Promise<void>;
}

function without<T extends object>(obj: T, key: string): T {
  return Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key)) as T;
}

export function createStoreJobs(env: JobsEnv): StoreJobs {
  const clock = env.now ?? Date.now;
  const interval = env.progressIntervalMs ?? 120;
  let state: StoreJobsState = {
    active: null, queue: [], outcomes: {}, dataRevision: 0, revision: 0,
    catalogue: { status: env.configured() ? "idle" : "unconfigured", at: null, version: null, verified: false, error: null }
  };
  const listeners = new Set<() => void>();
  const pendingOps = new Map<string, StoreOp>();
  let lastEmit = 0;
  let controller: AbortController | null = null;
  let pumping: Promise<void> | null = null;
  let syncing: Promise<CatalogueState> | null = null;

  const emit = () => { for (const l of [...listeners]) { try { l(); } catch { /* a faulty subscriber must not break a job */ } } };
  const set = (patch: Partial<Omit<StoreJobsState, "revision">>, force = true) => {
    state = { ...state, ...patch, revision: state.revision + 1 };
    if (force) { lastEmit = clock(); emit(); return; }
    const at = clock();
    if (at - lastEmit >= interval) { lastEmit = at; emit(); }
  };
  const settle = async (db: SqlDb, change: StoreChange) => { try { await env.afterChange?.(db, change); } catch { /* housekeeping never fails an operation */ } };
  const withOutcome = (offerId: string, o: OfferOutcome) => ({ ...state.outcomes, [offerId]: o });

  async function run(offerId: string, op: StoreOp): Promise<void> {
    const db = env.db();
    if (!db) {
      set({ outcomes: withOutcome(offerId, { ok: false, action: op, code: "not_ready", message: "The app is still starting. Try again in a moment.", at: clock() }) });
      return;
    }
    controller = new AbortController();
    set({ active: { offerId, op, phase: op === "remove" ? "removing" : "manifest", done: 0, total: 0, bytesDone: 0, bytesTotal: 0, cancelling: false } });
    let result: StoreResult;
    try {
      const base = env.deps();
      const deps: StoreDeps = {
        ...base,
        signal: controller.signal,
        onProgress: (p) => {
          const cur = state.active;
          if (!cur || cur.offerId !== offerId) return;
          set({ active: { ...cur, phase: p.phase, done: p.done, total: p.total, bytesDone: p.bytesDone ?? cur.bytesDone, bytesTotal: p.bytesTotal ?? cur.bytesTotal } }, p.phase !== "downloading");
          base.onProgress?.(p);
        }
      };
      result = op === "remove" ? await removeOffer(db, offerId, deps) : await installOffer(db, offerId, deps);
    } catch (e) {
      result = { ok: false, offerId, action: op, code: "import_failed", message: e instanceof Error ? e.message : String(e) };
    }
    controller = null;
    await settle(db, { kind: "operation", offerId });
    set({
      active: null,
      // A stop requested by the student is not an error to show: the offer simply shows "paused / resume".
      outcomes: result.code === "cancelled" ? without(state.outcomes, offerId) : withOutcome(offerId, { ok: result.ok, action: result.action, ...(result.code ? { code: result.code } : {}), ...(result.message ? { message: result.message } : {}), at: clock() }),
      dataRevision: state.dataRevision + 1
    });
  }

  function pump(): Promise<void> {
    if (pumping) return pumping;
    pumping = (async () => {
      try {
        while (state.queue.length > 0) {
          const [next, ...rest] = state.queue;
          const op = pendingOps.get(next!) ?? "install";
          pendingOps.delete(next!);
          set({ queue: rest });
          await run(next!, op);
        }
      } finally { pumping = null; }
    })();
    return pumping;
  }

  const known = (offerId: string) => state.active?.offerId === offerId || state.queue.includes(offerId);
  const enqueue = (offerId: string, op: StoreOp): boolean => {
    if (known(offerId)) return false;
    pendingOps.set(offerId, op);
    set({ queue: [...state.queue, offerId], outcomes: without(state.outcomes, offerId) });
    void pump();
    return true;
  };

  return {
    getState: () => state,
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    install: (offerId) => enqueue(offerId, "install"),
    remove: (offerId) => enqueue(offerId, "remove"),

    cancel(offerId) {
      if (state.active?.offerId === offerId) {
        // A removal is one short database step and cannot be interrupted midway; only transfers can be stopped.
        if (state.active.op === "install" && !state.active.cancelling) {
          controller?.abort();
          set({ active: { ...state.active, cancelling: true } });
        }
        return;
      }
      if (state.queue.includes(offerId)) { pendingOps.delete(offerId); set({ queue: state.queue.filter((q) => q !== offerId) }); }
    },

    dismiss(offerId) {
      if (offerId in state.outcomes) set({ outcomes: without(state.outcomes, offerId) });
    },

    refreshCatalogue(opts) {
      if (!env.configured()) {
        if (state.catalogue.status !== "unconfigured") set({ catalogue: { ...state.catalogue, status: "unconfigured" } });
        return Promise.resolve(state.catalogue);
      }
      if (syncing) return syncing;
      if (opts?.minAgeMs && state.catalogue.status === "ok" && state.catalogue.at !== null && clock() - state.catalogue.at < opts.minAgeMs) return Promise.resolve(state.catalogue);
      const db = env.db();
      if (!db) return Promise.resolve(state.catalogue);
      set({ catalogue: { ...state.catalogue, status: "syncing", error: null } });
      syncing = (async () => {
        let next: CatalogueState;
        try {
          const r = await syncCatalogue(db, env.deps());
          next = r.ok
            ? { status: "ok", at: clock(), version: r.catalogueVersion, verified: r.verified, error: null }
            : { status: r.offline ? "offline" : "rejected", at: state.catalogue.at, version: r.catalogueVersion, verified: state.catalogue.verified, error: r.error ?? null };
        } catch (e) {
          next = { status: "offline", at: state.catalogue.at, version: state.catalogue.version, verified: state.catalogue.verified, error: e instanceof Error ? e.message : String(e) };
        }
        await settle(db, { kind: "catalogue" });
        set({ catalogue: next, dataRevision: state.dataRevision + 1 });
        syncing = null;
        return next;
      })();
      return syncing;
    },

    async idle() {
      while (pumping || syncing) await Promise.all([pumping, syncing].filter(Boolean));
    }
  };
}
