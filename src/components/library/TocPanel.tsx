import { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Screen, Txt } from "@/components/ui";
import { TextField } from "@/components/common/TextField";
import { EmptyView } from "@/components/common/StateViews";
import { initialExpanded, pageRangeLabel, tocBodyAction, tocIndentLevel, toggleExpanded, visibleTocRows, type TocRow } from "@/features/library/toc";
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

const INDENT_PER_LEVEL = 14;
/** Fixed leading slot so titles line up at every level whether the row is expandable or not. */
const LEAD_SIZE = 32;

/**
 * Expandable, filterable, data-driven table of contents; works for any hierarchy depth and vocabulary.
 *
 * Interaction model (one rule for every row, see `tocBodyAction`):
 * - A row with nested content: tapping the row expands/collapses it. A separate, labelled "Open" button reads it.
 * - A leaf row: tapping the row opens it (arrow on the right).
 * A chevron always means "expand"; an arrow always means "go to the reader".
 */
export function TocPanel({ visible, units, currentUnitId, progress, onSelect, onClose }: Props) {
  const { colors } = useTheme();
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState<Set<string> | null>(null);
  const expanded = open ?? initialExpanded(units, currentUnitId);
  const rows = useMemo(() => visibleTocRows(units, expanded, filter), [units, expanded, filter]);
  const toggle = (id: string) => setOpen((cur) => toggleExpanded(cur ?? expanded, id));
  const showLegend = !filter.trim() && rows.some((r) => r.hasChildren);

  const renderRow = (r: TocRow) => {
    const u = r.unit;
    const p = progress?.get(u.id);
    const pages = pageRangeLabel(u.pageStart, u.pageEnd);
    const current = u.id === currentUnitId;
    const title = localizedName(u.title, u.titleBn, lang);
    const branch = tocBodyAction(r) === "toggle";
    const sections = r.childCount === 1 ? t("reader.tocSectionOne") : t("reader.tocSections", { n: num(r.childCount) });
    const meta = [
      branch ? sections : null,
      t("library.unitQuestions", { n: num(u.questionCount) }),
      pages ? t("reader.page", { n: pages }) : null,
      p && p.total > 0 && p.seen > 0 ? t("reader.questionsRead", { seen: num(p.seen), total: num(p.total) }) : null
    ].filter(Boolean).join(" · ");
    const rowBg = current ? "bg-brand-100" : branch && r.expanded ? "bg-sand-100" : "";

    const body = (
      <>
        <View style={{ width: LEAD_SIZE, height: LEAD_SIZE }} className={`items-center justify-center rounded-full ${branch ? "bg-sand-200" : ""}`}>
          {branch ? (
            <Ionicons name={r.expanded ? "chevron-down" : "chevron-forward"} size={18} color={colors.ink900} />
          ) : (
            <Ionicons name="document-text-outline" size={18} color={colors.ink500} />
          )}
        </View>
        <View className="flex-1 py-2.5 px-2.5 justify-center">
          <Txt weight={r.matched || u.depth === 0 || branch ? "semibold" : "regular"} className="text-ink-900 text-[15px] leading-6">{title}</Txt>
          <Txt className="text-ink-500 text-xs leading-4 mt-0.5">{meta}</Txt>
        </View>
      </>
    );

    return (
      <View style={{ marginLeft: tocIndentLevel(u.depth) * INDENT_PER_LEVEL }} className={`flex-row items-center rounded-2xl mb-1.5 pl-1.5 ${rowBg}`}>
        {current ? <View pointerEvents="none" className="absolute left-0 top-2 bottom-2 w-1 rounded-full bg-brand-600" /> : null}
        {branch ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: r.expanded, selected: current }}
              accessibilityHint={r.expanded ? t("reader.tocCollapseHint") : t("reader.tocExpandHint")}
              onPress={() => toggle(u.id)}
              className="flex-1 flex-row items-center min-h-[56px] rounded-2xl active:bg-sand-200"
            >
              {body}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("reader.tocOpenA11y", { title })}
              accessibilityHint={t("reader.tocOpenHint")}
              onPress={() => onSelect(u)}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              style={{ minHeight: 40, minWidth: 44 }}
              className="flex-row items-center justify-center gap-1 rounded-full border border-outline bg-surface px-3 mx-1.5 active:bg-sand-200"
            >
              <Txt weight="semibold" className="text-ink-900 text-xs">{t("reader.tocOpen")}</Txt>
              <Ionicons name="arrow-forward" size={14} color={colors.ink900} />
            </Pressable>
          </>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: current }}
            accessibilityHint={t("reader.tocOpenHint")}
            onPress={() => onSelect(u)}
            className="flex-1 flex-row items-center min-h-[56px] rounded-2xl active:bg-sand-200"
          >
            {body}
            <View className="pr-3">
              <Ionicons name="arrow-forward" size={16} color={colors.ink500} />
            </View>
          </Pressable>
        )}
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} transparent={false}>
      <Screen edges={["top", "bottom"]}>
        <View className="flex-row items-center px-5 pb-3 gap-3">
          <Txt font="display" weight="bold" className="text-ink-900 text-xl flex-1">{t("reader.contents")}</Txt>
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} hitSlop={8} className="w-11 h-11 items-center justify-center rounded-full active:bg-sand-100">
            <Ionicons name="close" size={26} color={colors.ink900} />
          </Pressable>
        </View>
        <View className="px-5 pb-2">
          <TextField value={filter} onChangeText={setFilter} placeholder={t("reader.filterToc")} accessibilityLabel={t("reader.filterToc")} autoCorrect={false} autoCapitalize="none" clearButtonMode="while-editing" />
        </View>
        {showLegend ? <Txt className="text-ink-500 text-xs leading-4 px-5 pb-2">{t("reader.tocLegend")}</Txt> : null}
        <FlatList
          data={rows}
          keyExtractor={(r) => r.unit.id}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 40, flexGrow: rows.length === 0 ? 1 : undefined }}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={24}
          windowSize={7}
          ListEmptyComponent={<EmptyView title={t("reader.tocEmpty")} />}
          renderItem={({ item }) => renderRow(item)}
        />
      </Screen>
    </Modal>
  );
}
