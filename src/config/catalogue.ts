/**
 * Optional remote catalogue index (a JSON file following docs/library/PACKAGE_MANAGEMENT.md). Not configured by default: the bundled
 * catalogue only advertises the ASPECT Master QB, whose package is acquired by importing the file. Set EXPO_PUBLIC_CATALOGUE_URL
 * (an https URL) at build time to enable "Check for new books"; the app never contacts it unless the student asks.
 */
const raw = process.env.EXPO_PUBLIC_CATALOGUE_URL;
export const REMOTE_CATALOGUE_URL: string | null = typeof raw === "string" && /^https:\/\/[^\s]+$/.test(raw) ? raw : null;
