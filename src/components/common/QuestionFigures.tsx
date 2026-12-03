import { useEffect, useState } from "react";
import { Image, View, type ImageSourcePropType, type LayoutChangeEvent } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Txt } from "@/components/ui";
import { MathText, useSpokenMath } from "@/components/common/MathText";
import { useTheme } from "@/settings";
import { useNum, useT } from "@/i18n";
import { reportBrokenAsset, resolveQuestionAssets, useAssetRevision } from "../../content/assetSources";
import { FIGURE_MAX_HEIGHT, fitFigure, figureAspectRatio } from "../../features/questions/figureLayout";

export type FigureRole = "question" | "option" | "explanation";

/**
 * Offline figures for one part of a question (stem, option or explanation). One component for every content origin
 * (university packs and LibraryPacks): a referenced file that is not bundled is shown as a visible placeholder and is
 * never silently dropped, because a diagram-dependent question without its diagram would otherwise look answerable.
 *
 * Sizing contract: the frame shrinks to its real parent (minWidth 0, maxWidth 100%, clipped), the image is given an
 * explicit width/height from the measured content width via `fitFigure` (aspect ratio preserved, never cropped or
 * stretched), so an intrinsically wide diagram can never size its card wider than the screen.
 */
export function QuestionFigures({ paths, role, optionLabel, idPrefix }: { paths: readonly string[]; role: FigureRole; optionLabel?: string; idPrefix: string }) {
  const t = useT();
  const num = useNum();
  // Store figures can appear (install), disappear (remove) or be repaired while a question is on screen: re-resolve on every change.
  useAssetRevision();
  if (paths.length === 0) return null;
  const compact = role === "option";
  const items = resolveQuestionAssets(paths);
  return (
    <View className={compact ? "mt-2 gap-2" : "mt-3 gap-3"} style={{ alignSelf: "stretch", minWidth: 0, maxWidth: "100%" }}>
      {items.map((item, index) => {
        const n = num(index + 1);
        const label = role === "option" ? t("question.optionFigure", { option: optionLabel ?? "", n })
          : role === "explanation" ? t("question.explanationFigure", { n }) : t("question.figure", { n });
        if (!item.source) {
          return (
            <View key={`${idPrefix}-${index}`} accessible accessibilityLabel={`${label}. ${t("question.figureMissing")}`} className="rounded-xl border border-sand-200 bg-sand-100 p-3" style={{ minWidth: 0, maxWidth: "100%" }}>
              <Txt className="text-ink-700 text-sm">{t("question.figureMissing")}</Txt>
            </View>
          );
        }
        // Bundled figures know their size from Metro; a Store figure is a file URI whose size is read once when it is first shown.
        const resolved = item.dynamic ? null : (Image.resolveAssetSource(item.source as never) as { width?: number; height?: number } | null);
        return (
          <FigureFrame key={`${idPrefix}-${index}-${item.path}`} source={item.source} label={label} role={role} width={resolved?.width} height={resolved?.height}
            sizeFromUri={item.dynamic ? (item.source as { uri: string }).uri : undefined} onLoadError={item.dynamic ? () => reportBrokenAsset(item.path) : undefined} />
        );
      })}
    </View>
  );
}

function FigureFrame({ source, label, role, width, height, sizeFromUri, onLoadError }: { source: ImageSourcePropType; label: string; role: FigureRole; width?: number; height?: number; sizeFromUri?: string; onLoadError?: () => void }) {
  const [available, setAvailable] = useState<number | null>(null);
  const [measured, setMeasured] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    if (!sizeFromUri) return;
    let live = true;
    Image.getSize(sizeFromUri, (w, h) => { if (live && w > 0 && h > 0) setMeasured({ width: w, height: h }); }, () => { if (live) onLoadError?.(); });
    return () => { live = false; };
    // The URI identifies the file; the error callback is a stable per-path closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sizeFromUri]);
  width = width ?? measured?.width;
  height = height ?? measured?.height;
  const maxHeight = FIGURE_MAX_HEIGHT[role];
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0) setAvailable((prev) => (prev === w ? prev : w));
  };
  // Until the parent width is measured, fall back to a fluid frame (100% wide, clamped aspect): never wider than parent.
  const style = available === null
    ? { width: "100%" as const, aspectRatio: figureAspectRatio(width, height), maxHeight }
    : fitFigure(width, height, available, maxHeight);
  return (
    <View className="rounded-xl border border-sand-200 bg-white p-2" style={{ alignSelf: "stretch", minWidth: 0, maxWidth: "100%", overflow: "hidden" }}>
      <View onLayout={onLayout} style={{ width: "100%", minWidth: 0, alignItems: "center" }}>
        <Image
          source={source}
          resizeMode="contain"
          accessible
          accessibilityRole="image"
          accessibilityLabel={label}
          style={style}
          onError={onLoadError}
        />
      </View>
    </View>
  );
}

/**
 * Accessible fallback for a figure that exists only as a written description in the source (`[image: ...]`, no bundled
 * file). The description is shown as a clearly labelled figure card, never as bracketed marker text that reads like an
 * ordinary answer. Nothing is drawn from the description: it is the extractor's caption, not a reconstructed figure.
 * Shown only when the part has no real figure; real assets win and make the caption redundant.
 */
export function FigureDescriptions({ items, role, optionLabel, hasAssets = false }: { items: readonly string[]; role: FigureRole; optionLabel?: string; hasAssets?: boolean }) {
  const t = useT();
  const num = useNum();
  const spoken = useSpokenMath();
  const { colors } = useTheme();
  if (items.length === 0 || hasAssets) return null;
  const compact = role === "option";
  return (
    <View className={compact ? "mt-1 gap-2" : "mt-3 gap-3"} style={{ alignSelf: "stretch", minWidth: 0, maxWidth: "100%" }}>
      {items.map((description, index) => {
        const n = num(index + 1);
        const label = role === "option" ? t("question.optionFigure", { option: optionLabel ?? "", n })
          : role === "explanation" ? t("question.explanationFigure", { n }) : t("question.figure", { n });
        return (
          <View
            key={`${role}-${index}`}
            accessible
            accessibilityLabel={`${label}. ${t("question.figureDescribed")}: ${spoken(description)}. ${t("question.figureDescribedNote")}`}
            testID="figure-description"
            className="rounded-xl border border-sand-200 bg-sand-100 px-3 py-2.5"
            style={{ minWidth: 0, maxWidth: "100%" }}
          >
            <View className="flex-row items-center gap-1.5">
              <Ionicons name="image-outline" size={14} color={colors.ink500} />
              <Txt weight="semibold" className="text-ink-500 text-xs">{t("question.figureDescribed")}</Txt>
            </View>
            <MathText size={compact ? 15 : 16} lineHeight={compact ? 22 : 24} className="text-ink-900 mt-1">{description}</MathText>
            <Txt className="text-ink-500 text-xs mt-1">{t("question.figureDescribedNote")}</Txt>
          </View>
        );
      })}
    </View>
  );
}
