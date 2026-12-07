import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { planPhotoTransform, PROFILE_PHOTO_QUALITY, ProfilePhotoError } from "./profilePhoto";

export type PickProfilePhotoResult =
  | { status: "cancelled" }
  /** `uri` is a processed, square, ≤512 px JPEG in the cache directory; hand it to `commitProfilePhoto`, never store it. */
  | { status: "picked"; uri: string };

/**
 * Opens the system gallery picker with the platform's square crop editor, then normalises the result.
 *
 * - No runtime permission is requested: Android uses the system Photo Picker (no storage permission) and iOS uses PHPicker. The camera and
 *   microphone are never used (the config plugin also blocks those permissions), so this is gallery-only by design.
 * - Everything stays on the device. Nothing here touches the network.
 * - `allowsEditing` + a 1:1 aspect gives the native crop UI. A centre-crop safety net (planPhotoTransform) covers pickers that ignore it,
 *   and the image is shrunk to the stored edge and re-encoded as JPEG so a 12-48 MP original never reaches storage.
 */
export async function pickProfilePhoto(): Promise<PickProfilePhotoResult> {
  let picked: ImagePicker.ImagePickerResult;
  try {
    picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
      exif: false,
      allowsMultipleSelection: false
    });
  } catch {
    throw new ProfilePhotoError("picker");
  }
  if (picked.canceled) return { status: "cancelled" };
  const asset = picked.assets?.[0];
  if (!asset?.uri) throw new ProfilePhotoError("invalid");

  try {
    const plan = planPhotoTransform(asset.width, asset.height);
    const context = ImageManipulator.manipulate(asset.uri);
    if (plan.crop) context.crop(plan.crop);
    if (plan.resizeTo) context.resize({ width: plan.resizeTo });
    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: PROFILE_PHOTO_QUALITY });
    return { status: "picked", uri: saved.uri };
  } catch {
    // Undecodable or unsupported image (corrupt file, unsupported codec, out of memory on a huge original).
    throw new ProfilePhotoError("invalid");
  }
}
