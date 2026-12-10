import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  SafeAreaView,
  ActivityIndicator,
  StatusBar,
} from "react-native";
import { MaterialCommunityIcons, Feather } from "@expo/vector-icons";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "../../lib/firebase";
import { router } from "expo-router";
import { LanguageButton } from "../../components/LanguageButton";
import { SocialAuthButtons, TrustNote } from "../../components/SocialAuthButtons";
import { useT, useLang, tr } from "../../lib/i18n";

export default function Login() {
  useLang();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const t = useT();

  const onLogin = async () => {
    if (!email || !password) {
      setError(tr("Please enter both email and password."));
      return;
    }

    setLoading(true);
    setError("");

    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (e: any) {
      const code = e?.code || "";
      setError(
        code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found"
          ? tr("Email or password is incorrect.")
          : code === "auth/invalid-email"
          ? tr("That email address doesn't look right.")
          : code === "auth/too-many-requests"
          ? tr("Too many attempts. Please wait a moment or reset your password.")
          : code === "auth/network-request-failed"
          ? tr("No connection. Check your internet and try again.")
          : tr("Couldn't sign in. Please try again.")
      );
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" />
      <LanguageButton />
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header & Onboarding Section */}
          <View style={styles.headerContainer}>
            <View style={styles.badge}>
              <MaterialCommunityIcons name="chef-hat" size={16} color="#f59e0b" />
              <Text style={styles.badgeText}>{tr("COOK · SHARE · LEARN")}</Text>
            </View>

            <Text style={styles.brandTitle}>{tr("GASTRO")}</Text>
            <Text style={styles.tagline}>{tr("Your kitchen, your community.")}</Text>

            {/* Value Propositions Grid */}
            <View style={styles.propsContainer}>
              <View style={styles.propItem}>
                <Feather name="book-open" size={14} color="#d97706" />
                <Text style={styles.propText}>{tr("Recipe Box")}</Text>
              </View>
              <View style={styles.propDot} />
              <View style={styles.propItem}>
                <Feather name="award" size={14} color="#d97706" />
                <Text style={styles.propText}>{tr("Masterclass")}</Text>
              </View>
              <View style={styles.propDot} />
              <View style={styles.propItem}>
                <Feather name="users" size={14} color="#d97706" />
                <Text style={styles.propText}>{tr("Community")}</Text>
              </View>
            </View>
          </View>

          {/* Login Card */}
          <View style={styles.formCard}>
            <Text style={styles.formTitle}>{t("auth.welcomeBack")}</Text>

            <SocialAuthButtons mode="signin" onError={setError} />

            <View style={styles.inputWrapper}>
              <Feather name="mail" size={18} color="#64748b" style={styles.inputIcon} />
              <TextInput
                placeholder={tr("Email address")}
                placeholderTextColor="#64748b"
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoComplete="email"
                textContentType="emailAddress"
                keyboardType="email-address"
              />
            </View>

            <View style={styles.inputWrapper}>
              <Feather name="lock" size={18} color="#64748b" style={styles.inputIcon} />
              <TextInput
                placeholder={tr("Password")}
                placeholderTextColor="#64748b"
                secureTextEntry={!showPassword}
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                autoComplete="password"
                textContentType="password"
                onSubmitEditing={onLogin}
                returnKeyType="go"
              />
              <TouchableOpacity
                onPress={() => setShowPassword((v) => !v)}
                hitSlop={10}
                accessibilityLabel={showPassword ? "Hide password" : "Show password"}
              >
                <Feather name={showPassword ? "eye-off" : "eye"} size={18} color="#64748b" />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              activeOpacity={0.7}
              style={styles.forgotLink}
              onPress={() =>
                router.push({
                  pathname: "/auth/forgot-password",
                  params: email.trim() ? { email: email.trim() } : {},
                })
              }
            >
              <Text style={styles.forgotLinkText}>{tr("Forgot password?")}</Text>
            </TouchableOpacity>

            {error ? (
              <View style={styles.errorContainer}>
                <Feather name="alert-circle" size={14} color="#ef4444" />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {/* Primary Action Button */}
            <TouchableOpacity
              activeOpacity={0.8}
              style={[styles.primaryButton, loading && styles.buttonDisabled]}
              onPress={onLogin}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#0f172a" />
              ) : (
                <Text style={styles.primaryButtonText}>{tr("Sign In")}</Text>
              )}
            </TouchableOpacity>

            {/* Secondary Action */}
            <TouchableOpacity
              activeOpacity={0.7}
              style={styles.secondaryButton}
              onPress={() => router.push("/auth/register")}
            >
              <Text style={styles.secondaryButtonText}>
                {t("auth.newHere")} <Text style={styles.secondaryButtonAccent}>{t("auth.createFree")}</Text>
              </Text>
            </TouchableOpacity>

            <TrustNote />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#0b0f19", // Deep Slate / Obsidian
  },
  keyboardView: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },

  /* Header & Branding */
  headerContainer: {
    alignItems: "center",
    marginBottom: 32,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1e293b",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#334155",
    marginBottom: 16,
    gap: 6,
  },
  badgeText: {
    color: "#cbd5e1",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  brandTitle: {
    fontSize: 42,
    fontWeight: "900",
    color: "#f8fafc",
    letterSpacing: -1,
  },
  tagline: {
    fontSize: 14,
    fontStyle: "italic",
    color: "#94a3b8",
    marginTop: 4,
  },

  /* Onboarding Highlights */
  propsContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 20,
    backgroundColor: "#1e293b66",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#33415544",
  },
  propItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  propText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#e2e8f0",
  },
  propDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#475569",
    marginHorizontal: 10,
  },

  /* Form Container */
  formCard: {
    backgroundColor: "#1e293b",
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: "#334155",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 8,
  },
  formTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#f8fafc",
    marginBottom: 20,
  },

  /* Inputs */
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0f172a",
    borderWidth: 1,
    borderColor: "#334155",
    borderRadius: 12,
    marginBottom: 14,
    paddingHorizontal: 14,
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    height: 50,
    color: "#f8fafc",
    fontSize: 15,
  },

  forgotLink: {
    alignSelf: "flex-end",
    marginTop: -4,
    marginBottom: 14,
    paddingVertical: 2,
  },
  forgotLinkText: {
    color: "#f59e0b",
    fontSize: 13,
    fontWeight: "600",
  },

  /* Errors */
  errorContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 14,
  },
  errorText: {
    color: "#ef4444",
    fontSize: 13,
  },

  /* Buttons */
  primaryButton: {
    width: "100%",
    height: 50,
    backgroundColor: "#d97706", // Amber Flame Accent
    borderRadius: 12,
    marginTop: 8,
    justifyContent: "center",
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    color: "#0f172a",
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  secondaryButton: {
    width: "100%",
    height: 48,
    borderRadius: 12,
    marginTop: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  secondaryButtonText: {
    color: "#94a3b8",
    fontSize: 14,
    fontWeight: "600",
  },
  secondaryButtonAccent: {
    color: "#f59e0b",
    fontWeight: "800",
  },
});