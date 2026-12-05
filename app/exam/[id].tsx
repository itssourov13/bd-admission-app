import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, BackHandler, Pressable, SectionList, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Button, Card, Screen, Txt } from "@/components/ui";
import { QuestionCard } from "@/components/common/QuestionCard";
import { useQuestionReporting } from "@/features/reports/useQuestionReporting";
import { selectionModeOf, toggleSelection } from "@/services/answerSelection";
import { ExamPalette } from "@/components/common/ExamPalette";
import { EmptyView, ErrorView, LoadingView } from "@/components/common/StateViews";
import { useDb } from "@/db/provider";
import { ExamClock, ExamTimeWarning } from "@/components/common/ExamClock";
import { createTimeoutRetry } from "@/services/examTimeoutPolicy";
import { href } from "@/features/navigation/links";
import { useNum, useT, type TranslationKey } from "@/i18n";
import type { QuestionView } from "@/types/domain";
import { useTheme } from "@/settings";
import { bookmarkedIds, toggleBookmark } from "@/repositories/userData";
import { finalizeStandardExam, loadExam, persistFlag, persistSelection, type LoadedExam } from "@/services/practiceService";
import { examProgress } from "@/services/examReview";
import { createSelectionQueue, type SelectionQueue } from "@/services/examSelectionQueue";
import { buildExamSections, SUBJECT_LABEL_KEYS } from "@/services/subjects";

export default function ExamScreen() {
  const { colors } = useTheme();
  const t = useT();
  const num = useNum();
  const db = useDb();
  const router = useRouter();
  const id = String(useLocalSearchParams<{ id: string }>().id ?? "");
  const [state, setState] = useState<"loading" | "missing" | "error" | "ready">("loading");
  const [exam, setExam] = useState<LoadedExam | null>(null);
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<TranslationKey | null>(null);
  const [marks, setMarks] = useState<Set<string>>(new Set());
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  const [paletteOpen, setPaletteOpen] = useState(false);
  const listRef = useRef<SectionList<{ question: QuestionView; number: number }, { subject: string | null; key: string; data: { question: QuestionView; number: number }[] }>>(null);
  const scrollTarget = useRef<{ sectionIndex: number; itemIndex: number } | null>(null);
  const finalizing = useRef(false);
  const timeoutRetry = useRef(createTimeoutRetry());
  const timeoutTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [expired, setExpired] = useState(false);
  const selectionQueue = useRef<SelectionQueue | null>(null);

  const load = useCallback(() => (
    loadExam(db, id).then((loaded) => {
      if (!loaded) { setState("missing"); return; }
      if (loaded.session.status !== "active") { router.replace(href(`/result/${id}`)); return; }
      selectionQueue.current = createSelectionQueue({
        initial: loaded.selected,
        write: (questionId, keys, at) => persistSelection(db, id, questionId, keys, at),
        onRejected: (questionId, persisted) => {
          setSelected((current) => {
            const next = { ...current };
            if (persisted.length) next[questionId] = persisted;
            else delete next[questionId];
            return next;
          });
          setNotice("exam.saveFailed");
        }
      });
      setExam(loaded);
      setSelected(loaded.selected);
      setMarks(new Set());
      setFlagged(new Set(loaded.flagged));
      setState("ready");
      void bookmarkedIds(db, loaded.questions.map((q) => q.id)).then(setMarks, () => undefined);
    }, () => setState("error"))
  ), [db, id, router]);
  useEffect(() => { void load(); }, [load]);

  const deadline = exam?.session.deadlineAt ?? 0;
  const active = state === "ready" && !busy;
  // The countdown ticks inside <ExamClock>/<ExamTimeWarning>, never in this screen (AUD-04). Interaction guards read the absolute deadline.
  const pastDeadline = useCallback(() => deadline > 0 && Date.now() >= deadline, [deadline]);
  const sections = useMemo(
    () => exam ? buildExamSections(exam.questions, exam.session.filter.paperId) : [],
    [exam]
  );

  const progress = useMemo(
    () => examProgress(exam?.questions.map((q) => q.id) ?? [], selected, flagged),
    [exam, selected, flagged]
  );
  const answeredCount = progress.answered;
  const total = progress.total;
  const allAnswered = total > 0 && answeredCount === total;
  const paletteItems = useMemo(() => sections.flatMap((s) => s.data.map((d) => ({ id: d.question.id, number: d.number }))), [sections]);
  const locations = useMemo(() => {
    const map = new Map<string, { sectionIndex: number; itemIndex: number }>();
    sections.forEach((s, sectionIndex) => s.data.forEach((d, i) => map.set(d.question.id, { sectionIndex, itemIndex: i + 1 })));
    return map;
  }, [sections]);

  // Drain the serialized selection queue before scoring, so a rapid last tap cannot be lost on submit/timeout.
  const submit = useCallback(async (reason: "submitted" | "time_expired") => {
    if (finalizing.current) return;
    finalizing.current = true;
    setBusy(true);
    try {
      const drained = await selectionQueue.current?.drain(15000);
      const deadlineReached = reason === "time_expired" || Date.now() >= deadline;
      if (drained === false && !deadlineReached) {
        finalizing.current = false;
        setBusy(false);
        setNotice("exam.saveFailed");
        return;
      }
      // The timeout must still finalize using the last answers persisted before the deadline.
      const finalReason = deadlineReached ? "time_expired" : "submitted";
      await finalizeStandardExam(db, id, finalReason, Date.now());
      router.replace(href(`/result/${id}`));
    } catch {
      finalizing.current = false;
      setBusy(false);
      setNotice("error.saveFailed");
    }
  }, [db, deadline, id, router]);

  // Deadline reached (reported once per clock mount). A failed finalisation remounts the clock after the busy state clears, which re-enters here:
  // the bounded retry policy spaces the automatic attempts and stops after its cap (AUD-08); manual Submit stays available.
  const handleExpire = useCallback(() => {
    setExpired(true);
    const attempt = timeoutRetry.current.next();
    if (attempt === null) return;
    if (timeoutTimer.current !== null) clearTimeout(timeoutTimer.current);
    timeoutTimer.current = setTimeout(() => { timeoutTimer.current = null; void submit("time_expired"); }, attempt.delayMs);
  }, [submit]);
  useEffect(() => () => { if (timeoutTimer.current !== null) clearTimeout(timeoutTimer.current); }, []);

  const choose = (questionId: string, key: string | null) => {
    if (busy || finalizing.current || expired || pastDeadline()) return;
    let keys: string[] = [];
    if (key !== null) {
      const question = exam?.questions.find((qv) => qv.id === questionId);
      if (!question) return;
      keys = toggleSelection(selectionModeOf(question), selected[questionId] ?? [], key, question.options.map((o) => o.key));
    }
    const queue = selectionQueue.current;
    if (!queue) {
      setNotice("exam.saveFailed");
      return;
    }
    queue.enqueue(questionId, keys);
    setSelected((current) => {
      const next = { ...current };
      if (keys.length) next[questionId] = keys;
      else delete next[questionId];
      return next;
    });
    setNotice(null);
  };

  const toggleFlag = (questionId: string) => {
    if (busy || finalizing.current || expired || pastDeadline()) return;
    const next = !flagged.has(questionId);
    const apply = (on: boolean) => setFlagged((current) => { const copy = new Set(current); if (on) copy.add(questionId); else copy.delete(questionId); return copy; });
    apply(next);
    void persistFlag(db, id, questionId, next).then(
      (ok) => { if (!ok) { apply(!next); setNotice("exam.saveFailed"); } },
      () => { apply(!next); setNotice("error.saveFailed"); }
    );
  };

  const goTo = (questionId: string) => {
    const target = locations.get(questionId);
    if (!target) return;
    setPaletteOpen(false);
    scrollTarget.current = target;
    // itemIndex counts the section header as index 0, so the first question of a section is itemIndex 1.
    listRef.current?.scrollToLocation({ ...target, animated: true, viewPosition: 0 });
  };

  const confirmSubmit = useCallback(() => {
    if (expired || pastDeadline()) {
      void submit("time_expired");
      return;
    }
    const unanswered = progress.unanswered;
    const summary = t("exam.submitSummary", { a: num(progress.answered), u: num(unanswered), f: num(progress.flagged) });
    const flaggedNote = progress.flagged > 0 ? `\n${t("exam.submitFlaggedNote", { f: num(progress.flagged) })}` : "";
    Alert.alert(
      t("exam.submitTitle"),
      `${unanswered > 0 ? t("exam.submitBody", { u: unanswered }) : t("exam.submitBodyAll")}\n\n${summary}${flaggedNote}`,
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("exam.submit"), style: "destructive", onPress: () => void submit("submitted") }
      ]
    );
  }, [num, progress, expired, pastDeadline, submit, t]);

  const confirmLeave = useCallback(() => {
    if (busy || finalizing.current) return;
    Alert.alert(t("exam.leaveTitle"), t("exam.leaveBody"), [
      { text: t("exam.stay"), style: "cancel" },
      { text: t("exam.leave"), onPress: () => router.replace("/") }
    ]);
  }, [busy, router, t]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { confirmLeave(); return true; });
    return () => sub.remove();
  }, [confirmLeave]);

  const reporting = useQuestionReporting("exam", { timerRunning: true });

  if (state === "loading") return <Screen edges={["top", "bottom"]}><LoadingView /></Screen>;
  if (state === "error") return <Screen edges={["top", "bottom"]}><ErrorView onRetry={() => { setState("loading"); void load(); }} /></Screen>;
  if (state === "missing" || !exam) {
    return <Screen edges={["top", "bottom"]}><EmptyView title={t("result.notFound")} actionLabel={t("common.home")} onAction={() => router.replace("/")} /></Screen>;
  }
  if (busy) return <Screen edges={["top", "bottom"]}><LoadingView label={expired ? t("exam.timeUp") : t("exam.finalizing")} /></Screen>;

  const durationSeconds = exam.session.durationSeconds ?? 3600;
  return (
    <Screen edges={["top", "bottom"]}>
      <View className="flex-row items-center px-4 pt-2 pb-2 gap-2 border-b border-sand-200">
        <Pressable accessibilityRole="button" accessibilityLabel={t("exam.leave")} onPress={confirmLeave} hitSlop={8} className="w-11 h-11 items-center justify-center rounded-full active:bg-sand-100">
          <Ionicons name="close" size={24} color={colors.ink900} />
        </Pressable>
        <View className="flex-1">
          <Txt weight="bold" className="text-ink-900 text-base">{t("exam.answeredOf", { n: answeredCount, t: total })}</Txt>
          <Txt className="text-ink-500 text-xs">{allAnswered && progress.flagged === 0 ? t("exam.allAnswered") : t("exam.progressLine", { u: num(progress.unanswered), f: num(progress.flagged) })}</Txt>
        </View>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: paletteOpen }} accessibilityLabel={paletteOpen ? t("exam.paletteClose") : t("exam.palette")} onPress={() => setPaletteOpen((v) => !v)} hitSlop={6} className="w-11 h-11 items-center justify-center rounded-full active:bg-sand-100">
          <Ionicons name={paletteOpen ? "close-circle-outline" : "grid-outline"} size={22} color={colors.ink900} />
        </Pressable>
        <ExamClock deadline={deadline} durationSeconds={durationSeconds} active={active} onExpire={handleExpire} />
      </View>

      <ExamTimeWarning deadline={deadline} durationSeconds={durationSeconds} active={active} />
      {paletteOpen ? <ExamPalette items={paletteItems} selected={selected} flagged={flagged} onGo={(item) => goTo(item.id)} /> : null}
      {exam.session.filter.reviewUnverified ? <Card className="mx-4 mt-3 p-3.5"><Txt className="text-ink-700 text-sm leading-5">{t("practice.provisionalBanner")}</Txt></Card> : null}
      {exam.session.filter.customPractice ? <Card className="mx-4 mt-3 p-3.5"><Txt className="text-ink-700 text-sm leading-5">{t("exam.customBanner")}</Txt></Card> : null}
      {notice ? <Card className="mx-4 mt-3 p-3"><Txt className="text-ink-700 text-sm">{t(notice)}</Txt></Card> : null}

      <SectionList
        ref={listRef}
        onScrollToIndexFailed={(info) => {
          // Unmeasured rows: jump near the target, then retry once after the list has rendered them.
          listRef.current?.getScrollResponder()?.scrollTo({ y: info.averageItemLength * info.index, animated: false });
          setTimeout(() => { const target = scrollTarget.current; if (target) listRef.current?.scrollToLocation({ ...target, animated: true, viewPosition: 0 }); }, 150);
        }}
        sections={sections}
        keyExtractor={(item) => item.question.id}
        extraData={{ selected, marks, busy, flagged, reported: reporting.reported }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 20, flexGrow: sections.length === 0 ? 1 : undefined }}
        stickySectionHeadersEnabled={false}
        initialNumToRender={5}
        windowSize={7}
        maxToRenderPerBatch={5}
        updateCellsBatchingPeriod={50}
        renderSectionHeader={({ section }) => {
          const subject = section.subject;
          const key = subject ? SUBJECT_LABEL_KEYS[subject as keyof typeof SUBJECT_LABEL_KEYS] as TranslationKey | undefined : undefined;
          const title = subject === null ? t("exam.sectionOther") : key ? t(key) : subject;
          return (
            <View className="flex-row items-center justify-between bg-body py-2.5">
              <Txt font="display" weight="bold" className="text-ink-900 text-base">{title}</Txt>
              <Txt className="text-ink-500 text-xs">{t("exam.sectionCount", { n: section.data.length })}</Txt>
            </View>
          );
        }}
        ItemSeparatorComponent={() => <View className="h-3" />}
        renderItem={({ item }) => {
          const question = item.question;
          const chosen = selected[question.id] ?? [];
          return (
            <Card className="p-4">
              <View className="flex-row items-center justify-between mb-2">
                <Txt weight="semibold" className="text-ink-500 text-xs">{t("flash.questionNo", { n: item.number })}</Txt>
                {flagged.has(question.id) ? <Txt weight="semibold" className="text-xs" style={{ color: colors.gold700 }}>⚑ {t("exam.flagged")}</Txt> : null}
              </View>
              <QuestionCard
                question={question}
                selected={chosen}
                provisionalScoring={exam.session.filter.reviewUnverified === true}
                onSelect={(key) => choose(question.id, key)}
                disabled={expired || busy}
                bookmarked={marks.has(question.id)}
                onToggleBookmark={() => {
                  void toggleBookmark(db, question.id).then(
                    (on) => setMarks((current) => { const next = new Set(current); if (on) next.add(question.id); else next.delete(question.id); return next; }),
                    () => setNotice("error.saveFailed")
                  );
                }}
                onReport={() => reporting.open(question)}
                reported={reporting.reported.has(question.id)}
              />
              <View className="mt-2 flex-row flex-wrap items-center justify-center gap-2" testID="exam-question-actions">
                <Button label={flagged.has(question.id) ? t("exam.unflag") : t("exam.flag")} variant="ghost" size="md" fullWidth={false} onPress={() => toggleFlag(question.id)} />
                {chosen.length > 0 ? <Button label={t("exam.clear")} variant="ghost" size="md" fullWidth={false} onPress={() => choose(question.id, null)} /> : null}
              </View>
            </Card>
          );
        }}
        ListEmptyComponent={<EmptyView title={t("result.notFound")} />}
        ListFooterComponent={<View className="h-3" />}
      />

      <View className="px-4 pt-2 pb-3 border-t border-sand-200 bg-surface">
        <Button
          label={t("exam.submit")}
          variant="accent"
          onPress={confirmSubmit}
          disabled={busy}
        />
      </View>
      {reporting.sheet}
    </Screen>
  );
}
