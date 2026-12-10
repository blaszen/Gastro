import React, { useState, useEffect, useRef } from "react";
import {
  Alert,
  View,
  Text,
  StyleSheet,
  TextInput,
  Pressable,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
  SafeAreaView,
  StatusBar,
  Modal,
  ScrollView,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { getAuth } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  addDoc,
  setDoc,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../../lib/firebase"; // Adjust path to match your structure
import {
  ChatThread,
  isGroupId,
  leaveGroup,
  markThreadRead,
  removeGroupMember,
  renameGroup,
  shortTime,
  touchThread,
} from "../../lib/social";
import { useProfiles } from "../../lib/community";
import GroupModal from "../../components/GroupModal";
import { KITCHEN_FRIENDLY_MESSAGE, isClean, maskBadWords } from "../../lib/contentFilter";
import { themedStyles, tc, statusBarStyle, useThemeMode } from "../../lib/theme";
import { tr, useLang } from "../../lib/i18n";

interface Message {
  id: string;
  senderId: string;
  text: string;
  type?: string;
  sharedRecipeId?: string;
  sharedRecipeTitle?: string;
  createdAt: any;
}

interface ParticipantInfo {
  displayName: string;
  photoURL: string;
  email: string;
}

export default function ChatScreen() {
  useLang();
  useThemeMode();
  const { id: threadId } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const auth = getAuth();
  const currentUser = auth.currentUser;

  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(true);
  const [otherUser, setOtherUser] = useState<ParticipantInfo | null>(null);
  const isGroup = isGroupId(threadId);
  const [group, setGroup] = useState<ChatThread | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [removed, setRemoved] = useState(false);
  const memberIds = (group?.participants || []).slice().sort();
  const profiles = useProfiles(memberIds);
  const memberName = (uid: string) =>
    profiles[uid]?.displayName || group?.participantData?.[uid]?.displayName || "Chef";
  const memberPhoto = (uid: string) => profiles[uid]?.photoURL || group?.participantData?.[uid]?.photoURL || "";
  const isAdmin = !!group && group.createdBy === currentUser?.uid;

  // Groups: live name/members (and notice if you've been removed).
  useEffect(() => {
    if (!isGroup || !threadId) return;
    return onSnapshot(
      doc(db, "chats", threadId),
      (snap) => {
        const data = snap.data() as any;
        if (!data || !data.participants?.includes(currentUser?.uid)) return setRemoved(true);
        setGroup({ id: snap.id, ...data });
      },
      () => setRemoved(true)
    );
  }, [threadId, isGroup]);

  const flatListRef = useRef<FlatList>(null);

  // 1. Fetch metadata for the other participant
  useEffect(() => {
    if (!threadId || !currentUser || isGroup) return;

    const fetchThreadMeta = async () => {
      try {
        const threadDoc = await getDoc(doc(db, "chats", threadId));
        if (threadDoc.exists()) {
          const data = threadDoc.data();
          const participants: string[] = data.participants || [];
          const otherUid = participants.find((uid) => uid !== currentUser.uid);

          if (otherUid && data.participantData?.[otherUid]) {
            setOtherUser(data.participantData[otherUid]);
          } else if (otherUid) {
            // Fallback: fetch user record directly if missing from participantData
            const uDoc = await getDoc(doc(db, "users", otherUid));
            if (uDoc.exists()) {
              setOtherUser(uDoc.data() as ParticipantInfo);
            }
          }
        }
      } catch (err) {
        console.error("Error fetching chat metadata:", err);
      }
    };

    fetchThreadMeta();
  }, [threadId, currentUser]);

  // 2. Real-time message listener
  useEffect(() => {
    if (!threadId) return;

    const messagesRef = collection(db, "chats", threadId, "messages");
    const q = query(messagesRef, orderBy("createdAt", "asc"));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: Message[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as Message[];

        setMessages(list);
        setLoading(false);
        if (currentUser) markThreadRead(threadId, currentUser.uid);
      },
      (error) => {
        console.error("Error listening to messages:", error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [threadId]);

  // Send a text message
  const handleSendMessage = async () => {
    // Crude words are starred out before they're sent (and shown, below).
    const trimmed = maskBadWords(inputText.trim());
    if (!trimmed || !currentUser || !threadId) return;

    setInputText("");

    try {
      const messagesRef = collection(db, "chats", threadId, "messages");
      await addDoc(messagesRef, {
        senderId: currentUser.uid,
        text: trimmed.slice(0, 5000),
        type: "text",
        createdAt: serverTimestamp(),
      });
      // Keep the thread preview and ordering in the Messages list current.
      await touchThread(threadId, currentUser, trimmed);
    } catch (err) {
      console.error("Error sending message:", err);
      setInputText(trimmed);
      Alert.alert(tr("Not sent"), tr("Your message couldn't be sent. Please try again."));
    }
  };

  const renderMessageItem = ({ item, index }: { item: Message; index: number }) => {
    const isMe = item.senderId === currentUser?.uid;
    const ts = item.createdAt?.toDate ? item.createdAt.toDate().toISOString() : undefined;
    const next = messages[index + 1];
    // Show the time only on the last message of a run from the same sender.
    const showTime = !!ts && (!next || next.senderId !== item.senderId);
    const isRecipe = item.type === "recipe_share" || !!item.sharedRecipeId;
    const prev = messages[index - 1];
    const showSender = isGroup && !isMe && (!prev || prev.senderId !== item.senderId);

    return (
      <View
        style={[
          styles.messageRow,
          isMe ? styles.messageRowMe : styles.messageRowOther,
        ]}
      >
        {showSender ? <Text style={styles.senderName}>{memberName(item.senderId)}</Text> : null}
        <View
          style={[
            styles.messageBubble,
            isMe ? styles.bubbleMe : styles.bubbleOther,
            isRecipe && styles.recipeBubble,
          ]}
        >
          {/* Shared Recipe Attachment Block */}
          {isRecipe && (
            <View style={styles.recipeCard}>
              <View style={styles.recipeCardHeader}>
                <View style={styles.recipeBadge}>
                  <FontAwesome name="cutlery" size={12} color="#f59e0b" />
                  <Text style={styles.recipeBadgeText}>{tr("Shared Recipe")}</Text>
                </View>
              </View>
              <Text style={styles.recipeTitle}>
                {item.sharedRecipeTitle || "View Recipe"}
              </Text>
              {item.sharedRecipeId && (
                <Pressable
                  style={styles.viewRecipeBtn}
                  onPress={() => {
                    const rid = String(item.sharedRecipeId);
                    // Spoonacular ids are numeric; community recipes use Firestore ids.
                    router.push((/^\d+$/.test(rid) ? `/spoon/${rid}` : `/recipe/${rid}`) as any);
                  }}
                >
                  <Text style={styles.viewRecipeBtnText}>{tr("Open Recipe")}</Text>
                  <FontAwesome name="chevron-right" size={10} color={tc("#0f1115")} />
                </Pressable>
              )}
            </View>
          )}

          {/* Standard Message Text */}
          {item.text ? (
            <Text
              style={[
                styles.messageText,
                isMe ? styles.textMe : styles.textOther,
              ]}
            >
              {maskBadWords(item.text)}
            </Text>
          ) : null}
        </View>
        {showTime ? (
          <Text style={[styles.timeText, isMe ? { textAlign: "right" } : null]}>{shortTime(ts)}</Text>
        ) : null}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle={statusBarStyle()} backgroundColor={tc("#0f1115")} />

      {/* Header: back on the left, who you're chatting with on the right */}
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()} accessibilityLabel={tr("Go back")} hitSlop={8}>
          <FontAwesome name="chevron-left" size={16} color="#f59e0b" />
        </Pressable>

        {isGroup ? (
          <Pressable style={styles.headerRight} onPress={() => setInfoOpen(true)} accessibilityLabel={tr("Group info")}>
            <View style={styles.headerInfo}>
              <Text style={styles.headerName} numberOfLines={1}>
                {group?.name || "Group"}
              </Text>
              <Text style={styles.headerSubtitle}>
                {group ? `${group.participants.length} members · Group info` : "Loading…"}
              </Text>
            </View>
            <View style={[styles.avatar, styles.avatarFallback]}>
              <FontAwesome name="users" size={16} color="#f59e0b" />
            </View>
          </Pressable>
        ) : (
        <Pressable
          style={styles.headerRight}
          onPress={() => {
            const other = threadId ? String(threadId).split("_").find((u) => u !== currentUser?.uid) : null;
            if (other) router.push(`/chef/${other}` as any);
          }}
          accessibilityLabel={tr("View profile")}
        >
          <View style={styles.headerInfo}>
            <Text style={styles.headerName} numberOfLines={1}>
              {otherUser?.displayName || "Chef"}
            </Text>
            <Text style={styles.headerSubtitle}>{tr("View profile")}</Text>
          </View>
          {otherUser?.photoURL?.startsWith("http") ? (
            <Image source={{ uri: otherUser.photoURL }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.avatarInitial}>
                {(otherUser?.displayName || "C").charAt(0).toUpperCase()}
              </Text>
            </View>
          )}
        </Pressable>
        )}
      </View>

      {/* Messages Feed */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="small" color="#f59e0b" />
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderMessageItem}
            contentContainerStyle={styles.messagesList}
            onContentSizeChange={() =>
              flatListRef.current?.scrollToEnd({ animated: true })
            }
            onLayout={() =>
              flatListRef.current?.scrollToEnd({ animated: false })
            }
          />
        )}

        {/* Bottom Input Field */}
        {removed ? (
          <View style={styles.removedBar}>
            <Text style={styles.removedText}>{tr("You're no longer in this group.")}</Text>
          </View>
        ) : (
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            placeholder={tr("Type a message...")}
            placeholderTextColor={tc("#71717a")}
            value={inputText}
            onChangeText={setInputText}
            multiline
          />
          <Pressable
            style={[styles.sendBtn, !inputText.trim() && styles.sendBtnDisabled]}
            onPress={handleSendMessage}
            disabled={!inputText.trim()}
          >
            <FontAwesome name="paper-plane" size={14} color="#111318" />
          </Pressable>
        </View>
        )}
      </KeyboardAvoidingView>

      {/* Group info sheet */}
      {isGroup && group ? (
        <Modal visible={infoOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setInfoOpen(false)}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle} numberOfLines={1}>{group.name || "Group"}</Text>
              <Pressable onPress={() => setInfoOpen(false)} hitSlop={10}>
                <Text style={styles.sheetDone}>{tr("Done")}</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
              <View style={styles.sheetActions}>
                {Platform.OS === "ios" ? (
                  <Pressable
                    style={styles.sheetAction}
                    onPress={() =>
                      Alert.prompt("Rename group", undefined, (v) => {
                        if (!v?.trim()) return;
                        if (!isClean(v)) return Alert.alert(tr("Keep it kitchen-friendly"), KITCHEN_FRIENDLY_MESSAGE);
                        renameGroup(group.id, v).catch(() => {});
                      }, "plain-text", group.name)
                    }
                  >
                    <FontAwesome name="pencil" size={14} color="#f59e0b" />
                    <Text style={styles.sheetActionText}>{tr("Rename")}</Text>
                  </Pressable>
                ) : null}
                {isAdmin ? (
                  <Pressable style={styles.sheetAction} onPress={() => setAddOpen(true)}>
                    <FontAwesome name="user-plus" size={14} color="#f59e0b" />
                    <Text style={styles.sheetActionText}>{tr("Add members")}</Text>
                  </Pressable>
                ) : null}
              </View>

              <Text style={styles.sheetLabel}>{group.participants.length} MEMBERS</Text>
              {memberIds.map((uid) => (
                <Pressable
                  key={uid}
                  style={styles.memberRow}
                  onPress={() => {
                    if (uid === currentUser?.uid) return;
                    const opts: any[] = [
                      { text: tr("View Profile"), onPress: () => { setInfoOpen(false); router.push(`/chef/${uid}` as any); } },
                    ];
                    if (isAdmin) {
                      opts.push({
                        text: tr("Remove from group"),
                        style: "destructive",
                        onPress: () => removeGroupMember(group.id, uid).catch(() => Alert.alert(tr("Couldn't remove"), tr("Please try again."))),
                      });
                    }
                    opts.push({ text: tr("Cancel"), style: "cancel" });
                    Alert.alert(memberName(uid), undefined, opts);
                  }}
                >
                  {memberPhoto(uid).startsWith("http") ? (
                    <Image source={{ uri: memberPhoto(uid) }} style={styles.memberAvatar} />
                  ) : (
                    <View style={[styles.memberAvatar, styles.avatarFallback]}>
                      <Text style={styles.avatarInitial}>{memberName(uid).charAt(0).toUpperCase()}</Text>
                    </View>
                  )}
                  <Text style={styles.memberName} numberOfLines={1}>
                    {memberName(uid)}
                    {uid === currentUser?.uid ? "  (you)" : ""}
                  </Text>
                  {uid === group.createdBy ? <Text style={styles.adminTag}>{tr("Admin")}</Text> : null}
                </Pressable>
              ))}

              <Pressable
                style={styles.leaveBtn}
                onPress={() =>
                  Alert.alert(tr("Leave group?"), tr("You'll stop getting messages from this group."), [
                    { text: tr("Cancel"), style: "cancel" },
                    {
                      text: tr("Leave"),
                      style: "destructive",
                      onPress: async () => {
                        try {
                          await leaveGroup(group.id, currentUser!.uid);
                          setInfoOpen(false);
                          router.back();
                        } catch {
                          Alert.alert(tr("Couldn't leave"), tr("Please try again."));
                        }
                      },
                    },
                  ])
                }
              >
                <FontAwesome name="sign-out" size={14} color="#ef4444" />
                <Text style={styles.leaveText}>{tr("Leave group")}</Text>
              </Pressable>
            </ScrollView>
          </View>
          <GroupModal
            visible={addOpen}
            threadId={group.id}
            existing={group.participants}
            onClose={() => setAddOpen(false)}
            onDone={() => setAddOpen(false)}
          />
        </Modal>
      ) : null}
    </SafeAreaView>
  );
}

const styles = themedStyles({
  container: {
    flex: 1,
    backgroundColor: "#0f1115",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#27272a",
    backgroundColor: "#181b20",
  },
  backBtn: {
    padding: 8,
    marginRight: 8,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    marginLeft: 12,
  },
  avatarFallback: { backgroundColor: "#27272a", alignItems: "center", justifyContent: "center" },
  avatarInitial: { color: "#f59e0b", fontWeight: "800", fontSize: 15 },
  headerRight: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "flex-end" },
  headerInfo: {
    flexShrink: 1,
    alignItems: "flex-end",
  },
  headerName: {
    fontSize: 15,
    fontWeight: "700",
    color: "#f4f4f5",
  },
  headerSubtitle: {
    fontSize: 11,
    color: "#71717a",
  },
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  messagesList: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    gap: 12,
  },
  messageRow: {
    marginBottom: 4,
  },
  messageRowMe: {
    alignItems: "flex-end",
  },
  messageRowOther: {
    alignItems: "flex-start",
  },
  senderName: { color: "#f59e0b", fontSize: 11, fontWeight: "800", marginBottom: 3, marginLeft: 4 },
  removedBar: { padding: 16, alignItems: "center", borderTopWidth: 1, borderTopColor: "#27272a", backgroundColor: "#181b20" },
  removedText: { color: "#a1a1aa", fontSize: 13, fontWeight: "600" },
  sheet: { flex: 1, backgroundColor: "#0f1115", paddingHorizontal: 20 },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 18 },
  sheetTitle: { color: "#f4f4f5", fontSize: 20, fontWeight: "900", flex: 1, marginRight: 12 },
  sheetDone: { color: "#f59e0b", fontSize: 15, fontWeight: "800" },
  sheetActions: { flexDirection: "row", gap: 10, marginBottom: 18 },
  sheetAction: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
  },
  sheetActionText: { color: "#f4f4f5", fontSize: 14, fontWeight: "700" },
  sheetLabel: { color: "#71717a", fontSize: 11, fontWeight: "800", letterSpacing: 1, marginBottom: 6 },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#27272a",
  },
  memberAvatar: { width: 40, height: 40, borderRadius: 20 },
  memberName: { flex: 1, color: "#f4f4f5", fontSize: 15, fontWeight: "700" },
  adminTag: {
    color: "#f59e0b",
    fontSize: 11,
    fontWeight: "800",
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: "hidden",
  },
  leaveBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 28, height: 46 },
  leaveText: { color: "#ef4444", fontSize: 15, fontWeight: "800" },
  timeText: { color: "#71717a", fontSize: 10, marginTop: 4, marginHorizontal: 4 },
  messageBubble: {
    maxWidth: "80%",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bubbleMe: {
    backgroundColor: "#f59e0b",
    borderBottomRightRadius: 4,
  },
  bubbleOther: {
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
    borderBottomLeftRadius: 4,
  },
  recipeBubble: {
    padding: 8,
    width: 240,
  },
  messageText: {
    fontSize: 14,
    lineHeight: 20,
  },
  textMe: {
    color: "#0f1115",
    fontWeight: "600",
  },
  textOther: {
    color: "#f4f4f5",
  },

  // Shared Recipe Component Card
  recipeCard: {
    backgroundColor: "#0f1115",
    borderRadius: 12,
    padding: 12,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: "#27272a",
  },
  recipeCardHeader: {
    flexDirection: "row",
    marginBottom: 6,
  },
  recipeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  recipeBadgeText: {
    color: "#f59e0b",
    fontSize: 10,
    fontWeight: "700",
  },
  recipeTitle: {
    color: "#f4f4f5",
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 10,
  },
  viewRecipeBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#f59e0b",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  viewRecipeBtnText: {
    color: "#0f1115",
    fontSize: 11,
    fontWeight: "800",
  },

  // Input Bar
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    backgroundColor: "#181b20",
    borderTopWidth: 1,
    borderTopColor: "#27272a",
    gap: 10,
  },
  input: {
    flex: 1,
    backgroundColor: "#0f1115",
    borderWidth: 1,
    borderColor: "#27272a",
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
    maxHeight: 100,
    color: "#f4f4f5",
    fontSize: 14,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#f59e0b",
    justifyContent: "center",
    alignItems: "center",
  },
  sendBtnDisabled: {
    opacity: 0.4,
  },
});