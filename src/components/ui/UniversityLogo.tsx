import { View } from "react-native";
import { Txt } from "./Text";
import { BrandLogo } from "./BrandLogo";
import { useInstitutionLogo } from "@/features/branding/useBrand";

/** Fixed-size university mark: logo from the brand registry when it has one, otherwise a monogram for genuinely missing assets. */
export function UniversityLogo({ universityKey, shortName, size = 48, label }: { universityKey: string; shortName: string; size?: number; label?: string }) {
  const radius = Math.round(size * 0.3);
  const name = label ?? shortName;
  const asset = useInstitutionLogo(universityKey);
  return (
    <BrandLogo
      asset={asset} size={size} label={name}
      fallback={
        <View className="bg-brand-100 items-center justify-center" style={{ width: size, height: size, borderRadius: radius }} accessible accessibilityRole="image" accessibilityLabel={name}>
          <Txt weight="bold" className="text-brand-700" style={{ fontSize: shortName.length > 3 ? Math.round(size * 0.24) : Math.round(size * 0.3) }}>{shortName}</Txt>
        </View>
      }
    />
  );
}
