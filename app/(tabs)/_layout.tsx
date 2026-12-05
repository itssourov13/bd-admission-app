import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppTabBar } from "@/components/navigation/AppTabBar";
import { tabBarMetrics } from "@/features/navigation/tabBarMetrics";
import { useT } from "@/i18n";
import { useTheme } from "@/settings";

/**
 * Root navigation: Home, Library, Store, Profile (see AppTabBar). Varsity and Medical remain routable tab-group screens
 * (deep links, Home shortcuts, Store "Open") but are not bottom-bar destinations.
 */
export default function TabsLayout() {
  const { colors } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const bar = tabBarMetrics(insets.bottom);

  return (
    <Tabs
      tabBar={(props) => <AppTabBar {...props} metrics={bar} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bgBody } }}
    >
      <Tabs.Screen name="index" options={{ title: t("tab.home") }} />
      <Tabs.Screen name="library" options={{ title: t("tab.library") }} />
      <Tabs.Screen name="store" options={{ title: t("tab.store") }} />
      <Tabs.Screen name="varsity" options={{ title: t("tab.varsity"), href: null }} />
      <Tabs.Screen name="medical" options={{ title: t("tab.medical"), href: null }} />
      <Tabs.Screen name="profile" options={{ title: t("tab.profile") }} />
    </Tabs>
  );
}
