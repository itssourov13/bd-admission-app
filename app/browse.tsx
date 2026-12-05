import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, ScrollView, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { scopeFromParams } from "@/features/navigation/links";
import { Button, Card, Screen, Txt } from "@/components/ui";
import { ChoiceChip } from "@/components/common/Toggle";
import { TextField } from "@/components/common/TextField";
import { ScreenHeader } from "@/components/common/ScreenHeader";
import { QuestionCard } from "@/components/common/QuestionCard";
import { useQuestionReporting } from "@/features/reports/useQuestionReporting";
import { EmptyView, ErrorView, LoadingView } from "@/components/common/StateViews";
import { useDb } from "@/db/provider";
import { useNum, useT, type TranslationKey } from "@/i18n";
import { countQuestionsBySubject, listPaperQuestionIds, loadQuestions } from "@/repositories/content";
import { listBookQuestionIds } from "@/repositories/library";
import { bookmarkedIds, toggleBookmark } from "@/repositories/userData";
import { normalizeSearch, SEARCH_MAX_CHARS } from "@/repositories/search";
import { isFilterChange } from "@/services/filterSelection";
import { createRequestGate } from "@/services/requestGate";
import { buildSubjectOptions, SUBJECT_LABEL_KEYS, type SubjectOption } from "@/services/subjects";
import type { QuestionView } from "@/types/domain";

const PAGE = 20;
const SEARCH_DEBOUNCE_MS = 300;

/** Read-only paper browser, grouped by canonical subject order and filterable without losing pagination. */
export default function BrowseScreen() {
  const t = useT();
  const num = useNum();
  const db = useDb();
  const p = scopeFromParams(useLocalSearchParams());
  const paperId = String(p.paperId ?? "");
  // Book/unit browsing (Phase 8) shares this screen: same list, subject filter and bookmarks, different id source.
  const bookId = p.bookId;
  const unitId = p.unitId;
  const [items, setItems] = useState<QuestionView[]>([]);
  const [marks, setMarks] = useState<Set<string>>(new Set());
  const [subjectOptions, setSubjectOptions] = useState<SubjectOption[]>([]);
  const [subject, setSubject] = useState<string | undefined>();
  const [total, setTotal] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const reporting = useQuestionReporting("browse");
  const [search, setSearch] = useState<string | undefined>();
  // Only the newest request may write state, so a slow older query can never overwrite fresher results.
  const gate = useRef(createRequestGate()).current;

  // Debounce typing: one bounded query per pause, never per keystroke. Terms under 2 characters clear the search.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(normalizeSearch(searchInput) ?? undefined), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadPage = useCallback(async (offset: number, selectedSubject = subject, term = search) => {
    const ids = bookId ? await listBookQuestionIds(db, { bookId, unitId }, PAGE, offset, selectedSubject, term) : await listPaperQuestionIds(db, paperId, PAGE, offset, selectedSubject, term);
    const qs = await loadQuestions(db, ids);
    const b = await bookmarkedIds(db, ids);
    return { qs, ids, b };
  }, [db, paperId, bookId, unitId, subject, search]);

  // The first page no longer waits for the subject counts, and a subject/search change no longer re-runs them.
  const first = useCallback(() => {
    const id = gate.begin();
    return loadPage(0, subject, search)
      .then(({ qs, ids, b }) => {
        if (!gate.isCurrent(id)) return;
        setItems(qs);
        setMarks(b);
        setMore(ids.length === PAGE);
        setState("ready");
      })
      .catch(() => { if (gate.isCurrent(id)) setState("error"); });
  }, [loadPage, subject, search, gate]);

  useEffect(() => { void first(); }, [first]);

  // Scope-level subject counts: computed once per scope, off the first-page critical path.
  useEffect(() => {
    let cancelled = false;
    countQuestionsBySubject(db, bookId ? { bookId, unitId } : { paperId })
      .then((counts) => {
        if (cancelled) return;
        setSubjectOptions(buildSubjectOptions(counts.bySubject));
        setTotal(counts.total);
      })
      .catch(() => { /* Counts are decoration for the filter chips; the list itself reports its own errors. */ });
    return () => { cancelled = true; };
  }, [db, paperId, bookId, unitId]);

  const loadMore = async () => {
    if (busy || !more) return;
    setBusy(true);
    const id = gate.current();
    try {
      const { qs, ids, b } = await loadPage(items.length, subject, search);
      if (!gate.isCurrent(id)) return;
      setItems((cur) => [...cur, ...qs]);
      setMarks((cur) => new Set([...cur, ...b]));
      setMore(ids.length === PAGE);
    } catch {
      // A failure from a request that a newer search/filter already replaced must not blank the fresh list.
      if (gate.isCurrent(id)) setState("error");
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (id: string) => {
    try {
      const on = await toggleBookmark(db, id);
      setMarks((cur) => { const next = new Set(cur); if (on) next.add(id); else next.delete(id); return next; });
    } catch {
      // Keep the current visual state when the database write fails.
    }
  };

  const changeSubject = (value: string | undefined) => {
    // Re-selecting the active chip (including "All") must not enter loading: the same-value setSubject would not re-run
    // the first-page effect, leaving the screen stuck on the loading view (BRW-01).
    if (!isFilterChange(subject, value)) return;
    setState("loading");
    setSubject(value);
  };

  const subjectLabel = (value: string) => {
    const key = SUBJECT_LABEL_KEYS[value as keyof typeof SUBJECT_LABEL_KEYS] as TranslationKey | undefined;
    return key ? t(key) : value;
  };

  return (
    <Screen edges={["top", "bottom"]}>
      <ScreenHeader title={bookId ? t("library.browseTitle") : t("browse.title")} />
      <View className="px-5 pb-3">
        <TextField
          value={searchInput}
          onChangeText={setSearchInput}
          placeholder={t("browse.searchPlaceholder")}
          accessibilityLabel={t("browse.searchLabel")}
          maxLength={SEARCH_MAX_CHARS}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
        />
      </View>
      {subjectOptions.length > 0 ? (
        <View className="pb-3">
          <Txt weight="semibold" className="text-ink-900 px-5 mb-2">{t("browse.subjectFilter")}</Txt>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
            <ChoiceChip
              label={`${t("browse.allSubjects")} · ${num(total)}`}
              selected={subject === undefined}
              onPress={() => changeSubject(undefined)}
            />
            {subjectOptions.map((option) => (
              <ChoiceChip
                key={option.subject}
                label={`${subjectLabel(option.subject)} · ${num(option.count)}`}
                selected={subject === option.subject}
                onPress={() => changeSubject(option.subject)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {state === "loading" ? <LoadingView /> : state === "error" ? (
        <ErrorView onRetry={() => { setState("loading"); void first(); }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(x) => x.id}
          extraData={{ marks, reported: reporting.reported }}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, flexGrow: items.length === 0 ? 1 : undefined }}
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.6}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <View className="h-4" />}
          ListEmptyComponent={
            search
              ? <EmptyView title={t("browse.searchEmpty", { q: search })} actionLabel={t("browse.clearSearch")} onAction={() => setSearchInput("")} />
              : subject
              ? <EmptyView title={t("browse.subjectEmpty", { subject: subjectLabel(subject) })} actionLabel={t("browse.showAll")} onAction={() => changeSubject(undefined)} />
              : <EmptyView title={t("browse.empty")} />
          }
          renderItem={({ item }) => (
            <Card className="p-4">
              <QuestionCard question={item} reveal showSources showSourceKey={Boolean(bookId)} bookmarked={marks.has(item.id)} onToggleBookmark={() => void toggle(item.id)} onReport={() => reporting.open(item)} reported={reporting.reported.has(item.id)} />
            </Card>
          )}
          ListFooterComponent={more ? (
            <View className="mt-4">
              <Button label={t("browse.more")} variant="outline" loading={busy} onPress={() => void loadMore()} />
            </View>
          ) : null}
        />
      )}
      {reporting.sheet}
    </Screen>
  );
}
