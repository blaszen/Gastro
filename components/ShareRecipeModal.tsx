import React, { useMemo, useState } from "react";
import { View, Text, Modal, Pressable, FlatList, Image, ActivityIndicator, Alert, Share } from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { useRouter } from "expo-router";
import { auth, db } from "../lib/firebase";
import { openChat, touchThread, useFriends, useThreads } from "../lib/social";
import { useProfiles } from "../lib/community";
import { useBlockedIds } from "../lib/moderation";
import { ShareableRecipe, copyRecipe, recipeCaption, shareRecipe } from "../lib/recipeShare";
import { themedStyles, tc, useThemeMode } from "../lib/theme";
import { tr, useLang } from "../lib/i18n";

type Target = { key: string; kind: "group" | "friend"; id: string; name: string; photo?: string; sub: string };

export default function ShareRecipeModal({
  visible,
  onClose,
  recipe,
}: {
  visible: boolean;
  onClose: () => void;
  recipe: ShareableRecipe & { id: string };
}) {
  useThemeMode();
  const router = useRouter();
  const me = auth.currentUser;
  const { friends } = useFriends(me?.uid);
  const { threads } = useThreads(me?.uid);
  const blocked = useBlockedIds(me?.uid);
  const profiles = useProfiles(useMemo(() => friends.map((f) => f.uid).sort(), [friends]));
  const [busy, setBusy] = useState<string | null>(null);
  const [sent, setSent] = useState<Record<string, string>>({}); // target key -> thread id
  const [copied, setCopied] = useState(false);

  const targets: Target[] = useMemo(() => {
    const groups = threads
      .filter((t) => t.isGroup)
      .map((t) => ({
        key: `g:${t.id}`,
        kind: "group" as const,
        id: t.id,
        name: t.name || "Group",
        sub: `Group · ${t.participants.length} members`,
      }));
    const people = friends
      .filter((f) => !blocked.has(f.uid))
      .map((f) => ({
        key: `f:${f.uid}`,
        kind: "friend" as const,
        id: f.uid,
        name: profiles[f.uid]?.displayName || f.displayName || "Chef",
        photo: profiles[f.uid]?.photoURL || f.photoURL || "",
        sub: profiles[f.uid]?.headline || "Friend",
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return [...groups, ...people];
  }, [threads, friends, profiles, blocked]);

  const sendTo = async (t: Target) => {
    if (!me || busy) return;
    if (sent[t.key]) {
      onClose();
      router.push(`/chat/${sent[t.key]}` as any);
      return;
    }
    setBusy(t.key);
    try {
      const threadId =
        t.kind === "group"
          ? t.id
          : await openChat(me, { uid: t.id, displayName: t.name, photoURL: t.photo });
      await addDoc(collection(db, "chats", threadId, "messages"), {
        senderId: me.uid,
        text: `Check out this recipe: "${recipe.title}"`,
        sharedRecipeId: recipe.id,
        sharedRecipeTitle: recipe.title,
        type: "recipe_share",
        createdAt: serverTimestamp(),
      });
      await touchThread(threadId, me, `Shared a recipe: ${recipe.title}`);
      setSent((s) => ({ ...s, [t.key]: threadId }));
    } catch (err) {
      console.error("Share in app failed:", err);
      Alert.alert(tr("Not sent"), tr("Couldn't send the recipe. Please try again."));
    } finally {
      setBusy(null);
    }
  };

  const outside = async (mode: "share" | "instagram" | "copy") => {
    try {
      if (mode === "copy") {
        await copyRecipe(recipe);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        return;
      }
      setBusy(mode);
      if (mode === "instagram") {
        // Instagram ignores shared text, so put the caption on the clipboard.
        await Clipboard.setStringAsync(recipeCaption(recipe));
        await shareRecipe(recipe, false);
        Alert.alert(tr("Caption copied"), tr("Paste it into your Instagram post or story."));
      } else {
        await shareRecipe(recipe, true);
      }
    } catch (err) {
      console.error("Share failed:", err);
      if (mode !== "copy") await Share.share({ message: recipe.title }).catch(() => {});
    } finally {
      setBusy(null);
    }
  };

  const OutsideButton = ({
    mode,
    icon,
    label,
  }: {
    mode: "share" | "instagram" | "copy";
    icon: React.ReactNode;
    label: string;
  }) => (
    <Pressable style={styles.outBtn} onPress={() => outside(mode)} disabled={!!busy}>
      <View style={styles.outIcon}>{busy === mode ? <ActivityIndicator color="#f59e0b" /> : icon}</View>
      <Text style={styles.outLabel}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.grabber} />
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{tr("Share Recipe")}</Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {recipe.title}
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel={tr("Close")} hitSlop={8}>
              <FontAwesome name="times" size={16} color={tc("#a1a1aa")} />
            </Pressable>
          </View>

          <View style={styles.outRow}>
            <OutsideButton
              mode="share"
              label={tr("Share…")}
              icon={<FontAwesome name="share-square-o" size={20} color="#f59e0b" />}
            />
            <OutsideButton
              mode="instagram"
              label={tr("Instagram")}
              icon={<FontAwesome name="instagram" size={22} color="#f59e0b" />}
            />
            <OutsideButton
              mode="copy"
              label={copied ? "Copied!" : "Copy Recipe"}
              icon={
                <MaterialCommunityIcons name={copied ? "check" : "content-copy"} size={20} color="#f59e0b" />
              }
            />
          </View>
          <Text style={styles.hint}>
            {tr("Share sends the photo with the full recipe to Messages, WhatsApp, Notes, email and more.")}
          </Text>

          <Text style={styles.section}>{tr("SEND IN GASTRO")}</Text>
          {targets.length === 0 ? (
            <Text style={styles.empty}>{tr("Add friends or start a group in Messages to send recipes in the app.")}</Text>
          ) : (
            <FlatList
              data={targets}
              keyExtractor={(t) => t.key}
              style={{ maxHeight: 320 }}
              renderItem={({ item }) => {
                const isSent = !!sent[item.key];
                return (
                  <Pressable style={styles.row} onPress={() => sendTo(item)} disabled={busy === item.key}>
                    {item.kind === "group" ? (
                      <View style={[styles.avatar, styles.avatarFallback]}>
                        <FontAwesome name="users" size={15} color="#f59e0b" />
                      </View>
                    ) : item.photo?.startsWith("http") ? (
                      <Image source={{ uri: item.photo }} style={styles.avatar} />
                    ) : (
                      <View style={[styles.avatar, styles.avatarFallback]}>
                        <Text style={styles.avatarInitial}>{item.name.charAt(0).toUpperCase()}</Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={styles.sub} numberOfLines={1}>
                        {item.sub}
                      </Text>
                    </View>
                    {busy === item.key ? (
                      <ActivityIndicator color="#f59e0b" />
                    ) : isSent ? (
                      <View style={styles.sentBtn}>
                        <Text style={styles.sentText}>{tr("Open chat")}</Text>
                      </View>
                    ) : (
                      <View style={styles.sendBtn}>
                        <FontAwesome name="paper-plane" size={11} color="#111318" />
                        <Text style={styles.sendText}>{tr("Send")}</Text>
                      </View>
                    )}
                  </Pressable>
                );
              }}
            />
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = themedStyles({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: "#181b20",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: "#27272a",
    paddingHorizontal: 20,
    paddingBottom: 36,
  },
  grabber: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#3f3f46", marginTop: 10 },
  header: { flexDirection: "row", alignItems: "center", paddingVertical: 14 },
  title: { color: "#f4f4f5", fontSize: 18, fontWeight: "900" },
  subtitle: { color: "#a1a1aa", fontSize: 13, marginTop: 2 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#0f1115",
    alignItems: "center",
    justifyContent: "center",
  },
  outRow: { flexDirection: "row", gap: 10 },
  outBtn: {
    flex: 1,
    alignItems: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: "#0f1115",
    borderWidth: 1,
    borderColor: "#27272a",
  },
  outIcon: { height: 26, alignItems: "center", justifyContent: "center" },
  outLabel: { color: "#f4f4f5", fontSize: 12, fontWeight: "800" },
  hint: { color: "#71717a", fontSize: 11, textAlign: "center", marginTop: 10 },
  section: { color: "#71717a", fontSize: 11, fontWeight: "800", letterSpacing: 1, marginTop: 20, marginBottom: 4 },
  empty: { color: "#a1a1aa", fontSize: 13, paddingVertical: 16 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#27272a",
  },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  avatarFallback: { backgroundColor: "#27272a", alignItems: "center", justifyContent: "center" },
  avatarInitial: { color: "#f59e0b", fontWeight: "800", fontSize: 15 },
  name: { color: "#f4f4f5", fontSize: 15, fontWeight: "700" },
  sub: { color: "#71717a", fontSize: 12, marginTop: 1 },
  sendBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#f59e0b",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
  },
  sendText: { color: "#111318", fontSize: 12, fontWeight: "800" },
  sentBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, borderWidth: 1, borderColor: "#3f3f46" },
  sentText: { color: "#a1a1aa", fontSize: 12, fontWeight: "700" },
});
