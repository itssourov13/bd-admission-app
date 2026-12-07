import { useState } from "react";
import { ActivityIndicator, Image, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Tappable, Txt } from "@/components/ui";
import { useTheme } from "@/settings";
import { HERO } from "@/settings/palettes";

export const AVATAR_SIZE = 72;
const AVATAR_RADIUS = 26;

/** Fallback avatar: first letter of the saved name on the brand gold gradient, or a person glyph when no name is set. */
export function InitialAvatar({ name, size = AVATAR_SIZE }: { name: string; size?: number }) {
  const { gradients, colors } = useTheme();
  const initial = Array.from(name.trim())[0]?.toUpperCase();
  return (
    <LinearGradient colors={gradients.avatar} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: AVATAR_RADIUS, alignItems: "center", justifyContent: "center" }}>
      {initial ? <Txt font="display" weight="bold" className="text-navy-900 text-3xl" style={{ color: colors.navy900 }}>{initial}</Txt> : <Ionicons name="person" size={34} color={colors.navy900} />}
    </LinearGradient>
  );
}

/**
 * The Profile identity avatar: the local photo when there is one and it loads, otherwise the initial/person fallback.
 * While a photo action runs the avatar dims and the badge shows a spinner. The badge ring uses the Profile gradient's start colour, which is what sits behind the avatar.
 * A small camera badge makes the avatar discoverable as the photo control without adding another row to the header.
 * An image that fails to decode falls back for that URI only, so a later replacement (new URI) is tried again.
 */
export function ProfileAvatar({ name, photoUri, busy, label, onPress }: { name: string; photoUri: string | null; busy: boolean; label: string; onPress: () => void }) {
  const { gradients } = useTheme();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const showPhoto = photoUri !== null && failedUri !== photoUri;
  return (
    <Tappable accessibilityLabel={label} accessibilityState={{ busy }} disabled={busy} onPress={onPress} hitSlop={6}>
      <View style={{ width: AVATAR_SIZE, height: AVATAR_SIZE }}>
        <View style={{ opacity: busy ? 0.6 : 1 }}>
        {showPhoto ? (
          <Image
            key={photoUri}
            source={{ uri: photoUri }}
            accessibilityIgnoresInvertColors
            onError={() => setFailedUri(photoUri)}
            style={{ width: AVATAR_SIZE, height: AVATAR_SIZE, borderRadius: AVATAR_RADIUS, backgroundColor: HERO.primary.bg }}
          />
        ) : (
          <InitialAvatar name={name} />
        )}
        </View>
        <View
          style={{ position: "absolute", right: -6, bottom: -6, width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: HERO.primary.bg, borderWidth: 2, borderColor: gradients.profile[0] }}
        >
          {busy ? <ActivityIndicator size="small" color={HERO.primary.fg} /> : <Ionicons name="camera" size={15} color={HERO.primary.fg} />}
        </View>
      </View>
    </Tappable>
  );
}
