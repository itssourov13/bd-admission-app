// Pure render-lifecycle model for a Store-delivered logo (no React Native, unit-tested). A university/publisher mark has exactly one
// visible layer at any time:
//   loading -> the monogram fallback only (the artwork is mounted invisibly so it can decode)
//   ready   -> the white logo plate + artwork only (the monogram is REMOVED, never left underneath transparent pixels)
//   failed  -> the monogram fallback only (terminal until the registry is replaced)
// The earlier implementation kept the monogram mounted under the artwork forever, so every transparent PNG/SVG showed the fallback's
// letters through its own transparency.

export type LogoPhase = "loading" | "ready" | "failed";
export type LogoEvent = "loaded" | "failed";

export function nextLogoPhase(phase: LogoPhase, event: LogoEvent): LogoPhase {
  if (phase === "failed") return "failed"; // terminal: a late "loaded" must not resurrect a broken file
  if (event === "failed") return "failed";
  return "ready";
}

/** The monogram is drawn while the artwork is loading or unusable, and never once the artwork is visible. */
export const showsFallback = (phase: LogoPhase): boolean => phase !== "ready";
/** The white plate + artwork are visible only once the artwork has actually loaded. */
export const showsArtwork = (phase: LogoPhase): boolean => phase === "ready";

// Logo files are content-addressed and immutable, so a file that loaded once is known-good for the rest of the session: list rows that
// re-mount (scrolling, tab switches) start in `ready` and never flash the monogram again.
const loadedHashes = new Set<string>();
export const rememberLogoLoaded = (sha256: string): void => { loadedHashes.add(sha256); };
export const forgetLoadedLogo = (sha256: string): void => { loadedHashes.delete(sha256); };
export const initialLogoPhase = (sha256: string): LogoPhase => (loadedHashes.has(sha256) ? "ready" : "loading");
/** Test seam. */
export const resetLoadedLogos = (): void => { loadedHashes.clear(); };
