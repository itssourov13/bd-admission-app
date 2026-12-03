// Display names for offers that were adopted from an older build (docs/store/ADOPTION_AND_BUNDLE_POLICY.md) but are not in the cached
// catalogue (first launch offline, or the publisher dropped the offer). The signed catalogue is ALWAYS preferred; this table only supplies
// a title so installed content is never shown as a raw id. It deliberately carries no counts, sizes, versions or descriptions.
import type { LocalizedText } from "../../services/store/types.ts";

const FALLBACK_TITLES: Readonly<Record<string, LocalizedText>> = {
  ju: { en: "Jahangirnagar University (JU)", bn: "জাহাঙ্গীরনগর বিশ্ববিদ্যালয় (জাবি)" },
  cu: { en: "University of Chittagong (CU)", bn: "চট্টগ্রাম বিশ্ববিদ্যালয় (চবি)" },
  du: { en: "University of Dhaka (DU)", bn: "ঢাকা বিশ্ববিদ্যালয় (ঢাবি)" },
  hstu: { en: "HSTU — Verified questions", bn: "হাবিপ্রবি — যাচাইকৃত প্রশ্ন" },
  "hstu-unverified": { en: "HSTU — Unverified question bank", bn: "হাবিপ্রবি — অযাচাইকৃত প্রশ্নব্যাংক" },
  "aspect-ru-verified-sets": { en: "ASPECT — Rajshahi University Question Bank (source sets)", bn: "অ্যাসপেক্ট — রাজশাহী বিশ্ববিদ্যালয় প্রশ্নব্যাংক (সোর্স সেট)" }
};

export function fallbackOfferTitle(offerId: string): LocalizedText | null {
  return FALLBACK_TITLES[offerId] ?? null;
}
