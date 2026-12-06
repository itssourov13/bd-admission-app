import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Txt } from "@/components/ui";
import { useLang } from "@/i18n";
import { useTheme } from "@/settings";
import { fonts } from "@/theme";

type IconName = keyof typeof Ionicons.glyphMap;

/** Large title block shared by the root tabs (Library, Store, Profile): display title, one-line subtitle, optional trailing actions. */
export function TabHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View className="flex-row items-start gap-3 pt-5 pb-4">
      <View className="flex-1">
        <Txt font="display" weight="bold" className="text-ink-900 text-3xl leading-10" accessibilityRole="header">{title}</Txt>
        {subtitle ? <Txt className="text-ink-500 text-sm leading-6 mt-1">{subtitle}</Txt> : null}
      </View>
      {right ? <View className="flex-row items-center gap-1 pt-1 shrink-0">{right}</View> : null}
    </View>
  );
}

/** 44dp round icon button for header actions (refresh, manage ...). */
export function HeaderAction({ icon, label, onPress, disabled, children }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; children?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} hitSlop={6} className="w-11 h-11 rounded-full bg-surface border border-sand-200 items-center justify-center active:bg-sand-100">
      {children ?? <Ionicons name={icon} size={20} color={colors.ink900} />}
    </Pressable>
  );
}

/**
 * Header action with a VISIBLE text label (icon + word), 44dp tall. Used where an icon alone is not self-explanatory (Store refresh).
 * `busyLabel` replaces the label while `busy`; both share one minimum width so the header does not jump between states. The visible
 * text is also the accessible name (label-in-name), and a busy action is disabled and announced as busy.
 */
export function HeaderTextAction({ icon, label, busyLabel, busy = false, onPress, minWidth = 132 }: { icon: IconName; label: string; busyLabel: string; busy?: boolean; onPress: () => void; minWidth?: number }) {
  const { colors } = useTheme();
  const text = busy ? busyLabel : label;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      hitSlop={6}
      className={`h-11 flex-row items-center justify-center gap-2 rounded-full border px-4 ${busy ? "bg-sand-100 border-sand-200" : "bg-surface border-sand-200 active:bg-sand-100"}`}
      style={{ minWidth }}
    >
      {busy ? <ActivityIndicator size="small" color={colors.brand600} /> : <Ionicons name={icon} size={18} color={colors.brand700} />}
      <Txt weight="semibold" className={`text-sm ${busy ? "text-ink-500" : "text-brand-700"}`} numberOfLines={1}>{text}</Txt>
    </Pressable>
  );
}

/** Selectable filter pill with an optional leading icon. Selected = filled brand, unselected = outlined surface. */
export function FilterPill({ label, selected, onPress, icon }: { label: string; selected: boolean; onPress: () => void; icon?: IconName }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      className={`flex-row items-center gap-1.5 rounded-full px-3.5 py-2 border ${selected ? "bg-brand-600 border-brand-600" : "bg-surface border-sand-200 active:bg-sand-100"}`}
    >
      {icon ? <Ionicons name={icon} size={15} color={selected ? colors.white : colors.ink700} /> : null}
      <Txt weight="semibold" className={`text-sm ${selected ? "text-white" : "text-ink-700"}`}>{label}</Txt>
    </Pressable>
  );
}

/** Search box with a leading magnifier and a clear button; wraps the same 48dp field language as TextField. */
export function SearchField({ value, onChangeText, placeholder, accessibilityLabel, clearLabel }: { value: string; onChangeText: (v: string) => void; placeholder: string; accessibilityLabel: string; clearLabel: string }) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center gap-2 rounded-2xl bg-surface border border-sand-200 px-3.5" style={{ minHeight: 48 }}>
      <Ionicons name="search" size={18} color={colors.ink500} />
      <SearchInput value={value} onChangeText={onChangeText} placeholder={placeholder} accessibilityLabel={accessibilityLabel} />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel={clearLabel} onPress={() => onChangeText("")} hitSlop={10} className="active:opacity-70">
          <Ionicons name="close-circle" size={18} color={colors.ink400} />
        </Pressable>
      ) : null}
    </View>
  );
}

function SearchInput({ value, onChangeText, placeholder, accessibilityLabel }: { value: string; onChangeText: (v: string) => void; placeholder: string; accessibilityLabel: string }) {
  const { colors } = useTheme();
  const { lang } = useLang();
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.ink500}
      accessibilityLabel={accessibilityLabel}
      returnKeyType="search"
      autoCorrect={false}
      style={{ flex: 1, minHeight: 46, color: colors.ink900, fontSize: 15, fontFamily: lang === "bn" ? fonts.bengali : fonts.body }}
    />
  );
}
