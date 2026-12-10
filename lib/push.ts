// lib/push.ts
// Expo push notifications. Tokens live in users/{uid}/private/push, which
// only the owner (and Cloud Functions) can read, never other chefs.
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { arrayRemove, arrayUnion, doc, setDoc } from "firebase/firestore";
import { db } from "./firebase";
import { cancelDinnerReminders } from "./reminders";

const TOKEN_KEY = "gastro.pushToken";
const PROMPT_KEY = "gastro.pushPromptedAt";
const PROMPT_COOLDOWN_MS = 14 * 86400000;

// Show banners even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const pushRef = (uid: string) => doc(db, "users", uid, "private", "push");

async function fetchToken() {
  if (!Device.isDevice) return null;
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ?? (Constants as any).easConfig?.projectId;
  if (!projectId) return null;
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Default",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  return data;
}

async function saveToken(uid: string) {
  const token = await fetchToken();
  if (!token) return false;
  await setDoc(
    pushRef(uid),
    { tokens: arrayUnion(token), updatedAt: new Date().toISOString(), platform: Platform.OS },
    { merge: true }
  );
  await AsyncStorage.setItem(TOKEN_KEY, token);
  return true;
}

export async function pushPermission() {
  try {
    return (await Notifications.getPermissionsAsync()).status;
  } catch {
    return "undetermined" as const;
  }
}

/** Refreshes the stored token on launch if the person already said yes. */
export async function syncPushToken(uid: string) {
  try {
    if ((await pushPermission()) === "granted") await saveToken(uid);
  } catch (e) {
    console.warn("Push token sync failed:", e);
  }
}

/** Shows the iOS permission dialog (after our own explainer) and saves the token. */
export async function enablePush(uid: string) {
  await AsyncStorage.setItem(PROMPT_KEY, String(Date.now()));
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== "granted") return false;
    return await saveToken(uid);
  } catch (e) {
    console.warn("Enable push failed:", e);
    return false;
  }
}

export async function snoozePushPrompt() {
  await AsyncStorage.setItem(PROMPT_KEY, String(Date.now()));
}

/** True when it's a good moment to show our soft "turn on notifications?" card. */
export async function shouldOfferPush() {
  if (!Device.isDevice) return false;
  if ((await pushPermission()) !== "undetermined") return false;
  const last = Number(await AsyncStorage.getItem(PROMPT_KEY)) || 0;
  return Date.now() - last > PROMPT_COOLDOWN_MS;
}

/** Stops pushes to this phone (sign-out / delete account). */
export async function unregisterPush(uid: string) {
  cancelDinnerReminders().catch(() => {});
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (token) await setDoc(pushRef(uid), { tokens: arrayRemove(token) }, { merge: true });
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch {
    // Best effort: the server also prunes dead tokens.
  }
}
