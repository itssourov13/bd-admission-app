/** Fallback and limits for figure layout, so tall formulas and wide circuits both stay readable and never collapse. */
export const DEFAULT_FIGURE_ASPECT = 16 / 9;
export const MIN_FIGURE_ASPECT = 0.3;
export const MAX_FIGURE_ASPECT = 5;

/** Role-specific maximum rendered heights (dp). Option figures sit inside a narrower, nested column. */
export const FIGURE_MAX_HEIGHT = { question: 360, explanation: 360, option: 160 } as const;
/** Small sources are enlarged at most this much, so tiny formulas stay crisp instead of being blown up to full width. */
export const FIGURE_MAX_UPSCALE = 3;

/** width/height of an image, clamped; falls back to a safe default when the intrinsic size is unknown. */
export function figureAspectRatio(width?: number | null, height?: number | null): number {
  if (!width || !height || !(width > 0) || !(height > 0)) return DEFAULT_FIGURE_ASPECT;
  return Math.min(MAX_FIGURE_ASPECT, Math.max(MIN_FIGURE_ASPECT, width / height));
}

export interface FigureFit {
  width: number;
  height: number;
  /** Rendered width / source width, or null when the source size is unknown. */
  scale: number | null;
}

function validDim(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

/**
 * Pure fit: s = min(availW / srcW, maxH / srcH), W = s*srcW, H = s*srcH. The source aspect ratio is preserved exactly
 * (no clamping, no stretching, no cropping), the result is never wider than `availableWidth` nor taller than
 * `maxHeight`, and enlargement is capped at `maxUpscale`. Unknown source dimensions fall back to a 16:9 frame that
 * still respects both limits. Dimensions are floored to whole dp so rounding can never push a frame past its parent.
 */
export function fitFigure(
  sourceWidth: number | null | undefined,
  sourceHeight: number | null | undefined,
  availableWidth: number,
  maxHeight: number,
  maxUpscale: number = FIGURE_MAX_UPSCALE
): FigureFit {
  const availW = validDim(availableWidth) ? availableWidth : 1;
  const maxH = validDim(maxHeight) ? maxHeight : 1;
  if (!validDim(sourceWidth) || !validDim(sourceHeight)) {
    const width = Math.max(1, Math.floor(Math.min(availW, maxH * DEFAULT_FIGURE_ASPECT)));
    return { width, height: Math.max(1, Math.floor(width / DEFAULT_FIGURE_ASPECT)), scale: null };
  }
  const upscale = validDim(maxUpscale) ? maxUpscale : 1;
  const s = Math.min(availW / sourceWidth, maxH / sourceHeight, upscale);
  const width = Math.max(1, Math.min(Math.floor(availW), Math.floor(s * sourceWidth)));
  const height = Math.max(1, Math.min(Math.floor(maxH), Math.floor(width * sourceHeight / sourceWidth)));
  return { width, height, scale: width / sourceWidth };
}
