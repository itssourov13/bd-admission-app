// What the Store does about figures after an install/remove (pure over SqlDb + storage; runtime.ts wires the device pieces).
//
// Before: every operation re-checked the files of EVERY installed offer and then re-statted every figure again to rebuild the index
// (two full passes of synchronous native calls on the JS thread), and a catalogue sync did the same although it changes no file.
// Now: the check covers only the offers the operation can affect, a figure shared by several of them is checked once, and the index
// rebuild reuses every entry that was already verified. Content integrity is unchanged because
//  - the scope includes every offer that shares a figure with the operated one (finishing one offer can complete another);
//  - a completeness change, a figure file found missing (even in an offer that was ALREADY incomplete, where no status flips), a failed
//    check, and the startup/audit paths all trigger a FULL rebuild with fresh file checks.
import type { SqlDb } from "../../db/types.ts";
import * as store from "../../repositories/store.ts";
import type { DiskObjectStorage } from "./objectStorage.ts";
import type { DynamicAssetEntry } from "./assetResolver.ts";
import { loadAssetIndex, sameAssetIndex } from "./housekeeping.ts";
import { inspectAssets } from "./installer.ts";
import type { StoreChange } from "./jobs.ts";

export interface AssetIndexRefresherDeps {
  storage: DiskObjectStorage;
  /** Publishes the index to the resolver (only called when it really changed). */
  apply(entries: readonly DynamicAssetEntry[]): void;
}

export interface AfterOperationReport {
  /** Offers whose files were examined. */
  checked: string[];
  /** Offers whose figure completeness changed (status transitions only). */
  changed: string[];
  /** Figure files (SHA-256) the check found absent. Independent of `changed`: it is what makes a rebuild necessary without a status flip. */
  missing: string[];
  /** The index was rebuilt with fresh stats for every figure (otherwise only new figures were stat'd). */
  full: boolean;
  /** The resolver received a new index. */
  applied: boolean;
}

export function createAssetIndexRefresher(deps: AssetIndexRefresherDeps) {
  let current: DynamicAssetEntry[] | null = null;

  /** Rebuilds the index. `full` (default) stats every figure; otherwise verified entries are reused. */
  async function rebuild(db: SqlDb, opts: { full?: boolean } = {}): Promise<boolean> {
    const full = opts.full !== false || current === null;
    const next = await loadAssetIndex(db, deps.storage, full ? {} : { reuse: current! });
    if (sameAssetIndex(current, next)) return false;
    current = next;
    deps.apply(next);
    return true;
  }

  /** After an install/remove of one offer. */
  async function afterOperation(db: SqlDb, offerId: string | undefined): Promise<AfterOperationReport> {
    const scope = offerId ? await store.offersSharingAssets(db, [offerId]) : undefined;
    let changed: string[] = [];
    let missing: string[] = [];
    let checkedOk = true;
    try { ({ changed, missing } = await inspectAssets(db, { storage: deps.storage }, scope ? { offerIds: scope } : {})); } catch { checkedOk = false; }
    // The files an offer owns can only have changed if the check failed, a completeness verdict changed, or a figure file was found
    // missing. The last one is NOT implied by the second: an offer that is already `incomplete` loses another figure with no status flip,
    // and an incremental rebuild would keep serving the old verified entry. Trust nothing then.
    const full = !checkedOk || changed.length > 0 || missing.length > 0;
    const applied = await rebuild(db, { full });
    return { checked: scope ?? [], changed, missing, full, applied };
  }

  return { rebuild, afterOperation, current: () => current };
}

/**
 * What the Store does about figures after ANY change (the body of runtime.ts `afterChange`, kept here so tests and the benchmark exercise the
 * real decision instead of a copy). An operation checks its scope and refreshes the index; a catalogue sync changes offer metadata only, so
 * it touches no file and does not rebuild the index. `after` runs for both (brand refresh, warm-up scheduling).
 */
export function createStoreChangeHandler(refresher: Pick<ReturnType<typeof createAssetIndexRefresher>, "afterOperation">, hooks: { after?: (db: SqlDb) => Promise<void> | void } = {}) {
  return async (db: SqlDb, change: StoreChange): Promise<void> => {
    if (change.kind === "operation") await refresher.afterOperation(db, change.offerId).catch(() => undefined);
    await hooks.after?.(db);
  };
}
