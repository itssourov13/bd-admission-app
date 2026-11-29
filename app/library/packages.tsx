import { useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, Chip, Screen, Txt } from "@/components/ui";
import { ScreenHeader } from "@/components/common/ScreenHeader";
import { ErrorView, LoadingView } from "@/components/common/StateViews";
import { useQuery } from "@/hooks/useQuery";
import { usePackageJob } from "@/hooks/usePackageJob";
import { href } from "@/features/navigation/links";
import { localizedName } from "@/features/library/model";
import { megabytes, PACKAGE_HISTORY_KEYS } from "@/features/library/packageUi";
import { listManagedBooks } from "@/repositories/packages";
import { deleteStoredPackages, listStoredPackages, recentPackageEvents, removeBook, storageSummary } from "@/services/packageManager";
import { freeStorageBytes, packageStore, fetchCatalogueText } from "@/services/packageRuntime";
import { refreshRemoteCatalogue } from "@/services/catalogueRefresh";
import { REMOTE_CATALOGUE_URL } from "@/config/catalogue";
import { useLang, useNum, useT } from "@/i18n";
import { useTheme } from "@/settings";
import { useDb } from "@/db/provider";

/** Storage overview and per-book package management: remove content (keep ZIP), remove both, delete only the stored ZIP, reinstall offline. */
export default function PackagesScreen() {
  const { colors } = useTheme();
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const router = useRouter();
  const db = useDb();
  const { state, jobs } = usePackageJob();
  const [notice, setNotice] = useState<string | null>(null);
  const q = useQuery(async (d) => {
    const [summary, books, stored, events] = await Promise.all([storageSummary(d), listManagedBooks(d), listStoredPackages(d, packageStore), recentPackageEvents(d, 15)]);
    return { summary, books, stored, events };
  }, [state.phase]);

  if (q.loading) return <Screen edges={["top"]}><ScreenHeader title={t("pkg.manage.title")} /><LoadingView /></Screen>;
  if (q.error && !q.data) return <Screen edges={["top"]}><ScreenHeader title={t("pkg.manage.title")} /><ErrorView onRetry={q.reload} /></Screen>;
  const { summary, books, stored, events } = q.data!;
  const busy = state.phase === "acquiring" || state.phase === "installing";
  const free = freeStorageBytes();

  const confirm = (message: string, run: () => Promise<void>) => {
    if (busy) { setNotice(t("pkg.manage.busy")); return; }
    Alert.alert(t("pkg.manage.title"), message, [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("pkg.manage.confirmAction"), style: "destructive", onPress: () => { void run().then(() => q.reload()); } }
    ]);
  };

  return (
    <Screen edges={["top", "bottom"]}>
      <ScreenHeader title={t("pkg.manage.title")} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, gap: 14 }}>
        <Card className="p-4 gap-1.5">
          <Txt weight="bold" className="text-ink-900 text-base">{t("pkg.manage.storage")}</Txt>
          <Txt className="text-ink-700 text-sm leading-5">{t("pkg.manage.books", { n: num(summary.installedBooks), q: num(summary.installedQuestions) })}</Txt>
          <Txt className="text-ink-700 text-sm leading-5">{t("pkg.manage.packages", { n: num(summary.storedPackages), size: num(megabytes(summary.packageBytes)) })}</Txt>
          {free != null ? <Txt className="text-ink-500 text-xs leading-5">{t("pkg.manage.free", { size: num(Math.round(free / 1_048_576)) })}</Txt> : null}
        </Card>

        <Button label={t("pkg.manage.import")} icon={<Ionicons name="folder-open" size={18} color={colors.white} />} onPress={() => router.push(href("/library/install/any"))} />
        {REMOTE_CATALOGUE_URL ? (
          <Button variant="outline" label={t("pkg.manage.checkNew")} onPress={() => { void refreshRemoteCatalogue(db, REMOTE_CATALOGUE_URL, fetchCatalogueText).then((r) => { setNotice(r.ok ? t("pkg.manage.checkDone") : t("pkg.manage.checkFail")); q.reload(); }); }} />
        ) : null}
        {notice ? <Txt className="text-ink-700 text-sm leading-5">{notice}</Txt> : null}

        <Txt font="display" weight="bold" className="text-ink-900 text-lg mt-1">{t("pkg.manage.booksHeading")}</Txt>
        {books.length === 0 ? <Txt className="text-ink-500 text-sm">{t("pkg.manage.noBooks")}</Txt> : books.map((b) => {
          const name = localizedName(b.title, b.titleBn, lang);
          const pkg = stored.find((s) => s.bookId === b.bookId);
          const hasZip = Boolean(pkg);
          return (
            <Card key={b.bookId} className="p-4 gap-2.5">
              <Txt weight="bold" className="text-ink-900 text-base leading-6">{name}</Txt>
              <View className="flex-row flex-wrap gap-2">
                <Chip label={t(b.installState === "installed" ? "library.state.installed" : "library.state.removed")} tone={b.installState === "installed" ? "gold" : "neutral"} />
                <Chip label={t("pkg.preview.version", { n: num(b.contentVersion), label: "" })} />
                {hasZip ? <Chip label={`${t("pkg.storedCopy")} · ${t("pkg.size", { size: num(megabytes(pkg!.bytes)) })}`} tone="brand" /> : <Chip label={t("pkg.manage.noZip")} />}
                {pkg && !pkg.fileExists ? <Chip label={t("pkg.manage.zipMissing")} /> : null}
              </View>
              {b.installState === "removed" && pkg?.fileExists ? (
                <Button label={t("pkg.reinstall")} icon={<Ionicons name="refresh" size={18} color={colors.white} />} onPress={() => { if (busy) { setNotice(t("pkg.manage.busy")); return; } void jobs.startReinstall(b.bookId); router.push(href(`/library/install/${encodeURIComponent(b.bookId)}`)); }} />
              ) : null}
              {b.installState === "installed" ? (
                <Button variant="outline" label={t("pkg.manage.removeKeep")} onPress={() => confirm(t("pkg.manage.confirmRemove", { title: name }), async () => { await removeBook(db, packageStore, b.bookId); setNotice(t("pkg.manage.removed")); })} />
              ) : null}
              {b.installState === "installed" && hasZip ? (
                <Button variant="ghost" label={t("pkg.manage.removeAll")} onPress={() => confirm(t("pkg.manage.confirmRemoveAll", { title: name }), async () => { await removeBook(db, packageStore, b.bookId, { deleteArchive: true }); setNotice(t("pkg.manage.removed")); })} />
              ) : null}
              {hasZip ? (
                <Button variant="ghost" label={t("pkg.manage.deleteZip")} onPress={() => confirm(t("pkg.manage.confirmDeleteZip"), async () => { await deleteStoredPackages(db, packageStore, b.bookId); setNotice(t("pkg.manage.zipDeleted")); })} />
              ) : null}
            </Card>
          );
        })}

        <Txt font="display" weight="bold" className="text-ink-900 text-lg mt-1">{t("pkg.history.title")}</Txt>
        {events.length === 0 ? <Txt className="text-ink-500 text-sm">{t("pkg.history.empty")}</Txt> : (
          <Card className="p-4 gap-2">
            {events.map((e) => (
              <Txt key={e.id} className="text-ink-700 text-xs leading-5">
                {`${new Date(e.at).toLocaleString(lang === "bn" ? "bn-BD" : "en-GB")} · ${t(PACKAGE_HISTORY_KEYS[e.action] ?? "pkg.history.refused")}${e.toVersion ? ` v${e.toVersion}` : ""}${e.ok ? "" : ` · ${e.code ?? ""}`}`}
              </Txt>
            ))}
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}
