import { useCallback, useRef, useState } from "react";
import { AccessibilityInfo, Alert, BackHandler, Keyboard } from "react-native";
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
 * - Cancel, Android Back and leaving the screen all DISCARD the draft; only Save / the keyboard's Done button writes. The editor offers an
 *   explicit Cancel, so nothing may be persisted behind the person's back (the earlier save-on-leave behaviour contradicted that).
 */
export function useProfileName(db: SqlDb, savedName: string, onSaved: () => void, labels: Labels) {
  const haptics = useHaptics();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  const changeDraft = useCallback((value: string) => {
    setDraft(value);
    setFailed(false);
  }, []);

  const start = useCallback(() => {
    if (busy.current) return;
    haptics.select();
    setDraft(savedName);
    setFailed(false);
    setEditing(true);
  }, [haptics, savedName]);

  const cancel = useCallback(() => {
    if (busy.current) return;
    setFailed(false);
    setEditing(false);
    Keyboard.dismiss();
  }, []);

  const save = useCallback(async () => {
    if (busy.current) return;
    if (normalizeName(draft) === savedName) { cancel(); return; }
    busy.current = true;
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
      setFailed(true);
      Alert.alert(labels.errorTitle, labels.errorBody);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, [cancel, db, draft, haptics, labels.errorBody, labels.errorTitle, labels.saved, onSaved, savedName]);

  // Android Back closes the editor (discarding the draft) instead of leaving the screen; an in-flight save keeps the screen until it settles.
  useFocusEffect(useCallback(() => {
    if (!editing) return undefined;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { cancel(); return true; });
    return () => sub.remove();
  }, [editing, cancel]));

  // Leaving the screen (tab change) closes the editor and drops the draft; the stable deps mean this cleanup runs only on blur/unmount.
  useFocusEffect(useCallback(() => () => {
    if (busy.current) return;
    setEditing(false);
    setFailed(false);
  }, []));

  return { editing, draft, saving, failed, start, cancel, save, changeDraft };
}
