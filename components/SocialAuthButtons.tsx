import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Linking } from "react-native";
import * as AppleAuthentication from "expo-apple-authentication";
import { FontAwesome, Feather } from "@expo/vector-icons";
import {
  SignInCancelled,
  appleAvailable,
  googleAvailable,
  signInWithApple,
  signInWithGoogle,
  socialErrorMessage,
} from "../lib/socialAuth";

const SITE = "https://gastro-b11b1.web.app";

/**
 * Apple + Google buttons for the auth screens. Navigation happens in the root
 * layout's auth listener, so this only signs in and reports errors.
 */
export function SocialAuthButtons({
  mode,
  onError,
}: {
  mode: "signin" | "signup";
  onError: (msg: string) => void;
}) {
  const [apple, setApple] = useState(false);
  const [busy, setBusy] = useState<"apple" | "google" | null>(null);
  const google = googleAvailable();

  useEffect(() => {
    appleAvailable().then(setApple);
  }, []);

  const run = async (which: "apple" | "google") => {
    if (busy) return;
    onError("");
    setBusy(which);
    try {
      await (which === "apple" ? signInWithApple() : signInWithGoogle());
    } catch (e) {
      if (!(e instanceof SignInCancelled)) onError(socialErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  if (!apple && !google) return null;

  return (
    <View style={styles.wrap}>
      {apple ? (
        <View style={busy === "apple" ? styles.dim : undefined} pointerEvents={busy ? "none" : "auto"}>
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={
              mode === "signup"
                ? AppleAuthentication.AppleAuthenticationButtonType.SIGN_UP
                : AppleAuthentication.AppleAuthenticationButtonType.CONTINUE
            }
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={12}
            style={styles.appleBtn}
            onPress={() => run("apple")}
          />
        </View>
      ) : null}

      {google ? (
        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.googleBtn}
          onPress={() => run("google")}
          disabled={!!busy}
          accessibilityRole="button"
          accessibilityLabel="Continue with Google"
        >
          {busy === "google" ? (
            <ActivityIndicator color="#1f1f1f" />
          ) : (
            <>
              <FontAwesome name="google" size={18} color="#1f1f1f" />
              <Text style={styles.googleText}>Continue with Google</Text>
            </>
          )}
        </TouchableOpacity>
      ) : null}

      <View style={styles.divider}>
        <View style={styles.line} />
        <Text style={styles.dividerText}>or use email</Text>
        <View style={styles.line} />
      </View>
    </View>
  );
}

/** Plain-language privacy promise shown under the sign-in options. */
export function TrustNote({ detailed }: { detailed?: boolean }) {
  return (
    <View style={styles.trust}>
      <View style={styles.trustRow}>
        <Feather name="shield" size={14} color="#22c55e" />
        <Text style={styles.trustTitle}>Your info stays yours</Text>
      </View>
      <Text style={styles.trustLine}>• We never sell or share your data with advertisers.</Text>
      <Text style={styles.trustLine}>• No ads, no tracking across other apps.</Text>
      {detailed ? (
        <>
          <Text style={styles.trustLine}>
            • We only keep your name, email and what you choose to post. With Apple you can hide your email.
          </Text>
          <Text style={styles.trustLine}>• Social sign-in never gives us your password or contacts.</Text>
        </>
      ) : null}
      <Text style={styles.trustLine}>• Delete your account and data anytime in Settings.</Text>
      <Text style={styles.legal}>
        By continuing you agree to our{" "}
        <Text style={styles.link} onPress={() => Linking.openURL(`${SITE}/terms`)}>
          Terms
        </Text>{" "}
        and{" "}
        <Text style={styles.link} onPress={() => Linking.openURL(`${SITE}/privacy`)}>
          Privacy Policy
        </Text>
        .
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, marginBottom: 6 },
  appleBtn: { width: "100%", height: 50 },
  dim: { opacity: 0.6 },
  googleBtn: {
    height: 50,
    borderRadius: 12,
    backgroundColor: "#ffffff",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  googleText: { color: "#1f1f1f", fontSize: 17, fontWeight: "600" },
  divider: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 8 },
  line: { flex: 1, height: 1, backgroundColor: "#334155" },
  dividerText: { color: "#64748b", fontSize: 12, fontWeight: "600" },
  trust: {
    marginTop: 18,
    padding: 14,
    borderRadius: 14,
    backgroundColor: "#0f172a",
    borderWidth: 1,
    borderColor: "#1e293b",
    gap: 4,
  },
  trustRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  trustTitle: { color: "#e2e8f0", fontSize: 13, fontWeight: "800" },
  trustLine: { color: "#94a3b8", fontSize: 12, lineHeight: 18 },
  legal: { color: "#64748b", fontSize: 11, lineHeight: 16, marginTop: 6 },
  link: { color: "#f59e0b", fontWeight: "700" },
});
