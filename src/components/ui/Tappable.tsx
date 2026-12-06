import type { ReactNode } from "react";
import { Pressable, type PressableProps } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useReducedMotion } from "@/settings";

const FILL = { flex: 1 } as const;
const SPRING = { damping: 18, stiffness: 320, mass: 0.6 } as const;

export interface TappableProps extends Omit<PressableProps, "children" | "style"> {
  children: ReactNode;
  /** Scale reached while pressed. 1 disables the press-in motion. */
  pressedScale?: number;
  /**
   * Make the inner animated wrapper fill the Pressable. Needed for cards in an equal-height row: the Pressable is stretched by the row,
   * but without this its content wrapper keeps its own intrinsic height, so the Card inside never reaches the stretched height.
   */
  fill?: boolean;
}

/**
 * Pressable with a subtle spring press-in. The Pressable keeps the layout classes (flex-1, mb-3 ...) and accessibility
 * props; the scale is applied to an inner Animated.View so no Pressable style callback is needed (NativeWind 4 does not
 * support those). The motion is skipped when the person asked for reduced motion.
 */
export function Tappable({ children, pressedScale = 0.97, fill = false, onPressIn, onPressOut, ...props }: TappableProps) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  // Shared values are read with .get() and written with .set(): the React Compiler lint rule (react-hooks/immutability)
  // rejects `.value =` on hook results, and the accessor pair is Reanimated's compiler-safe equivalent.
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Pressable
      accessibilityRole="button"
      {...props}
      onPressIn={(e) => {
        if (!reduced) scale.set(withSpring(pressedScale, SPRING));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (!reduced) scale.set(withSpring(1, SPRING));
        onPressOut?.(e);
      }}
    >
      <Animated.View style={fill ? [FILL, animated] : animated}>{children}</Animated.View>
    </Pressable>
  );
}
