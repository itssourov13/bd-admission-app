import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tabBarMetrics } from "@/features/navigation/tabBarMetrics";
import { useLang, useT } from "@/i18n";
import { useTheme } from "@/settings";

type IconName = keyof typeof Ionicons.glyphMap;

const tabIcons: Record<string, IconName> = {
  index: "home-outline",
  store: "storefront-outline",
  profile: "person-outline"
};

export default function TabsLayout() {
  const { colors } = useTheme();
  const t = useT();
  const { lang } = useLang();
  const insets = useSafeAreaInsets();
  const bar = tabBarMetrics(insets.bottom);

  return (
    <Tabs
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.brand700,
        tabBarInactiveTintColor: colors.ink500,
        tabBarLabelStyle: {
          fontFamily: lang === "bn" ? "HindSiliguri_500Medium" : "Manrope_500Medium",
          fontSize: 11,
          marginTop: 1
        },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.sand200,
          height: bar.height,
          paddingTop: bar.paddingTop,
          paddingBottom: bar.paddingBottom
        },
        tabBarIcon: ({ color, size, focused }) => (
          <Ionicons
            name={focused ? (tabIcons[route.name] ?? "ellipse-outline").replace("-outline", "") as IconName : tabIcons[route.name] ?? "ellipse-outline"}
            color={color}
            size={size}
          />
        )
      })}
    >
      <Tabs.Screen name="index" options={{ title: t("tab.home") }} />
      <Tabs.Screen name="store" options={{ title: t("tab.store") }} />
      {/* Varsity and Medical stay routable (deep links, Home shortcuts, Store "Open") but are not tabs. */}
      <Tabs.Screen name="varsity" options={{ title: t("tab.varsity"), href: null }} />
      <Tabs.Screen name="medical" options={{ title: t("tab.medical"), href: null }} />
      <Tabs.Screen name="profile" options={{ title: t("tab.profile") }} />
    </Tabs>
  );
}
