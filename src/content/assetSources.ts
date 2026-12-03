import { useSyncExternalStore } from "react";
import type { ImageSourcePropType } from "react-native";
import { storeAssetResolver } from "../services/store/dynamicAssets";

/**
 * Figure resolution for the UI: the ONLY production path. Figures are never bundled in the APK; the Store installs them as
 * content-addressed files in app-private storage and this resolves an asset path (question text / overlay placement) to that file URI.
 * A path that is not installed is returned with `source: null` so the caller shows a visible placeholder instead of silently dropping a
 * diagram the question depends on.
 */
export interface ResolvedAsset { path: string; source: ImageSourcePropType | null; /** Always true: every figure is a Store-installed file (its size is unknown until loaded). */ dynamic: boolean }

export function resolveAsset(path: string): ResolvedAsset {
  const installed = storeAssetResolver.resolve(path);
  return installed ? { path, source: installed, dynamic: true } : { path, source: null, dynamic: false };
}

export function resolveQuestionAssets(paths: readonly string[]): ResolvedAsset[] {
  return paths.map(resolveAsset);
}

/** Re-renders a component when Store figures are installed, removed, repaired or found unreadable. */
export function useAssetRevision(): number {
  return useSyncExternalStore(storeAssetResolver.subscribe, storeAssetResolver.getRevision, storeAssetResolver.getRevision);
}

/** An <Image> could not load this Store figure's file: show the placeholder instead of a blank frame. */
export function reportBrokenAsset(path: string): void {
  storeAssetResolver.markBroken(path);
}
