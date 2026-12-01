import { View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, Chip, Txt } from "@/components/ui";
import { usePackageJob } from "@/hooks/usePackageJob";
import { href } from "@/features/navigation/links";
import { megabytes } from "@/features/library/packageUi";
import type { BookPackageContext } from "@/repositories/packages";
import { useNum, useT } from "@/i18n";
import { useTheme } from "@/settings";
import type { BookSummary } from "@/types/domain";

/**
 * Install/update/reinstall entry on a book's details page. Shows the catalogue facts (so the student can see what the package holds
 * before acquiring it) and routes into the install flow; it never installs anything by itself.
 */
export function BookPackagePanel({ book, ctx }: { book: BookSummary; ctx: BookPackageContext }) {
  const { colors } = useTheme();
  const t = useT();
  const num = useNum();
  const router = useRouter();
  const { jobs } = usePackageJob();
  const entry = ctx.offer?.entry ?? null;
  const go = () => router.push(href(`/library/install/${encodeURIComponent(book.id)}`));
  const removed = book.installState === "removed";
  const missing = book.installState === "catalogue_only" || removed;
  const update = ctx.offer?.updateAvailable === true;
  if (!missing && !update && ctx.storedCount === 0) return null;
  return (
    <Card className="p-4 gap-3">
      <View className="flex-row items-center gap-2">
        <Ionicons name={missing ? "cloud-download-outline" : "sparkles-outline"} size={22} color={colors.brand600} />
        <Txt weight="bold" className="text-ink-900 text-base flex-1">{update && !missing ? t("pkg.updateAvailable") : removed ? t("pkg.removedTitle") : missing ? t("pkg.notInstalledTitle") : t("pkg.storedCopy")}</Txt>
      </View>
      {missing ? <Txt className="text-ink-700 text-sm leading-6">{removed ? t("pkg.removedBody") : t("pkg.notInstalledBody")}</Txt> : null}
      {update && !missing ? <Txt className="text-ink-700 text-sm leading-6">{t("pkg.updateBody", { from: num(ctx.installedVersion ?? 0), to: num(entry?.contentVersion ?? 0) })}</Txt> : null}
      {entry ? <Txt className="text-ink-500 text-xs leading-5">{t("pkg.offerLine", { questions: num(entry.questionCount), units: num(entry.unitCount), size: t("pkg.size", { size: num(megabytes(entry.archiveBytes)) }) })}</Txt> : null}
      {ctx.storedCount > 0 ? <View className="flex-row flex-wrap gap-2"><Chip label={`${t("pkg.storedCopy")} · ${t("pkg.size", { size: num(megabytes(ctx.storedBytes)) })}`} tone="gold" /></View> : null}
      {missing && ctx.storedCount > 0 ? (
        <Button label={t("pkg.reinstall")} icon={<Ionicons name="refresh" size={18} color={colors.white} />} onPress={() => { void jobs.startReinstall(book.id); go(); }} />
      ) : null}
      {missing || update ? (
        <Button variant={missing && ctx.storedCount > 0 ? "outline" : "primary"} label={update && !missing ? t("pkg.update") : t("pkg.install")}
          icon={<Ionicons name="download" size={18} color={missing && ctx.storedCount > 0 ? colors.ink700 : colors.white} />} onPress={go} />
      ) : null}
      {!missing ? <Button variant="ghost" label={t("pkg.manage")} onPress={() => router.push(href("/library/packages"))} /> : null}
    </Card>
  );
}
