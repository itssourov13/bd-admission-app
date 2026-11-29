import type { SqlDb } from "../db/types.ts";
import { parseCatalogueIndex, syncCatalogue, type CatalogueSyncReport } from "./bookCatalogue.ts";

export interface RemoteRefreshResult { ok: boolean; report: CatalogueSyncReport | null; rejected: number; error: string | null }

/** Fetches and applies a remote catalogue index. Invalid entries are skipped, a failed fetch changes nothing; never throws. */
export async function refreshRemoteCatalogue(db: SqlDb, url: string | null, fetchText: (url: string) => Promise<string>, now: number = Date.now()): Promise<RemoteRefreshResult> {
  if (!url) return { ok: false, report: null, rejected: 0, error: "No remote catalogue is configured." };
  try {
    const parsed = parseCatalogueIndex(await fetchText(url));
    const report = await syncCatalogue(db, parsed.entries, "remote", now);
    return { ok: true, report, rejected: parsed.rejected.length, error: null };
  } catch (e) {
    return { ok: false, report: null, rejected: 0, error: e instanceof Error ? e.message : String(e) };
  }
}
