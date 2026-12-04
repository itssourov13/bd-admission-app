import { useEffect, useRef } from "react";
import { View } from "react-native";
import { Card, Txt } from "@/components/ui";
import { useNow } from "@/hooks/useNow";
import { useNum, useT } from "@/i18n";
import { useTheme } from "@/settings";
import { activeWarning, timeLevel } from "@/services/examReview";
import { formatClock } from "@/services/timer";

interface ClockProps {
  /** Absolute deadline (ms epoch). The countdown is derived from it, so backgrounding never drifts. */
  deadline: number;
  durationSeconds: number;
  /** Ticks only while true (not while finalising). */
  active: boolean;
}

const remainingOf = (deadline: number, now: number) => Math.max(0, Math.ceil((deadline - now) / 1000));

/**
 * The countdown pill. It owns the once-per-tick state (AUD-04), so the exam screen, its list and its question rows are NOT re-rendered by the
 * timer. `onExpire` fires once per mount when the deadline is reached; the screen decides what to do (submit, bounded retry).
 */
export function ExamClock({ deadline, durationSeconds, active, onExpire }: ClockProps & { onExpire: () => void }) {
  const { colors, feedback } = useTheme();
  const t = useT();
  const num = useNum();
  const now = useNow(active, 500);
  const remaining = remainingOf(deadline, now);
  const fired = useRef(false);
  const latest = useRef(onExpire);
  // Keep the newest callback in a ref from an effect (not during render). It is declared before the expiry effect, so effects run in order and
  // the expiry effect always calls the latest handler; `fired` still guarantees a single expiration per mount.
  useEffect(() => {
    latest.current = onExpire;
  }, [onExpire]);
  useEffect(() => {
    if (deadline <= 0 || now < deadline || fired.current) return;
    fired.current = true;
    latest.current();
  }, [deadline, now]);
  const low = timeLevel(remaining, durationSeconds) !== "normal";
  return (
    <View accessibilityRole="timer" accessibilityLabel={`${t("exam.timeLeft")} ${num(formatClock(remaining))}`} className="rounded-2xl px-3.5 py-1.5" style={{ backgroundColor: low ? feedback.danger100 : colors.brand100 }}>
      <Txt weight="bold" className="text-lg" style={{ color: low ? feedback.danger700 : colors.brand700 }}>{num(formatClock(remaining))}</Txt>
    </View>
  );
}

/** The low-time warning banner; it ticks on its own and renders nothing outside a warning window. */
export function ExamTimeWarning({ deadline, durationSeconds, active }: ClockProps) {
  const { feedback } = useTheme();
  const t = useT();
  const num = useNum();
  const now = useNow(active, 500);
  const warning = activeWarning(remainingOf(deadline, now), durationSeconds);
  if (warning === null) return null;
  return (
    <Card className="mx-4 mt-3 p-3" style={{ backgroundColor: feedback.danger100 }}>
      <Txt accessibilityRole="alert" accessibilityLiveRegion="polite" weight="semibold" className="text-sm" style={{ color: feedback.danger700 }}>
        {warning === 60 ? t("exam.warnOneMinute") : t("exam.warnMinutes", { m: num(warning / 60) })}
      </Txt>
    </Card>
  );
}
