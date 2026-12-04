import { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Card, Chip, Screen, Txt } from "@/components/ui";
import { EmptyView, ErrorView, LoadingView } from "@/components/common/StateViews";
import { TextField } from "@/components/common/TextField";
import { OfferCard } from "@/components/store/OfferCard";
import { StorageCard } from "@/components/store/StorageCard";
import { useOfferActions } from "@/hooks/useOfferActions";
import { useStoreOffers } from "@/hooks/useStoreOffers";
import { href } from "@/features/navigation/links";
import { categoriesOf, filterOfferViews, groupOfferViews, type OfferView } from "@/features/store/offerModel";
import { CATEGORY_LABEL, SECTION_LABEL } from "@/features/store/labels";
import { autoRefreshDecision, catalogueBanner } from "@/features/store/refreshPolicy";
import type { OfferCategory } from "@/services/store/types";
import { useNum, useT } from "@/i18n";
import { useTheme } from "@/settings";

function FilterChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={label} onPress={onPress} hitSlop={6}>
      <Chip label={label} tone={selected ? "brand" : "neutral"} />
    </Pressable>
  );
}

/** Store tab: browse, download, update and manage content. Works from the cached catalogue and installed content when offline. */
export default function StoreScreen() {
  const { colors } = useTheme();
  const t = useT();
  const num = useNum();
  const router = useRouter();
  const { views, query, state, jobs, configured } = useStoreOffers();
  const act = useOfferActions();
  const [text, setText] = useState("");
  const [category, setCategory] = useState<OfferCategory | "all">("all");
  const lastAttemptAt = useRef(0);

  // Startup never fetches the catalogue (S5); opening the Store does, throttled by refreshPolicy so tab switching is cheap and offline-safe.
  useFocusEffect(useCallback(() => {
    const decision = autoRefreshDecision({ now: Date.now(), lastAttemptAt: lastAttemptAt.current, status: jobs.getState().catalogue.status });
    if (!decision.refresh) return;
    lastAttemptAt.current = Date.now();
    void jobs.refreshCatalogue({ minAgeMs: decision.minAgeMs });
  }, [jobs]));

  const all = useMemo(() => views ?? [], [views]);
  const categories = useMemo(() => categoriesOf(all), [all]);
  const shown = useMemo(() => filterOfferViews(all, { text, category }), [all, text, category]);
  const groups = useMemo(() => groupOfferViews(shown), [shown]);
  const banner = catalogueBanner(state.catalogue);
  const syncing = state.catalogue.status === "syncing";
  const filtering = text.trim() !== "" || category !== "all";
  const openDetail = (v: OfferView) => router.push(href(`/store/${encodeURIComponent(v.offerId)}`));

  const refresh = () => {
    lastAttemptAt.current = Date.now();
    void jobs.refreshCatalogue();
  };

  const header = (
    <View className="px-1 pt-4 pb-3 gap-3">
      <View className="flex-row items-start gap-2">
        <View className="flex-1">
          <Txt font="display" weight="bold" className="text-ink-900 text-3xl leading-10">{t("store.title")}</Txt>
          <Txt className="text-ink-500 text-sm leading-6 mt-1">{t("store.subtitle")}</Txt>
        </View>
        {configured ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t("store.refresh")} disabled={syncing} onPress={refresh} hitSlop={8} className="w-11 h-11 rounded-full items-center justify-center active:bg-sand-100">
            {syncing ? <ActivityIndicator size="small" color={colors.brand600} /> : <Ionicons name="refresh" size={22} color={colors.ink900} />}
          </Pressable>
        ) : null}
      </View>

      {banner === "unconfigured" ? (
        <Card className="p-4 gap-1.5">
          <View className="flex-row items-center gap-2">
            <Ionicons name="cloud-offline-outline" size={20} color={colors.gold700} />
            <Txt weight="bold" className="text-ink-900 text-sm flex-1">{t("store.status.unconfiguredTitle")}</Txt>
          </View>
          <Txt className="text-ink-700 text-xs leading-5">{t("store.status.unconfiguredBody")}</Txt>
        </Card>
      ) : null}
      {banner === "syncing" ? (
        <View className="flex-row items-center gap-2" accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={colors.brand600} />
          <Txt className="text-ink-500 text-xs">{t("store.status.syncing")}</Txt>
        </View>
      ) : null}
      {banner === "offline" || banner === "rejected" || banner === "unsigned" ? (
        <Card className="p-3">
          <Txt className="text-ink-700 text-xs leading-5">{t(banner === "offline" ? "store.status.offline" : banner === "rejected" ? "store.status.rejected" : "store.status.unsigned")}</Txt>
        </Card>
      ) : null}

      {all.length > 0 ? (
        <>
          <TextField value={text} onChangeText={setText} placeholder={t("store.searchPlaceholder")} accessibilityLabel={t("store.searchLabel")} returnKeyType="search" autoCorrect={false} />
          {categories.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              <FilterChip label={t("common.all")} selected={category === "all"} onPress={() => setCategory("all")} />
              {categories.map((c) => <FilterChip key={c} label={t(CATEGORY_LABEL[c])} selected={category === c} onPress={() => setCategory(category === c ? "all" : c)} />)}
            </ScrollView>
          ) : null}
        </>
      ) : null}
    </View>
  );

  let body: React.ReactNode;
  if (query.loading && !views) body = <LoadingView />;
  else if (query.error && !query.data) body = <ErrorView onRetry={query.reload} />;
  else if (all.length === 0) {
    body = <EmptyView icon="storefront-outline" title={t("store.empty.title")} body={t(configured ? "store.empty.body" : "store.empty.unconfiguredBody")} actionLabel={configured && !syncing ? t("store.refresh") : undefined} onAction={refresh} />;
  } else if (shown.length === 0) {
    body = <EmptyView icon="search-outline" title={t("store.noResults.title")} body={t("store.noResults.body")} actionLabel={filtering ? t("library.clearFilters") : undefined} onAction={() => { setText(""); setCategory("all"); }} />;
  } else {
    body = (
      <View className="gap-5">
        {groups.map((g) => (
          <View key={g.section} className="gap-3">
            <Txt weight="bold" className="text-ink-900 text-base">{`${t(SECTION_LABEL[g.section])} (${num(g.offers.length)})`}</Txt>
            {g.offers.map((v) => (
              <OfferCard key={v.offerId} view={v} onOpenDetail={() => openDetail(v)} onAction={(a) => act(v, a)} onDismiss={() => jobs.dismiss(v.offerId)} />
            ))}
          </View>
        ))}
      </View>
    );
  }

  return (
    <Screen edges={["top"]}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, gap: 8 }} showsVerticalScrollIndicator={false}>
        {header}
        {body}
        <View className="mt-4"><StorageCard revision={state.dataRevision} busy={state.active !== null} /></View>
      </ScrollView>
    </Screen>
  );
}
