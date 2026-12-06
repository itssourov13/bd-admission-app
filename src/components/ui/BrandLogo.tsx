import { useCallback, useState, type ReactNode } from "react";
import { Image, View } from "react-native";
import type { LogoAsset } from "@/features/branding/logoAsset";
import { markBrandLogoBroken } from "@/features/branding/brandState";
import { forgetLoadedLogo, initialLogoPhase, nextLogoPhase, rememberLogoLoaded, showsArtwork, showsFallback } from "@/features/branding/logoPhase";
import { useTheme } from "@/settings";
import { StoredSvg } from "./StoredSvg";

/**
 * Renders only a Store-delivered, hash-verified brand asset, and exactly one visual state at a time (see logoPhase.ts):
 * the monogram while the file loads or when it is unusable, and the white logo plate + artwork once it has loaded. The monogram is
 * unmounted after a successful load, so transparent PNG/WebP/SVG artwork never shows fallback letters through itself.
 * No university or publisher logo artwork is included in the application bundle.
 */
export function BrandLogo({ asset, size = 48, label, fallback }: { asset?: LogoAsset; size?: number; label: string; fallback: ReactNode }) {
  if (!asset) return <>{fallback}</>;
  // Keyed by file hash: a replaced registry/logo starts its own lifecycle instead of inheriting the previous file's phase.
  return <LoadedBrandLogo key={asset.sha256} asset={asset} size={size} label={label} fallback={fallback} />;
}

function LoadedBrandLogo({ asset, size, label, fallback }: { asset: LogoAsset; size: number; label: string; fallback: ReactNode }) {
  const { colors } = useTheme();
  const [phase, setPhase] = useState(() => initialLogoPhase(asset.sha256));
  const { sha256 } = asset;
  const onLoaded = useCallback(() => { rememberLogoLoaded(sha256); setPhase((p) => nextLogoPhase(p, "loaded")); }, [sha256]);
  const onFailed = useCallback(() => { forgetLoadedLogo(sha256); setPhase((p) => nextLogoPhase(p, "failed")); markBrandLogoBroken(sha256); }, [sha256]);

  const radius = Math.round(size * 0.3);
  const inner = Math.round(size * 0.78);
  const artworkVisible = showsArtwork(phase);
  return (
    <View style={{ width: size, height: size }} accessible accessibilityRole="image" accessibilityLabel={label}>
      {showsFallback(phase) ? <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{fallback}</View> : null}
      {/* White plate: marks are drawn for white paper, so they stay legible in dark theme. The hairline keeps its edge on white cards. */}
      {artworkVisible ? <View pointerEvents="none" style={{ position: "absolute", width: size, height: size, borderRadius: radius, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: colors.sand200 }} /> : null}
      <View pointerEvents="none" style={{ position: "absolute", width: size, height: size, alignItems: "center", justifyContent: "center", opacity: artworkVisible ? 1 : 0 }}>
        {asset.ext === "svg"
          ? <StoredSvg uri={asset.uri} sha256={asset.sha256} size={inner} onReady={onLoaded} />
          : <Image source={{ uri: asset.uri }} style={{ width: inner, height: inner }} resizeMode="contain" fadeDuration={0} accessibilityElementsHidden importantForAccessibility="no" onLoad={onLoaded} onError={onFailed} />}
      </View>
    </View>
  );
}
