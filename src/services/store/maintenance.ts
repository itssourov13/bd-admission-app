// Startup maintenance for the Store: recover interrupted operations, then adopt content an older build already imported.
// Pure (no React Native): the app passes the generated map and its bundle policy.
//
// Failure semantics: the two steps are independent. A failure in one never prevents the other, and nothing is thrown for a recoverable
// problem: existing content must keep opening. Every failure is returned in `errors` (the startup counts it as `store.maintenance.failed`)
// and is retried automatically on the next launch, because both steps are idempotent and write nothing for an offer they could not finish.
import type { SqlDb } from "../../db/types.ts";
import { adoptLegacyBundle, type AdoptionResult, type LegacyOfferEntry } from "./adoption.ts";
import { recoverInterrupted } from "./installer.ts";

export interface MaintenanceError { step: "recover" | "adopt"; offerId?: string; message: string }
export interface MaintenanceResult { adoption: AdoptionResult | null; recovered: string[]; errors: MaintenanceError[] }

const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export async function runStoreMaintenance(db: SqlDb, opts: { map: readonly LegacyOfferEntry[]; figuresBundled: boolean; now?: number }): Promise<MaintenanceResult> {
  const now = opts.now ?? Date.now();
  const errors: MaintenanceError[] = [];
  let recovered: string[] = [];
  let adoption: AdoptionResult | null = null;
  try { recovered = await recoverInterrupted(db, now); }
  catch (e) { errors.push({ step: "recover", message: msg(e) }); }
  try {
    adoption = await adoptLegacyBundle(db, opts.map, { now, figuresBundled: opts.figuresBundled });
    for (const f of adoption.failed) errors.push({ step: "adopt", offerId: f.offerId, message: f.message });
  } catch (e) { errors.push({ step: "adopt", message: msg(e) }); }
  return { adoption, recovered, errors };
}
