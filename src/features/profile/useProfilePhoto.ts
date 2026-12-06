import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "react-native";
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
}

/**
 * Profile photo actions for the Profile screen. `photoPath` is the stored reference from the profile row; the displayable URI is derived
 * synchronously (file exists and is non-empty) so the first paint already shows the photo, with no placeholder flash.
 * One action at a time: a ref blocks repeated taps while the picker, copy or removal is running. Cancelling the picker changes nothing.
 */
export function useProfilePhoto(db: SqlDb, photoPath: string | null, onChanged: () => void, labels: Labels) {
  const haptics = useHaptics();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const photoUri = useMemo(() => resolveProfilePhotoUri(deviceProfilePhotoFiles, photoPath), [photoPath]);

  const changed = useRef(onChanged);
  useEffect(() => { changed.current = onChanged; });
  // Once per mount: clear a reference whose file is gone and sweep orphans left by an interrupted replace.
  useEffect(() => { void reconcileProfilePhoto(db, deviceProfilePhotoFiles).then(() => changed.current(), () => undefined); }, [db]);

  const run = useCallback(async (task: () => Promise<boolean>, failure: (e: unknown) => string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      if (await task()) { haptics.success(); onChanged(); }
    } catch (e) {
      Alert.alert(labels.errorTitle, failure(e));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [haptics, labels.errorTitle, onChanged]);

  const choose = useCallback(() => run(async () => {
    const picked = await pickProfilePhoto();
    if (picked.status === "cancelled") return false;
    await commitProfilePhoto(db, deviceProfilePhotoFiles, picked.uri);
    return true;
  }, (e) => {
    const code = e instanceof ProfilePhotoError ? e.code : "storage";
    return code === "picker" ? labels.picker : code === "invalid" || code === "too_large" ? labels.invalid : labels.save;
  }), [db, labels.invalid, labels.picker, labels.save, run]);

  const remove = useCallback(() => run(async () => {
    await removeProfilePhoto(db, deviceProfilePhotoFiles);
    return true;
  }, () => labels.remove), [db, labels.remove, run]);

  return { photoUri, busy, choose, remove };
}
