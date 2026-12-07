import { ActivityIndicator, View } from "react-native";
import { Txt } from "@/components/ui";
import { useTheme } from "@/settings";
import { useLang, useNum, useT } from "@/i18n";
import { formatBytes, localized, type OfferView } from "@/features/store/offerModel";
import { presentProgress, type DownloadLine } from "@/features/store/progressView";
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

/**
 * Live progress of the running operation. The bar and the "% overall" figure describe the WHOLE install (check, download, verify, add,
 * finish); the byte line is labelled "Download only" so the two are never read as one measure. Keeps updating after navigating back.
 */
export function OfferProgress({ view }: { view: OfferView }) {
  const { colors } = useTheme();
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const p = view.progress;
  if (!p) return null;
  const title = localized(view.title, lang);
  const heading = p.cancelling ? t("store.progress.stopping") : t(p.op === "remove" ? "store.progress.remove" : p.op === "update" ? "store.progress.update" : "store.progress.install");
  const shown = presentProgress(p);
  const pct = shown.overallPercent;
  const phase = t(PHASE_LABEL[p.phase]);
  const stage = shown.step ? `${t("store.progress.step", { n: shown.step.index, total: shown.step.total })} · ${phase}` : phase;
  const lines: string[] = [];
  const dl = downloadText(shown.download, t, num);
  if (dl) lines.push(dl);
  if (shown.stepPercent !== null) lines.push(t("store.progress.stepPercent", { percent: shown.stepPercent }));
  return (
    <View className="gap-1.5" accessibilityLiveRegion="polite">
      <View className="flex-row items-center gap-2">
        {pct === null ? <ActivityIndicator size="small" color={colors.brand600} /> : null}
        <Txt weight="medium" className="text-ink-700 text-xs flex-1">{heading}</Txt>
        {pct !== null ? <Txt weight="semibold" className="text-brand-700 text-xs">{t("store.progress.overall", { percent: pct })}</Txt> : null}
      </View>
      {p.fraction !== null ? <ProgressBar fraction={p.fraction} label={t("store.progress.a11y", { title, percent: pct ?? 0 })} /> : null}
      <Txt className="text-ink-700 text-xs">{stage}</Txt>
      {lines.map((line) => <Txt key={line} className="text-ink-500 text-xs">{line}</Txt>)}
    </View>
  );
}

function downloadText(line: DownloadLine | null, t: ReturnType<typeof useT>, num: (v: string | number) => string): string | null {
  if (!line) return null;
  if (line.kind === "active") return t("store.progress.downloadActive", { done: num(formatBytes(line.bytesDone)), total: num(formatBytes(line.bytesTotal)), percent: line.percent });
  if (line.kind === "done") return t("store.progress.downloadDone", { total: num(formatBytes(line.bytesTotal)) });
  return t("store.progress.downloadFiles", { done: line.done, total: line.total });
}
