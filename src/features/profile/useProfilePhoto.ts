import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Alert } from "react-native";
import type { SqlDb } from "@/db/types";
import { useHaptics } from "@/settings";
import { commitProfilePhoto, ProfilePhotoError, reconcileProfilePhoto, removeProfilePhoto, resolveProfilePhotoUri } from "@/services/profilePhoto";
import { deviceProfilePhotoFiles } from "@/services/profilePhotoDevice";
import { pickProfilePhoto } from "@/services/profilePhotoPicker";

interface Labels {
  errorTitle: string;
  picker: string;
  invalid: string;
  save: string;
  remove: string;
  saved: string;
  removed: string;
}

export type ProfilePhotoNotice = "saved" | "removed";
/** How long the confirmation stays in the Profile header. */
export const PHOTO_NOTICE_MS = 3000;

/**
 * Profile photo actions for the Profile screen. `photoPath` is the stored reference from the profile row; the displayable URI is derived
 * synchronously (file exists and is non-empty) so the first paint already shows the photo, with no placeholder flash.
 * One action at a time: a ref blocks repeated taps while the picker, copy or removal is running. Cancelling the picker changes nothing.
 * `notice` is set only after the change is durably committed, so the confirmation can never claim a save that did not happen.
 */
export function useProfilePhoto(db: SqlDb, photoPath: string | null, onChanged: () => void, labels: Labels) {
  const haptics = useHaptics();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [notice, setNotice] = useState<ProfilePhotoNotice | null>(null);
  const photoUri = useMemo(() => resolveProfilePhotoUri(deviceProfilePhotoFiles, photoPath), [photoPath]);

  const changed = useRef(onChanged);
  useEffect(() => { changed.current = onChanged; });
  // Once per mount: clear a reference whose file is gone and sweep orphans left by an interrupted replace.
  useEffect(() => { void reconcileProfilePhoto(db, deviceProfilePhotoFiles).then(() => changed.current(), () => undefined); }, [db]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), PHOTO_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const run = useCallback(async (task: () => Promise<ProfilePhotoNotice | null>, failure: (e: unknown) => string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const done = await task();
      if (done) {
        haptics.success();
        setNotice(done);
        AccessibilityInfo.announceForAccessibility(done === "saved" ? labels.saved : labels.removed);
        onChanged();
      }
    } catch (e) {
      Alert.alert(labels.errorTitle, failure(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [haptics, labels.errorTitle, labels.removed, labels.saved, onChanged]);

  const choose = useCallback(() => run(async () => {
    const picked = await pickProfilePhoto();
    if (picked.status === "cancelled") return null;
    await commitProfilePhoto(db, deviceProfilePhotoFiles, picked.uri);
    return "saved";
  }, (e) => {
    const code = e instanceof ProfilePhotoError ? e.code : "storage";
    return code === "picker" ? labels.picker : code === "invalid" || code === "too_large" ? labels.invalid : labels.save;
  }), [db, labels.invalid, labels.picker, labels.save, run]);

  const remove = useCallback(() => run(async () => {
    await removeProfilePhoto(db, deviceProfilePhotoFiles);
    return "removed";
  }, () => labels.remove), [db, labels.remove, run]);

  return { photoUri, busy, notice, choose, remove };
}
