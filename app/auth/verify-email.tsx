import React, { useEffect, useRef, useState } from "react";
import { View, Text, Pressable, StyleSheet, SafeAreaView, StatusBar, ActivityIndicator, AppState, Linking } from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { router } from "expo-router";
import { sendEmailVerification, signOut } from "firebase/auth";
import { auth } from "../../lib/firebase";
import { tr, useLang } from "../../lib/i18n";

// Email sign-ups confirm their address before using GASTRO, like every
// other app. Apple and Google sign-ins are already verified by them.
const RESEND_SECONDS = 60;

export async function sendVerification() {
  const u = auth.currentUser;
  if (!u) return;
  await sendEmailVerification(u);
}

export default function VerifyEmailScreen() {
  useLang();
  const email = auth.currentUser?.email || "";
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  const [cooldown, setCooldown] = useState(RESEND_SECONDS);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const startCooldown = () => {
    setCooldown(RESEND_SECONDS);
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => setCooldown((c) => (c <= 1 ? (clearInterval(timer.current!), 0) : c - 1)), 1000);
  };

  useEffect(() => {
    startCooldown();
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  const check = async (quiet = false) => {
    const u = auth.currentUser;
    if (!u) return router.replace("/auth/login");
    setChecking(true);
    try {
      await u.reload();
      if (auth.currentUser?.emailVerified) {
        await auth.currentUser.getIdToken(true); // so the server sees "verified"
        router.replace("/(drawer)");
      } else if (!quiet) {
        setMessage(tr("Not verified yet. Tap the link in the email, then try again."));
      }
    } catch {
      if (!quiet) setMessage(tr("Couldn't check right now. Please try again."));
    } finally {
      setChecking(false);
    }
  };

  // Coming back from the Mail app: check automatically.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => s === "active" && check(true));
    return () => sub.remove();
  }, []);

  const resend = async () => {
    setMessage("");
    try {
      await sendVerification();
      setMessage(tr("Sent! Check your inbox and spam folder."));
      startCooldown();
    } catch (e: any) {
      setMessage(
        e?.code === "auth/too-many-requests"
          ? tr("Too many emails sent. Please wait a few minutes.")
          : tr("Couldn't send the email. Please try again.")
      );
    }
  };

  const useDifferent = async () => {
    await signOut(auth).catch(() => {});
    router.replace("/auth/register");
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#0f1115" />
      <View style={styles.wrap}>
        <View style={styles.icon}>
          <FontAwesome name="envelope-open-o" size={30} color="#f59e0b" />
        </View>
        <Text style={styles.title}>{tr("Verify your email")}</Text>
        <Text style={styles.body}>{tr("We sent a link to")}</Text>
        <Text style={styles.email}>{email}</Text>
        <Text style={styles.body}>{tr("Tap it to confirm it's really you, then come back here.")}</Text>

        <Pressable style={styles.cta} onPress={() => check(false)} disabled={checking}>
          {checking ? (
            <ActivityIndicator color="#111318" />
          ) : (
            <Text style={styles.ctaText}>{tr("I've verified my email")}</Text>
          )}
        </Pressable>

        <Pressable style={styles.secondary} onPress={() => Linking.openURL("message://").catch(() => {})}>
          <FontAwesome name="envelope" size={14} color="#f59e0b" />
          <Text style={styles.secondaryText}>{tr("Open Mail")}</Text>
        </Pressable>

        <Pressable style={styles.link} onPress={resend} disabled={cooldown > 0}>
          <Text style={[styles.linkText, cooldown > 0 && styles.linkDisabled]}>
            {cooldown > 0 ? tr("Resend email in {s}s", { s: cooldown }) : tr("Resend email")}
          </Text>
        </Pressable>

        {message ? <Text style={styles.message}>{message}</Text> : null}

        <Pressable style={styles.link} onPress={useDifferent}>
          <Text style={styles.muted}>{tr("Use a different email")}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#0f1115" },
  wrap: { flex: 1, justifyContent: "center", paddingHorizontal: 28 },
  icon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#181b20",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 20,
  },
  title: { color: "#f4f4f5", fontSize: 26, fontWeight: "900", textAlign: "center", marginBottom: 12 },
  body: { color: "#a1a1aa", fontSize: 15, textAlign: "center", lineHeight: 22 },
  email: { color: "#f4f4f5", fontSize: 16, fontWeight: "800", textAlign: "center", marginVertical: 6 },
  cta: {
    marginTop: 28,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#fbbf24",
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: { color: "#111318", fontSize: 16, fontWeight: "900" },
  secondary: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#f59e0b55",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: { color: "#f59e0b", fontSize: 15, fontWeight: "800" },
  link: { alignItems: "center", paddingVertical: 12, marginTop: 4 },
  linkText: { color: "#f59e0b", fontSize: 14, fontWeight: "800" },
  linkDisabled: { color: "#71717a" },
  message: { color: "#a1a1aa", fontSize: 13, textAlign: "center", marginTop: 4 },
  muted: { color: "#71717a", fontSize: 13, fontWeight: "700" },
});
