import { useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, PublisherMark, Screen, Txt, UniversityLogo } from "@/components/ui";
import { SessionDrawer } from "@/components/library/SessionDrawer";
import { ScreenHeader } from "@/components/common/ScreenHeader";
import { BookChips, BookProvenance } from "@/components/library/BookMeta";
import { EmptyView, ErrorView, LoadingView } from "@/components/common/StateViews";
import { useQuery } from "@/hooks/useQuery";
import { href, scopeParams } from "@/features/navigation/links";
import { bookPracticeState, isBookAvailable, localizedName, rightsNeedsAttention } from "@/features/library/model";
import { universityKeyForBook } from "@/features/library/presentation";
import { useBrand } from "@/features/branding/useBrand";
import { groupUnitsByRoot, hasSessionHierarchy, type UnitGroup } from "@/features/library/sessions";
import { universityMetas } from "@/features/catalog/universities";
import type { UnitRow } from "@/types/domain";
import { useLang, useNum, useT } from "@/i18n";
import { useTheme } from "@/settings";
import { getBook, listUnits } from "@/repositories/library";
import { getBookOverview, getResumeTarget, getUnitProgress } from "@/repositories/bookReader";
import { listBookTemplates } from "@/repositories/bookTests";
import { getBookPackageContext } from "@/repositories/packages";
import { BookPackagePanel } from "@/components/library/BookPackagePanel";
import { BookTests } from "@/components/library/BookTests";
import { TocPanel } from "@/components/library/TocPanel";
import { CUSTOM_PRACTICE_LIMITS } from "@/services/exam";

/** Book details → chapter/unit tree → practice (Flash / custom) or browse, reusing the shared practice scope (bookId/unitId). */
export default function BookScreen() {
  const { colors } = useTheme();
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const router = useRouter();
  const id = String(useLocalSearchParams<{ id: string }>().id ?? "");
  const q = useQuery(async (db) => {
    const [book, units] = await Promise.all([getBook(db, id), listUnits(db, id)]);
    const [overview, resume, progress, templates] = book ? await Promise.all([getBookOverview(db, id), getResumeTarget(db, id), getUnitProgress(db, id), listBookTemplates(db, id)]) : [null, null, null, []];
    const pkg = book ? await getBookPackageContext(db, id) : null;
    return { book, units, overview, resume, progress, templates, pkg };
  }, [id]);
  const [tocOpen, setTocOpen] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const brandRegistry = useBrand();

  if (q.loading) return <Screen edges={["top"]}><ScreenHeader title="" /><LoadingView /></Screen>;
  if (q.error && !q.data) return <Screen edges={["top"]}><ScreenHeader title="" /><ErrorView onRetry={q.reload} /></Screen>;
  const { book, units, overview, resume, progress, templates, pkg } = q.data!;
  if (!book) return <Screen edges={["top"]}><ScreenHeader title="" /><EmptyView title={t("library.notFound")} actionLabel={t("common.back")} onAction={() => router.back()} /></Screen>;

  const available = isBookAvailable(book.installState);
  const practice = bookPracticeState(book);
  const poolSize = book.eligibleCount > 0 ? book.eligibleCount : book.reviewCandidateCount;
  const canCustom = practice !== "none" && poolSize >= CUSTOM_PRACTICE_LIMITS.minQuestions;
  const bookScope = scopeParams({ bookId: book.id });
  const groups = groupUnitsByRoot(units);
  // Publications with their own hierarchy vocabulary (subject/paper/chapter/topic) get subject cards + contents; legacy
  // session books keep their drawers.
  const structured = units.some((u) => u.role);
  const roots = units.filter((u) => u.depth === 0);
  const drawers = !structured && hasSessionHierarchy(groups);
  const resumeUnit = resume?.valid ? units.find((u) => u.id === resume.unitId) ?? null : null;
  const readParams = (unitId?: string, qid?: string | null) => ({ ...(unitId ? { unit: unitId } : {}), ...(qid ? { q: qid } : {}) });
  const metas = universityMetas(brandRegistry);
  const uniKey = universityKeyForBook(book.examRelevance, metas);
  const uni = uniKey ? metas.find((u) => u.key === uniKey) ?? null : null;
  const logo = uni ? { key: uni.key, shortName: uni.shortName } : null;
  const brand = book.collection && brandRegistry.publisher(book.collection) ? book.collection : null;

  return (
    <Screen edges={["top", "bottom"]}>
      <ScreenHeader title={localizedName(book.title, book.titleBn, lang)} subtitle={localizedName(book.publisherName, book.publisherNameBn, lang)} />
      <FlatList<UnitGroup | UnitRow>
        data={available ? (structured ? roots : drawers ? groups : units) : []}
        keyExtractor={(u) => ("root" in u ? u.root.id : u.id)}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28 }}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        ListHeaderComponent={
          <View className="gap-3 mb-4">
            <Card className="p-4 gap-3">
              {logo || brand ? (
                <View className="flex-row items-center gap-3">
                  {logo ? <UniversityLogo universityKey={logo.key} shortName={logo.shortName} size={56} /> : null}
                  {brand ? <PublisherMark name={brand} slug={brand.trim().toLowerCase()} size={56} /> : null}
                </View>
              ) : null}
              <BookChips book={book} />
              {book.description ? <Txt className="text-ink-700 text-sm leading-6">{book.description}</Txt> : null}
              {rightsNeedsAttention(book) ? <Txt className="text-ink-500 text-xs leading-5">{t("library.rightsAttention")}</Txt> : null}
              <Txt className="text-ink-700 text-sm leading-5">{practice === "provisional"
                ? t("library.provisionalStats", { total: num(book.questionCount), candidates: num(book.reviewCandidateCount) })
                : t("library.questionStats", { total: num(book.questionCount), eligible: num(book.eligibleCount) })}</Txt>
              {overview && overview.total > 0 ? (
                <View className="gap-1">
                  <Txt className="text-ink-700 text-sm leading-5">{t("reader.statsLine", { total: num(overview.total), units: num(overview.unitCount) })}</Txt>
                  <Txt className="text-ink-700 text-sm leading-5">{t("reader.explained", { n: num(overview.withExplanation) })}</Txt>
                  {overview.seen > 0 ? <Txt className="text-brand-700 text-sm leading-5" weight="semibold">{t("reader.questionsRead", { seen: num(overview.seen), total: num(overview.total) })}</Txt> : null}
                </View>
              ) : null}
              <BookProvenance book={book} />
            </Card>
            {!available ? (
              pkg && (pkg.offer || pkg.storedCount > 0)
                ? <BookPackagePanel book={book} ctx={pkg} />
                : <EmptyView icon="cloud-offline-outline" title={t("library.bookUnavailableTitle")} body={t("library.bookUnavailableBody")} />
            ) : (
              <>
                {pkg ? <BookPackagePanel book={book} ctx={pkg} /> : null}
                {practice === "provisional" ? <Card className="p-3.5"><Txt className="text-ink-700 text-sm leading-5">{t("library.provisionalNote")}</Txt></Card> : null}
                {practice === "none" ? <Card className="p-3.5"><Txt className="text-ink-700 text-sm leading-5">{t("library.noPracticeNote")}</Txt></Card> : null}
                <View className="gap-2.5">
                  {structured && book.questionCount > 0 ? (
                    <>
                      <Button label={resumeUnit ? t("reader.continue") : t("reader.read")} icon={<Ionicons name="book" size={18} color={colors.white} />} onPress={() => router.push(href(`/library/read/${book.id}`, readParams(resumeUnit?.id, resume?.questionId)))} />
                      {resumeUnit ? <Txt className="text-ink-500 text-xs leading-5 -mt-1">{localizedName(resumeUnit.title, resumeUnit.titleBn, lang)}</Txt> : null}
                      <Button label={t("search.action")} variant="outline" icon={<Ionicons name="search" size={18} color={colors.ink700} />} onPress={() => router.push(href(`/library/search/${book.id}`))} />
                      <Button label={t("reader.contents")} variant="outline" icon={<Ionicons name="list" size={18} color={colors.ink700} />} onPress={() => setTocOpen(true)} />
                    </>
                  ) : null}
                  <Button label={t("library.practiceBook")} disabled={practice === "none"} icon={<Ionicons name="flash" size={18} color={colors.white} />} onPress={() => router.push(href("/flash/setup", bookScope))} />
                  <Button label={t("library.examBook")} variant="outline" disabled={!canCustom} onPress={() => router.push(href("/exam/setup", bookScope))} />
                  <Button label={t("library.browseBook")} variant="ghost" disabled={book.questionCount === 0} onPress={() => router.push(href("/browse", bookScope))} />
                  <Txt className="text-ink-500 text-xs leading-5">{t("library.customNote")}</Txt>
                </View>
                {practice !== "none" ? <BookTests bookId={book.id} templates={templates} /> : null}
                <Txt font="display" weight="bold" className="text-ink-900 text-lg mt-3">{t(drawers ? "library.sessionsTitle" : "library.unitsTitle")}</Txt>
              </>
            )}
          </View>
        }
        ListEmptyComponent={available ? <EmptyView icon="list-outline" title={t("library.noUnits")} /> : null}
        renderItem={({ item }) => {
          if ("root" in item) {
            return <SessionDrawer bookId={book.id} group={item} logo={logo} expanded={Boolean(open[item.root.id])} onToggle={() => setOpen((o) => ({ ...o, [item.root.id]: !o[item.root.id] }))} />;
          }
          const u = item;
          if (structured) {
            const p = progress?.get(u.id);
            return (
              <Card className="p-3.5">
                <Pressable accessibilityRole="button" accessibilityLabel={localizedName(u.title, u.titleBn, lang)} onPress={() => router.push(href(`/library/read/${book.id}`, readParams(u.id)))}>
                  <Txt weight="semibold" className="text-ink-900 text-base leading-6">{localizedName(u.title, u.titleBn, lang)}</Txt>
                  <Txt className="text-ink-500 text-xs mt-0.5">{[t("library.unitQuestions", { n: num(u.questionCount) }), p && p.seen > 0 ? t("reader.questionsRead", { seen: num(p.seen), total: num(p.total) }) : null].filter(Boolean).join(" · ")}</Txt>
                  {p && p.total > 0 ? <View className="h-1.5 rounded-full bg-sand-100 mt-2.5 overflow-hidden"><View className="h-1.5 rounded-full bg-brand-600" style={{ width: `${Math.round((p.seen / p.total) * 100)}%` }} /></View> : null}
                </Pressable>
              </Card>
            );
          }
          const unitScope = scopeParams({ bookId: book.id, unitId: u.id });
          return (
            <Card className="p-3.5" style={{ marginLeft: Math.min(u.depth, 3) * 14 }}>
              <Txt weight="semibold" className="text-ink-900 text-sm leading-5">{localizedName(u.title, u.titleBn, lang)}</Txt>
              <Txt className="text-ink-500 text-xs mt-0.5">{t("library.unitQuestions", { n: num(u.questionCount) })}</Txt>
              {u.questionCount > 0 ? (
                <View className="flex-row gap-2 mt-2.5">
                  <Pressable accessibilityRole="button" accessibilityLabel={`${t("library.unitPractice")} ${u.title}`} onPress={() => router.push(href("/flash/setup", unitScope))} className="flex-row items-center gap-1 rounded-full bg-brand-100 px-3 py-1.5">
                    <Ionicons name="flash" size={14} color={colors.brand700} /><Txt weight="semibold" className="text-brand-700 text-xs">{t("library.unitPractice")}</Txt>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${t("library.unitBrowse")} ${u.title}`} onPress={() => router.push(href("/browse", unitScope))} className="flex-row items-center gap-1 rounded-full bg-sand-100 px-3 py-1.5">
                    <Ionicons name="reader-outline" size={14} color={colors.ink700} /><Txt weight="semibold" className="text-ink-700 text-xs">{t("library.unitBrowse")}</Txt>
                  </Pressable>
                </View>
              ) : null}
            </Card>
          );
        }}
      />
      {structured ? <TocPanel visible={tocOpen} units={units} currentUnitId={resumeUnit?.id} progress={progress ?? undefined} onSelect={(u) => { setTocOpen(false); router.push(href(`/library/read/${book.id}`, readParams(u.id))); }} onClose={() => setTocOpen(false)} /> : null}
    </Screen>
  );
}
