import { Txt } from "@/components/ui";
import { useLang, useNum, useT } from "@/i18n";
import type { IssueReport } from "@/services/issueReports";
import { deliveryInfoOf, type DeliveryRow } from "@/services/telegramReports/state";
import { formatReportDate } from "./format";
import { deliveryStatus, type StatusTone } from "./telegramLabels";

const TONE: Record<StatusTone, string> = { ok: "text-brand-700", warn: "text-gold-700", bad: "text-ink-900", muted: "text-ink-500" };

/** One line describing the Telegram delivery state of a report. */
/** `now` is the time the data was loaded (kept out of render so the component stays pure). */
export function DeliveryStatusLine({ report, row, now, className = "" }: { report: IssueReport; row: DeliveryRow | null; now: number; className?: string }) {
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const st = deliveryStatus(deliveryInfoOf(report, row, now), row);
  return (
    <Txt weight={st.tone === "muted" ? "regular" : "medium"} className={`${TONE[st.tone]} text-xs leading-5 ${className}`}>
      {t(st.key, { date: st.date ? num(formatReportDate(st.date, lang)) : "" })}
    </Txt>
  );
}
