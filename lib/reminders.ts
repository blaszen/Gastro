// lib/reminders.ts
// Gentle "what's for dinner?" nudges, scheduled on the phone itself.
// Every time GASTRO opens we clear and reschedule them, so someone who
// cooks with us often never sees one. Only people who stop opening the app
// get a friendly nudge 2, 5 and 10 days later, around dinner-planning time.
// Nothing is sent from a server and nothing repeats forever.
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { tr } from "./i18n";

const ENABLED_KEY = "gastro.dinnerReminders";
const ID_PREFIX = "gastro-dinner-";
const DAYS = [2, 5, 10];
const HOUR = 16;
const MINUTE = 30;

const MESSAGES: { title: string; body: string }[] = [
  {
    title: "Hey, what's for dinner? 🍳",
    body: "See what's in your fridge and make something with it on GASTRO.",
  },
  {
    title: "Dinner idea, anyone? 🥘",
    body: "Tell GASTRO what you have and get a recipe in seconds.",
  },
  {
    title: "Your kitchen misses you 👩‍🍳",
    body: "Got a few ingredients? Let's turn them into tonight's dinner.",
  },
];

export async function remindersEnabled() {
  return (await AsyncStorage.getItem(ENABLED_KEY)) !== "0";
}

export async function setRemindersEnabled(on: boolean) {
  await AsyncStorage.setItem(ENABLED_KEY, on ? "1" : "0");
  await scheduleDinnerReminders();
}

export async function cancelDinnerReminders() {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    all
      .filter((n) => n.identifier.startsWith(ID_PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier))
  );
}

/** Call on every app open (and after notifications are turned on). */
export async function scheduleDinnerReminders() {
  try {
    await cancelDinnerReminders();
    if (!(await remindersEnabled())) return;
    if ((await Notifications.getPermissionsAsync()).status !== "granted") return;

    const now = new Date();
    for (let i = 0; i < DAYS.length; i++) {
      const when = new Date(now);
      when.setDate(now.getDate() + DAYS[i]);
      when.setHours(HOUR, MINUTE, 0, 0);
      const msg = MESSAGES[i % MESSAGES.length];
      await Notifications.scheduleNotificationAsync({
        identifier: `${ID_PREFIX}${i}`,
        content: {
          title: tr(msg.title),
          body: tr(msg.body),
          data: { url: "/(drawer)/(tabs)/three" },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when },
      });
    }
  } catch (e) {
    console.warn("Dinner reminders failed:", e);
  }
}
