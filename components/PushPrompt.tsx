import React, { useEffect, useRef, useState } from "react";
import { View, Text, Modal, Pressable, AppState } from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { enablePush, shouldOfferPush, snoozePushPrompt, syncPushToken } from "../lib/push";
import { themedStyles, useThemeMode } from "../lib/theme";
import { tr, useLang } from "../lib/i18n";
import { scheduleDinnerReminders } from "../lib/reminders";

/**
 * Mounted inside the signed-in drawer:
 *  - opens the right screen when a notification is tapped
 *  - keeps this phone's push token fresh
 *  - after a short delay, offers to turn notifications on with a plain
 *    explanation before iOS shows its one-time permission dialog
 */
export default function PushPrompt({ uid }: { uid?: string | null }) {
  useThemeMode();
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const handled = useRef<string | null>(null);
  const lastResponse = Notifications.useLastNotificationResponse();

  // Tapped notification → deep link (works from a cold start too).
  useEffect(() => {
    const id = lastResponse?.notification.request.identifier;
    const url = lastResponse?.notification.request.content.data?.url;
    if (!id || handled.current === id || typeof url !== "string") return;
    handled.current = id;
    setTimeout(() => router.push(url as any), 300);
  }, [lastResponse]);

  useEffect(() => {
    if (!uid) return;
    syncPushToken(uid);
    scheduleDinnerReminders();
    // Coming back from the background counts as a visit too.
    const appSub = AppState.addEventListener("change", (st) => st === "active" && scheduleDinnerReminders());
    let cancelled = false;
    const t = setTimeout(async () => {
      if (!cancelled && (await shouldOfferPush())) setVisible(true);
    }, 6000);
    return () => {
      cancelled = true;
      clearTimeout(t);
      appSub.remove();
    };
  }, [uid]);

  const enable = async () => {
    if (!uid) return;
    setBusy(true);
    await enablePush(uid);
    await scheduleDinnerReminders();
    setBusy(false);
    setVisible(false);
  };

  const later = async () => {
    await snoozePushPrompt();
    setVisible(false);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={later}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.icon}>
            <FontAwesome name="bell" size={24} color="#f59e0b" />
          </View>
          <Text style={styles.title}>{tr("Stay in the loop?")}</Text>
          <Text style={styles.body}>{tr("We'll only ping you when it matters:")}</Text>
          {[
            ["comments", "A friend messages you"],
            ["user-plus", "Someone sends or accepts a friend request"],
            ["heart", "A cook saves one of your recipes"],
          ].map(([icon, text]) => (
            <View key={text} style={styles.row}>
              <FontAwesome name={icon as any} size={13} color="#f59e0b" style={styles.rowIcon} />
              <Text style={styles.rowText}>{text}</Text>
            </View>
          ))}
          <Text style={styles.fine}>{tr("No marketing spam. Change it anytime in iPhone Settings.")}</Text>
          <Pressable style={styles.primary} onPress={enable} disabled={busy}>
            <Text style={styles.primaryText}>{busy ? "One sec…" : "Turn On Notifications"}</Text>
          </Pressable>
          <Pressable style={styles.secondary} onPress={later} disabled={busy}>
            <Text style={styles.secondaryText}>{tr("Not now")}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = themedStyles({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    backgroundColor: "#181b20",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#27272a",
    padding: 24,
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#0f1115",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 14,
  },
  title: { color: "#f4f4f5", fontSize: 20, fontWeight: "900", textAlign: "center" },
  body: { color: "#a1a1aa", fontSize: 14, textAlign: "center", marginTop: 6, marginBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 5 },
  rowIcon: { width: 22 },
  rowText: { color: "#e4e4e7", fontSize: 14, fontWeight: "600", flex: 1 },
  fine: { color: "#71717a", fontSize: 12, textAlign: "center", marginTop: 12 },
  primary: {
    height: 48,
    borderRadius: 24,
    backgroundColor: "#f59e0b",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16,
  },
  primaryText: { color: "#0f1115", fontSize: 15, fontWeight: "900" },
  secondary: { height: 44, alignItems: "center", justifyContent: "center", marginTop: 4 },
  secondaryText: { color: "#a1a1aa", fontSize: 14, fontWeight: "700" },
});
