import { Image } from "react-native";
import { BRAND } from "@/brand";
import { useTheme } from "@/settings";

// Two transparent marks from the same geometry (scripts/brand/generate-brand-assets.py): the light-surface mark is navy + emerald + gold,
// the dark-surface mark is white + mint + gold. The old single mark had near-white pages, which vanished on light surfaces.
const MARK_LIGHT = require("../../../assets/brand/logo-mark.png");
const MARK_DARK = require("../../../assets/brand/logo-mark-dark.png");

/** Locally bundled Admission brand mark; picks the variant that has contrast on the active theme. */
export function Logo({ size = 48 }: { size?: number }) {
  const { isDark } = useTheme();
  return <Image source={isDark ? MARK_DARK : MARK_LIGHT} style={{ width: size, height: size }} resizeMode="contain" accessibilityLabel={BRAND.name} />;
}
