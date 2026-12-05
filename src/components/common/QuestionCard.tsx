import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Chip, Txt } from "@/components/ui";
import { MathText, useSpokenMath } from "@/components/common/MathText";
import { useT, useNum } from "@/i18n";
import { useHaptics, useTheme } from "@/settings";
import type { OptionView, QuestionView } from "../../types/domain";
import { FigureDescriptions, QuestionFigures } from "@/components/common/QuestionFigures";
import { splitFigureText } from "../../features/questions/figurePlaceholders";
import { reviewSelection, selectionModeOf } from "../../services/answerSelection";
import { answerSummaryLabel, deriveAnswerSummary, formatAnswerKeys } from "../../services/answerSummary";

export function optionLabel(o: OptionView): string {
  return o.key.length <= 3 ? o.key.toUpperCase() : String(o.order);
}

interface Props {
  question: QuestionView;
  selected?: string[];
  onSelect?: (key: string) => void;
  /** Color the verified correct option and a wrong selection (feedback, review and browse). */
  reveal?: boolean;
  disabled?: boolean;
  bookmarked?: boolean;
  onToggleBookmark?: () => void;
  /** Opens the issue-report composer. Rendered directly below Bookmark; independent of the exam review flag. */
  onReport?: () => void;
  /** True when this question already has a saved report (filled icon; the action then opens it for editing). */
  reported?: boolean;
  showSources?: boolean;
  /** Show and provisionally score a source key that has not been independently verified. */
  provisionalScoring?: boolean;
  /**
   * Browse-only: show an unverified source key (one or several) as a labelled hint when the answer is not verified.
   * Used for Library books, whose keys are printed in the source and are never presented as verified answers.
   */
  showSourceKey?: boolean;
}

export function QuestionCard({ question, selected = [], onSelect, reveal = false, disabled = false, bookmarked, onToggleBookmark, onReport, reported = false, showSources = false, provisionalScoring = false, showSourceKey = false }: Props) {
  const { colors, feedback } = useTheme();
  const haptics = useHaptics();
  const t = useT();
  const num = useNum();
  const spoken = useSpokenMath();
  // `[IMAGE:..]` capture markers are provenance, not text: the figure is drawn from assetPaths below. A written
  // `[image: ...]` description (no bundled file) is lifted out and shown as a labelled figure-description card instead.
  const stem = splitFigureText(question.text);
  const stemText = stem.text;
  const explanationParts = splitFigureText(question.explanation ?? "");
  // The answer-key status and transcription/content status are separate; preserve a verified key's
  // existing behavior even when the question text or figure still needs review.
  const verified = question.answerStatus === "verified";
  const showKey = reveal && verified;
  const sourceKey = question.options.filter((o) => o.isCorrect).map((o) => o.key);
  const sources = question.appearances.slice(0, 3);
  const multiple = selectionModeOf(question) === "multiple";
  const optionKeys = question.options.map((o) => o.key);
  const review = showKey ? reviewSelection(sourceKey, selected, optionKeys) : null;
  // Per-option attempt labels need a real selection; Browse (no selection) shows only the correct key.
  const annotate = review && selected.length > 0 ? review : null;
  const keyList = (keys: string[]) => (keys.length ? formatAnswerKeys(keys) : "—");
  // One shared answer cue (ADR-053): derived from canonical option keys + answer status, shown before the explanation.
  const summary = deriveAnswerSummary(question, { reveal, provisionalScoring, showSourceKey });
  const summaryLabel = summary ? answerSummaryLabel(summary, "keys" in summary ? formatAnswerKeys(summary.keys) : "") : null;
  const hasExplanation = Boolean(explanationParts.text.trim()) || explanationParts.descriptions.length > 0 || question.explanationAssetPaths.length > 0;
  const describedFigure = (desc: string, role: "question" | "option" | "explanation", label?: string) =>
    `${role === "option" ? t("question.optionFigure", { option: label ?? "", n: num(1) }) : role === "explanation" ? t("question.explanationFigure", { n: num(1) }) : t("question.figure", { n: num(1) })}. ${t("question.figureDescribed")}: ${spoken(desc)}`;
  // Answer key strip (ADR-053, presentation revised 2026-12-05): deliberately NOT a second green option. The correct
  // option keeps its green fill + border + check circle; the summary is a flat neutral strip with a left accent bar,
  // a key icon and primary-ink text, so the two never read as the same element. Unverified/source keys keep amber.
  const summaryTone = summary?.kind === "verified"
    ? { bg: colors.sand100, bar: colors.brand500, icon: colors.brand700, name: "key" as const }
    : summary?.kind === "source"
      ? { bg: colors.gold100, bar: colors.gold500, icon: colors.gold700, name: "help-circle" as const }
      : { bg: colors.sand100, bar: colors.outline, icon: colors.ink500, name: "information-circle" as const };

  return (
    <View style={{ minWidth: 0, maxWidth: "100%" }}>
      <View className="flex-row items-start gap-2">
        {stemText !== "" ? <MathText weight="semibold" size={17} lineHeight={28} className="flex-1 text-ink-900">{stemText}</MathText> : <View className="flex-1" />}
        {onToggleBookmark || onReport ? (
          // Fixed-width (44px) vertical action stack: the question text keeps exactly the width it had with a lone
          // bookmark button, and the options below are outside this row so their columns are never affected.
          <View className="items-center" style={{ width: 44 }}>
            {onToggleBookmark ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={bookmarked ? t("question.unbookmark") : t("question.bookmark")}
                accessibilityState={{ selected: Boolean(bookmarked) }}
                onPress={() => { haptics.select(); onToggleBookmark(); }}
                hitSlop={{ top: 6, left: 6, right: 6 }}
                className="w-11 h-11 items-center justify-center rounded-full active:bg-sand-100"
              >
                <Ionicons name={bookmarked ? "bookmark" : "bookmark-outline"} size={24} color={bookmarked ? colors.gold500 : colors.ink500} />
              </Pressable>
            ) : null}
            {onReport ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={reported ? t("report.edit") : t("report.action")}
                accessibilityState={{ selected: reported }}
                onPress={() => { haptics.select(); onReport(); }}
                hitSlop={{ bottom: 6, left: 6, right: 6 }}
                className="w-11 h-11 items-center justify-center rounded-full active:bg-sand-100"
              >
                <Ionicons name={reported ? "alert-circle" : "alert-circle-outline"} size={23} color={reported ? feedback.danger500 : colors.ink500} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>

      <QuestionFigures paths={question.assetPaths} role="question" idPrefix={`${question.id}-q`} />
      <FigureDescriptions items={stem.descriptions} role="question" hasAssets={question.assetPaths.length > 0} />

      {!verified ? (
        <View className="flex-row mt-2"><Chip label={provisionalScoring ? t("question.answerProvisional") : t("question.answerUnverified")} tone="gold" /></View>
      ) : null}
      {question.contentStatus !== "verified" ? (
        <View className="flex-row mt-2"><Chip label={t("question.contentUnverified")} tone="neutral" /></View>
      ) : null}
      {multiple ? <Txt className="text-ink-500 text-xs mt-2">{t("question.multipleSelect")}</Txt> : null}

      <View className="mt-4 gap-2.5" accessibilityRole={multiple ? undefined : "radiogroup"}>
        {question.options.map((o) => {
          const optionParts = splitFigureText(o.text);
          const optionDescribed = optionParts.descriptions.length > 0 && o.assetPaths.length === 0;
          const isSelected = selected.includes(o.key);
          const isCorrect = showKey && o.isCorrect;
          const isWrong = showKey && isSelected && !o.isCorrect;
          // outline (not sand300) for the unselected border: sand300 on surface is 1.4:1, well under the 3:1 floor.
          const border = isCorrect ? colors.brand500 : isWrong ? feedback.danger500 : isSelected ? colors.brand500 : colors.outline;
          const bg = isCorrect ? colors.brand100 : isWrong ? feedback.danger100 : isSelected ? colors.brand100 : colors.surface;
          return (
            <Pressable
              key={o.key}
              accessibilityRole={multiple ? "checkbox" : "radio"}
              accessibilityLabel={`${optionLabel(o)}. ${spoken(optionParts.text)}${optionDescribed ? ". " + optionParts.descriptions.map((d) => describedFigure(d, "option", optionLabel(o))).join(". ") : ""}${annotate ? ". " + (annotate.matched.includes(o.key) ? t("question.optionMatched") : annotate.missing.includes(o.key) ? t("question.optionMissed") : annotate.extra.includes(o.key) ? t("question.optionExtra") : "") : ""}`}
              accessibilityState={multiple ? { checked: isSelected, disabled } : { selected: isSelected, disabled }}
              disabled={disabled || !onSelect}
              onPress={() => { haptics.select(); onSelect?.(o.key); }}
              style={{ borderColor: border, backgroundColor: bg, borderWidth: isSelected || isCorrect || isWrong ? 2 : 1, minHeight: 52, maxWidth: "100%", minWidth: 0 }}
              className="flex-row items-center gap-3 rounded-2xl px-3.5 py-3 active:opacity-80"
            >
              <View
                className={`w-8 h-8 items-center justify-center ${multiple ? "rounded-lg" : "rounded-full"}`}
                // brand600 (not brand500): this circle carries white text/icon, same AA-limit fix as Button/ChoiceChip.
                style={{ backgroundColor: isCorrect ? colors.brand600 : isWrong ? feedback.danger500 : isSelected ? colors.brand600 : colors.sand100 }}
              >
                {isCorrect ? <Ionicons name="checkmark" size={18} color={colors.white} />
                  : isWrong ? <Ionicons name="close" size={18} color={colors.white} />
                  : <Txt weight="bold" className={`text-sm ${isSelected ? "text-white" : "text-ink-700"}`}>{optionLabel(o)}</Txt>}
              </View>
              {/* minWidth 0 + flexShrink: the option column must shrink to the row so a wide figure cannot size the card. */}
              <View className="flex-1" style={{ minWidth: 0, flexShrink: 1 }}>
                {optionParts.text.trim() !== "" ? <MathText size={16} lineHeight={24} className="text-ink-900">{optionParts.text}</MathText> : null}
                <QuestionFigures paths={o.assetPaths} role="option" optionLabel={optionLabel(o)} idPrefix={`${question.id}-o-${o.key}`} />
                <FigureDescriptions items={optionParts.descriptions} role="option" optionLabel={optionLabel(o)} hasAssets={o.assetPaths.length > 0} />
                {annotate && multiple && (annotate.missing.includes(o.key) || annotate.extra.includes(o.key) || annotate.matched.includes(o.key)) ? (
                  <Txt className="text-ink-500 text-xs mt-1">{annotate.matched.includes(o.key) ? t("question.optionMatched") : annotate.missing.includes(o.key) ? t("question.optionMissed") : t("question.optionExtra")}</Txt>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      {/* Attempt detail only: the correct-key list itself lives in the shared answer summary below. */}
      {annotate && multiple ? (
        <View className="mt-3 rounded-2xl bg-sand-100 p-3.5 gap-0.5">
          <Txt className="text-ink-700 text-sm">{t("question.yourSet", { keys: keyList(selected) })}</Txt>
          {annotate.missing.length > 0 ? <Txt className="text-ink-700 text-sm">{t("question.missingSet", { keys: keyList(annotate.missing) })}</Txt> : null}
          {annotate.extra.length > 0 ? <Txt className="text-ink-700 text-sm">{t("question.extraSet", { keys: keyList(annotate.extra) })}</Txt> : null}
        </View>
      ) : null}

      {summary && summaryLabel ? (
        <View
          accessible
          accessibilityRole="summary"
          accessibilityLabel={t(summaryLabel.key, summaryLabel.params)}
          testID="answer-summary"
          className="mt-4 flex-row items-center gap-2.5 rounded-lg py-2.5 pr-3.5 overflow-hidden"
          style={{ backgroundColor: summaryTone.bg, borderLeftColor: summaryTone.bar, borderLeftWidth: 4, paddingLeft: 12 }}
        >
          <Ionicons name={summaryTone.name} size={20} color={summaryTone.icon} />
          <Txt weight="semibold" className="flex-1 text-sm text-ink-900">{t(summaryLabel.key, summaryLabel.params)}</Txt>
        </View>
      ) : null}

      {reveal && hasExplanation ? (
        <View className={`${summary ? "mt-3" : "mt-4"} rounded-2xl bg-sand-100 p-3.5`} style={{ minWidth: 0, maxWidth: "100%", overflow: "hidden" }}>
          <Txt weight="semibold" className="text-ink-900 text-sm">{t("question.explanation")}</Txt>
          {explanationParts.text ? <MathText size={14} lineHeight={24} className="text-ink-700 mt-1">{explanationParts.text}</MathText> : null}
          <QuestionFigures paths={question.explanationAssetPaths} role="explanation" idPrefix={question.id + "-e"} />
          <FigureDescriptions items={explanationParts.descriptions} role="explanation" hasAssets={question.explanationAssetPaths.length > 0} />
        </View>
      ) : null}

      {showSources && sources.length === 0 && question.source ? (
        <View className="mt-4">
          <Txt weight="semibold" className="text-ink-500 text-xs uppercase" style={{ letterSpacing: 0.6 }}>{t("question.sources")}</Txt>
          <Txt className="text-ink-500 text-xs leading-5 mt-1">
            {[
              question.source.questionNumber ? t("question.number", { n: question.source.questionNumber }) : null,
              question.source.pageNumber ? t("question.page", { n: question.source.pageNumber }) : null,
              question.source.filename
            ].filter(Boolean).join(" · ")}
          </Txt>
        </View>
      ) : null}

      {showSources && sources.length > 0 ? (
        <View className="mt-4">
          <Txt weight="semibold" className="text-ink-500 text-xs uppercase" style={{ letterSpacing: 0.6 }}>{t("question.sources")}</Txt>
          {sources.map((a, i) => (
            <Txt key={`${a.paperId}-${i}`} className="text-ink-500 text-xs leading-5 mt-1">
              {[
                a.institutionCode,
                num(a.year),
                a.unit ? t("paper.unit", { unit: a.unit }) : null,
                a.session ? t("paper.session", { session: a.session }) : null,
                a.questionNumber ? t("question.number", { n: a.questionNumber }) : null,
                a.pageNumber ? t("question.page", { n: a.pageNumber }) : null,
                a.sourceFilename
              ].filter(Boolean).join(" · ")}
            </Txt>
          ))}
          {question.appearances.length > sources.length ? (
            <Txt className="text-ink-500 text-xs mt-1">+{num(question.appearances.length - sources.length)}</Txt>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
