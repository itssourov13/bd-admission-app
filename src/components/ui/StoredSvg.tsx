import { useEffect, useState } from "react";
import { SvgXml } from "react-native-svg";
import { File } from "expo-file-system";
import { markBrandLogoBroken } from "@/features/branding/brandState";
import { svgProblem } from "@/services/store/brand";

/** Parsed-text cache keyed by content hash: a logo file is immutable, so one read serves every list row and screen. */
const cache = new Map<string, string>();

/**
 * Draws a Store-delivered SVG logo from app-private storage. The text is re-checked on the device (svgProblem) before it reaches the parser;
 * any read/parse/safety failure marks the logo broken so the caller falls back to the monogram. Never blank, never throws.
 */
export function StoredSvg({ uri, sha256, size, onReady }: { uri: string; sha256: string; size: number; /** Called once the verified SVG text is available and is being drawn. */ onReady?: () => void }) {
  const [xml, setXml] = useState<string | null>(cache.get(sha256) ?? null);
  useEffect(() => { if (xml) onReady?.(); }, [xml, onReady]);
  useEffect(() => {
    if (xml) return;
    let live = true;
    (async () => {
      try {
        const text = await new File(uri).text();
        if (svgProblem(text) !== null) throw new Error("unsafe svg");
        cache.set(sha256, text);
        if (live) setXml(text);
      } catch { markBrandLogoBroken(sha256); }
    })();
    return () => { live = false; };
  }, [uri, sha256, xml]);
  if (!xml) return null;
  return <SvgXml xml={xml} width={size} height={size} preserveAspectRatio="xMidYMid meet" onError={() => markBrandLogoBroken(sha256)} />;
}
