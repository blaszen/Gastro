import React from "react";
import { Pressable, Text, StyleSheet } from "react-native";
import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { getLang, langName, useLang } from "../lib/i18n";

// Small globe pill on the sign-in screens so anyone can switch language
// before they have an account.
export function LanguageButton() {
  useLang();
  return (
    <Pressable
      style={styles.pill}
      onPress={() => router.push("/auth/language?from=login")}
      accessibilityLabel="Change language"
      hitSlop={8}
    >
      <Feather name="globe" size={14} color="#f59e0b" />
      <Text style={styles.text}>{langName(getLang())}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: "absolute",
    top: 54,
    right: 18,
    zIndex: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
  },
  text: { color: "#e4e4e7", fontSize: 12, fontWeight: "700" },
});
