const brand = require("./brand.config.json");

module.exports = {
  owner: "sk_king13",
  name: brand.name,
  slug: brand.slug,
  version: brand.version,
  orientation: "portrait",
  scheme: brand.scheme,
  userInterfaceStyle: "automatic",
  icon: "./assets/brand/app-icon.png",
  primaryColor: brand.colors.brand500,
  backgroundColor: brand.colors.body,
  ios: { supportsTablet: true, bundleIdentifier: brand.applicationId },
  android: {
    package: brand.applicationId,
    versionCode: 22,
    permissions: [],
    blockedPermissions: ["android.permission.SYSTEM_ALERT_WINDOW"],
    // White-led identity: a light plate behind the navy/emerald/gold foreground, plus a single-colour layer for Android 13+ themed icons.
    adaptiveIcon: {
      foregroundImage: "./assets/brand/adaptive-icon.png",
      monochromeImage: "./assets/brand/adaptive-monochrome.png",
      backgroundColor: brand.colors.iconPlate
    }
  },
  plugins: [
    // The content seed is deliberately NOT listed in the expo-asset plugin: src/content/bundledSeed.ts loads it through
    // require() + Asset.fromModule(), so Metro already packages it once (Android res/raw). Registering it here as well
    // made the plugin copy it into native assets/ a second time (~7.7 MB compressed, never read at runtime). See ADR-046.
    "expo-router",
    ["expo-sqlite", { enableFTS: true }],
    "expo-font",
    ["expo-localization", { supportedLocales: { android: ["bn", "en"], ios: ["bn", "en"] } }],
    ["expo-splash-screen", { image: "./assets/brand/splash-icon.png", imageWidth: 196, backgroundColor: brand.colors.body, dark: { image: "./assets/brand/splash-icon-dark.png", backgroundColor: "#0E1722" } }]
  ],
  experiments: { typedRoutes: true },
  extra: {
    eas: {
      projectId: "16ba69b8-96d7-4856-a197-77acddebe1ec"
    }
  }
};
