import { Children, Fragment, isValidElement, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Card } from "./Card";
import { IconTile, type IconTone } from "./IconTile";
import { Txt } from "./Text";
import { useTheme } from "@/settings";

type IconName = keyof typeof Ionicons.glyphMap;

/** Section title with an optional count pill and a trailing text action. One heading style for every list section. */
export function SectionHeader({ title, count, actionLabel, onAction, className = "" }: { title: string; count?: string; actionLabel?: string; onAction?: () => void; className?: string }) {
  return (
    <View className={`flex-row items-center gap-2 ${className}`}>
      <Txt font="display" weight="bold" className="text-ink-900 text-lg flex-1" accessibilityRole="header">{title}</Txt>
      {count ? (
        <View className="rounded-full bg-sand-100 px-2.5 py-0.5">
          <Txt weight="semibold" className="text-ink-700 text-xs">{count}</Txt>
        </View>
      ) : null}
      {actionLabel && onAction ? (
        <Pressable accessibilityRole="button" accessibilityLabel={actionLabel} onPress={onAction} hitSlop={10} className="active:opacity-70">
          <Txt weight="semibold" className="text-brand-700 text-sm">{actionLabel}</Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Inset grouped list: one card, hairline dividers inset past the icon tile. */
export function RowGroup({ children }: { children: ReactNode }) {
  const rows = Children.toArray(children).filter((c) => isValidElement(c));
  return (
    <Card className="overflow-hidden">
      {rows.map((row, i) => (
        <Fragment key={isValidElement(row) && row.key !== null ? String(row.key) : i}>
          {i > 0 ? <View className="h-px bg-sand-200 ml-[72px]" /> : null}
          {row}
        </Fragment>
      ))}
    </Card>
  );
}

export interface ListRowProps {
  icon: IconName;
  tone?: IconTone;
  title: string;
  subtitle?: string;
  /** Small trailing pill (a count, a status). */
  badge?: string;
  onPress: () => void;
  accessibilityLabel?: string;
}

/** Settings-style row: icon tile, title, optional hint, optional badge and a chevron. 64dp tall, full-row touch target. */
export function ListRow({ icon, tone = "brand", title, subtitle, badge, onPress, accessibilityLabel }: ListRowProps) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? title} onPress={onPress} className="flex-row items-center gap-3 px-4 py-3 min-h-[64px] active:bg-sand-100">
      <IconTile icon={icon} tone={tone} size={40} />
      <View className="flex-1">
        <Txt weight="semibold" className="text-ink-900 text-base leading-6">{title}</Txt>
        {subtitle ? <Txt className="text-ink-500 text-xs leading-5">{subtitle}</Txt> : null}
      </View>
      {badge ? (
        <View className="rounded-full bg-brand-100 px-2.5 py-0.5">
          <Txt weight="bold" className="text-brand-700 text-xs">{badge}</Txt>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={colors.ink400} />
    </Pressable>
  );
}
