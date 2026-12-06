import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import Constants from "expo-constants";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { BRAND } from "@/brand";
import { Button, Card, Logo, Screen, Tappable, Txt } from "@/components/ui";
import { ListRow, RowGroup, SectionHeader } from "@/components/ui/ListRow";
import { TextField } from "@/components/common/TextField";
import { ErrorView, LoadingView } from "@/components/common/StateViews";
import { useDb } from "@/db/provider";
import { useQuery } from "@/hooks/useQuery";
import { href } from "@/features/navigation/links";
import { useNum, useT } from "@/i18n";
import { useHaptics, useTheme } from "@/settings";
import { HERO } from "@/settings/palettes";
import { countIssueReports } from "@/repositories/issueReports";
import { activitySummary, getProfile, saveDisplayName, updateProfile } from "@/repositories/userData";
import type { QuestionCategory } from "@/types/domain";

const GLASS = "rgba(255,255,255,0.12)";

/** Avatar: first letter of the saved name on the brand gold gradient, or a person glyph when no name is set. */
function Avatar({ name }: { name: string }) {
  const { gradients, colors } = useTheme();
  const initial = Array.from(name.trim())[0]?.toUpperCase();
  return (
    <LinearGradient colors={gradients.avatar} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 68, height: 68, borderRadius: 24, alignItems: "center", justifyContent: "center" }}>
      {initial ? <Txt font="display" weight="bold" className="text-navy-900 text-3xl" style={{ color: colors.navy900 }}>{initial}</Txt> : <Ionicons name="person" size={32} color={colors.navy900} />}
    </LinearGradient>
  );
}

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
  const { colors, feedback, gradients, shadow } = useTheme();
  const t = useT();
  const num = useNum();
  const db = useDb();
  const router = useRouter();
  const haptics = useHaptics();
  const q = useQuery(async (d) => ({ profile: await getProfile(d), activity: await activitySummary(d) }));
  const reports = useQuery((d) => countIssueReports(d));
  const [typedName, setName] = useState<string | null>(null);
  const [nameStatus, setNameStatus] = useState<"idle" | "saved" | "error">("idle");
  const [savingName, setSavingName] = useState(false);
  // Latest unsaved draft, so a name typed but not yet saved is persisted when the person leaves this screen.
  const pendingName = useRef<string | null>(null);
  const savingNameRef = useRef(false);

  const save = (patch: Parameters<typeof updateProfile>[1]) => updateProfile(db, patch).then(q.reload, () => Alert.alert(t("error.title"), t("error.saveFailed")));
  const persistName = async (value: string) => {
    if (savingNameRef.current) return;
    savingNameRef.current = true;
    // Clear the blur/unmount fallback before starting a write, avoiding duplicate concurrent saves.
    pendingName.current = null;
    setSavingName(true);
    try {
      const persisted = await saveDisplayName(db, value);
      setName(persisted);
      setNameStatus("saved");
      haptics.success();
      q.reload();
    } catch {
      pendingName.current = value;
      setNameStatus("error");
      Alert.alert(t("error.title"), t("error.saveFailed"));
    } finally {
      savingNameRef.current = false;
      setSavingName(false);
    }
  };
  useFocusEffect(useCallback(() => () => {
    const draft = pendingName.current;
    if (draft !== null) void saveDisplayName(db, draft).then(() => { pendingName.current = null; }, () => undefined);
  }, [db]));
  useEffect(() => { if (nameStatus === "saved") { const id = setTimeout(() => setNameStatus("idle"), 3000); return () => clearTimeout(id); } return undefined; }, [nameStatus]);

  if (q.loading) return <Screen edges={["top"]}><LoadingView /></Screen>;
  if (q.error && !q.data) return <Screen edges={["top"]}><ErrorView onRetry={q.reload} /></Screen>;
  const { profile, activity } = q.data!;
  const target = profile.targetCategory;
  const name = typedName ?? profile.displayName;
  const dirty = name.trim().slice(0, 60) !== profile.displayName;
  const hasActivity = activity.sessions > 0 || activity.bookmarks > 0;
  const savedName = profile.displayName;
  const targetText = target ? t("profile.targetLabel", { c: t(target === "medical" ? "tab.medical" : "tab.varsity") }) : t("profile.targetNone");

  return (
    <Screen edges={["top"]}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <LinearGradient colors={gradients.profile} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[shadow.brand, { borderRadius: 28, padding: 20, overflow: "hidden" }]}>
          <View className="flex-row items-center gap-4">
            <Avatar name={savedName} />
            <View className="flex-1">
              <Txt font="display" weight="bold" className="text-white text-2xl leading-8" numberOfLines={2} style={{ color: HERO.title }}>{savedName || t("profile.guest")}</Txt>
              <Txt className="text-white text-sm leading-5 mt-0.5" style={{ color: HERO.body }}>{targetText}</Txt>
            </View>
          </View>
          <View className="flex-row items-center gap-1.5 mt-4">
            <Ionicons name="phone-portrait-outline" size={14} color={HERO.context} />
            <Txt weight="medium" className="text-white text-xs flex-1" style={{ color: HERO.context }}>{t("profile.deviceBadge")}</Txt>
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

        <Card className="p-5 mt-5">
          <Txt weight="semibold" className="text-ink-900 mb-2">{t("profile.name")}</Txt>
          <TextField
            value={name}
            editable={!savingName}
            onChangeText={(v) => {
              setName(v);
              pendingName.current = v.trim().slice(0, 60) !== profile.displayName ? v : null;
              setNameStatus("idle");
            }}
            onBlur={() => { if (dirty && !savingNameRef.current) void persistName(name); }}
            onSubmitEditing={() => { if (dirty && !savingNameRef.current) void persistName(name); }}
            returnKeyType="done"
            maxLength={60}
            placeholder={t("profile.namePlaceholder")}
            accessibilityLabel={t("profile.name")}
          />
          <Txt accessibilityLiveRegion="polite" className="text-ink-500 text-xs mt-2" style={nameStatus === "error" ? { color: feedback.danger700 } : undefined}>
            {nameStatus === "error" ? t("error.saveFailed") : dirty ? t("profile.nameUnsaved") : nameStatus === "saved" ? t("profile.nameSaved") : ""}
          </Txt>
          <View className="mt-3"><Button label={t("profile.saveName")} variant="outline" size="md" loading={savingName} disabled={!dirty || savingName} onPress={() => void persistName(name)} /></View>
        </Card>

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
    </Screen>
  );
}
