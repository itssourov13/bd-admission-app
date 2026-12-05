import type { ReactNode } from "react";
import { Image, View } from "react-native";
import type { LogoAsset } from "@/features/branding/logoAsset";
import { markBrandLogoBroken } from "@/features/branding/brandState";
import { StoredSvg } from "./StoredSvg";

/**
 * Renders only a Store-delivered, hash-verified brand asset. The monogram stays visible underneath while a file is loading and becomes
 * the fallback after a decode/read/safety failure. No university or publisher logo artwork is included in the application bundle.
 */
export function BrandLogo({ asset, size = 48, label, fallback }: { asset?: LogoAsset; size?: number; label: string; fallback: ReactNode }) {
  const radius = Math.round(size * 0.3);
  if (!asset) return <>{fallback}</>;
  const inner = Math.round(size * 0.8);
  return (
    <View
      style={{ width: size, height: size, borderRadius: radius, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", overflow: "hidden" }}
      accessible accessibilityRole="image" accessibilityLabel={label}
    >
      <View style={{ width: size, height: size }}>{fallback}</View>
      {asset.ext === "svg"
        ? <View pointerEvents="none" style={{ position: "absolute", width: inner, height: inner }}><StoredSvg uri={asset.uri} sha256={asset.sha256} size={inner} /></View>
        : <Image source={{ uri: asset.uri }} style={{ position: "absolute", width: inner, height: inner }} resizeMode="contain" accessibilityElementsHidden importantForAccessibility="no" onError={() => markBrandLogoBroken(asset.sha256)} />}
    </View>
  );
}
