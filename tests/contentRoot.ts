// Production content lives in the external content repository (see scripts/lib/content-root.mjs). Tests that exercise real content
// resolve it through CONTENT_ROOT or the sibling bd-admission-content checkout.
import { contentDataPath, hasContentRoot, requireContentRoot } from "../scripts/lib/content-root.mjs";

export const HAS_CONTENT_ROOT: boolean = hasContentRoot();
export const contentRoot = (): string => requireContentRoot();
/** contentData("question-packs", "du-a-2024-2025.json") -> <contentRoot>/data/question-packs/du-a-2024-2025.json */
export const contentData = (...parts: string[]): string => contentDataPath(...parts);
