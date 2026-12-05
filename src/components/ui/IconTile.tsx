import { View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/settings";

type IconName = keyof typeof Ionicons.glyphMap;
export type IconTone = "brand" | "gold" | "neutral" | "navy";

export interface IconTileProps {
  icon: IconName;
  tone?: IconTone;
  size?: number;
  /** Solid gradient fill with a white glyph instead of the soft tint. */
  solid?: boolean;
}

/**
 * Rounded icon tile used by rows, shortcuts and cards, so every icon container in the app shares one shape and palette.
 * Decorative: hidden from assistive tech because the row/card that hosts it always carries the text label.
 */
export function IconTile({ icon, tone = "brand", size = 44, solid = false }: IconTileProps) {
  const { colors } = useTheme();
  const radius = Math.round(size * 0.32);
  const glyph = Math.round(size * 0.52);
  if (solid) {
    const stops: Record<IconTone, readonly [string, string]> = {
      brand: [colors.brand500, colors.brand800],
      gold: [colors.gold400, colors.gold500],
      neutral: [colors.navy800, colors.navy900],
      navy: [colors.navy800, colors.navy900]
    };
    // Gold fills carry a navy glyph (white on gold is under 3:1); everything else carries white.
    const fg = tone === "gold" ? colors.navy900 : colors.white;
    return (
      <LinearGradient colors={stops[tone]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: radius, alignItems: "center", justifyContent: "center" }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Ionicons name={icon} size={glyph} color={fg} />
      </LinearGradient>
    );
  }
  const soft: Record<IconTone, { bg: string; fg: string }> = {
    brand: { bg: colors.brand100, fg: colors.brand700 },
    gold: { bg: colors.gold100, fg: colors.gold700 },
    neutral: { bg: colors.sand100, fg: colors.ink700 },
    navy: { bg: colors.sand100, fg: colors.ink900 }
  };
  const { bg, fg } = soft[tone];
  return (
    <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: bg, alignItems: "center", justifyContent: "center" }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Ionicons name={icon} size={glyph} color={fg} />
    </View>
  );
}
