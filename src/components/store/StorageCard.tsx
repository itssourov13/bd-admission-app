import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Button, Card, Txt } from "@/components/ui";
import { useNum, useT } from "@/i18n";
import { formatBytes } from "@/features/store/offerModel";
import { cleanUpStoreFiles, storeDiskUsage } from "@/services/store/runtime";
import { freeStorageBytes } from "@/services/store/deviceStorage";
import type { DiskUsage } from "@/services/store/housekeeping";

/**
 * Measured (not estimated) Store storage: installed figures, unfinished downloads kept for resuming, and unreferenced files that can be
 * removed. The cleanup only deletes files nothing refers to (see sweepOrphans); installed content and resumable downloads are never touched.
 */
export function StorageCard({ revision, busy }: { revision: number; busy: boolean }) {
  const t = useT();
  const num = useNum();
  const [usage, setUsage] = useState<DiskUsage | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const load = useCallback(() => { void storeDiskUsage().then(setUsage).catch(() => undefined); }, []);
  useFocusEffect(load);
  // Re-measure after every finished install/remove (`revision` changes then); the focus effect above covers coming back to the tab.
  useEffect(() => { load(); }, [load, revision]);

  const cleanup = async () => {
    if (busy) { setNotice(t("store.storage.cleanupBusy")); return; }
    setWorking(true);
    try {
      const result = await cleanUpStoreFiles();
      if (result === null) setNotice(t("store.storage.cleanupBusy"));
      else if (result.removedFiles === 0) setNotice(t("store.storage.cleanupNone"));
      else setNotice(t("store.storage.cleanupDone", { n: result.removedFiles, size: num(formatBytes(result.removedBytes)) }));
      load();
    } catch {
      setNotice(t("store.storage.cleanupFailed"));
    } finally {
      setWorking(false);
    }
  };

  const free = freeStorageBytes();
  return (
    <Card className="p-4 gap-1.5">
      <Txt weight="bold" className="text-ink-900 text-base">{t("store.storage.title")}</Txt>
      {usage ? (
        <>
          <Txt className="text-ink-700 text-sm leading-5">{t("store.storage.installed", { size: num(formatBytes(usage.figureBytes)) })}</Txt>
          {usage.stagedBytes > 0 ? <Txt className="text-ink-700 text-sm leading-5">{t("store.storage.staged", { size: num(formatBytes(usage.stagedBytes)) })}</Txt> : null}
          {usage.orphanBytes > 0 ? <Txt className="text-ink-700 text-sm leading-5">{t("store.storage.reclaimable", { size: num(formatBytes(usage.orphanBytes)) })}</Txt> : null}
        </>
      ) : null}
      {free !== null ? <Txt className="text-ink-500 text-xs leading-5">{t("store.storage.free", { size: num(formatBytes(free)) })}</Txt> : null}
      <View className="mt-2 gap-1.5">
        <Button variant="outline" size="md" label={t("store.storage.cleanup")} loading={working} disabled={busy} onPress={() => { void cleanup(); }} />
        <Txt className="text-ink-500 text-xs leading-5">{t("store.storage.cleanupHint")}</Txt>
        {notice ? <Txt accessibilityLiveRegion="polite" className="text-ink-700 text-sm leading-5">{notice}</Txt> : null}
      </View>
    </Card>
  );
}
