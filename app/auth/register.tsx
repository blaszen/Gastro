import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { SocialAuthButtons, TrustNote } from "../../components/SocialAuthButtons";
import { claimName, isNameTaken, nameProblem } from "../../lib/names";
import { createUserWithEmailAndPassword, updateProfile, sendEmailVerification } from "firebase/auth";
import { isDisposableEmail } from "../../lib/authGate";
import { doc, setDoc } from "firebase/firestore";
import { auth, db } from "../../lib/firebase";
import { router } from "expo-router";
import { LanguageButton } from "../../components/LanguageButton";
import { tr, useLang } from "../../lib/i18n";

export default function Register() {
  useLang();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const onRegister = async () => {
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName || !cleanEmail || !password) {
      setError(tr("Please fill in all fields."));
      return;
    }
    if (password.length < 6) {
      setError(tr("Password must be at least 6 characters."));
      return;
    }
    if (isDisposableEmail(cleanEmail)) {
      setError(tr("Please use a real email address. Temporary inboxes can't be verified."));
      return;
    }
    const problem = nameProblem(cleanName);
    if (problem) {
      setError(problem);
      return;
    }

    setError("");
    setLoading(true);

    try {
      // Names are unique: check before creating the account.
      if (await isNameTaken(cleanName)) {
        setError(tr("\"{name}\" is taken. Try adding a last initial or a nickname.", { name: cleanName }));
        return;
      }
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      // Create the profile right away so friends can find this chef by email.
      await setDoc(
        doc(db, "users", cred.user.uid),
        {
          uid: cred.user.uid,
          email: cleanEmail,
          photoURL: "",
          createdAt: new Date().toISOString(),
          notificationsSeenAt: new Date().toISOString(),
        },
        { merge: true }
      ).catch((e) => console.error("Profile creation failed:", e));
      // Reserve the name (adds a number only if someone grabbed it a moment ago).
      await claimName(cleanName, true).catch((e) => console.error("Name claim failed:", e));
      // Confirm the email is real before they can use the app.
      await sendEmailVerification(cred.user).catch((e) => console.error("Verification email failed:", e));
      router.replace("/auth/verify-email");
    } catch (e: any) {
      const code = e?.code || "";
      setError(
        code === "auth/email-already-in-use"
          ? tr("An account with this email already exists. Try logging in.")
          : code === "auth/invalid-email"
          ? tr("That email address doesn't look right.")
          : code === "auth/weak-password"
          ? tr("Please choose a stronger password (at least 6 characters).")
          : code === "auth/network-request-failed"
          ? tr("No connection. Check your internet and try again.")
          : tr("Couldn't create your account. Please try again.")
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0f1115" />
      <LanguageButton />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
        <View style={styles.formContainer}>
          {/* Brand Header */}
          <View style={styles.headerContainer}>
            <Text style={styles.title}>
              Create Account<Text style={styles.brandDot}>.</Text>
            </Text>
            <Text style={styles.subtitle}>
              {tr("Free forever. One tap with Apple or Google, or use your email.")}
            </Text>
          </View>

          <SocialAuthButtons mode="signup" onError={setError} />

          {/* Form Inputs */}
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>{tr("Name")}</Text>
            <TextInput
              placeholder={tr("Your name")}
              placeholderTextColor="#71717a"
              style={styles.input}
              onChangeText={setName}
              value={name}
              autoCapitalize="words"
              maxLength={40}
              textContentType="name"
            />

            <Text style={styles.inputLabel}>{tr("Email Address")}</Text>
            <TextInput
              placeholder={tr("chef@kitchen.com")}
              placeholderTextColor="#71717a"
              style={styles.input}
              onChangeText={setEmail}
              value={email}
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              keyboardType="email-address"
            />

            <Text style={styles.inputLabel}>{tr("Password")}</Text>
            <View style={styles.passwordWrap}>
              <TextInput
                placeholder={tr("At least 6 characters")}
                placeholderTextColor="#71717a"
                secureTextEntry={!showPassword}
                textContentType="newPassword"
                autoComplete="new-password"
                style={[styles.input, styles.passwordInput]}
                onChangeText={setPassword}
                value={password}
                onSubmitEditing={onRegister}
                returnKeyType="go"
              />
              <TouchableOpacity
                style={styles.eye}
                onPress={() => setShowPassword((v) => !v)}
                hitSlop={10}
                accessibilityLabel={showPassword ? "Hide password" : "Show password"}
              >
                <Feather name={showPassword ? "eye-off" : "eye"} size={18} color="#71717a" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Error Message */}
          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          {/* Action Buttons */}
          <TouchableOpacity
            style={[styles.btn, loading && styles.btnDisabled]}
            onPress={onRegister}
            disabled={loading}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator color="#0f1115" />
            ) : (
              <Text style={styles.btnText}>{tr("Create Account")}</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backContainer}
            activeOpacity={0.7}
          >
            <Text style={styles.backText}>
              Already have an account? <Text style={styles.backHighlight}>{tr("Log in")}</Text>
            </Text>
          </TouchableOpacity>

          <TrustNote detailed />
        </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  legalText: { color: "#71717a", fontSize: 12, lineHeight: 18, marginBottom: 16, textAlign: "center" },
  legalLink: { color: "#f59e0b", fontWeight: "600" },
  safeArea: {
    flex: 1,
    backgroundColor: "#0f1115",
  },
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  passwordWrap: { justifyContent: "center" },
  passwordInput: { paddingRight: 48 },
  eye: { position: "absolute", right: 16 },
  formContainer: {
    width: "100%",
  },

  // Header Styles
  headerContainer: {
    marginBottom: 24,
  },
  title: {
    fontSize: 32,
    fontWeight: "800",
    color: "#f4f4f5",
    letterSpacing: -0.8,
  },
  brandDot: {
    color: "#f59e0b",
  },
  subtitle: {
    fontSize: 14,
    color: "#a1a1aa",
    marginTop: 6,
    fontWeight: "500",
  },

  // Input Field Styles
  inputGroup: {
    gap: 6,
    marginBottom: 8,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#a1a1aa",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginTop: 10,
    marginLeft: 2,
  },
  input: {
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 14,
    fontSize: 15,
    color: "#f4f4f5",
    fontWeight: "500",
  },

  // Error Text
  errorText: {
    color: "#ef4444",
    fontSize: 13,
    fontWeight: "600",
    marginTop: 8,
    marginLeft: 2,
  },

  // Primary Button Styles
  btn: {
    backgroundColor: "#f59e0b",
    paddingVertical: 16,
    borderRadius: 14,
    marginTop: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  btnDisabled: {
    opacity: 0.6,
  },
  btnText: {
    color: "#0f1115",
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: -0.2,
  },

  // Secondary Link Styles
  backContainer: {
    marginTop: 24,
    alignItems: "center",
  },
  backText: {
    fontSize: 14,
    color: "#a1a1aa",
    fontWeight: "500",
  },
  backHighlight: {
    color: "#f59e0b",
    fontWeight: "700",
  },
});