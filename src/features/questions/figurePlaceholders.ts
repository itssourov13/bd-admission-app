/**
 * Source-capture figure markers such as `[IMAGE:AbCdEf.png]` are provenance for where an image sat in the captured page.
 * They are never learner-facing text: the real figure is rendered from `assetPaths`. Display-only; stored strings are
 * unchanged. A stem that is nothing but a marker displays as an empty string (the figure itself carries the question).
 */
const PLACEHOLDER = /\[IMAGE:[^\]\r\n]*\]/g;

export function hasFigurePlaceholder(text: string): boolean {
  return text.includes("[IMAGE:");
}

export function stripFigurePlaceholders(text: string): string {
  if (!hasFigurePlaceholder(text)) return text;
  return text.replace(PLACEHOLDER, " ").replace(/[ \t]{2,}/g, " ").replace(/^[ \t]+|[ \t]+$/gm, "").trim();
}
