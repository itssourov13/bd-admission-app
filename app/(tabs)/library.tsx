import { useMemo, useState } from "react";
import { FlatList, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Card, Chip, IconTile, PublisherMark, Screen, Tappable, Txt } from "@/components/ui";
import { SectionHeader } from "@/components/ui/ListRow";
import { FilterPill, HeaderAction, SearchField, TabHeader } from "@/components/common/TabHeader";
import { EmptyView, ErrorView, LoadingView } from "@/components/common/StateViews";
import { BookCard } from "@/components/library/BookCard";
import { useQuery } from "@/hooks/useQuery";
import { href } from "@/features/navigation/links";
import { presentPublishers } from "@/features/library/presentation";
import { filterBooks, isBookAvailable as bookIsAvailable, isFilterActive, listCollections, localizedName, type BookFilter } from "@/features/library/model";
import { useLang, useNum, useT } from "@/i18n";
import { useTheme } from "@/settings";
import { listAllBooks, listPublishers } from "@/repositories/library";
import type { BookSummary, PublisherSummary } from "@/types/domain";

type Row = { kind: "publisher"; p: PublisherSummary } | { kind: "book"; b: BookSummary };

/** Library tab: publishers with real (possibly zero) content counts, your installed shelf, search and filters. */
export default function LibraryScreen() {
  const { colors } = useTheme();
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const router = useRouter();
  const q = useQuery(async (db) => ({ publishers: await listPublishers(db), books: await listAllBooks(db) }));
  const [filter, setFilter] = useState<BookFilter>({});
  const books = q.data?.books;
  const collections = useMemo(() => listCollections(books ?? []), [books]);
  const categories = useMemo(() => [...new Set((books ?? []).map((b) => b.targetCategory))], [books]);
  const filtering = isFilterActive(filter);
  const rows = useMemo<Row[]>(() => filtering
    ? filterBooks(books ?? [], filter).map((b) => ({ kind: "book" as const, b }))
    : presentPublishers(q.data?.publishers ?? [], books ?? []).map((p) => ({ kind: "publisher" as const, p })), [filtering, filter, books, q.data]);
  const set = (patch: Partial<BookFilter>) => setFilter((f) => ({ ...f, ...patch }));
  const showBar = (books?.length ?? 0) > 0;
  const shelf = useMemo(() => (books ?? []).filter((b) => !bookIsAvailable(b.installState)), [books]);
  const header = (
    <View className="mb-4 gap-4">
      <Tappable accessibilityLabel={t("store.home.title")} onPress={() => router.push(href("/(tabs)/store"))}>
        <Card className="p-3.5 flex-row items-center gap-3">
          <IconTile icon="storefront-outline" tone="gold" solid size={44} />
          <View className="flex-1">
            <Txt weight="bold" className="text-ink-900 text-sm">{t("store.cta.library")}</Txt>
            <Txt className="text-ink-500 text-xs leading-5">{t("store.cta.libraryBody")}</Txt>
          </View>
          <Ionicons name="chevron-forward" size={19} color={colors.ink400} />
        </Card>
      </Tappable>
      {!filtering && shelf.length > 0 ? (
        <View className="gap-3">
          <SectionHeader title={t("pkg.shelfTitle")} count={num(shelf.length)} />
          <Txt className="text-ink-500 text-xs leading-5 -mt-1">{t("pkg.shelfBody")}</Txt>
          {shelf.map((b) => <BookCard key={b.id} book={b} showPublisher />)}
        </View>
      ) : null}
      {showBar ? (
        <>
          <SearchField value={filter.text ?? ""} onChangeText={(text) => set({ text })} placeholder={t("library.searchPlaceholder")} accessibilityLabel={t("library.searchLabel")} clearLabel={t("common.clearSearch")} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <FilterPill label={t("common.all")} selected={!filtering} onPress={() => setFilter({})} />
            {categories.map((c) => <FilterPill key={c} label={t(`library.category.${c}` as const)} selected={filter.category === c} onPress={() => set({ category: filter.category === c ? "all" : c })} />)}
            {collections.map((c) => <FilterPill key={c.name} label={`${c.name} (${num(c.count)})`} selected={filter.collection === c.name} onPress={() => set({ collection: filter.collection === c.name ? "all" : c.name })} />)}
          </ScrollView>
          <SectionHeader title={filtering ? t("library.resultsCount", { n: num(rows.length) }) : t("library.publishersHeading")} />
        </>
      ) : null}
    </View>
  );

  return (
    <Screen edges={["top"]}>
      <View className="px-5">
        <TabHeader
          title={t("tab.library")}
          subtitle={t("library.subtitle")}
          right={<HeaderAction icon="file-tray-stacked-outline" label={t("pkg.manage")} onPress={() => router.push(href("/library/packages"))} />}
        />
      </View>
      {q.loading ? <LoadingView /> : q.error && !q.data ? <ErrorView onRetry={q.reload} /> : (
        <FlatList
          data={rows}
          keyExtractor={(r) => (r.kind === "book" ? `b:${r.b.id}` : `p:${r.p.id}`)}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, flexGrow: rows.length === 0 ? 1 : undefined }}
          ItemSeparatorComponent={() => <View className="h-3" />}
          ListHeaderComponent={header}
          ListEmptyComponent={filtering
            ? <EmptyView icon="search-outline" title={t("library.noResultsTitle")} body={t("library.noResultsBody")} actionLabel={t("library.clearFilters")} onAction={() => setFilter({})} />
            : <EmptyView icon="library-outline" title={t("library.emptyTitle")} body={t("library.emptyBody")} />}
          renderItem={({ item: row }) => {
            if (row.kind === "book") return <BookCard book={row.b} showPublisher />;
            const p = row.p;
            const name = localizedName(p.name, p.nameBn, lang);
            const secondary = lang === "bn" ? p.name : p.nameBn;
            return (
              <Tappable accessibilityLabel={name} onPress={() => router.push(href(`/library/publisher/${encodeURIComponent(p.id)}`))} pressedScale={0.98}>
                <Card className="p-4 flex-row items-center gap-3">
                  <PublisherMark name={p.name} logoKey={p.logoKey} slug={p.slug} />
                  <View className="flex-1">
                    <Txt weight="bold" className="text-ink-900 text-base leading-6">{name}</Txt>
                    {secondary && secondary !== name ? <Txt className="text-ink-500 text-xs leading-5">{secondary}</Txt> : null}
                    <Txt className="text-ink-500 text-xs leading-5 mt-1">
                      {p.availableBooks > 0 ? `${t("library.booksCount", { n: num(p.availableBooks) })} · ${t("library.questionsCount", { n: num(p.questionCount) })}` : t("library.noContentYet")}
                    </Txt>
                    {p.categories.length > 0 || p.installedBooks > 0 || p.unavailableBooks > 0 ? (
                      <View className="flex-row flex-wrap gap-2 mt-2">
                        {p.categories.map((c) => <Chip key={c} label={t(`library.category.${c}` as const)} tone="brand" />)}
                        {p.installedBooks > 0 ? <Chip label={t("library.installedCount", { n: num(p.installedBooks) })} /> : null}
                        {p.unavailableBooks > 0 ? <Chip label={t("library.unavailableCount", { n: num(p.unavailableBooks) })} /> : null}
                      </View>
                    ) : null}
                  </View>
                  <Ionicons name="chevron-forward" size={19} color={colors.ink400} />
                </Card>
              </Tappable>
            );
          }}
        />
      )}
    </Screen>
  );
}
