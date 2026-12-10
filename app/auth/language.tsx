import React, { useState } from "react";
import { View, Text, Pressable, StyleSheet, SafeAreaView, StatusBar, ActivityIndicator } from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { router, useLocalSearchParams } from "expo-router";
import { auth } from "../../lib/firebase";
import { LANGUAGES, Lang, getLang, setLang } from "../../lib/i18n";

// The first screen on a new install (and the globe button on sign-in):
// choose the app's language before anything else. Greetings are written in
// each language so everyone can find theirs.
const HELLO: Record<Lang, string> = {
  en: "Welcome to GASTRO",
  es: "Bienvenido a GASTRO",
  tl: "Maligayang pagdating sa GASTRO",
  vi: "Chào mừng đến với GASTRO",
};

const CONTINUE: Record<Lang, string> = {
  en: "Continue",
  es: "Continuar",
  tl: "Magpatuloy",
  vi: "Tiếp tục",
};

export default function LanguageScreen() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [picked, setPicked] = useState<Lang>(getLang());
  const [busy, setBusy] = useState(false);

  const go = async () => {
    setBusy(true);
    await setLang(picked);
    setBusy(false);
    if (from === "login" && router.canGoBack()) return router.back();
    router.replace(auth.currentUser ? "/(drawer)" : "/auth/login");
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor="#0f1115" />
      <View style={styles.wrap}>
        <View style={styles.globe}>
          <FontAwesome name="globe" size={30} color="#f59e0b" />
        </View>
        <Text style={styles.title}>{HELLO[picked]}</Text>
        <Text style={styles.sub}>Choose your language · Elige tu idioma · Piliin ang wika · Chọn ngôn ngữ</Text>

        <View style={styles.list}>
          {LANGUAGES.map((l) => {
            const on = picked === l.code;
            return (
              <Pressable
                key={l.code}
                style={[styles.option, on && styles.optionOn]}
                onPress={() => setPicked(l.code)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={l.english}
              >
                <Text style={[styles.optionText, on && styles.optionTextOn]}>{l.name}</Text>
                {l.name !== l.english ? <Text style={styles.optionSub}>{l.english}</Text> : null}
                <View style={[styles.radio, on && styles.radioOn]}>
                  {on ? <FontAwesome name="check" size={11} color="#111318" /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>

        <Pressable style={styles.cta} onPress={go} disabled={busy}>
          {busy ? <ActivityIndicator color="#111318" /> : <Text style={styles.ctaText}>{CONTINUE[picked]}</Text>}
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#0f1115" },
  wrap: { flex: 1, justifyContent: "center", paddingHorizontal: 24 },
  globe: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#181b20",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 18,
  },
  title: { color: "#f4f4f5", fontSize: 26, fontWeight: "900", textAlign: "center" },
  sub: { color: "#a1a1aa", fontSize: 13, textAlign: "center", marginTop: 8, lineHeight: 19 },
  list: { marginTop: 28, gap: 10 },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 58,
    paddingHorizontal: 18,
    borderRadius: 16,
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
  },
  optionOn: { borderColor: "#f59e0b", backgroundColor: "rgba(245, 158, 11, 0.08)" },
  optionText: { color: "#f4f4f5", fontSize: 17, fontWeight: "800" },
  optionTextOn: { color: "#f59e0b" },
  optionSub: { color: "#71717a", fontSize: 13, flex: 1 },
  radio: {
    marginLeft: "auto",
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: "#3f3f46",
    alignItems: "center",
    justifyContent: "center",
  },
  radioOn: { backgroundColor: "#f59e0b", borderColor: "#f59e0b" },
  cta: {
    marginTop: 28,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#fbbf24",
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: { color: "#111318", fontSize: 17, fontWeight: "900" },
});
