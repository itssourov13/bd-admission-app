import { Modal, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Txt } from "@/components/ui";
import { useT } from "@/i18n";
import { useTheme } from "@/settings";

interface SheetRowProps { icon: keyof typeof Ionicons.glyphMap; label: string; color: string; onPress: () => void }

function SheetRow({ icon, label, color, onPress }: SheetRowProps) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} className="flex-row items-center gap-3 rounded-2xl px-3.5 active:bg-sand-100" style={{ minHeight: 52 }}>
      <Ionicons name={icon} size={22} color={color} />
      <Txt weight="semibold" className="text-ink-900 text-base flex-1" style={{ color }}>{label}</Txt>
    </Pressable>
  );
}

/**
 * Themed bottom sheet with the profile-photo actions. Choose/Change opens the system gallery picker (the caller handles it);
 * Remove only appears when there is a photo. Built like ReportIssueSheet (transparent Modal, slide-up, dimmed backdrop that closes it).
 */
export function ProfilePhotoSheet({ visible, hasPhoto, onClose, onChoose, onRemove }: { visible: boolean; hasPhoto: boolean; onClose: () => void; onChoose: () => void; onRemove: () => void }) {
  const t = useT();
  const { colors, feedback } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("common.close")} onPress={onClose} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.5)" }} />
        <View className="bg-surface rounded-t-3xl px-4 pt-3" style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}>
          <View className="self-center w-10 h-1 rounded-full bg-sand-200 mb-3" />
          <Txt font="display" weight="bold" accessibilityRole="header" className="text-ink-900 text-xl px-3.5">{t("profile.photo.title")}</Txt>
          <Txt className="text-ink-500 text-xs leading-5 px-3.5 mt-1 mb-2">{t("profile.photo.hint")}</Txt>
          <SheetRow icon="images-outline" label={t(hasPhoto ? "profile.photo.change" : "profile.photo.add")} color={colors.ink900} onPress={onChoose} />
          {hasPhoto ? <SheetRow icon="trash-outline" label={t("profile.photo.remove")} color={feedback.danger700} onPress={onRemove} /> : null}
          <SheetRow icon="close-outline" label={t("common.cancel")} color={colors.ink700} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
