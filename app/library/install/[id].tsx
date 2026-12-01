import { useEffect } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, Chip, Screen, Txt } from "@/components/ui";
import { ScreenHeader } from "@/components/common/ScreenHeader";
import { LoadingView } from "@/components/common/StateViews";
import { ProgressBar } from "@/components/library/ProgressBar";
import { useQuery } from "@/hooks/useQuery";
import { usePackageJob } from "@/hooks/usePackageJob";
import { href } from "@/features/navigation/links";
import { LICENSE_KEYS, localizedName } from "@/features/library/model";
import { megabytes, PACKAGE_ERROR_KEYS, progressFraction } from "@/features/library/packageUi";
import { getBookPackageContext } from "@/repositories/packages";
import { useLang, useNum, useT } from "@/i18n";
import { useTheme } from "@/settings";

/** The route id `any` means "a package file chosen from the device" (no specific book yet). */
const ANY = "any";

/**
 * Install flow for one book (or any package file): choose/download -> review -> confirm -> progress -> result. All state lives in the
 * module-level package job (src/services/packageJobs.ts), so leaving this screen never cancels or loses an install in progress.
 */
export default function InstallScreen() {
  const { colors } = useTheme();
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const router = useRouter();
  const id = String(useLocalSearchParams<{ id: string }>().id ?? ANY);
  const generic = id === ANY;
  const { state, jobs } = usePackageJob();
  const q = useQuery((db) => (generic ? Promise.resolve(null) : getBookPackageContext(db, id)), [id, state.phase === "done" ? 1 : 0]);
  const offer = q.data?.offer ?? null;

  // Leaving behind a finished/failed/previewed job of another book would show the wrong book's result here.
  useEffect(() => {
    const s = jobs.getState();
    if (!generic && s.bookId && s.bookId !== id && (s.phase === "done" || s.phase === "error" || s.phase === "preview")) jobs.reset();
  }, [generic, id, jobs]);
  useEffect(() => { if (!q.loading && state.phase === "idle") jobs.focusBook(offer?.entry ?? null); }, [q.loading, offer, state.phase, jobs]);

  if (!generic && q.loading) return <Screen edges={["top"]}><ScreenHeader title={t("pkg.install.title")} /><LoadingView /></Screen>;

  const entry = offer?.entry ?? null;
  const other = !generic && state.bookId && state.bookId !== id && (state.phase === "acquiring" || state.phase === "installing");
  const title = state.preview ? localizedName(state.preview.title, state.preview.titleBn, lang) : entry ? localizedName(entry.title, entry.titleBn ?? null, lang) : t("pkg.install.title");
  const isUpdate = state.preview?.relation === "update";

  const closeToBook = () => { jobs.reset(); const bid = state.bookId ?? (generic ? null : id); if (bid) router.replace(href(`/library/book/${encodeURIComponent(bid)}`)); else router.back(); };

  return (
    <Screen edges={["top", "bottom"]}>
      <ScreenHeader title={title} subtitle={t("pkg.install.title")} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 28, gap: 14 }}>
        {other ? (
          <Card className="p-4 gap-2"><Txt className="text-ink-700 text-sm leading-6">{t("pkg.manage.busy")}</Txt></Card>
        ) : null}

        {!other && state.phase === "idle" ? (
          <Card className="p-4 gap-3">
            <Txt weight="bold" className="text-ink-900 text-base">{t("pkg.install.idleTitle")}</Txt>
            <Txt className="text-ink-700 text-sm leading-6">{t("pkg.install.idleBody")}</Txt>
            {entry ? <Txt className="text-ink-500 text-xs leading-5">{t("pkg.offerLine", { questions: num(entry.questionCount), units: num(entry.unitCount), size: t("pkg.size", { size: num(megabytes(entry.archiveBytes)) }) })}</Txt> : null}
            <Button label={t("pkg.import")} icon={<Ionicons name="folder-open" size={18} color={colors.white} />} onPress={() => { void jobs.startImport(generic ? null : id); }} />
            {entry?.downloadUrl ? (
              <Button variant="outline" icon={<Ionicons name="cloud-download-outline" size={18} color={colors.ink700} />}
                label={state.partialBytes > 0 ? t("pkg.resumeDownload", { size: num(megabytes(state.partialBytes)) }) : t("pkg.download", { size: num(megabytes(entry.archiveBytes)) })}
                onPress={() => { void jobs.startDownload(entry); }} />
            ) : !generic ? <Txt className="text-ink-500 text-xs leading-5">{t("pkg.noDownload")}</Txt> : null}
            {!generic && q.data && q.data.storedCount > 0 && q.data.installState !== "installed" ? (
              <Button variant="outline" label={t("pkg.reinstall")} icon={<Ionicons name="refresh" size={18} color={colors.ink700} />} onPress={() => { void jobs.startReinstall(id); }} />
            ) : null}
          </Card>
        ) : null}

        {!other && state.phase === "acquiring" ? (
          <Card className="p-4 gap-3">
            {state.mode === "download" && state.total > 0 ? (
              <>
                <Txt className="text-ink-900 text-sm leading-6">{t("pkg.phase.downloading", { done: num(megabytes(state.received)), total: num(megabytes(state.total)) })}</Txt>
                <ProgressBar fraction={progressFraction(state.received, state.total)} label={t("pkg.phase.downloading", { done: num(megabytes(state.received)), total: num(megabytes(state.total)) })} />
              </>
            ) : (
              <View className="flex-row items-center gap-3"><ActivityIndicator color={colors.brand600} /><Txt className="text-ink-700 text-sm">{t("pkg.phase.acquiring")}</Txt></View>
            )}
            <Button variant="outline" label={t("pkg.cancel")} onPress={() => jobs.cancel()} />
          </Card>
        ) : null}

        {!other && state.phase === "preview" && state.preview ? (
          <Card className="p-4 gap-3">
            <Txt font="display" weight="bold" className="text-ink-900 text-lg">{t("pkg.preview.title")}</Txt>
            <Txt weight="bold" className="text-ink-900 text-base leading-6">{localizedName(state.preview.title, state.preview.titleBn, lang)}</Txt>
            {state.preview.publisherName ? <Txt className="text-ink-500 text-xs">{state.preview.publisherName}</Txt> : null}
            <View className="gap-1">
              <Txt className="text-ink-700 text-sm leading-5">{t("pkg.preview.questions", { n: num(state.preview.questionCount) })}</Txt>
              <Txt className="text-ink-700 text-sm leading-5">{t("pkg.preview.units", { n: num(state.preview.unitCount) })}</Txt>
              <Txt className="text-ink-700 text-sm leading-5">{t("pkg.preview.parts", { n: num(state.preview.parts) })}</Txt>
              <Txt className="text-ink-700 text-sm leading-5">{t("pkg.preview.version", { n: num(state.preview.contentVersion), label: state.preview.versionLabel ? ` (${state.preview.versionLabel})` : "" })}</Txt>
              <Txt className="text-ink-700 text-sm leading-5">{t("pkg.preview.file", { size: num(megabytes(state.preview.archiveBytes)) })}</Txt>
              <Txt className="text-ink-700 text-sm leading-5">{t("pkg.preview.licence", { status: t(LICENSE_KEYS[state.preview.licenseStatus as keyof typeof LICENSE_KEYS] ?? LICENSE_KEYS.permission_pending) })}</Txt>
              <Txt className="text-ink-500 text-xs leading-5">{t("pkg.checksumLine", { hash: state.preview.archiveSha256.slice(0, 16) })}</Txt>
            </View>
            <View className="flex-row flex-wrap gap-2">
              <Chip label={state.preview.relation === "update" ? t("pkg.updateAvailable") : t("library.state.catalogue_only")} tone="brand" />
            </View>
            <Txt className="text-ink-700 text-sm leading-6">{state.preview.relation === "new" ? t("pkg.preview.new") : state.preview.relation === "same" ? t("pkg.preview.same") : t("pkg.preview.update", { from: num(state.preview.installedVersion ?? 0), to: num(state.preview.contentVersion) })}</Txt>
            {state.preview.verificationStatus !== "verified" ? <Txt className="text-ink-500 text-xs leading-5">{t("pkg.verifyNote")}</Txt> : null}
            <Button label={isUpdate ? t("pkg.confirmUpdate") : t("pkg.confirmInstall")} icon={<Ionicons name="download" size={18} color={colors.white} />} onPress={() => { void jobs.confirm(); }} />
            <Button variant="ghost" label={t("pkg.cancel")} onPress={() => { jobs.reset(); }} />
          </Card>
        ) : null}

        {!other && state.phase === "installing" ? (
          <Card className="p-4 gap-3">
            <Txt weight="bold" className="text-ink-900 text-base">{t("pkg.install.title")}</Txt>
            <Txt className="text-ink-700 text-sm leading-6">{state.progress
              ? t(`pkg.phase.${state.progress.phase}` as const, { done: num(state.progress.done), total: num(state.progress.total) })
              : t("pkg.phase.reading")}</Txt>
            <ProgressBar fraction={state.progress && state.progress.phase !== "finishing" ? progressFraction(state.progress.done, state.progress.total) : 1} label={t("pkg.install.title")} />
            <Txt className="text-ink-500 text-xs leading-5">{t("pkg.keepOpen")}</Txt>
            {state.cancellable ? <Button variant="outline" label={t("pkg.cancel")} onPress={() => jobs.cancel()} /> : null}
          </Card>
        ) : null}

        {!other && state.phase === "done" && state.outcome ? (
          <Card className="p-4 gap-3">
            <View className="flex-row items-center gap-2"><Ionicons name="checkmark-circle" size={26} color={colors.brand600} /><Txt font="display" weight="bold" className="text-ink-900 text-lg">{t("pkg.done.title")}</Txt></View>
            <Txt className="text-ink-700 text-sm leading-6">{t("pkg.done.body", { n: num(state.outcome.preview?.questionCount ?? 0) })}</Txt>
            {!state.outcome.stored && state.mode !== "reinstall" ? <Txt className="text-ink-700 text-xs leading-5">{t("pkg.done.notStored")}</Txt> : null}
            <Button label={t("pkg.done.open")} icon={<Ionicons name="book" size={18} color={colors.white} />} onPress={closeToBook} />
            <Button variant="ghost" label={t("pkg.done.close")} onPress={() => { jobs.reset(); router.back(); }} />
          </Card>
        ) : null}

        {!other && state.phase === "error" && state.error ? (
          <Card className="p-4 gap-3">
            <View className="flex-row items-center gap-2"><Ionicons name="alert-circle" size={26} color={colors.ink700} /><Txt font="display" weight="bold" className="text-ink-900 text-lg">{t("pkg.err.title")}</Txt></View>
            <Txt className="text-ink-700 text-sm leading-6">{t(PACKAGE_ERROR_KEYS[state.error.code])}</Txt>
            {state.error.message ? <Txt className="text-ink-500 text-xs leading-5">{t("pkg.err.detail", { detail: state.error.message })}</Txt> : null}
            <Button label={t("common.retry")} onPress={() => jobs.reset()} />
            <Button variant="ghost" label={t("common.close")} onPress={() => { jobs.reset(); router.back(); }} />
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
