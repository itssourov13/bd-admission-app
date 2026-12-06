import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Alert, Keyboard } from "react-native";
import { useFocusEffect } from "expo-router";
import type { SqlDb } from "@/db/types";
import { useHaptics } from "@/settings";
import { saveDisplayName } from "@/repositories/userData";

export const NAME_MAX_LENGTH = 60;
/** Same normalisation the repository applies, so "is there anything to save" matches what would be stored. */
export const normalizeName = (value: string): string => value.trim().slice(0, NAME_MAX_LENGTH);

interface Labels { errorTitle: string; errorBody: string; saved: string }

/**
 * Inline name editing state for the Profile identity header.
 * - One write at a time (a ref guards repeated Save/Done taps); the draft is only cleared after a verified write.
 * - Save with an unchanged value just closes the editor (no write); an empty name is valid and falls back to the guest label.
 * - A failed save keeps the editor open with the draft so nothing typed is lost.
 * - Leaving the screen while the editor holds an unsaved, changed draft persists it once, preserving the previous auto-save behaviour.
 */
export function useProfileName(db: SqlDb, savedName: string, onSaved: () => void, labels: Labels) {
  const haptics = useHaptics();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const pending = useRef<string | null>(null);

  const changeDraft = useCallback((value: string) => {
    setDraft(value);
    setFailed(false);
    pending.current = normalizeName(value) !== savedName ? value : null;
  }, [savedName]);

  const start = useCallback(() => {
    if (busy.current) return;
    haptics.select();
    setDraft(savedName);
    setFailed(false);
    pending.current = null;
    setEditing(true);
  }, [haptics, savedName]);

  const cancel = useCallback(() => {
    if (busy.current) return;
    pending.current = null;
    setFailed(false);
    setEditing(false);
    Keyboard.dismiss();
  }, []);

  const save = useCallback(async () => {
    if (busy.current) return;
    if (normalizeName(draft) === savedName) { cancel(); return; }
    busy.current = true;
    pending.current = null;
    setSaving(true);
    try {
      await saveDisplayName(db, draft);
      setEditing(false);
      setFailed(false);
      Keyboard.dismiss();
      haptics.success();
      AccessibilityInfo.announceForAccessibility(labels.saved);
      onSaved();
    } catch {
      pending.current = draft;
      setFailed(true);
      Alert.alert(labels.errorTitle, labels.errorBody);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, [cancel, db, draft, haptics, labels.errorBody, labels.errorTitle, labels.saved, onSaved, savedName]);

  useFocusEffect(useCallback(() => () => {
    const unsaved = pending.current;
    if (unsaved !== null && !busy.current) void saveDisplayName(db, unsaved).then(() => { pending.current = null; }, () => undefined);
  }, [db]));

  // An external reload (e.g. language switch) never overwrites a draft being typed; but if the editor is closed there is nothing to sync.
  useEffect(() => { if (!editing) pending.current = null; }, [editing]);

  return { editing, draft, saving, failed, start, cancel, save, changeDraft };
}
