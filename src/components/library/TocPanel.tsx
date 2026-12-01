import { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Screen, Txt } from "@/components/ui";
import { TextField } from "@/components/common/TextField";
import { EmptyView } from "@/components/common/StateViews";
import { initialExpanded, pageRangeLabel, visibleTocRows } from "@/features/library/toc";
import { localizedName } from "@/features/library/model";
import { useLang, useNum, useT } from "@/i18n";
import { useTheme } from "@/settings";
import type { UnitRow } from "@/types/domain";

interface Props {
  visible: boolean;
  units: UnitRow[];
  currentUnitId?: string | null;
  progress?: Map<string, { total: number; seen: number }>;
  onSelect: (unit: UnitRow) => void;
  onClose: () => void;
}

/** Expandable, filterable, data-driven table of contents; works for any hierarchy depth and vocabulary. */
export function TocPanel({ visible, units, currentUnitId, progress, onSelect, onClose }: Props) {
  const { colors } = useTheme();
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState<Set<string> | null>(null);
  const expanded = open ?? initialExpanded(units, currentUnitId);
  const rows = useMemo(() => visibleTocRows(units, expanded, filter), [units, expanded, filter]);
  const toggle = (id: string) => setOpen((cur) => { const next = new Set(cur ?? expanded); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} transparent={false}>
      <Screen edges={["top", "bottom"]}>
        <View className="flex-row items-center px-5 pb-3 gap-3">
          <Txt font="display" weight="bold" className="text-ink-900 text-xl flex-1">{t("reader.contents")}</Txt>
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} hitSlop={8} className="w-11 h-11 items-center justify-center rounded-full active:bg-sand-100">
            <Ionicons name="close" size={26} color={colors.ink900} />
          </Pressable>
        </View>
        <View className="px-5 pb-3">
          <TextField value={filter} onChangeText={setFilter} placeholder={t("reader.filterToc")} accessibilityLabel={t("reader.filterToc")} autoCorrect={false} autoCapitalize="none" clearButtonMode="while-editing" />
        </View>
        <FlatList
          data={rows}
          keyExtractor={(r) => r.unit.id}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, flexGrow: rows.length === 0 ? 1 : undefined }}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={24}
          windowSize={7}
          ListEmptyComponent={<EmptyView title={t("reader.tocEmpty")} />}
          renderItem={({ item: r }) => {
            const u = r.unit;
            const p = progress?.get(u.id);
            const pages = pageRangeLabel(u.pageStart, u.pageEnd);
            const current = u.id === currentUnitId;
            const title = localizedName(u.title, u.titleBn, lang);
            return (
              <View style={{ marginLeft: Math.min(u.depth, 4) * 14 }} className={`flex-row items-center rounded-2xl mb-1.5 ${current ? "bg-brand-100" : ""}`}>
                {r.hasChildren ? (
                  <Pressable accessibilityRole="button" accessibilityState={{ expanded: r.expanded }} accessibilityLabel={`${title}`} onPress={() => toggle(u.id)} hitSlop={6} className="w-11 h-11 items-center justify-center">
                    <Ionicons name={r.expanded ? "chevron-down" : "chevron-forward"} size={20} color={colors.ink700} />
                  </Pressable>
                ) : <View className="w-3" />}
                <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={() => onSelect(u)} className="flex-1 py-2.5 pr-3 min-h-[44px] justify-center">
                  <Txt weight={r.matched || u.depth === 0 ? "semibold" : "regular"} className="text-ink-900 text-sm leading-5">{title}</Txt>
                  <Txt className="text-ink-500 text-xs mt-0.5">
                    {[t("library.unitQuestions", { n: num(u.questionCount) }), pages ? t("reader.page", { n: pages }) : null, p && p.total > 0 && p.seen > 0 ? t("reader.questionsRead", { seen: num(p.seen), total: num(p.total) }) : null].filter(Boolean).join(" · ")}
                  </Txt>
                </Pressable>
              </View>
            );
          }}
        />
      </Screen>
    </Modal>
  );
}
