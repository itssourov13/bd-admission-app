import type { QuestionView } from "../types/domain.ts";

/**
 * Asset placement overlay for one question: bundled offline images attached to a question that was installed from a Library
 * package whose records carry no asset references (the ASPECT Master QB ZIP is JSON-only). Generated from
 * data/asset-overlays/*.json into src/content/questionAssetOverlays.ts by `pnpm question-assets:index`.
 *
 * Option placements are keyed by option id, never by array position.
 */
export interface QuestionAssetOverlay {
  assetPaths?: readonly string[];
  optionAssetPaths?: Readonly<Record<string, readonly string[]>>;
  explanationAssetPaths?: readonly string[];
}

const union = (own: readonly string[], extra: readonly string[] | undefined): string[] => {
  if (!extra || extra.length === 0) return own.slice();
  const out = own.slice();
  for (const path of extra) if (!out.includes(path)) out.push(path);
  return out;
};

/**
 * Returns `view` with overlay images appended after the record's own images (stem, matching option ids, explanation).
 * Only the three asset lists change: text, statuses, answer key, option identity/order and explanation stay untouched,
 * and nothing here depends on answer/content verification or the practice gate — visibility is independent of eligibility.
 * An overlay option id that the question does not have is ignored rather than attached to some other option.
 */
export function applyAssetOverlay(view: QuestionView, overlay: QuestionAssetOverlay | undefined): QuestionView {
  if (!overlay) return view;
  const byOption = overlay.optionAssetPaths ?? {};
  return {
    ...view,
    assetPaths: union(view.assetPaths, overlay.assetPaths),
    explanationAssetPaths: union(view.explanationAssetPaths, overlay.explanationAssetPaths),
    options: view.options.map((o) => (Object.prototype.hasOwnProperty.call(byOption, o.key) ? { ...o, assetPaths: union(o.assetPaths, byOption[o.key]) } : o))
  };
}

/** Applies a question-id keyed overlay map to every view (views without an overlay entry are returned unchanged). */
export function applyAssetOverlays(views: QuestionView[], overlays: Readonly<Record<string, QuestionAssetOverlay>>): QuestionView[] {
  return views.map((v) => (Object.prototype.hasOwnProperty.call(overlays, v.id) ? applyAssetOverlay(v, overlays[v.id]) : v));
}
