// Runtime side of the dynamic figure overlay: reads the placements the Store installed (SQLite store_asset_overlays) for a set of question ids.
// Offline by construction: it only touches the local database; the figures themselves resolve through assetResolver from app-private storage.
import type { SqlDb } from "../../db/types.ts";
import type { QuestionAssetOverlay } from "../assetOverlay.ts";
import { listOverlayPlacements } from "../../repositories/store.ts";

const union = (a: readonly string[] | undefined, b: readonly string[] | undefined): string[] | undefined => {
  if (!a && !b) return undefined;
  return [...new Set([...(a ?? []), ...(b ?? [])])];
};

export function parsePlacement(json: string): QuestionAssetOverlay | null {
  try {
    const v = JSON.parse(json) as QuestionAssetOverlay;
    return v && typeof v === "object" ? v : null;
  } catch { return null; }
}

/** Overlay entries (question id -> placements) for the given ids. Unreadable rows are skipped, never thrown: a figure is optional, the question is not. */
export async function loadInstalledOverlays(db: SqlDb, questionIds: readonly string[]): Promise<Record<string, QuestionAssetOverlay>> {
  const out: Record<string, QuestionAssetOverlay> = {};
  if (questionIds.length === 0) return out;
  let rows: { questionId: string; json: string }[];
  try { rows = await listOverlayPlacements(db, questionIds); } catch { return out; }
  for (const r of rows) {
    const next = parsePlacement(r.json);
    if (!next) continue;
    const cur = out[r.questionId];
    if (!cur) { out[r.questionId] = next; continue; }
    const options: Record<string, string[]> = {};
    for (const src of [cur.optionAssetPaths ?? {}, next.optionAssetPaths ?? {}]) for (const [k, list] of Object.entries(src)) options[k] = union(options[k], list) ?? [];
    out[r.questionId] = {
      ...(union(cur.assetPaths, next.assetPaths) ? { assetPaths: union(cur.assetPaths, next.assetPaths)! } : {}),
      ...(Object.keys(options).length > 0 ? { optionAssetPaths: options } : {}),
      ...(union(cur.explanationAssetPaths, next.explanationAssetPaths) ? { explanationAssetPaths: union(cur.explanationAssetPaths, next.explanationAssetPaths)! } : {})
    };
  }
  return out;
}
