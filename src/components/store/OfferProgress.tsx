import { ActivityIndicator, View } from "react-native";
import { Txt } from "@/components/ui";
import { useTheme } from "@/settings";
import { useLang, useNum, useT } from "@/i18n";
import { formatBytes, localized, type OfferView } from "@/features/store/offerModel";
import { PHASE_LABEL } from "@/features/store/labels";

/** Determinate bar. Callers show an activity indicator instead while the amount of work is unknown. */
export function ProgressBar({ fraction, label }: { fraction: number; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: pct }}>
      <View className="h-2 rounded-full bg-sand-200 overflow-hidden">
        <View className="h-2 rounded-full bg-brand-600" style={{ width: `${Math.max(pct, 3)}%` }} />
      </View>
    </View>
  );
}

/** Live progress of the running operation: what is happening, how far along, and how much data. Keeps updating after navigating back. */
export function OfferProgress({ view }: { view: OfferView }) {
  const { colors } = useTheme();
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const p = view.progress;
  if (!p) return null;
  const title = localized(view.title, lang);
  const heading = p.cancelling ? t("store.progress.stopping") : t(p.op === "remove" ? "store.progress.remove" : p.op === "update" ? "store.progress.update" : "store.progress.install");
  const pct = p.fraction === null ? null : Math.round(p.fraction * 100);
  const data = p.phase === "downloading" && p.bytesTotal > 0 ? `${formatBytes(p.bytesDone)} / ${formatBytes(p.bytesTotal)}` : null;
  return (
    <View className="gap-1.5" accessibilityLiveRegion="polite">
      <View className="flex-row items-center gap-2">
        {pct === null ? <ActivityIndicator size="small" color={colors.brand600} /> : null}
        <Txt weight="medium" className="text-ink-700 text-xs flex-1">{heading} · {t(PHASE_LABEL[p.phase])}</Txt>
        {pct !== null ? <Txt weight="semibold" className="text-brand-700 text-xs">{num(`${pct}%`)}</Txt> : null}
      </View>
      {p.fraction !== null ? <ProgressBar fraction={p.fraction} label={t("store.progress.a11y", { title, percent: pct ?? 0 })} /> : null}
      {data ? <Txt className="text-ink-500 text-xs">{num(data)}</Txt> : null}
    </View>
  );
}
