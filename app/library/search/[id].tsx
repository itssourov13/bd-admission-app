import { useEffect, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Button, Card, Screen, Txt } from "@/components/ui";
import { ScreenHeader } from "@/components/common/ScreenHeader";
import { TextField } from "@/components/common/TextField";
import { EmptyView, ErrorView, LoadingView } from "@/components/common/StateViews";
import { href } from "@/features/navigation/links";
import { useDb } from "@/db/provider";
import { useNum, useT } from "@/i18n";
import { normalizeSearch, SEARCH_MAX_CHARS } from "@/repositories/search";
import { searchBooks, type SearchHit, type SearchMode } from "@/repositories/bookSearch";
import { createRequestGate } from "@/services/requestGate";

const PAGE = 25;

/** Offline in-book search. Tapping a result opens the reader at the exact question. */
export default function BookSearchScreen() {
  const t = useT();
  const num = useNum();
  const db = useDb();
  const router = useRouter();
  const bookId = String(useLocalSearchParams<{ id: string }>().id ?? "");
  const [input, setInput] = useState("");
  const [term, setTerm] = useState<string | null>(null);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [mode, setMode] = useState<SearchMode>("fts");
  const [more, setMore] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [gate] = useState(() => createRequestGate());

  useEffect(() => {
    const timer = setTimeout(() => setTerm(normalizeSearch(input)), 300);
    return () => clearTimeout(timer);
  }, [input]);

  useEffect(() => {
    // Deferred to a microtask so state is never set synchronously in the effect body; the request gate guards staleness.
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (!term) { setHits([]); setState("idle"); return; }
      const id = gate.begin();
      setState("loading");
      searchBooks(db, term, { bookId: bookId === "all" ? undefined : bookId, limit: PAGE })
        .then((r) => { if (!gate.isCurrent(id)) return; setHits(r.hits); setMode(r.mode); setMore(r.hits.length === PAGE); setState("ready"); })
        .catch(() => { if (gate.isCurrent(id)) setState("error"); });
    });
    return () => { cancelled = true; };
  }, [db, term, bookId, gate]);

  const loadMore = async () => {
    if (!term || !more) return;
    const id = gate.current();
    const r = await searchBooks(db, term, { bookId: bookId === "all" ? undefined : bookId, limit: PAGE, offset: hits.length });
    if (!gate.isCurrent(id)) return;
    setHits((cur) => [...cur, ...r.hits]);
    setMore(r.hits.length === PAGE);
  };

  return (
    <Screen edges={["top", "bottom"]}>
      <ScreenHeader title={t("search.title")} />
      <View className="px-5 pb-3">
        <TextField value={input} onChangeText={setInput} placeholder={t("search.placeholder")} accessibilityLabel={t("search.placeholder")} maxLength={SEARCH_MAX_CHARS} returnKeyType="search" autoFocus autoCorrect={false} autoCapitalize="none" clearButtonMode="while-editing" />
        {mode === "like" && state === "ready" ? <Txt className="text-ink-500 text-xs mt-2">{t("search.fallback")}</Txt> : null}
      </View>
      {state === "loading" ? <LoadingView /> : state === "error" ? <ErrorView onRetry={() => setTerm((x) => (x ? `${x} ` : x))} /> : state === "idle" ? (
        <Txt className="text-ink-500 text-sm leading-6 px-5">{t("search.hint")}</Txt>
      ) : (
        <FlatList
          data={hits}
          keyExtractor={(h) => `${h.bookId}-${h.questionId}`}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, flexGrow: hits.length === 0 ? 1 : undefined }}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <View className="h-2.5" />}
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.6}
          ListEmptyComponent={<EmptyView title={t("search.empty", { q: term ?? "" })} />}
          ListFooterComponent={more ? <View className="mt-3"><Button label={t("search.more")} variant="outline" onPress={() => void loadMore()} /></View> : null}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" onPress={() => router.push(href(`/library/read/${item.bookId}`, { ...(item.unitId ? { unit: item.unitId } : {}), q: item.questionId }))}>
              <Card className="p-3.5">
                <Txt className="text-ink-900 text-sm leading-6">
                  {item.snippet.map((s, i) => <Txt key={i} weight={s.hit ? "bold" : "regular"} className={s.hit ? "text-brand-700" : "text-ink-900"} style={s.hit ? { textDecorationLine: "underline" } : undefined}>{s.text}</Txt>)}
                </Txt>
                <Txt className="text-ink-500 text-xs mt-1.5">{[item.unitTitle, item.sourcePage != null ? t("reader.page", { n: num(item.sourcePage) }) : null].filter(Boolean).join(" · ")}</Txt>
              </Card>
            </Pressable>
          )}
        />
      )}
    </Screen>
  );
}
