import { useCallback, useRef, useState } from "react";
import { Alert, Platform } from "react-native";
import Constants from "expo-constants";
import { getRandomBytes } from "expo-crypto";
import { TELEGRAM_RELAY_ENDPOINT } from "@/config/telegramReports";
import { useDb } from "@/db/provider";
import { LATEST_VERSION } from "@/db/schema";
import { useLang, useT } from "@/i18n";
import { acceptTelegramConsent, hasAcceptedTelegramConsent } from "@/repositories/telegramDelivery";
import type { IssueReport } from "@/services/issueReports";
import type { FetchLike } from "@/services/telegramReports/client";
import { uuidV4FromBytes } from "@/services/telegramReports/contract";
import { sendReportsToTelegram } from "@/services/telegramReports/deliveryService";
import { summaryMessage } from "./telegramLabels";

/** Asks once (persisted) before the first send; resolves true when the person agrees. */
function askConsent(title: string, body: string, accept: string, cancel: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(title, body, [
      { text: cancel, style: "cancel", onPress: () => resolve(false) },
      { text: accept, onPress: () => resolve(true) }
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

/**
 * Sends reports to the community Telegram chat through the relay. Nothing leaves the phone before the person taps Send AND has
 * accepted the one-time privacy notice. Offline use is unaffected: reports are created and edited locally and sent later.
 */
export function useTelegramSend(onChanged: () => void) {
  const db = useDb();
  const t = useT();
  const { lang } = useLang();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const running = useRef(false);

  const run = useCallback(async (reports: readonly IssueReport[], allowConfirmedResend: boolean) => {
    if (!TELEGRAM_RELAY_ENDPOINT || running.current || reports.length === 0) return;
    running.current = true;
    try {
      if (!(await hasAcceptedTelegramConsent(db))) {
        const ok = await askConsent(t("telegram.consentTitle"), t("telegram.consentBody"), t("telegram.consentAccept"), t("common.cancel"));
        if (!ok) return;
        await acceptTelegramConsent(db, Date.now());
      }
      setProgress({ done: 0, total: reports.length });
      const summary = await sendReportsToTelegram({
        db, endpoint: TELEGRAM_RELAY_ENDPOINT, fetchFn: fetch as unknown as FetchLike, now: Date.now, newUuid: () => uuidV4FromBytes(getRandomBytes(16)),
        meta: { appVersion: String(Constants.expoConfig?.version ?? "unknown"), platform: Platform.OS, language: lang, dbSchemaVersion: LATEST_VERSION }
      }, reports, { allowConfirmedResend, onProgress: (done, total) => setProgress({ done, total }) });
      const msg = summaryMessage(summary);
      const wait = summary.retryAfterSeconds ? ` ${t("telegram.result.retryIn", { m: String(Math.max(1, Math.ceil(summary.retryAfterSeconds / 60))) })}` : "";
      Alert.alert(t("telegram.resultTitle"), `${t(msg.key, { n: String(msg.n) })}${wait}`);
    } catch {
      Alert.alert(t("error.title"), t("telegram.result.failed", { n: "0" }));
    } finally {
      running.current = false;
      setProgress(null);
      onChanged();
    }
  }, [db, lang, t, onChanged]);

  const send = useCallback((reports: readonly IssueReport[]) => run(reports, false), [run]);

  /** For a report the relay holds as "maybe delivered": a second post is possible, so the person must confirm first. */
  const resend = useCallback(async (report: IssueReport) => {
    const ok = await askConsent(t("telegram.resendTitle"), t("telegram.resendBody"), t("telegram.resendConfirm"), t("common.cancel"));
    if (ok) await run([report], true);
  }, [run, t]);

  return { enabled: TELEGRAM_RELAY_ENDPOINT !== null, send, resend, busy: progress !== null, progress };
}
