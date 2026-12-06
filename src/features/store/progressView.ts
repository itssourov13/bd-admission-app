// Presentation model for a running Store operation. The weighted overall fraction (offerModel.overallFraction) and the download byte counter
// measure DIFFERENT things on purpose: the first is the whole install (check -> download -> verify -> add -> finish), the second is the
// download step only. This module turns one job snapshot into labelled, non-contradictory parts so the screen can say which is which.
// Pure (no React Native, no i18n): the component supplies the strings.
import type { OfferProgress } from "./offerModel.ts";

/** The ordered stages of an install/update, in the order they run. These are the "Step n of N" steps. */
export const PROGRESS_STEPS = ["manifest", "downloading", "verifying", "importing", "finishing"] as const;
export type ProgressStep = (typeof PROGRESS_STEPS)[number];

export type DownloadLine =
  /** The download step is running: bytes of the download only, with the download-only percentage. */
  | { kind: "active"; bytesDone: number; bytesTotal: number; percent: number }
  /** The download step is finished; shows how much was fetched so the size stays visible through verification/install. */
  | { kind: "done"; bytesTotal: number }
  /** Download step running but sizes are unknown: whole-file counter. */
  | { kind: "files"; done: number; total: number };

export interface ProgressPresentation {
  /** Whole-operation percent (0-100); null while the amount of work is unknown. */
  overallPercent: number | null;
  /** 1-based stage position, or null for waiting/removal where stages do not apply. */
  step: { index: number; total: number } | null;
  /** Download-only facts (never the overall percentage). */
  download: DownloadLine | null;
  /** Progress inside the current verify/add step, when that step reports a total. */
  stepPercent: number | null;
}

const pct = (done: number, total: number): number => (total > 0 && Number.isFinite(done) ? Math.round(Math.min(1, Math.max(0, done / total)) * 100) : 0);

export function presentProgress(p: Pick<OfferProgress, "op" | "phase" | "fraction" | "done" | "total" | "bytesDone" | "bytesTotal">): ProgressPresentation {
  const overallPercent = p.fraction === null ? null : Math.round(Math.min(1, Math.max(0, p.fraction)) * 100);
  if (p.op === "remove") return { overallPercent, step: null, download: null, stepPercent: null };
  const idx = (PROGRESS_STEPS as readonly string[]).indexOf(p.phase);
  const step = idx >= 0 ? { index: idx + 1, total: PROGRESS_STEPS.length } : null;

  let download: DownloadLine | null = null;
  let stepPercent: number | null = null;
  if (p.phase === "downloading") {
    if (p.bytesTotal > 0) download = { kind: "active", bytesDone: Math.min(Math.max(p.bytesDone, 0), p.bytesTotal), bytesTotal: p.bytesTotal, percent: pct(p.bytesDone, p.bytesTotal) };
    else if (p.total > 0) download = { kind: "files", done: Math.min(p.done, p.total), total: p.total };
  } else if (p.phase === "verifying" || p.phase === "importing" || p.phase === "finishing") {
    if (p.bytesTotal > 0) download = { kind: "done", bytesTotal: p.bytesTotal };
    if (p.phase !== "finishing" && p.total > 0) stepPercent = pct(p.done, p.total);
  }
  return { overallPercent, step, download, stepPercent };
}
