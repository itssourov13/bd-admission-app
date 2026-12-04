import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, View, type ViewToken } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, Chip, Screen, Txt } from "@/components/ui";
import { ScreenHeader } from "@/components/common/ScreenHeader";
import { QuestionCard } from "@/components/common/QuestionCard";
import { EmptyView, ErrorView, LoadingView } from "@/components/common/StateViews";
import { TocPanel } from "@/components/library/TocPanel";
import { useQuestionReporting } from "@/features/reports/useQuestionReporting";
import { href, scopeParams } from "@/features/navigation/links";
import { adjacentLeaves, breadcrumb, leafSequence } from "@/features/library/toc";
import { localizedName } from "@/features/library/model";
import { useDb } from "@/db/provider";
import { useLang, useNum, useT } from "@/i18n";
import { useTheme } from "@/settings";
import { loadQuestions } from "@/repositories/content";
import { getBook, listBookQuestionIds, listUnits } from "@/repositories/library";
import { getReaderQuestionMeta, getResumeTarget, getUnitProgress, saveReadingPosition, type ReaderQuestionMeta } from "@/repositories/bookReader";
import { bookmarkedIds, toggleBookmark } from "@/repositories/userData";
import type { BookSummary, QuestionView, UnitRow } from "@/types/domain";

const PAGE = 20;
const MAX_UNIT_IDS = 2000;
const SAVE_DELAY_MS = 700;

interface Loaded { book: BookSummary; units: UnitRow[]; unit: UnitRow | null; ids: string[]; progress: Map<string, { total: number; seen: number }> }

/**
 * Sequential book reader: one unit (chapter/topic, including its sub-sections) at a time in the book's own order, with
 * answer + explanation reveal, bookmarks, printed-page chips, previous/next chapter, a data-driven contents panel and
 * persisted resume position (book_reading_progress). Text size follows the global question-text-size setting.
 */
export default function BookReaderScreen() {
  const { colors } = useTheme();
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const db = useDb();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string; unit?: string; q?: string }>();
  const bookId = String(params.id ?? "");
  const [unitId, setUnitId] = useState<string | null>(params.unit ? String(params.unit) : null);
  const [focusQ, setFocusQ] = useState<string | null>(params.q ? String(params.q) : null);
  const [data, setData] = useState<Loaded | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [items, setItems] = useState<QuestionView[]>([]);
  const [meta, setMeta] = useState<Map<string, ReaderQuestionMeta>>(new Map());
  const [marks, setMarks] = useState<Set<string>>(new Set());
  const [shown, setShown] = useState<Set<string>>(new Set());
  const [tocOpen, setTocOpen] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const reporting = useQuestionReporting("browse");
  const listRef = useRef<FlatList<QuestionView>>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unitRef = useRef<string | null>(null);
  const loadingMore = useRef(false);

  const loadViews = useCallback(async (ids: string[]) => {
    const [qs, m, b] = await Promise.all([loadQuestions(db, ids), getReaderQuestionMeta(db, ids), bookmarkedIds(db, ids)]);
    return { qs, m, b };
  }, [db]);

  const open = useCallback(async (wanted: string | null, wantedQ: string | null) => {
    setState("loading");
    try {
      const [book, units] = await Promise.all([getBook(db, bookId), listUnits(db, bookId)]);
      if (!book) { setState("error"); return; }
      let target = wanted;
      let q = wantedQ;
      if (!target) {
        const r = await getResumeTarget(db, bookId);
        if (r.valid) { target = r.unitId; q = q ?? r.questionId; }
      }
      const leaves = leafSequence(units);
      const unit = units.find((u) => u.id === target) ?? leaves[0] ?? null;
      const ids = unit ? await listBookQuestionIds(db, { bookId, unitId: unit.id }, MAX_UNIT_IDS, 0) : [];
      // Load enough pages to include the question being resumed to, then render lazily from there.
      const need = q && ids.includes(q) ? Math.ceil((ids.indexOf(q) + 1) / PAGE) * PAGE : PAGE;
      const first = ids.slice(0, need);
      const [{ qs, m, b }, progress] = await Promise.all([loadViews(first), getUnitProgress(db, bookId)]);
      unitRef.current = unit?.id ?? null;
      setData({ book, units, unit, ids, progress });
      setItems(qs); setMeta(m); setMarks(b); setShown(new Set());
      setFocusQ(q && ids.includes(q) ? q : null);
      setState("ready");
    } catch { setState("error"); }
  }, [db, bookId, loadViews]);

  // Deferred one tick so the loading-state update is not issued synchronously inside the effect body (react-hooks/set-state-in-effect).
  useEffect(() => {
    const timer = setTimeout(() => { void open(unitId, focusQ); }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitId]);

  // Scroll to a resumed/searched question once the list has rendered.
  useEffect(() => {
    if (state !== "ready" || !focusQ) return;
    const index = items.findIndex((x) => x.id === focusQ);
    if (index <= 0) return;
    const timer = setTimeout(() => listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0 }), 80);
    return () => clearTimeout(timer);
  }, [state, focusQ, items]);

  useEffect(() => () => { if (saveTimer.current) clearTimeout(saveTimer.current); }, []);

  const scheduleSave = useCallback((questionId: string) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const page = meta.get(questionId)?.sourcePage ?? null;
      void saveReadingPosition(db, { bookId, unitId: unitRef.current, questionId, sourcePage: page }).catch(() => { /* progress is best-effort */ });
    }, SAVE_DELAY_MS);
  }, [db, bookId, meta]);

  const scheduleSaveRef = useRef(scheduleSave);
  useEffect(() => { scheduleSaveRef.current = scheduleSave; }, [scheduleSave]);
  // Stable callback (FlatList forbids changing onViewableItemsChanged); reads the latest saver through the ref at call time.
  const onViewable = useCallback(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const first = viewableItems.find((v) => v.isViewable && v.item);
    if (first?.item) scheduleSaveRef.current((first.item as QuestionView).id);
  }, []);

  const loadMore = async () => {
    if (!data || loadingMore.current || items.length >= data.ids.length) return;
    loadingMore.current = true;
    try {
      const { qs, m, b } = await loadViews(data.ids.slice(items.length, items.length + PAGE));
      setItems((cur) => [...cur, ...qs]);
      setMeta((cur) => new Map([...cur, ...m]));
      setMarks((cur) => new Set([...cur, ...b]));
    } finally { loadingMore.current = false; }
  };

  const toggle = async (id: string) => {
    try {
      const on = await toggleBookmark(db, id);
      setMarks((cur) => { const next = new Set(cur); if (on) next.add(id); else next.delete(id); return next; });
      setSaveFailed(false);
    } catch { setSaveFailed(true); /* the bookmark state is not toggled optimistically; tell the student the tap did not persist */ }
  };
  const flip = (id: string) => setShown((cur) => { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const goUnit = (u: UnitRow) => { setTocOpen(false); setFocusQ(null); setUnitId(u.id); };

  const nav = useMemo(() => (data?.unit ? adjacentLeaves(data.units, data.unit.id) : { prev: null, next: null }), [data]);

  if (state === "loading" && !data) return <Screen edges={["top"]}><ScreenHeader title="" /><LoadingView /></Screen>;
  if (state === "error" || !data) return <Screen edges={["top"]}><ScreenHeader title="" /><ErrorView onRetry={() => void open(unitId, focusQ)} /></Screen>;

  const { book, units, unit } = data;
  const trail = unit ? breadcrumb(units, unit.id, lang).join(" › ") : "";
  const unitScope = unit ? scopeParams({ bookId, unitId: unit.id }) : null;

  return (
    <Screen edges={["top", "bottom"]}>
      <ScreenHeader
        title={unit ? localizedName(unit.title, unit.titleBn, lang) : localizedName(book.title, book.titleBn, lang)}
        subtitle={trail || localizedName(book.title, book.titleBn, lang)}
        right={
          <View className="flex-row">
          <Pressable accessibilityRole="button" accessibilityLabel={t("search.action")} onPress={() => router.push(href(`/library/search/${bookId}`))} hitSlop={8} className="w-11 h-11 rounded-full items-center justify-center active:bg-sand-100">
            <Ionicons name="search" size={22} color={colors.ink900} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t("reader.contents")} onPress={() => setTocOpen(true)} hitSlop={8} className="w-11 h-11 rounded-full items-center justify-center active:bg-sand-100">
            <Ionicons name="list" size={24} color={colors.ink900} />
          </Pressable>
          </View>
        }
      />
      {saveFailed ? <Card className="mx-5 mb-2 p-3"><Txt accessibilityRole="alert" accessibilityLiveRegion="polite" className="text-ink-700 text-sm">{t("error.saveFailed")}</Txt></Card> : null}
      {state === "loading" ? <LoadingView /> : (
        <FlatList
          ref={listRef}
          data={items}
          keyExtractor={(x) => x.id}
          extraData={{ marks, shown, meta, reported: reporting.reported }}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, flexGrow: items.length === 0 ? 1 : undefined }}
          ItemSeparatorComponent={() => <View className="h-4" />}
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.7}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
          onScrollToIndexFailed={(info) => { listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false }); }}
          ListHeaderComponent={unit ? (
            <View className="mb-3 flex-row flex-wrap gap-2">
              <Chip label={t("library.unitQuestions", { n: num(unit.questionCount) })} tone="neutral" />
              {data.progress.get(unit.id)?.seen ? <Chip label={t("reader.questionsRead", { seen: num(data.progress.get(unit.id)!.seen), total: num(data.progress.get(unit.id)!.total) })} tone="brand" /> : null}
              <Chip label={t("reader.unverifiedKeys")} tone="gold" />
            </View>
          ) : null}
          ListEmptyComponent={<EmptyView icon="list-outline" title={t("reader.chapterEmpty")} actionLabel={t("reader.contents")} onAction={() => setTocOpen(true)} />}
          renderItem={({ item }) => {
            const m = meta.get(item.id);
            const revealed = shown.has(item.id);
            return (
              <Card className="p-4">
                <View className="flex-row flex-wrap gap-2 mb-2">
                  {m?.sourcePage != null ? <Chip label={t("reader.page", { n: num(m.sourcePage) })} tone="neutral" /> : null}
                  {m?.sourceTag ? <Chip label={m.sourceTag} tone="neutral" /> : null}
                  {m && (m.gate === "blocked" || m.flags.length > 0) ? <Chip label={t("reader.flagged")} tone="gold" /> : null}
                </View>
                <QuestionCard question={item} reveal={revealed} showSourceKey bookmarked={marks.has(item.id)} onToggleBookmark={() => void toggle(item.id)} onReport={() => reporting.open(item)} reported={reporting.reported.has(item.id)} />
                {revealed && !item.explanation && item.explanationAssetPaths.length === 0 ? <Txt className="text-ink-500 text-xs mt-3">{t("reader.noExplanation")}</Txt> : null}
                {m?.gate === "blocked" ? <Txt className="text-ink-500 text-xs mt-2">{t("reader.blockedNote")}</Txt> : null}
                <View className="mt-3">
                  <Button label={revealed ? t("reader.hideAnswer") : t("reader.showAnswer")} variant="outline" size="md" onPress={() => flip(item.id)} />
                </View>
              </Card>
            );
          }}
          ListFooterComponent={
            <View className="mt-5 gap-2.5">
              {unitScope && unit && unit.questionCount > 0 ? <Button label={t("reader.practiceChapter")} icon={<Ionicons name="flash" size={18} color={colors.white} />} onPress={() => router.push(href("/flash/setup", unitScope))} /> : null}
              <View className="flex-row gap-2.5">
                <View className="flex-1"><Button label={t("reader.prevChapter")} variant="outline" size="md" disabled={!nav.prev} onPress={() => nav.prev && goUnit(nav.prev)} /></View>
                <View className="flex-1"><Button label={nav.next ? t("reader.nextChapter") : t("reader.endOfBook")} variant="outline" size="md" disabled={!nav.next} onPress={() => nav.next && goUnit(nav.next)} /></View>
              </View>
            </View>
          }
        />
      )}
      <TocPanel visible={tocOpen} units={units} currentUnitId={unit?.id} progress={data.progress} onSelect={goUnit} onClose={() => setTocOpen(false)} />
      {reporting.sheet}
    </Screen>
  );
}
