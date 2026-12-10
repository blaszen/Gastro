import React, { useEffect, useState } from "react";
import { View, Text, Modal, TextInput, Pressable, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../lib/firebase";
import { claimName, isNameTaken, nameProblem } from "../lib/names";
import { themedStyles, tc, useThemeMode } from "../lib/theme";
import { tr, useLang } from "../lib/i18n";

/**
 * Asks a chef to pick a unique name when theirs was shared with someone who
 * joined earlier (the server added a number), or when they have none.
 */
export default function NamePrompt({ uid }: { uid?: string | null }) {
  useThemeMode();
  const [visible, setVisible] = useState(false);
  const [current, setCurrent] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      doc(db, "users", uid),
      (snap) => {
        const d = snap.data() || {};
        setCurrent(d.displayName || "");
        setVisible(d.nameNeedsUpdate === true);
      },
      () => {}
    );
  }, [uid]);

  const save = async () => {
    const problem = nameProblem(name);
    if (problem) return setError(problem);
    setBusy(true);
    setError("");
    try {
      if (await isNameTaken(name, uid)) {
        setError(`"${name.trim()}" is taken. Try adding a last initial or a nickname.`);
        return;
      }
      await claimName(name);
      setVisible(false);
    } catch (e: any) {
      setError(e?.message || "Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade">
      <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.card}>
          <View style={styles.icon}>
            <FontAwesome name="id-badge" size={22} color="#f59e0b" />
          </View>
          <Text style={styles.title}>{tr("Pick your chef name")}</Text>
          <Text style={styles.body}>
            Every name on GASTRO is unique now so friends can find the right you.
            {current ? ` For now you're "${current}".` : ""}
          </Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={(v) => {
              setName(v);
              setError("");
            }}
            placeholder={tr("e.g. Josh B. or ChefJosh")}
            placeholderTextColor={tc("#71717a")}
            autoCapitalize="words"
            autoCorrect={false}
            maxLength={30}
            onSubmitEditing={save}
            returnKeyType="done"
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable style={[styles.primary, (!name.trim() || busy) && styles.disabled]} onPress={save} disabled={!name.trim() || busy}>
            {busy ? <ActivityIndicator color="#111318" /> : <Text style={styles.primaryText}>{tr("Save Name")}</Text>}
          </Pressable>
          <Pressable style={styles.secondary} onPress={() => setVisible(false)}>
            <Text style={styles.secondaryText}>Keep "{current}" for now</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = themedStyles({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", padding: 24 },
  card: { backgroundColor: "#181b20", borderRadius: 24, borderWidth: 1, borderColor: "#27272a", padding: 24 },
  icon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#0f1115",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 12,
  },
  title: { color: "#f4f4f5", fontSize: 20, fontWeight: "900", textAlign: "center" },
  body: { color: "#a1a1aa", fontSize: 14, textAlign: "center", marginTop: 6, marginBottom: 16, lineHeight: 20 },
  input: {
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#3f3f46",
    backgroundColor: "#0f1115",
    color: "#f4f4f5",
    fontSize: 16,
    paddingHorizontal: 14,
  },
  error: { color: "#ef4444", fontSize: 13, marginTop: 8 },
  primary: {
    height: 48,
    borderRadius: 24,
    backgroundColor: "#fbbf24",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 16,
  },
  disabled: { opacity: 0.5 },
  primaryText: { color: "#111318", fontSize: 15, fontWeight: "900" },
  secondary: { height: 44, alignItems: "center", justifyContent: "center", marginTop: 4 },
  secondaryText: { color: "#a1a1aa", fontSize: 13, fontWeight: "700" },
});
