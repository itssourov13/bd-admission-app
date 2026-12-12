const fs = require("fs");
const path = require("path");
const { withDangerousMod } = require("expo/config-plugins");

/**
 * The Android photo cropper behind expo-image-picker (com.vanniktech:android-image-cropper) labels its confirm action "Crop",
 * but for the profile photo that tap is the last step: the app saves the result immediately (UI-003). Android lets an app
 * resource replace a library resource of the same name, so this overrides only that one string.
 *
 * The label follows the DEVICE language (native resources), not the in-app language switch. The library ships its own
 * translation of "Crop" for many locales, and each of those would win over the default override, so they are all covered:
 * Bengali gets the app's Bengali "Save", every other locale gets English like the rest of the app.
 * When upgrading expo-image-picker, confirm the resource name below still exists in the cropper.
 */
const STRING_NAME = "crop_image_menu_crop";
const FILE_NAME = "bd_crop_action.xml";
const LIBRARY_LOCALES = [
  "ar", "cs", "da", "de", "es", "es-rGT", "et", "fa", "fr", "gu", "hi", "in", "is", "it", "iw", "ja", "kn", "ko", "ml",
  "ms", "nb", "nl", "pl", "pt-rBR", "ru-rRU", "sv", "ta", "te", "tr", "ur", "vi", "zh", "zh-rCN", "zh-rTW"
];
const LABELS = { values: "Save", "values-bn": "সংরক্ষণ করুন" };
for (const locale of LIBRARY_LOCALES) LABELS[`values-${locale}`] = "Save";

const resourceXml = (label) => `<?xml version="1.0" encoding="utf-8"?>
<resources>
  <string name="${STRING_NAME}">${label}</string>
</resources>
`;

function writeCropActionStrings(resDir) {
  for (const [folder, label] of Object.entries(LABELS)) {
    fs.mkdirSync(path.join(resDir, folder), { recursive: true });
    fs.writeFileSync(path.join(resDir, folder, FILE_NAME), resourceXml(label));
  }
}

const withCropSaveLabel = (config) =>
  withDangerousMod(config, [
    "android",
    (mod) => {
      writeCropActionStrings(path.join(mod.modRequest.platformProjectRoot, "app/src/main/res"));
      return mod;
    }
  ]);

module.exports = withCropSaveLabel;
module.exports.writeCropActionStrings = writeCropActionStrings;
module.exports.LABELS = LABELS;
module.exports.STRING_NAME = STRING_NAME;
module.exports.FILE_NAME = FILE_NAME;
