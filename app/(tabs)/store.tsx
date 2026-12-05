import { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Card, Screen, Txt } from "@/components/ui";
import { SectionHeader } from "@/components/ui/ListRow";
import { FilterPill, HeaderAction, SearchField, TabHeader } from "@/components/common/TabHeader";
import { EmptyView, ErrorView, LoadingView } from "@/components/common/StateViews";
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
import { HERO } from "@/settings/palettes";

const CATEGORY_ICON: Record<OfferCategory, keyof typeof Ionicons.glyphMap> = {
  varsity: "school-outline", medical: "medkit-outline", engineering: "construct-outline", books: "library-outline"
};

function ShelfStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.12)", paddingVertical: 10, alignItems: "center" }}>
      <Txt weight="bold" className="text-white text-xl" style={{ color: HERO.title }}>{value}</Txt>
      <Txt className="text-white text-[11px] text-center mt-0.5" style={{ color: HERO.body }}>{label}</Txt>
    </View>
  );
}

/** Store tab: browse, download, update and manage content. Works from the cached catalogue and installed content when offline. */
export default function StoreScreen() {
  const { colors, shadow } = useTheme();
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
  const shelf = useMemo(() => ({
    installed: all.filter((v) => v.usableOffline).length,
    updates: all.filter((v) => v.state === "update_available").length,
    available: all.filter((v) => v.section === "available").length
  }), [all]);
  const banner = catalogueBanner(state.catalogue);
  const syncing = state.catalogue.status === "syncing";
  const filtering = text.trim() !== "" || category !== "all";
  const openDetail = (v: OfferView) => router.push(href(`/store/${encodeURIComponent(v.offerId)}`));

  const refresh = () => {
    lastAttemptAt.current = Date.now();
    void jobs.refreshCatalogue();
  };

  const header = (
    <View className="gap-4 pb-3">
      <TabHeader
        title={t("store.title")}
        subtitle={t("store.subtitle")}
        right={configured ? (
          <HeaderAction icon="refresh" label={t("store.refresh")} disabled={syncing} onPress={refresh}>
            {syncing ? <ActivityIndicator size="small" color={colors.brand600} /> : undefined}
          </HeaderAction>
        ) : undefined}
      />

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
        <Card className="p-3 flex-row items-center gap-2">
          <Ionicons name="information-circle-outline" size={18} color={colors.gold700} />
          <Txt className="text-ink-700 text-xs leading-5 flex-1">{t(banner === "offline" ? "store.status.offline" : banner === "rejected" ? "store.status.rejected" : "store.status.unsigned")}</Txt>
        </Card>
      ) : null}

      {all.length > 0 ? (
        <>
          <LinearGradient colors={HERO.stops} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[shadow.brand, { borderRadius: 24, padding: 18 }]}>
            <View className="flex-row items-center gap-2">
              <Ionicons name="cloud-done-outline" size={18} color={HERO.context} />
              <Txt weight="bold" className="text-white text-base flex-1" style={{ color: HERO.title }}>{t("store.summary.title")}</Txt>
            </View>
            <Txt className="text-white text-xs leading-5 mt-1" style={{ color: HERO.body }}>{shelf.installed > 0 ? t("store.detail.offlineNote") : t("store.summary.empty")}</Txt>
            <View className="flex-row gap-2.5 mt-3.5">
              <ShelfStat label={t("store.section.installed")} value={num(shelf.installed)} />
              <ShelfStat label={t("store.section.updates")} value={num(shelf.updates)} />
              <ShelfStat label={t("store.section.available")} value={num(shelf.available)} />
            </View>
          </LinearGradient>

          <SearchField value={text} onChangeText={setText} placeholder={t("store.searchPlaceholder")} accessibilityLabel={t("store.searchLabel")} clearLabel={t("common.clearSearch")} />
          {categories.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              <FilterPill label={t("common.all")} selected={category === "all"} onPress={() => setCategory("all")} />
              {categories.map((c) => <FilterPill key={c} icon={CATEGORY_ICON[c]} label={t(CATEGORY_LABEL[c])} selected={category === c} onPress={() => setCategory(category === c ? "all" : c)} />)}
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
      <View className="gap-6">
        {groups.map((g) => (
          <View key={g.section} className="gap-3">
            <SectionHeader title={t(SECTION_LABEL[g.section])} count={num(g.offers.length)} />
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
