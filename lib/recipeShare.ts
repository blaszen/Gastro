// lib/recipeShare.ts
// Sharing recipes outside GASTRO: the iOS share sheet (Instagram, Messages,
// WhatsApp, Notes, Mail…) with the photo attached, and copy-as-text.
import { Platform, Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system/legacy";

export const APP_STORE_URL = "https://apps.apple.com/app/id6837897809";

export type ShareableRecipe = {
  id?: string;
  title: string;
  createdBy?: string;
  ingredients?: string[] | string;
  instructions?: string[] | string;
  prepTimeMinutes?: number;
  servings?: number;
  imageUrl?: string;
};

const asList = (v?: string[] | string) =>
  Array.isArray(v)
    ? v.map((s) => String(s).trim()).filter(Boolean)
    : String(v || "")
        .split(/\n|,(?![^(]*\))/)
        .map((s) => s.trim())
        .filter(Boolean);

const stepList = (v?: string[] | string) =>
  (Array.isArray(v) ? v : String(v || "").split("\n"))
    .map((s) => String(s).replace(/^\s*\d+[.)]\s*/, "").trim())
    .filter(Boolean);

/** Plain-text recipe that pastes cleanly into Notes, Messages, email or docs. */
export function recipeToText(r: ShareableRecipe) {
  const meta = [
    r.prepTimeMinutes ? `⏱ ${r.prepTimeMinutes} min` : "",
    r.servings ? `🍽 Serves ${r.servings}` : "",
  ]
    .filter(Boolean)
    .join("   ");
  const ingredients = asList(r.ingredients);
  const steps = stepList(r.instructions);
  return [
    r.title,
    r.createdBy ? `by ${r.createdBy}` : "",
    meta,
    "",
    ingredients.length ? "INGREDIENTS" : "",
    ...ingredients.map((i) => `• ${i}`),
    ingredients.length ? "" : "",
    steps.length ? "STEPS" : "",
    ...steps.map((s, i) => `${i + 1}. ${s}`),
    "",
    `Shared from GASTRO 🍳 ${APP_STORE_URL}`,
  ]
    .filter((line, i, all) => !(line === "" && all[i - 1] === ""))
    .join("\n")
    .trim();
}

const IG_CAPTION_LIMIT = 2200;
const IG_FOOTER = "Full step-by-step recipe in GASTRO: Cook, Share, Learn (App Store)";

/**
 * Caption for Instagram posts: title + ingredients, steps left for the app.
 * Instagram never makes caption links tappable, so we name the app instead,
 * and keep within Instagram's 2,200-character caption limit.
 */
export function recipeCaption(r: ShareableRecipe) {
  const head = `${r.title}${r.createdBy ? ` by ${r.createdBy}` : ""} 🍳`;
  const ingredients = asList(r.ingredients).map((i) => `• ${i}`);
  const build = (lines: string[], more: number) =>
    [
      head,
      ...(lines.length ? ["", "INGREDIENTS", ...lines] : []),
      ...(more ? [`…plus ${more} more`] : []),
      "",
      IG_FOOTER,
    ].join("\n");
  let shown = ingredients;
  while (shown.length && build(shown, ingredients.length - shown.length).length > IG_CAPTION_LIMIT) {
    shown = shown.slice(0, -1);
  }
  return build(shown, ingredients.length - shown.length);
}

export async function copyRecipe(r: ShareableRecipe) {
  await Clipboard.setStringAsync(recipeToText(r));
}

async function localPhoto(url?: string) {
  if (!url || !/^https?:\/\//.test(url) || !FileSystem.cacheDirectory) return null;
  try {
    const target = `${FileSystem.cacheDirectory}gastro-share-${Date.now()}.jpg`;
    const { uri, status } = await FileSystem.downloadAsync(url, target);
    return status === 200 ? uri : null;
  } catch {
    return null;
  }
}

/**
 * Opens the system share sheet. With a photo, iOS offers Instagram (feed,
 * stories, DM) alongside Messages, WhatsApp, AirDrop, Save Image, etc.
 * `full` shares the whole recipe text; otherwise a short caption.
 */
export async function shareRecipe(r: ShareableRecipe, full = true) {
  const message = full ? recipeToText(r) : recipeCaption(r);
  const photo = await localPhoto(r.imageUrl);
  if (Platform.OS === "ios" && photo) {
    return Share.share({ url: photo, message }, { subject: r.title });
  }
  return Share.share({ message, title: r.title });
}
