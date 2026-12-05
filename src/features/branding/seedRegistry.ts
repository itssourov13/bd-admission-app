// Offline metadata baseline for the brand registry (ADR-075). It deliberately contains names, aliases and display order only; no logos are
// bundled in the app. Until the Store has delivered a verified registry/logo, the UI shows a monogram. This keeps identity, order and variant
// grouping available offline without increasing APK assets. The content repository's data/branding/registry.json is authoritative and tests keep
// the seed metadata in sync whenever the sibling content checkout is available.
import { BRAND_FORMAT, type BrandDocument } from "../../services/store/brand.ts";

export const SEED_BRAND_DOCUMENT: BrandDocument = {
  format: BRAND_FORMAT,
  type: "brand-registry",
  registryVersion: 1,
  variantSuffixes: ["u", "v"],
  institutions: [
    { key: "du", shortName: "DU", name: { en: "University of Dhaka", bn: "ঢাকা বিশ্ববিদ্যালয়" }, sortOrder: 10, aliases: [] },
    { key: "ru", shortName: "RU", name: { en: "University of Rajshahi", bn: "রাজশাহী বিশ্ববিদ্যালয়" }, sortOrder: 20, aliases: ["ru-verified-bank"] },
    { key: "ju", shortName: "JU", name: { en: "Jahangirnagar University", bn: "জাহাঙ্গীরনগর বিশ্ববিদ্যালয়" }, sortOrder: 30, aliases: ["ju-unverified"] },
    {
      key: "hstu", shortName: "HSTU", sortOrder: 40, aliases: ["hstu-unverified-bank"],
      name: { en: "Hajee Mohammad Danesh Science and Technology University", bn: "হাজী মোহাম্মদ দানেশ বিজ্ঞান ও প্রযুক্তি বিশ্ববিদ্যালয়" }
    },
    { key: "cu", shortName: "CU", name: { en: "University of Chittagong", bn: "চট্টগ্রাম বিশ্ববিদ্যালয়" }, sortOrder: 50, aliases: [] }
  ],
  publishers: [
    { key: "aspect", shortName: "ASPECT", name: { en: "ASPECT", bn: "অ্যাসপেক্ট" }, sortOrder: 10, aliases: [] }
  ],
  logos: []
};
