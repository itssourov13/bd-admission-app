import { useState } from "react";
import { Image, View, type ImageSourcePropType, type LayoutChangeEvent } from "react-native";
import { Txt } from "@/components/ui";
import { useNum, useT } from "@/i18n";
import { resolveQuestionAssets } from "../../content/questionAssets";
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
        const resolved = Image.resolveAssetSource(item.source as never) as { width?: number; height?: number } | null;
        return (
          <FigureFrame key={`${idPrefix}-${index}`} source={item.source} label={label} role={role} width={resolved?.width} height={resolved?.height} />
        );
      })}
    </View>
  );
}

function FigureFrame({ source, label, role, width, height }: { source: ImageSourcePropType; label: string; role: FigureRole; width?: number; height?: number }) {
  const [available, setAvailable] = useState<number | null>(null);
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
        />
      </View>
    </View>
  );
}
