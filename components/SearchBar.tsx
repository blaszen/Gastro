import React from "react";
import { View, TextInput, Pressable } from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { themedStyles, tc, useThemeMode } from "../lib/theme";
import { tr, useLang } from "../lib/i18n";

export default function SearchBar({
  value,
  onChangeText,
  placeholder = "Search",
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
}) {
  useThemeMode();
  return (
    <View style={styles.box}>
      <FontAwesome name="search" size={14} color={tc("#71717a")} />
      <TextInput
        style={styles.input}
        placeholder={placeholder}
        placeholderTextColor={tc("#71717a")}
        value={value}
        onChangeText={onChangeText}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="never"
      />
      {value.length > 0 ? (
        <Pressable onPress={() => onChangeText("")} hitSlop={10} accessibilityLabel={tr("Clear search")}>
          <FontAwesome name="times-circle" size={16} color={tc("#71717a")} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Case-insensitive match on title, author and ingredients; every word must match. */
export function matchesRecipe(r: any, term: string) {
  const words = term.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [
    r?.title,
    r?.createdBy,
    r?.description,
    Array.isArray(r?.ingredients) ? r.ingredients.join(" ") : r?.ingredients,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return words.every((w) => hay.includes(w));
}

const styles = themedStyles({
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 46,
  },
  input: { flex: 1, color: "#f4f4f5", fontSize: 15 },
});
