import { useEffect, useState, type ComponentProps } from "react";
import { Keyboard, Platform, Pressable, View } from "react-native";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { Txt } from "@/components/ui";
import { useLang } from "@/i18n";
import { useHaptics, useReducedMotion, useTheme } from "@/settings";

type TabBarRender = NonNullable<ComponentProps<typeof Tabs>["tabBar"]>;
type TabBarProps = Parameters<TabBarRender>[0];
type IconName = keyof typeof Ionicons.glyphMap;

/** The four root destinations, in display order. Other routes in the (tabs) group (varsity, medical) stay routable but never get a slot. */
export const ROOT_TABS = ["index", "library", "store", "profile"] as const;
type RootTab = (typeof ROOT_TABS)[number];

const ICONS: Record<RootTab, { off: IconName; on: IconName }> = {
  index: { off: "home-outline", on: "home" },
  library: { off: "library-outline", on: "library" },
  store: { off: "storefront-outline", on: "storefront" },
  profile: { off: "person-outline", on: "person" }
};

/** True while the on-screen keyboard is up. The window resizes with it (adjustResize), so a fixed-height bar would ride on top of the keyboard. */
function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const subs = [
      Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () => setVisible(true)),
      Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setVisible(false))
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);
  return visible;
}

const PILL_WIDTH = 60;
const PILL_HEIGHT = 32;
const PRESS_SPRING = { damping: 16, stiffness: 320 } as const;

function TabItem({ name, label, focused, onPress, onLongPress }: { name: RootTab; label: string; focused: boolean; onPress: () => void; onLongPress: () => void }) {
  const { colors } = useTheme();
  const { lang } = useLang();
  const reduced = useReducedMotion();
  const active = useSharedValue(focused ? 1 : 0);
  const press = useSharedValue(1);

  useEffect(() => {
    active.set(reduced ? (focused ? 1 : 0) : withTiming(focused ? 1 : 0, { duration: 220 }));
  }, [focused, reduced, active]);

  const pill = useAnimatedStyle(() => ({ opacity: active.get(), transform: [{ scaleX: 0.55 + 0.45 * active.get() }] }));
  const body = useAnimatedStyle(() => ({ transform: [{ scale: press.get() }] }));
  const tint = focused ? colors.brand700 : colors.ink500;
  const family = lang === "bn" ? (focused ? "HindSiliguri_600SemiBold" : "HindSiliguri_500Medium") : focused ? "Manrope_700Bold" : "Manrope_500Medium";

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => { if (!reduced) press.set(withSpring(0.9, PRESS_SPRING)); }}
      onPressOut={() => { if (!reduced) press.set(withSpring(1, PRESS_SPRING)); }}
      style={{ flex: 1, alignItems: "center", justifyContent: "center", minHeight: 48 }}
    >
      <Animated.View style={[{ alignItems: "center" }, body]}>
        <View style={{ width: PILL_WIDTH, height: PILL_HEIGHT, alignItems: "center", justifyContent: "center" }}>
          <Animated.View pointerEvents="none" style={[{ position: "absolute", width: PILL_WIDTH, height: PILL_HEIGHT, borderRadius: PILL_HEIGHT / 2, backgroundColor: colors.brand100 }, pill]} />
          <Ionicons name={focused ? ICONS[name].on : ICONS[name].off} size={22} color={tint} />
        </View>
        <Txt className="text-ink-700 text-[11px] mt-0.5" numberOfLines={1} style={{ color: tint, fontFamily: family }}>{label}</Txt>
      </Animated.View>
    </Pressable>
  );
}

/**
 * Four-destination bottom bar (Home, Library, Store, Profile). The bar keeps its designed content band and the system
 * inset is added below it (see tabBarMetrics); the active destination gets an animated brand pill behind its icon, a bolder
 * label and a light haptic tick. Reduced motion shows the state change without the animation. The bar is hidden while the keyboard is
 * open (Profile name editor, Library/Store search) so it never takes screen space above the keyboard.
 */
export function AppTabBar({ state, descriptors, navigation, metrics }: TabBarProps & { metrics: { height: number; paddingTop: number; paddingBottom: number } }) {
  const { colors, isDark } = useTheme();
  const haptics = useHaptics();
  const keyboardVisible = useKeyboardVisible();
  const items = ROOT_TABS.map((name) => state.routes.findIndex((r) => r.name === name)).filter((i) => i >= 0);
  if (keyboardVisible) return null;
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: "row",
        height: metrics.height,
        paddingTop: metrics.paddingTop,
        paddingBottom: metrics.paddingBottom,
        paddingHorizontal: 8,
        backgroundColor: colors.surface,
        borderTopLeftRadius: 22,
        borderTopRightRadius: 22,
        borderTopWidth: 1,
        borderColor: colors.sand200,
        shadowColor: isDark ? "#000000" : colors.navy900,
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: isDark ? 0.4 : 0.07,
        shadowRadius: 14,
        elevation: isDark ? 0 : 10
      }}
    >
      {items.map((index) => {
        const route = state.routes[index]!;
        const focused = state.index === index;
        const label = String(descriptors[route.key]?.options.title ?? route.name);
        return (
          <TabItem
            key={route.key}
            name={route.name as RootTab}
            label={label}
            focused={focused}
            onPress={() => {
              const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) {
                haptics.select();
                navigation.navigate(route.name, route.params);
              }
            }}
            onLongPress={() => navigation.emit({ type: "tabLongPress", target: route.key })}
          />
        );
      })}
    </View>
  );
}
