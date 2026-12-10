import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  Modal,
  Pressable,
  TextInput,
  FlatList,
  Image,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { auth } from "../lib/firebase";
import { GroupMember, MAX_GROUP_SIZE, addGroupMembers, createGroup, useFriends } from "../lib/social";
import { useProfiles } from "../lib/community";
import { useBlockedIds } from "../lib/moderation";
import { themedStyles, tc, useThemeMode } from "../lib/theme";
import { KITCHEN_FRIENDLY_MESSAGE, isClean } from "../lib/contentFilter";
import { tr, useLang } from "../lib/i18n";

/**
 * "New Group" (pick a name + friends) or, with `threadId`, "Add Members" to an
 * existing group. Calls onDone with the group's id.
 */
export default function GroupModal({
  visible,
  onClose,
  onDone,
  threadId,
  existing = [],
}: {
  visible: boolean;
  onClose: () => void;
  onDone: (threadId: string) => void;
  threadId?: string;
  existing?: string[];
}) {
  useThemeMode();
  const me = auth.currentUser;
  const adding = !!threadId;
  const { friends } = useFriends(me?.uid);
  const blocked = useBlockedIds(me?.uid);
  const profiles = useProfiles(useMemo(() => friends.map((f) => f.uid).sort(), [friends]));

  const [name, setName] = useState("");
  const [filter, setFilter] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName("");
    setFilter("");
    setPicked(new Set());
  }, [visible]);

  const nameFor = (uid: string, fallback?: string) => profiles[uid]?.displayName || fallback || "Chef";
  const photoFor = (uid: string, fallback?: string) => profiles[uid]?.photoURL || fallback || "";

  const options = friends
    .filter((f) => !blocked.has(f.uid) && !existing.includes(f.uid))
    .filter((f) => nameFor(f.uid, f.displayName).toLowerCase().includes(filter.trim().toLowerCase()))
    .sort((a, b) => nameFor(a.uid, a.displayName).localeCompare(nameFor(b.uid, b.displayName)));

  const toggle = (uid: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(uid)) next.delete(uid);
      else if (next.size + existing.length + (adding ? 0 : 1) < MAX_GROUP_SIZE) next.add(uid);
      return next;
    });

  const canSubmit = picked.size > 0 && (adding || name.trim().length > 0) && !busy;

  const submit = async () => {
    if (!me || !canSubmit) return;
    if (!adding && !isClean(name)) {
      Alert.alert(tr("Keep it kitchen-friendly"), KITCHEN_FRIENDLY_MESSAGE);
      return;
    }
    const members: GroupMember[] = [...picked].map((uid) => {
      const f = friends.find((x) => x.uid === uid);
      return { uid, displayName: nameFor(uid, f?.displayName), photoURL: photoFor(uid, f?.photoURL) };
    });
    setBusy(true);
    try {
      const id = adding ? (await addGroupMembers(threadId!, members), threadId!) : await createGroup(me, name, members);
      onDone(id);
    } catch (err) {
      console.error("Group save failed:", err);
      Alert.alert(tr("Couldn't save"), tr("Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.sheet} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={styles.cancel}>{tr("Cancel")}</Text>
          </Pressable>
          <Text style={styles.title}>{adding ? "Add Members" : "New Group"}</Text>
          <Pressable onPress={submit} disabled={!canSubmit} hitSlop={10}>
            {busy ? (
              <ActivityIndicator color="#f59e0b" />
            ) : (
              <Text style={[styles.done, !canSubmit && styles.doneDisabled]}>{adding ? "Add" : "Create"}</Text>
            )}
          </Pressable>
        </View>

        {!adding ? (
          <View style={styles.nameRow}>
            <View style={styles.groupIcon}>
              <FontAwesome name="users" size={18} color="#f59e0b" />
            </View>
            <TextInput
              style={styles.nameInput}
              placeholder={tr("Group name (e.g. Saturday Brunch Crew)")}
              placeholderTextColor={tc("#71717a")}
              value={name}
              onChangeText={setName}
              maxLength={60}
              autoFocus
            />
          </View>
        ) : null}

        <View style={styles.search}>
          <FontAwesome name="search" size={13} color={tc("#71717a")} />
          <TextInput
            style={styles.searchInput}
            placeholder={tr("Search friends")}
            placeholderTextColor={tc("#71717a")}
            value={filter}
            onChangeText={setFilter}
            autoCorrect={false}
          />
        </View>

        <Text style={styles.label}>
          {picked.size ? `${picked.size} selected` : adding ? "Choose friends to add" : "Choose your crew"}
        </Text>

        <FlatList
          data={options}
          keyExtractor={(f) => f.uid}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 40 }}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {friends.length
                ? "No more friends to add."
                : "Add friends first (Messages → Friends), then build a group."}
            </Text>
          }
          renderItem={({ item }) => {
            const on = picked.has(item.uid);
            const n = nameFor(item.uid, item.displayName);
            const photo = photoFor(item.uid, item.photoURL);
            return (
              <Pressable style={styles.row} onPress={() => toggle(item.uid)}>
                {photo.startsWith("http") ? (
                  <Image source={{ uri: photo }} style={styles.avatar} />
                ) : (
                  <View style={[styles.avatar, styles.avatarFallback]}>
                    <Text style={styles.avatarInitial}>{n.charAt(0).toUpperCase()}</Text>
                  </View>
                )}
                <Text style={styles.rowName} numberOfLines={1}>
                  {n}
                </Text>
                <View style={[styles.check, on && styles.checkOn]}>
                  {on ? <FontAwesome name="check" size={12} color="#111318" /> : null}
                </View>
              </Pressable>
            );
          }}
        />
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = themedStyles({
  sheet: { flex: 1, backgroundColor: "#0f1115", paddingHorizontal: 20 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 18,
  },
  cancel: { color: "#a1a1aa", fontSize: 15, fontWeight: "600" },
  title: { color: "#f4f4f5", fontSize: 17, fontWeight: "800" },
  done: { color: "#f59e0b", fontSize: 15, fontWeight: "800" },
  doneDisabled: { opacity: 0.35 },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
  },
  groupIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#0f1115",
    alignItems: "center",
    justifyContent: "center",
  },
  nameInput: { flex: 1, color: "#f4f4f5", fontSize: 15, fontWeight: "600" },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
  },
  searchInput: { flex: 1, color: "#f4f4f5", fontSize: 14 },
  label: { color: "#71717a", fontSize: 12, fontWeight: "800", letterSpacing: 0.5, marginTop: 16, marginBottom: 6 },
  empty: { color: "#a1a1aa", fontSize: 14, textAlign: "center", marginTop: 30 },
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
  rowName: { flex: 1, color: "#f4f4f5", fontSize: 15, fontWeight: "700" },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#3f3f46",
    alignItems: "center",
    justifyContent: "center",
  },
  checkOn: { backgroundColor: "#f59e0b", borderColor: "#f59e0b" },
});
