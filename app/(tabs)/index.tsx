import { BRAND } from "@/brand";
import { InteractionManager, ScrollView, View } from "react-native";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Screen, Txt, Card, Logo, Chip, IconTile, Tappable, type IconTone } from "@/components/ui";
import { SectionHeader } from "@/components/ui/ListRow";
import { HomeHero } from "@/components/home/HomeHero";
import { EmptyView, ErrorView, LoadingView } from "@/components/common/StateViews";
import { useDbState, useMarkHomeScreenReady } from "@/db/provider";
import { useQuery } from "@/hooks/useQuery";
import { href } from "@/features/navigation/links";
import { useLang, useNum, useT } from "@/i18n";
import { useTheme } from "@/settings";
import { catalogueSize, eligibleTotal } from "@/repositories/content";
import { getActiveExam } from "@/repositories/sessions";
import { getProfile } from "@/repositories/userData";

export default function HomeScreen() {
  const { colors } = useTheme();
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const router = useRouter();
  const { state } = useDbState();
  const markHomeScreenReady = useMarkHomeScreenReady();
  const [contentViewLaidOut, setContentViewLaidOut] = useState(false);
  // First paint needs only the cheap catalogue size, the unfinished exam and the profile (milliseconds, no eligibility pass). The eligible
  // count needs the shared pool index (the expensive cold-start step), so it is loaded separately once the screen has settled and filled
  // in place; until then the same-height line below states the catalogue size, so nothing shifts when it arrives.
  const q = useQuery(async (db) => ({
    size: await catalogueSize(db),
    active: await getActiveExam(db),
    profile: await getProfile(db)
  }));
  const eligibleQuery = useQuery(async (db) => {
    await new Promise<void>((resolve) => { InteractionManager.runAfterInteractions(() => resolve()); });
    return eligibleTotal(db);
  });
  const eligible = eligibleQuery.data;

  const handleContentLayout = useCallback(() => setContentViewLaidOut(true), []);
  useEffect(() => {
    if (!q.loading && contentViewLaidOut) markHomeScreenReady();
  }, [q.loading, contentViewLaidOut, markHomeScreenReady]);

  if (q.loading) return <Screen edges={["top"]}><LoadingView /></Screen>;
  if (q.error && !q.data) {
    return (
      <Screen edges={["top"]}>
        <View className="flex-1" onLayout={handleContentLayout}>
          <ErrorView onRetry={q.reload} />
        </View>
      </Screen>
    );
  }
  const { size, active, profile } = q.data!;
  const empty = size.questions === 0;

  // Large category card (Varsity / Medical) and compact destination tile (Library / Store).
  const categoryCard = (icon: keyof typeof Ionicons.glyphMap, tone: IconTone, title: string, subtitle: string, to: string) => (
    <Tappable accessibilityLabel={title} onPress={() => router.push(href(to))} className="flex-1" pressedScale={0.97} fill>
      <Card className="p-4 gap-3 flex-1 min-h-[150px]">
        <IconTile icon={icon} tone={tone} solid size={48} />
        {/* flexGrow with an auto basis (not flex-1): the text counts toward the card's intrinsic height, so long Bangla/English copy or
            a larger system font grows BOTH cards of the pair instead of being clipped under the arrow. */}
        <View style={{ flexGrow: 1 }}>
          <Txt weight="bold" className="text-ink-900 text-base leading-6">{title}</Txt>
          <Txt className="text-ink-500 text-xs leading-5 mt-1">{subtitle}</Txt>
        </View>
        <Ionicons name="arrow-forward" size={18} color={colors.brand700} />
      </Card>
    </Tappable>
  );
  const destinationTile = (icon: keyof typeof Ionicons.glyphMap, tone: IconTone, title: string, subtitle: string, to: string) => (
    <Tappable accessibilityLabel={title} onPress={() => router.push(href(to))} className="mb-3" pressedScale={0.98}>
      <Card className="p-3.5 flex-row items-center gap-3">
        <IconTile icon={icon} tone={tone} size={44} />
        <View className="flex-1">
          <Txt weight="bold" className="text-ink-900 text-base">{title}</Txt>
          <Txt className="text-ink-500 text-xs leading-5 mt-0.5">{subtitle}</Txt>
        </View>
        <Ionicons name="chevron-forward" size={19} color={colors.ink400} />
      </Card>
    </Tappable>
  );

  return (
    <Screen edges={["top"]}>
      <ScrollView onLayout={handleContentLayout} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 12, paddingBottom: 28 }} showsVerticalScrollIndicator={false}>
          <View className="flex-row items-center gap-3 mb-5">
            <Logo size={46} />
            <View className="flex-1">
              <Txt weight="bold" className="text-ink-900 text-lg">{profile.displayName ? t("home.greeting", { name: profile.displayName }) : BRAND.name}</Txt>
              <Txt className="text-ink-500 text-xs">{BRAND.tagline[lang]}</Txt>
            </View>
            <Chip label={t("common.offline")} tone="brand" />
          </View>

          {active ? (
            <HomeHero
              mode="resume"
              eyebrow={t("home.resumeTitle")}
              title={t("home.title")}
              subtitle={t("home.resumeBody")}
              primaryLabel={t("home.resume")}
              onPrimary={() => router.push(href(`/exam/${active.id}`))}
            />
          ) : (
            <HomeHero
              eyebrow={t("home.eyebrow")}
              title={t("home.title")}
              subtitle={t("home.subtitle")}
              contextLine={empty ? undefined : eligible === null ? t("home.heroCatalogue", { n: size.questions }) : t("home.heroReady", { n: eligible })}
              primaryLabel={t("home.heroStart")}
              onPrimary={() => router.push(href("/flash/setup"))}
              secondaryLabel={t("home.heroExamLink")}
              onSecondary={() => router.push(href("/exam/setup"))}
            />
          )}

          {state.status !== "ready" || !state.libraryComplete || state.importIssues.length > 0 ? (
            <Card className="p-4 mt-4"><Txt className="text-ink-700 text-sm leading-5">{t("error.importWarning")}</Txt></Card>
          ) : null}


          <SectionHeader title={t("home.browseTitle")} className="mt-7" />
          <Txt className="text-ink-500 text-sm mt-1 mb-3">{t("home.sectionSubtitle")}</Txt>

          {empty ? (
            <Card className="mb-3"><EmptyView title={t("store.home.emptyTitle")} body={t("store.home.emptyBody")} icon="storefront-outline" actionLabel={t("store.home.openStore")} onAction={() => router.push(href("/(tabs)/store"))} /></Card>
          ) : (
            <Txt className="text-ink-500 text-xs mb-3">{eligible === null ? t("home.statsTotal", { total: size.questions }) : t("home.stats", { eligible, total: size.questions })}</Txt>
          )}

          <View className="flex-row gap-3 mb-5">
            {categoryCard("school-outline", "brand", t("home.varsityTitle"), t("home.varsitySubtitle"), "/(tabs)/varsity")}
            {categoryCard("medkit-outline", "gold", t("home.medicalTitle"), t("home.medicalSubtitle"), "/(tabs)/medical")}
          </View>

          <SectionHeader title={t("home.explore")} className="mb-3" />
          {destinationTile("library-outline", "brand", t("home.libraryTitle"), t("home.librarySubtitle"), "/library")}
          {destinationTile("storefront-outline", "gold", t("store.home.title"), t("store.home.subtitle"), "/(tabs)/store")}

          {active ? (
            <>
              <SectionHeader title={t("home.quickTitle")} className="mt-2 mb-3" />
              <View className="flex-row gap-3">
                <Tappable accessibilityLabel={t("home.flashTitle")} className="flex-1" onPress={() => router.push(href("/flash/setup"))} fill>
                  <Card className="p-4 min-h-[128px] gap-2 flex-1">
                    <IconTile icon="flash-outline" tone="brand" size={40} />
                    <Txt weight="bold" className="text-ink-900">{t("home.flashTitle")}</Txt>
                    <Txt className="text-ink-500 text-xs leading-5">{t("home.flashSubtitle")}</Txt>
                  </Card>
                </Tappable>
                <Tappable accessibilityLabel={t("home.examTitle")} className="flex-1" onPress={() => router.push(href("/exam/setup"))} fill>
                  <Card className="p-4 min-h-[128px] gap-2 flex-1">
                    <IconTile icon="clipboard-outline" tone="gold" size={40} />
                    <Txt weight="bold" className="text-ink-900">{t("home.examTitle")}</Txt>
                    <Txt className="text-ink-500 text-xs leading-5">{t("home.examSubtitle")}</Txt>
                  </Card>
                </Tappable>
              </View>

            </>
          ) : null}

          <Tappable accessibilityLabel={t("home.engineeringTitle")} onPress={() => router.push(href("/engineering"))} className="mt-3" pressedScale={0.98}>
            <Card className="p-4 flex-row items-center gap-2">
              <Ionicons name="construct-outline" size={20} color={colors.ink500} />
              <View className="flex-1">
                <Txt weight="semibold" className="text-ink-900">{t("home.engineeringTitle")}</Txt>
                <Txt className="text-ink-500 text-xs mt-0.5">{t("home.engineeringSubtitle")}</Txt>
              </View>
              <Chip label={t("common.comingSoon")} />
            </Card>
          </Tappable>
          <Txt className="text-ink-500 text-[11px] mt-5 text-center">{num(size.institutions) !== "" ? t("profile.localOnly") : ""}</Txt>
      </ScrollView>
    </Screen>
  );
}
