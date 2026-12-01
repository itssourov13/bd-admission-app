import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Card, Txt } from "@/components/ui";
import { href, scopeParams } from "@/features/navigation/links";
import { useLang, useNum, useT } from "@/i18n";
import { useTheme } from "@/settings";
import { templateDefaultParams, templateLabelKind, templateScope, type BookTemplate } from "@/repositories/bookTests";
import { CUSTOM_PRACTICE_LIMITS } from "@/services/exam";

/**
 * Test templates declared by the book package. A card is only a shortcut into the shared exam setup scoped to the book
 * (and subject): the pool, verification and practice-gate rules stay in the existing engine. Only a publisher-declared
 * official model paper is labelled as such; everything else is clearly unscored practice.
 */
export function BookTests({ bookId, templates }: { bookId: string; templates: BookTemplate[] }) {
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const { colors } = useTheme();
  const router = useRouter();
  const shown = templates.filter((x) => x.resolved);
  if (shown.length === 0) return null;
  return (
    <View className="gap-2.5 mt-1">
      <Txt font="display" weight="bold" className="text-ink-900 text-lg">{t("tests.title")}</Txt>
      {shown.map((tpl) => {
        const usable = tpl.poolSize >= CUSTOM_PRACTICE_LIMITS.minQuestions;
        const label = templateLabelKind(tpl) === "official_model" ? t("tests.officialModel") : t("tests.practiceLabel");
        const name = lang === "bn" && tpl.titleBn ? tpl.titleBn : tpl.title;
        return (
          <Pressable
            key={tpl.id}
            accessibilityRole="button"
            accessibilityLabel={name}
            accessibilityState={{ disabled: !usable }}
            disabled={!usable}
            onPress={() => router.push(href("/exam/setup", { ...scopeParams(templateScope(tpl, bookId)), ...templateDefaultParams(tpl) }))}
            style={{ minHeight: 56 }}
            className="active:opacity-90"
          >
            <Card className={`p-3.5 flex-row items-center gap-3 ${usable ? "" : "opacity-60"}`}>
              <View className="flex-1">
                <Txt weight="semibold" className="text-ink-900 text-sm leading-5">{name}</Txt>
                <Txt className="text-ink-500 text-xs leading-5 mt-0.5">
                  {[label, t("tests.pool", { n: num(tpl.poolSize) }), tpl.provisional ? t("tests.provisional") : null].filter(Boolean).join(" · ")}
                </Txt>
                {!usable ? <Txt className="text-ink-500 text-xs leading-5">{t("tests.tooFew")}</Txt> : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.ink500} />
            </Card>
          </Pressable>
        );
      })}
    </View>
  );
}
