/**
 * Source-capture figure markers are provenance for where an image sat in the captured page. They are never
 * learner-facing text. Display-only; stored strings are unchanged.
 *
 *   - `[IMAGE:AbCdEf.png]` (file reference): the real figure is rendered from `assetPaths`; the marker is dropped. A stem
 *     that is nothing but a marker displays as an empty string (the figure itself carries the question).
 *   - `[image: benzene ring-COOH]` (written description of a figure that has no bundled file): never shown as ordinary
 *     text. `splitFigureText` returns the description separately so the UI can show it as a labelled "figure
 *     description" fallback instead of a bracketed capture marker that reads like an answer.
 */
const PLACEHOLDER = /\[IMAGE:[^\]\r\n]*\]/g;
const ANY_MARKER = /\[image:[ \t]*([^\]\r\n]*?)[ \t]*\]/gi;
const FILE_REF = /^[^\s\]]+\.(?:png|jpe?g|webp|gif|svg)$/i;

export function hasFigurePlaceholder(text: string): boolean {
  return text.includes("[IMAGE:");
}

export function stripFigurePlaceholders(text: string): string {
  if (!hasFigurePlaceholder(text)) return text;
  return text.replace(PLACEHOLDER, " ").replace(/[ \t]{2,}/g, " ").replace(/^[ \t]+|[ \t]+$/gm, "").trim();
}

export interface SplitFigureText {
  /** Text with every capture marker and described-figure marker removed (whitespace tidied). */
  text: string;
  /** Written descriptions of figures that had no file, in source order. Empty for ordinary text. */
  descriptions: string[];
}

export function splitFigureText(text: string): SplitFigureText {
  if (!/\[image:/i.test(text)) return { text, descriptions: [] };
  const descriptions: string[] = [];
  const stripped = text.replace(ANY_MARKER, (_m, body: string) => {
    const d = body.trim();
    if (d !== "" && !FILE_REF.test(d)) descriptions.push(d);
    return " ";
  });
  return { text: stripped.replace(/[ \t]{2,}/g, " ").replace(/^[ \t]+|[ \t]+$/gm, "").trim(), descriptions };
}
