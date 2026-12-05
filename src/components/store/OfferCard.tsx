import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Card, Chip, PublisherMark, Txt, UniversityLogo } from "@/components/ui";
import { universityShortName } from "@/features/catalog/universities";
import { useBrand } from "@/features/branding/useBrand";
import { useLang, useNum, useT } from "@/i18n";
import { useTheme } from "@/settings";
import { formatBytes, localized, type OfferAction, type OfferView } from "@/features/store/offerModel";
import { errorLabel, KIND_LABEL, noteKeyFor, STATE_LABEL } from "@/features/store/labels";
import { OfferActionButtons } from "./OfferActionButtons";
import { OfferProgress } from "./OfferProgress";

type IconName = keyof typeof Ionicons.glyphMap;
const CATEGORY_ICON: Record<OfferView["category"], IconName> = {
  varsity: "school-outline", medical: "medkit-outline", engineering: "construct-outline", books: "library-outline"
};

/**
 * Registry-driven identity for an offer: the university logo (varsity collections) or publisher mark (publisher books), resolved from the
 * brand registry by the offer's institution/publisher id. Anything the registry does not know (medical/engineering collections, a new university
 * whose logo is missing or broken) keeps the neutral category icon / monogram, so a missing logo never affects Store usage.
 */
export function OfferMark({ view, size = 48 }: { view: OfferView; size?: number }) {
  const { colors } = useTheme();
  const brand = useBrand(); // re-render when the registry changes after a Store sync
  const title = localized(view.title, "en");
  if (view.category === "books" && view.publisherId && brand.publisher(view.publisherId)) {
    return <PublisherMark name={title} publisherId={view.publisherId} size={size} />;
  }
  const instId = view.category === "varsity" ? view.institutionIds[0] : undefined;
  if (instId && brand.institution(instId)) {
    return <UniversityLogo universityKey={instId} shortName={universityShortName(instId, brand)} label={title} size={size} />;
  }
  return (
    <View className="rounded-2xl bg-brand-100 items-center justify-center" style={{ width: size, height: size }}>
      <Ionicons name={CATEGORY_ICON[view.category]} size={Math.round(size / 2)} color={colors.brand700} />
    </View>
  );
}

export function stateTone(state: OfferView["state"]): "neutral" | "brand" | "gold" {
  if (state === "installed" || state === "working" || state === "queued") return "brand";
  if (state === "update_available" || state === "failed" || state === "assets_incomplete" || state === "paused") return "gold";
  return "neutral";
}

/** Explanatory sentence + any error (friendly text; the technical detail is kept for the detail screen). */
export function OfferNotice({ view, onDismiss, showDetail = false }: { view: OfferView; onDismiss?: () => void; showDetail?: boolean }) {
  const t = useT();
  const noteKey = noteKeyFor(view);
  return (
    <View className="gap-1.5">
      {noteKey ? <Txt className="text-ink-700 text-xs leading-5">{t(noteKey)}</Txt> : null}
      {view.error ? (
        <View accessibilityRole="alert" className="gap-1">
          <Txt className="text-gold-700 text-xs leading-5">{t(errorLabel(view.error.code))}</Txt>
          {showDetail && view.error.message ? <Txt className="text-ink-500 text-[11px] leading-4">{view.error.message}</Txt> : null}
          {view.error.fromOutcome && onDismiss ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t("store.dismiss")} onPress={onDismiss} hitSlop={8} className="self-start active:opacity-70">
              <Txt weight="semibold" className="text-brand-700 text-xs">{t("store.dismiss")}</Txt>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** "100 questions · 12 MB · Version 3" — only facts the catalogue/install row actually carries. */
export function offerMetaLine(view: OfferView, t: ReturnType<typeof useT>, num: (v: string | number) => string): string {
  const parts: string[] = [];
  if (view.questionCount > 0) parts.push(t("common.questionsCount", { n: view.questionCount }));
  if (view.bytes > 0) parts.push(num(formatBytes(view.bytes)));
  const v = view.installedVersion, a = view.availableVersion;
  if (v !== null && a !== null && a > v) parts.push(t("store.meta.versionUpdate", { from: v, to: a }));
  else if (v ?? a) parts.push(t("store.meta.version", { n: (v ?? a) as number }));
  return parts.join(" · ");
}

export function OfferCard({ view, onOpenDetail, onAction, onDismiss }: { view: OfferView; onOpenDetail: () => void; onAction: (action: OfferAction) => void; onDismiss: () => void }) {
  const { colors } = useTheme();
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const title = localized(view.title, lang);
  const subtitle = view.subtitle ? localized(view.subtitle, lang) : null;
  const meta = offerMetaLine(view, t, num);
  const stateLabel = view.state === "working" && view.progress?.op === "remove" ? t("store.phase.removing") : t(STATE_LABEL[view.state]);
  return (
    <Card className="p-4 gap-3">
      <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${stateLabel}`} onPress={onOpenDetail} className="flex-row items-start gap-3 active:opacity-90">
        <OfferMark view={view} />
        <View className="flex-1 gap-1">
          <Txt weight="bold" className="text-ink-900 text-base leading-6">{title}</Txt>
          {subtitle ? <Txt className="text-ink-500 text-xs leading-5">{subtitle}</Txt> : null}
          <View className="flex-row flex-wrap gap-2 mt-1">
            <Chip label={stateLabel} tone={stateTone(view.state)} />
            <Chip label={t(KIND_LABEL[view.kind])} />
          </View>
          {meta ? <Txt className="text-ink-500 text-xs leading-5 mt-1">{meta}</Txt> : null}
        </View>
        <Ionicons name="chevron-forward" size={19} color={colors.ink400} />
      </Pressable>
      <OfferProgress view={view} />
      <OfferNotice view={view} onDismiss={onDismiss} />
      <OfferActionButtons view={view} onAction={onAction} compact />
    </Card>
  );
}
