import { useState } from "react";
import { Alert, ScrollView, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import Constants from "expo-constants";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { BRAND } from "@/brand";
import { Card, Logo, Screen, Tappable, Txt } from "@/components/ui";
import { ListRow, RowGroup, SectionHeader } from "@/components/ui/ListRow";
import { ErrorView, LoadingView } from "@/components/common/StateViews";
import { useDb } from "@/db/provider";
import { useQuery } from "@/hooks/useQuery";
import { href } from "@/features/navigation/links";
import { ProfileAvatar } from "@/features/profile/ProfileAvatar";
import { ProfilePhotoSheet } from "@/features/profile/ProfilePhotoSheet";
import { prefersBengaliFamily } from "@/features/profile/nameScript";
import { NAME_MAX_LENGTH, useProfileName } from "@/features/profile/useProfileName";
import { useProfilePhoto } from "@/features/profile/useProfilePhoto";
import { useLang, useNum, useT } from "@/i18n";
import { useHaptics, useTheme } from "@/settings";
import { HERO } from "@/settings/palettes";
import { fonts } from "@/theme";
import { countIssueReports } from "@/repositories/issueReports";
import { activitySummary, getProfile, updateProfile } from "@/repositories/userData";
import type { ProfileRow, QuestionCategory } from "@/types/domain";
import type { ActivitySummary } from "@/repositories/userData";

const GLASS = "rgba(255,255,255,0.12)";

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, minWidth: "28%", borderRadius: 16, backgroundColor: GLASS, paddingVertical: 10, paddingHorizontal: 8, alignItems: "center" }}>
      <Txt weight="bold" className="text-white text-xl" style={{ color: HERO.title }}>{value}</Txt>
      <Txt className="text-white text-[11px] text-center mt-0.5" style={{ color: HERO.body }}>{label}</Txt>
    </View>
  );
}

const TARGETS: { category: QuestionCategory; key: "tab.varsity" | "tab.medical"; icon: keyof typeof Ionicons.glyphMap }[] = [
  { category: "varsity", key: "tab.varsity", icon: "school-outline" },
  { category: "medical", key: "tab.medical", icon: "medkit-outline" }
];

export default function ProfileScreen() {
  const q = useQuery(async (d) => ({ profile: await getProfile(d), activity: await activitySummary(d) }));
  if (q.loading) return <Screen edges={["top"]}><LoadingView /></Screen>;
  if (q.error && !q.data) return <Screen edges={["top"]}><ErrorView onRetry={q.reload} /></Screen>;
  return <ProfileContent profile={q.data!.profile} activity={q.data!.activity} reload={q.reload} />;
}

function ProfileContent({ profile, activity, reload }: { profile: ProfileRow; activity: ActivitySummary; reload: () => void }) {
  const { colors, gradients, shadow } = useTheme();
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const db = useDb();
  const router = useRouter();
  const haptics = useHaptics();
  const reports = useQuery((d) => countIssueReports(d));
  const [sheetOpen, setSheetOpen] = useState(false);

  const nameState = useProfileName(db, profile.displayName, reload, { errorTitle: t("error.title"), errorBody: t("error.saveFailed"), saved: t("profile.nameSaved") });
  const photo = useProfilePhoto(db, profile.photoPath, reload, {
    errorTitle: t("error.title"), picker: t("profile.photo.error.picker"), invalid: t("profile.photo.error.invalid"), save: t("profile.photo.error.save"), remove: t("profile.photo.error.remove"),
    saved: t("profile.photo.saved"), removed: t("profile.photo.removed")
  });

  const save = (patch: Parameters<typeof updateProfile>[1]) => updateProfile(db, patch).then(reload, () => Alert.alert(t("error.title"), t("error.saveFailed")));
  const target = profile.targetCategory;
  const savedName = profile.displayName;
  const hasActivity = activity.sessions > 0 || activity.bookmarks > 0;
  const targetText = target ? t("profile.targetLabel", { c: t(target === "medical" ? "tab.medical" : "tab.varsity") }) : t("profile.targetNone");
  const displayName = savedName || t("profile.guest");
  // The name may be Bengali while the app is in English (or the reverse); Manrope/Fraunces have no Bengali glyphs, so the name follows its own script.
  const closeSheet = () => setSheetOpen(false);
  const confirmRemovePhoto = () => Alert.alert(t("profile.photo.removeTitle"), t("profile.photo.removeBody"), [
    { text: t("common.cancel"), style: "cancel" },
    { text: t("profile.photo.remove"), style: "destructive", onPress: () => void photo.remove() }
  ]);

  return (
    <Screen edges={["top"]}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.profile} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[shadow.brand, { borderRadius: 28, padding: 20, overflow: "hidden" }]}>
          <View className="flex-row items-center gap-4">
            <ProfileAvatar name={savedName} photoUri={photo.photoUri} busy={photo.busy} label={t("profile.photo.edit")} onPress={() => { haptics.select(); setSheetOpen(true); }} />
            <View className="flex-1">
              {nameState.editing ? (
                <TextInput
                  value={nameState.draft}
                  onChangeText={nameState.changeDraft}
                  onSubmitEditing={() => void nameState.save()}
                  editable={!nameState.saving}
                  autoFocus
                  selectTextOnFocus
                  returnKeyType="done"
                  maxLength={NAME_MAX_LENGTH}
                  placeholder={t("profile.namePlaceholder")}
                  placeholderTextColor={HERO.context}
                  accessibilityLabel={t("profile.name")}
                  style={{ minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: nameState.failed ? HERO.error : HERO.secondary.border, backgroundColor: GLASS, paddingHorizontal: 12, color: HERO.title, fontSize: 18, fontFamily: prefersBengaliFamily(lang, nameState.draft) ? fonts.bengaliSemibold : fonts.bodySemibold }}
                />
              ) : (
                <Tappable accessibilityLabel={`${t("profile.editName")}: ${displayName}`} onPress={nameState.start} pressedScale={0.98} hitSlop={6}>
                  <View className="flex-row items-center gap-2">
                    <Txt font="display" weight="bold" className="text-white text-2xl leading-8 shrink" numberOfLines={2} style={{ color: HERO.title, ...(lang !== "bn" && prefersBengaliFamily(lang, displayName) ? { fontFamily: fonts.bengaliBold } : null) }}>{displayName}</Txt>
                    <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: GLASS, alignItems: "center", justifyContent: "center" }}>
                      <Ionicons name="pencil" size={14} color={HERO.title} />
                    </View>
                  </View>
                </Tappable>
              )}
              {nameState.editing ? null : <Txt className="text-white text-sm leading-5 mt-0.5" style={{ color: HERO.body }}>{targetText}</Txt>}
            </View>
          </View>

          {nameState.editing ? (
            <View className="mt-3">
              {nameState.failed ? <Txt accessibilityLiveRegion="polite" className="text-xs mb-2" style={{ color: HERO.error }}>{t("error.saveFailed")}</Txt> : null}
              <View className="flex-row gap-2.5">
                <Tappable accessibilityLabel={t("common.cancel")} disabled={nameState.saving} onPress={nameState.cancel} className="flex-1">
                  <View style={{ minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: HERO.secondary.border, backgroundColor: GLASS, alignItems: "center", justifyContent: "center", opacity: nameState.saving ? 0.5 : 1 }}>
                    <Txt weight="semibold" style={{ color: HERO.secondary.fg }}>{t("common.cancel")}</Txt>
                  </View>
                </Tappable>
                <Tappable accessibilityLabel={t("common.save")} accessibilityState={{ busy: nameState.saving }} disabled={nameState.saving} onPress={() => void nameState.save()} className="flex-1">
                  <View style={{ minHeight: 44, borderRadius: 22, backgroundColor: HERO.primary.bg, alignItems: "center", justifyContent: "center", opacity: nameState.saving ? 0.7 : 1 }}>
                    <Txt weight="bold" style={{ color: HERO.primary.fg }}>{t("common.save")}</Txt>
                  </View>
                </Tappable>
              </View>
            </View>
          ) : null}

          {/* A finished photo change is confirmed in place of the device badge, so the header does not jump. */}
          <View className="flex-row items-center gap-1.5 mt-4">
            <Ionicons name={photo.notice ? "checkmark-circle" : "phone-portrait-outline"} size={14} color={photo.notice ? HERO.title : HERO.context} />
            <Txt weight={photo.notice ? "semibold" : "medium"} className="text-white text-xs flex-1" style={{ color: photo.notice ? HERO.title : HERO.context }}>
              {t(photo.notice === "saved" ? "profile.photo.saved" : photo.notice === "removed" ? "profile.photo.removed" : "profile.deviceBadge")}
            </Txt>
          </View>
          {hasActivity ? (
            <View className="flex-row gap-2.5 mt-4">
              <HeroStat label={t("profile.sessions")} value={num(activity.sessions)} />
              <HeroStat label={t("profile.answeredTotal")} value={num(activity.answered)} />
              <HeroStat label={t("result.accuracy")} value={`${num(activity.accuracyPercent)}%`} />
            </View>
          ) : (
            <View style={{ borderRadius: 16, backgroundColor: GLASS, padding: 12, marginTop: 16 }}>
              <Txt className="text-white text-xs leading-5" style={{ color: HERO.body }}>{t("profile.noActivity")}</Txt>
            </View>
          )}
        </LinearGradient>

        <SectionHeader title={t("profile.target")} className="mt-6 mb-1" />
        <Txt className="text-ink-500 text-xs leading-5 mb-3">{t("profile.targetHint")}</Txt>
        <View className="flex-row gap-3">
          {TARGETS.map(({ category, key, icon }) => {
            const selected = target === category;
            return (
              <Tappable
                key={category}
                accessibilityLabel={t(key)}
                accessibilityState={{ selected }}
                onPress={() => { haptics.select(); void save({ targetCategory: selected ? null : category }); }}
                className="flex-1"
              >
                <View className={`rounded-2xl border p-4 gap-3 ${selected ? "bg-brand-100 border-brand-600" : "bg-surface border-sand-200"}`} style={selected ? undefined : shadow.sm}>
                  <View className="flex-row items-center justify-between">
                    <Ionicons name={icon} size={24} color={selected ? colors.brand700 : colors.ink700} />
                    {selected ? <Ionicons name="checkmark-circle" size={22} color={colors.brand700} /> : <View className="w-[22px] h-[22px] rounded-full border border-outline" />}
                  </View>
                  <Txt weight="bold" className={`text-base ${selected ? "text-brand-700" : "text-ink-900"}`}>{t(key)}</Txt>
                </View>
              </Tappable>
            );
          })}
        </View>

        <SectionHeader title={t("profile.group.study")} className="mt-7 mb-3" />
        <RowGroup>
          <ListRow icon="bookmark-outline" title={t("profile.openBookmarks")} subtitle={t("profile.bookmarksHint")} badge={activity.bookmarks > 0 ? num(activity.bookmarks) : undefined} onPress={() => router.push(href("/bookmarks"))} />
          <ListRow icon="time-outline" tone="gold" title={t("profile.openHistory")} subtitle={t("profile.historyHint")} onPress={() => router.push(href("/history"))} />
        </RowGroup>

        {/* Information architecture: what you study -> feedback you sent about it -> study tools -> app-wide Settings, always last. */}
        <SectionHeader title={t("profile.reportsSection")} className="mt-7 mb-3" />
        <RowGroup>
          <ListRow icon="alert-circle-outline" tone="gold" title={t("profile.openReports")} subtitle={t("profile.reportsHint")} badge={reports.data !== undefined && reports.data !== null && reports.data > 0 ? num(reports.data) : undefined} onPress={() => router.push(href("/reports"))} />
        </RowGroup>

        <SectionHeader title={t("profile.group.tools")} className="mt-7 mb-3" />
        <RowGroup>
          <ListRow icon="calculator-outline" title={t("marking.title")} subtitle={t("profile.markingHint")} onPress={() => router.push(href("/marking-profiles"))} />
        </RowGroup>

        <SectionHeader title={t("profile.group.settings")} className="mt-7 mb-3" />
        <RowGroup>
          <ListRow icon="settings-outline" tone="neutral" title={t("settings.open")} subtitle={t("settings.openHint")} onPress={() => router.push(href("/settings"))} />
        </RowGroup>

        <Card className="p-4 mt-7 flex-row items-center gap-3">
          <Logo size={44} />
          <View className="flex-1">
            <Txt weight="bold" className="text-ink-900 text-base">{BRAND.name}</Txt>
            <Txt className="text-ink-500 text-xs leading-5">{t("profile.version", { v: String(Constants.expoConfig?.version ?? "0.1.0") })}</Txt>
            <Txt className="text-ink-500 text-xs leading-5 mt-1">{t("profile.aboutBody")}</Txt>
          </View>
        </Card>
        <Txt className="text-ink-500 text-[11px] leading-4 text-center mt-4">{t("profile.localOnly")}</Txt>
      </ScrollView>

      <ProfilePhotoSheet
        visible={sheetOpen}
        hasPhoto={photo.photoUri !== null}
        onClose={closeSheet}
        onChoose={() => { closeSheet(); void photo.choose(); }}
        onRemove={() => { closeSheet(); confirmRemovePhoto(); }}
      />
    </Screen>
  );
}
