import { View } from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Card, Tappable, Txt } from "@/components/ui";
import { BookChips } from "@/components/library/BookMeta";
import { href } from "@/features/navigation/links";
import { bookPracticeState, isBookAvailable, localizedName } from "@/features/library/model";
import { useLang, useNum, useT } from "@/i18n";
import { useTheme } from "@/settings";
import { tintFor } from "@/theme";
import type { BookSummary } from "@/types/domain";

/** Stylised book cover: deterministic brand gradient per book, spine highlight, subject glyph. Never claims to be the real cover art. */
export function BookCover({ id, width = 52, height = 70 }: { id: string; width?: number; height?: number }) {
  const [from, to] = tintFor(id);
  return (
    <LinearGradient colors={[from, to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width, height, borderRadius: 10, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
      <View style={{ position: "absolute", left: 6, top: 0, bottom: 0, width: 2, backgroundColor: "rgba(255,255,255,0.28)" }} />
      <View style={{ position: "absolute", left: 10, top: 0, bottom: 0, width: 1, backgroundColor: "rgba(255,255,255,0.14)" }} />
      <Ionicons name="book" size={Math.round(width * 0.44)} color="rgba(255,255,255,0.92)" />
    </LinearGradient>
  );
}

/** One publication card, identical for every publisher and collection (no publisher-specific UI). */
export function BookCard({ book: b, showPublisher = false }: { book: BookSummary; showPublisher?: boolean }) {
  const { colors } = useTheme();
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const router = useRouter();
  const practice = bookPracticeState(b);
  const meta = [showPublisher ? localizedName(b.publisherName, b.publisherNameBn, lang) : null, b.collection, b.authors].filter((x): x is string => Boolean(x)).join(" · ");
  return (
    <Tappable accessibilityLabel={localizedName(b.title, b.titleBn, lang)} onPress={() => router.push(href(`/library/book/${encodeURIComponent(b.id)}`))} pressedScale={0.98}>
      <Card className="p-4 flex-row gap-3">
        <BookCover id={b.id} />
        <View className="flex-1 gap-1.5">
          <View className="flex-row items-start gap-2">
            <View className="flex-1"><Txt weight="bold" className="text-ink-900 text-base leading-6">{localizedName(b.title, b.titleBn, lang)}</Txt></View>
            <Ionicons name="chevron-forward" size={19} color={colors.ink400} style={{ marginTop: 3 }} />
          </View>
          {meta ? <Txt className="text-ink-700 text-xs leading-5">{meta}</Txt> : null}
          <Txt className="text-ink-500 text-xs leading-5">{!isBookAvailable(b.installState) ? (b.questionCount > 0 ? t("library.questionsCount", { n: num(b.questionCount) }) : "") : practice === "provisional"
            ? t("library.provisionalStats", { total: num(b.questionCount), candidates: num(b.reviewCandidateCount) })
            : t("library.questionStats", { total: num(b.questionCount), eligible: num(b.eligibleCount) })}</Txt>
          <BookChips book={b} />
        </View>
      </Card>
    </Tappable>
  );
}
