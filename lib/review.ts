// lib/review.ts
// Asks for an App Store rating only after someone has clearly enjoyed the
// app: several opens over a few days, plus a "happy moment" (saved a recipe,
// shared one, finished a lesson). Uses Apple's native prompt, which iOS also
// caps at 3 times a year.
import { Linking, Platform } from "react-native";
import * as StoreReview from "expo-store-review";
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "gastro.review.v1";
const APP_STORE_ID = "6837897809";

const MIN_OPENS = 5;
const MIN_DAYS = 3;
const MIN_HAPPY = 2;
const COOLDOWN_DAYS = 120;
const DAY = 86400000;

type State = {
  firstOpen: number;
  opens: number;
  lastOpenDay: string;
  happy: number;
  lastAsked: number;
};

async function load(): Promise<State> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { firstOpen: Date.now(), opens: 0, lastOpenDay: "", happy: 0, lastAsked: 0 };
}

const save = (s: State) => AsyncStorage.setItem(KEY, JSON.stringify(s)).catch(() => {});

/** Call once per launch. Counts at most one open per calendar day. */
export async function trackAppOpen() {
  const s = await load();
  const today = new Date().toISOString().slice(0, 10);
  if (s.lastOpenDay !== today) {
    s.opens += 1;
    s.lastOpenDay = today;
  }
  await save(s);
}

/** Call after a positive action. May show the native rating prompt. */
export async function noteHappyMoment() {
  try {
    const s = await load();
    s.happy += 1;
    const now = Date.now();
    const ready =
      s.opens >= MIN_OPENS &&
      now - s.firstOpen >= MIN_DAYS * DAY &&
      s.happy >= MIN_HAPPY &&
      now - s.lastAsked >= COOLDOWN_DAYS * DAY;
    if (ready && (await StoreReview.hasAction())) {
      s.lastAsked = now;
      s.happy = 0;
      await save(s);
      // Let the success UI settle before the system sheet appears.
      setTimeout(() => StoreReview.requestReview().catch(() => {}), 1200);
      return;
    }
    await save(s);
  } catch {
    // Never let a rating prompt break the action that triggered it.
  }
}

/** Settings → "Rate GASTRO": opens the App Store's write-a-review page. */
export function openStoreReview() {
  const url =
    Platform.OS === "ios"
      ? `itms-apps://itunes.apple.com/app/id${APP_STORE_ID}?action=write-review`
      : StoreReview.storeUrl() || "";
  if (url) Linking.openURL(url).catch(() => StoreReview.requestReview().catch(() => {}));
}
