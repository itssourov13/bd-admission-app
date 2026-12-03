import { View } from "react-native";
import { Button, Txt } from "@/components/ui";
import { useT } from "@/i18n";
import { NETWORK_ACTIONS, type OfferAction, type OfferView } from "@/features/store/offerModel";
import { ACTION_LABEL } from "@/features/store/labels";

/**
 * The actions an offer currently allows, rendered as buttons. The first action is primary. Network actions are disabled (with the reason shown)
 * when this build has no Store configured; local actions (open, remove, stop) always work.
 */
export function OfferActionButtons({ view, onAction, compact = false }: { view: OfferView; onAction: (action: OfferAction) => void; compact?: boolean }) {
  const t = useT();
  if (view.actions.length === 0) return null;
  const blocked = view.blockedReason !== null;
  const anyBlocked = blocked && view.actions.some((a) => NETWORK_ACTIONS.has(a));
  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap gap-2">
        {view.actions.map((action, index) => {
          const disabled = blocked && NETWORK_ACTIONS.has(action);
          const label = t(action === "remove" && !view.usableOffline ? "store.action.discard" : ACTION_LABEL[action]);
          const variant = action === "remove" ? "ghost" : index === 0 && action !== "cancel" ? "primary" : "outline";
          return (
            <Button key={action} label={label} variant={variant} size="md" fullWidth={false} disabled={disabled} onPress={() => onAction(action)} accessibilityLabel={label} style={compact ? undefined : { minWidth: 120 }} />
          );
        })}
      </View>
      {anyBlocked ? <Txt className="text-ink-500 text-xs leading-5">{t("store.blocked.notConfigured")}</Txt> : null}
    </View>
  );
}
