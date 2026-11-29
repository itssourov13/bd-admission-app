import { View } from "react-native";

/** Determinate progress bar (the fill is clamped to 0..1) with an accessible value. */
export function ProgressBar({ fraction, label }: { fraction: number; label: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: pct }} className="h-2.5 rounded-full bg-sand-100 overflow-hidden">
      <View className="h-2.5 rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
    </View>
  );
}
