import { useCallback } from "react";
import { Alert } from "react-native";
import { useRouter } from "expo-router";
import { href } from "../features/navigation/links";
import { localized, NETWORK_ACTIONS, type OfferAction, type OfferView } from "../features/store/offerModel";
import { storeJobs } from "../services/store/runtime";
import { useLang, useT } from "../i18n";

/**
 * Maps an offer action to the shared runtime controller. All installer decisions (fresh install vs update vs resume vs reinstall) stay in
 * the installer: install/update/resume/retry/reinstall/download_figures are the same request, `storeJobs.install(offerId)`.
 */
export function useOfferActions(): (view: OfferView, action: OfferAction) => void {
  const router = useRouter();
  const t = useT();
  const { lang } = useLang();
  return useCallback((view, action) => {
    if (view.blockedReason && NETWORK_ACTIONS.has(action)) return;
    switch (action) {
      case "install": case "update": case "resume": case "retry": case "reinstall": case "download_figures":
        storeJobs.install(view.offerId);
        return;
      case "cancel":
        storeJobs.cancel(view.offerId);
        return;
      case "open":
        if (view.open) router.push(href(view.open.path, view.open.params));
        return;
      case "remove": {
        const title = localized(view.title, lang);
        Alert.alert(t("store.remove.title"), t(view.usableOffline ? "store.remove.body" : "store.remove.discardBody", { title }), [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("store.remove.confirm"), style: "destructive", onPress: () => { storeJobs.remove(view.offerId); } }
        ]);
        return;
      }
    }
  }, [router, t, lang]);
}
