import { ScrollView, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Card, Chip, Screen, Txt } from "@/components/ui";
import { ScreenHeader } from "@/components/common/ScreenHeader";
import { EmptyView, ErrorView, LoadingView } from "@/components/common/StateViews";
import { OfferActionButtons } from "@/components/store/OfferActionButtons";
import { OfferNotice, offerMetaLine, stateTone } from "@/components/store/OfferCard";
import { OfferProgress } from "@/components/store/OfferProgress";
import { useOfferActions } from "@/hooks/useOfferActions";
import { useStoreOffers } from "@/hooks/useStoreOffers";
import { href } from "@/features/navigation/links";
import { formatBytes, localized } from "@/features/store/offerModel";
import { CATEGORY_LABEL, KIND_LABEL, STATE_LABEL } from "@/features/store/labels";
import { useLang, useNum, useT } from "@/i18n";

/** One offer: what it contains, its state, live progress, and every action the current state allows. */
export default function StoreOfferScreen() {
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const router = useRouter();
  const params = useLocalSearchParams<{ offerId?: string | string[] }>();
  const offerId = (Array.isArray(params.offerId) ? params.offerId[0] : params.offerId) ?? "";
  const { views, query, jobs } = useStoreOffers();
  const act = useOfferActions();
  const view = views?.find((v) => v.offerId === offerId) ?? null;

  if (query.loading && !views) return <Screen edges={["top"]}><ScreenHeader title={t("store.detail.title")} /><LoadingView /></Screen>;
  if (query.error && !query.data) return <Screen edges={["top"]}><ScreenHeader title={t("store.detail.title")} /><ErrorView onRetry={query.reload} /></Screen>;
  if (!view) {
    return (
      <Screen edges={["top"]}>
        <ScreenHeader title={t("store.detail.title")} />
        <EmptyView icon="storefront-outline" title={t("store.detail.notFoundTitle")} body={t("store.detail.notFoundBody")} actionLabel={t("store.detail.backToStore")} onAction={() => router.replace(href("/(tabs)/store"))} />
      </Screen>
    );
  }

  const title = localized(view.title, lang);
  const description = view.description ? localized(view.description, lang) : null;
  const subtitle = view.subtitle ? localized(view.subtitle, lang) : null;
  const facts: string[] = [];
  if (view.questionCount > 0) facts.push(t("common.questionsCount", { n: view.questionCount }));
  if (view.packCount > 0) facts.push(t("store.meta.packs", { n: view.packCount }));
  if (view.assetCount > 0) facts.push(t("store.meta.figures", { n: view.assetCount }));
  if (view.bytes > 0) facts.push(num(formatBytes(view.bytes)));
  const meta = offerMetaLine(view, t, num);

  return (
    <Screen edges={["top", "bottom"]}>
      <ScreenHeader title={title} subtitle={subtitle ?? undefined} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, gap: 14 }} showsVerticalScrollIndicator={false}>
        <Card className="p-4 gap-3">
          <View className="flex-row flex-wrap gap-2">
            <Chip label={view.state === "working" && view.progress?.op === "remove" ? t("store.phase.removing") : t(STATE_LABEL[view.state])} tone={stateTone(view.state)} />
            <Chip label={t(KIND_LABEL[view.kind])} />
            <Chip label={t(CATEGORY_LABEL[view.category])} />
          </View>
          {description ? <Txt className="text-ink-700 text-sm leading-6">{description}</Txt> : null}
          <OfferProgress view={view} />
          <OfferNotice view={view} onDismiss={() => jobs.dismiss(view.offerId)} showDetail />
          <OfferActionButtons view={view} onAction={(a) => act(view, a)} />
        </Card>

        {facts.length > 0 || meta ? (
          <Card className="p-4 gap-1.5">
            <Txt weight="bold" className="text-ink-900 text-base">{t("store.detail.contents")}</Txt>
            {facts.map((f) => <Txt key={f} className="text-ink-700 text-sm leading-5">{f}</Txt>)}
            {view.installedVersion !== null || view.availableVersion !== null ? (
              <Txt className="text-ink-500 text-xs leading-5 mt-1">
                {view.installedVersion !== null && view.availableVersion !== null && view.availableVersion > view.installedVersion
                  ? t("store.meta.versionUpdate", { from: view.installedVersion, to: view.availableVersion })
                  : t("store.meta.version", { n: (view.installedVersion ?? view.availableVersion) as number })}
              </Txt>
            ) : null}
          </Card>
        ) : null}

        <Txt className="text-ink-500 text-xs leading-5">{t(view.usableOffline ? "store.detail.keptNote" : "store.detail.offlineNote")}</Txt>
      </ScrollView>
    </Screen>
  );
}
