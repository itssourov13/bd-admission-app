/**
 * Script detection for the profile name. The app's Latin fonts (Manrope / Fraunces) have no Bengali glyphs, so a Bengali name shown while
 * the app language is English would be drawn by Android's fallback font. `Txt` picks a family from the app language only, so the Profile
 * header uses this to switch to Hind Siliguri whenever the name itself contains Bengali characters. Pure: no React Native imports.
 */
const BENGALI = /[\u0980-\u09FF]/;

/** True when `text` contains at least one character of the Bengali block (U+0980-U+09FF). */
export function containsBengali(text: string): boolean {
  return BENGALI.test(text);
}

/** Whether the name should be drawn with the Bengali family: the app is in Bengali, or the name itself is (even in part) Bengali. */
export function prefersBengaliFamily(appLang: "bn" | "en", name: string): boolean {
  return appLang === "bn" || containsBengali(name);
}
