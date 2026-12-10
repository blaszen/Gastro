import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  SectionList,
  Pressable,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ActivityIndicator,
  Alert,
  StatusBar,
  Share,
  Modal,
  Image,
  ScrollView,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  collection,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  orderBy,
  where,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { db, auth } from "../../lib/firebase";
import {
  AISLES,
  GENERAL,
  GENERAL_PREP,
  GroceryItem,
  ListType,
  dishOf,
  guessAisle,
  listToText,
} from "../../lib/grocery";
import ScreenHeader from "../../components/ScreenHeader";
import { themedStyles, tc, statusBarStyle, useThemeMode } from "../../lib/theme";
import { useT, useLang, tr } from "../../lib/i18n";

const LISTS: { value: ListType; label: string; icon: any }[] = [
  { value: "grocery", label: "Grocery", icon: "shopping-basket" },
  { value: "prep", label: "Prep", icon: "list-ul" },
];

export default function GroceryScreen() {
  useLang();
  useThemeMode();
  const t = useT();
  const uid = auth.currentUser?.uid;
  const [items, setItems] = useState<GroceryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeList, setActiveList] = useState<ListType>("grocery");
  const [newName, setNewName] = useState("");
  const [newQty, setNewQty] = useState("");
  const [editing, setEditing] = useState<GroceryItem | null>(null);
  const [editName, setEditName] = useState("");
  const [editQty, setEditQty] = useState("");
  const router = useRouter();
  // Grocery can be read by recipe (what am I cooking) or by aisle (in the store).
  const [groupBy, setGroupBy] = useState<"dish" | "aisle">("dish");
  // Prep tasks you type go under this dish.
  const [prepDish, setPrepDish] = useState(GENERAL_PREP);

  useEffect(() => {
    AsyncStorage.getItem("gastro.groceryGroupBy").then((v) => v === "aisle" && setGroupBy("aisle"));
  }, []);
  const changeGroupBy = (v: "dish" | "aisle") => {
    setGroupBy(v);
    AsyncStorage.setItem("gastro.groceryGroupBy", v).catch(() => {});
  };

  // Real-time listener for this user's items
  useEffect(() => {
    if (!uid) {
      setLoading(false);
      return;
    }
    const q = query(
      collection(db, "groceryItems"),
      where("createdBy", "==", uid),
      orderBy("createdAt", "desc")
    );
    return onSnapshot(
      q,
      (snapshot) => {
        setItems(
          snapshot.docs.map((d) => {
            const data = d.data() as any;
            return {
              id: d.id,
              name: data.name || "",
              quantity: data.quantity || "",
              checked: !!data.checked,
              list: data.list === "prep" ? "prep" : "grocery",
              aisle: data.aisle || guessAisle(data.name || ""),
              recipeId: data.recipeId ?? null,
              recipeTitle: data.recipeTitle ?? null,
              recipeImage: data.recipeImage ?? null,
              order: typeof data.order === "number" ? data.order : undefined,
              createdAt: data.createdAt,
            } as GroceryItem;
          })
        );
        setLoading(false);
      },
      (err) => {
        console.error("Grocery listener error:", err);
        setLoading(false);
      }
    );
  }, [uid]);

  const listItems = useMemo(() => items.filter((i) => i.list === activeList), [items, activeList]);
  const completedCount = listItems.filter((i) => i.checked).length;
  const progress = listItems.length ? (completedCount / listItems.length) * 100 : 0;

  // Group by dish (recipe) or, for grocery, by store aisle. Checked items sink.
  const byDish = activeList === "prep" || groupBy === "dish";
  const sections = useMemo(() => {
    const groups = new Map<string, GroceryItem[]>();
    listItems.forEach((item) => {
      const key = byDish ? dishOf(item) : item.aisle || "Other";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(item);
    });
    const general = activeList === "prep" ? GENERAL_PREP : GENERAL;
    const newest = (list: GroceryItem[]) =>
      Math.max(...list.map((i) => i.order || i.createdAt?.toMillis?.() || 0));
    const keys = [...groups.keys()];
    if (byDish) {
      // Dishes with things left first (newest first), finished dishes last, loose items at the end.
      keys.sort((a, b) => {
        if (a === general) return 1;
        if (b === general) return -1;
        const doneA = groups.get(a)!.every((i) => i.checked);
        const doneB = groups.get(b)!.every((i) => i.checked);
        if (doneA !== doneB) return doneA ? 1 : -1;
        return newest(groups.get(b)!) - newest(groups.get(a)!);
      });
    } else {
      keys.sort((a, b) => AISLES.indexOf(a as any) - AISLES.indexOf(b as any));
    }
    const ts = (i: GroceryItem) => i.order || i.createdAt?.toMillis?.() || Number.MAX_SAFE_INTEGER;
    return keys.map((title) => {
      const data = groups.get(title)!.sort((a, b) => Number(a.checked) - Number(b.checked) || ts(a) - ts(b));
      const first = data.find((i) => i.recipeId) || data[0];
      return {
        title,
        data,
        recipeId: byDish ? first?.recipeId || null : null,
        recipeImage: byDish ? data.find((i) => i.recipeImage)?.recipeImage || null : null,
        isGeneral: byDish && title === general,
        left: data.filter((i) => !i.checked).length,
      };
    });
  }, [listItems, activeList, byDish]);

  // Dishes you can file a new prep task under.
  const prepDishes = useMemo(() => {
    const names = new Set<string>([GENERAL_PREP]);
    items.forEach((i) => {
      if (i.recipeTitle) names.add(i.recipeTitle);
    });
    if (prepDish) names.add(prepDish);
    return [...names];
  }, [items, prepDish]);

  const newDish = () => {
    Alert.prompt?.(
      "New dish",
      "What are you prepping for?",
      (v) => v?.trim() && setPrepDish(v.trim().slice(0, 80)),
      "plain-text"
    );
  };

  const dishMenu = (section: { title: string; data: GroceryItem[]; recipeId: string | null }) => {
    const open = section.data.filter((i) => !i.checked);
    Alert.alert(section.title, undefined, [
      ...(section.recipeId
        ? [{ text: tr("Open Recipe"), onPress: () => router.push(`/recipe/${section.recipeId}` as any) }]
        : []),
      ...(open.length
        ? [{ text: tr("Check All"), onPress: () => batchUpdate(open, "check") }]
        : [{ text: tr("Uncheck All"), onPress: () => batchUpdate(section.data, "uncheck") }]),
      {
        text: tr("Remove This Dish"),
        style: "destructive" as const,
        onPress: () => batchUpdate(section.data, "delete"),
      },
      { text: tr("Cancel"), style: "cancel" as const },
    ]);
  };

  const addItem = async () => {
    const name = newName.trim();
    if (!name || !uid) return;
    setNewName("");
    setNewQty("");
    try {
      await addDoc(collection(db, "groceryItems"), {
        name: name.slice(0, 200),
        quantity: newQty.trim().slice(0, 40),
        checked: false,
        list: activeList,
        aisle: guessAisle(name),
        recipeId: null,
        recipeTitle: activeList === "prep" && prepDish !== GENERAL_PREP ? prepDish : null,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      console.error("Error adding item:", err);
      Alert.alert(tr("Error"), tr("Could not add that item."));
    }
  };

  const toggleCheck = (item: GroceryItem) =>
    updateDoc(doc(db, "groceryItems", item.id), { checked: !item.checked }).catch(() =>
      Alert.alert(tr("Error"), tr("Could not update item."))
    );

  const deleteItem = (id: string) =>
    deleteDoc(doc(db, "groceryItems", id)).catch(() =>
      Alert.alert(tr("Error"), tr("Could not delete item."))
    );

  const openEdit = (item: GroceryItem) => {
    setEditing(item);
    setEditName(item.name);
    setEditQty(item.quantity || "");
  };

  const saveEdit = async () => {
    if (!editing) return;
    const name = editName.trim();
    if (!name) return;
    try {
      await updateDoc(doc(db, "groceryItems", editing.id), {
        name: name.slice(0, 200),
        quantity: editQty.trim().slice(0, 40),
        aisle: name !== editing.name ? guessAisle(name) : editing.aisle,
      });
      setEditing(null);
    } catch {
      Alert.alert(tr("Error"), tr("Could not save changes."));
    }
  };

  const moveEditing = async () => {
    if (!editing) return;
    const target: ListType = editing.list === "grocery" ? "prep" : "grocery";
    try {
      await updateDoc(doc(db, "groceryItems", editing.id), { list: target });
      setEditing(null);
    } catch {
      Alert.alert(tr("Error"), tr("Could not move item."));
    }
  };

  const batchUpdate = async (targets: GroceryItem[], op: "delete" | "uncheck" | "check") => {
    if (targets.length === 0) return;
    try {
      // Firestore batches hold up to 500 writes.
      for (let i = 0; i < targets.length; i += 450) {
        const batch = writeBatch(db);
        targets.slice(i, i + 450).forEach((t) => {
          const ref = doc(db, "groceryItems", t.id);
          if (op === "delete") batch.delete(ref);
          else batch.update(ref, { checked: op === "check" });
        });
        await batch.commit();
      }
    } catch (err) {
      console.error("Batch update failed:", err);
      Alert.alert(tr("Error"), tr("Could not update the list."));
    }
  };

  const listLabel = activeList === "grocery" ? "grocery list" : "prep list";

  const showMenu = () => {
    Alert.alert(activeList === "grocery" ? "Grocery List" : "Prep List", undefined, [
      {
        text: tr("Share List"),
        onPress: () =>
          Share.share({
            message: listToText(
              activeList === "grocery" ? "🛒 Grocery List" : "🔪 Prep List",
              listItems,
              byDish ? "dish" : "aisle"
            ),
          }).catch(() => {}),
      },
      { text: tr("Uncheck All"), onPress: () => batchUpdate(listItems.filter((i) => i.checked), "uncheck") },
      { text: tr("Clear Checked"), onPress: () => batchUpdate(listItems.filter((i) => i.checked), "delete") },
      {
        text: tr("Clear Entire List"),
        style: "destructive",
        onPress: () =>
          Alert.alert(tr("Clear list?"), `Remove all ${listItems.length} items from your ${listLabel}?`, [
            { text: tr("Cancel"), style: "cancel" },
            { text: tr("Clear"), style: "destructive", onPress: () => batchUpdate(listItems, "delete") },
          ]),
      },
      { text: tr("Cancel"), style: "cancel" },
    ]);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle={statusBarStyle()} backgroundColor={tc("#0f1115")} />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScreenHeader
          title={tr("Prep & Grocery")}
          subtitle={
            listItems.length
              ? `${completedCount} of ${listItems.length} done`
              : activeList === "grocery"
              ? "Your shopping list"
              : "Your prep tasks"
          }
        />

        {/* List switcher + menu */}
        <View style={styles.toolbar}>
          <View style={styles.segment}>
            {LISTS.map((l) => {
              const active = l.value === activeList;
              const count = items.filter((i) => i.list === l.value && !i.checked).length;
              return (
                <Pressable
                  key={l.value}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                  onPress={() => setActiveList(l.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <FontAwesome name={l.icon} size={12} color={active ? tc("#0f1115") : tc("#a1a1aa")} />
                  <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                    {t(l.value === "grocery" ? "grocery.grocery" : "grocery.prep")}
                    {count ? ` · ${count}` : ""}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Pressable
            style={styles.menuBtn}
            onPress={showMenu}
            disabled={listItems.length === 0}
            accessibilityLabel={tr("List options")}
          >
            <Ionicons
              name="ellipsis-horizontal"
              size={18}
              color={listItems.length ? tc("#f4f4f5") : tc("#52525b")}
            />
          </Pressable>
        </View>

        {listItems.length > 0 && (
          <View style={styles.progressBarBackground}>
            <View style={[styles.progressBarFill, { width: `${progress}%` }]} />
          </View>
        )}

        {activeList === "grocery" && listItems.length > 0 ? (
          <View style={styles.groupRow}>
            <Text style={styles.groupLabel}>{t("grocery.groupBy")}</Text>
            {(["dish", "aisle"] as const).map((g) => (
              <Pressable
                key={g}
                style={[styles.groupChip, groupBy === g && styles.groupChipActive]}
                onPress={() => changeGroupBy(g)}
              >
                <FontAwesome
                  name={g === "dish" ? "cutlery" : "shopping-cart"}
                  size={11}
                  color={groupBy === g ? "#111318" : tc("#a1a1aa")}
                />
                <Text style={[styles.groupChipText, groupBy === g && styles.groupChipTextActive]}>
                  {g === "dish" ? t("grocery.byRecipe") : t("grocery.byAisle")}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {activeList === "prep" ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.dishChips}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.groupLabel}>{t("grocery.preppingFor")}</Text>
            {prepDishes.map((d) => (
              <Pressable
                key={d}
                style={[styles.groupChip, prepDish === d && styles.groupChipActive]}
                onPress={() => setPrepDish(d)}
              >
                <Text
                  style={[styles.groupChipText, prepDish === d && styles.groupChipTextActive]}
                  numberOfLines={1}
                >
                  {d}
                </Text>
              </Pressable>
            ))}
            {Platform.OS === "ios" ? (
              <Pressable style={styles.groupChip} onPress={newDish}>
                <FontAwesome name="plus" size={10} color="#f59e0b" />
                <Text style={[styles.groupChipText, { color: "#f59e0b" }]}>{t("grocery.newDish")}</Text>
              </Pressable>
            ) : null}
          </ScrollView>
        ) : null}

        {/* Add bar */}
        <View style={styles.inputContainer}>
          <TextInput
            style={[styles.input, styles.qtyInput]}
            placeholder={tr("Qty")}
            placeholderTextColor="#71717a"
            value={newQty}
            onChangeText={setNewQty}
            maxLength={40}
            returnKeyType="next"
          />
          <TextInput
            style={[styles.input, { flex: 1 }]}
            placeholder={
              activeList === "grocery"
                ? "Add an item…"
                : prepDish === GENERAL_PREP
                ? "Add a prep task…"
                : `Add a task for ${prepDish}…`
            }
            placeholderTextColor="#71717a"
            value={newName}
            onChangeText={setNewName}
            onSubmitEditing={addItem}
            returnKeyType="done"
            maxLength={200}
          />
          <Pressable
            onPress={addItem}
            style={[styles.addBtn, !newName.trim() && styles.addBtnDisabled]}
            disabled={!newName.trim()}
            accessibilityLabel={tr("Add item")}
          >
            <FontAwesome name="plus" size={14} color={tc("#0f1115")} />
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#f59e0b" />
          </View>
        ) : (
          <SectionList
            sections={sections}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            stickySectionHeadersEnabled={false}
            keyboardShouldPersistTaps="handled"
            renderSectionHeader={({ section }) =>
              byDish && !section.isGeneral ? (
                <Pressable
                  style={styles.dishHeader}
                  onPress={() => (section.recipeId ? router.push(`/recipe/${section.recipeId}` as any) : dishMenu(section))}
                  onLongPress={() => dishMenu(section)}
                >
                  {section.recipeImage?.startsWith("http") ? (
                    <Image source={{ uri: section.recipeImage }} style={styles.dishThumb} />
                  ) : (
                    <View style={[styles.dishThumb, styles.dishThumbFallback]}>
                      <FontAwesome name={activeList === "prep" ? "cutlery" : "shopping-basket"} size={16} color="#f59e0b" />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.dishTitle} numberOfLines={1}>
                      {section.title}
                    </Text>
                    <Text style={styles.dishSub}>
                      {section.left === 0
                        ? activeList === "prep" ? "All prepped ✓" : "All in the cart ✓"
                        : `${section.left} of ${section.data.length} ${activeList === "prep" ? "tasks" : "items"} left`}
                    </Text>
                    <View style={styles.dishBar}>
                      <View
                        style={[
                          styles.dishBarFill,
                          { width: `${((section.data.length - section.left) / section.data.length) * 100}%` },
                        ]}
                      />
                    </View>
                  </View>
                  <Pressable onPress={() => dishMenu(section)} hitSlop={10} style={styles.dishMenuBtn} accessibilityLabel={tr("Dish options")}>
                    <Ionicons name="ellipsis-horizontal" size={16} color={tc("#a1a1aa")} />
                  </Pressable>
                </Pressable>
              ) : (
                <Text style={styles.sectionHeader}>
                  {section.title} · {section.left}
                </Text>
              )
            }
            renderItem={({ item }) => (
              <View style={[styles.card, item.checked && styles.cardChecked]}>
                <Pressable
                  onPress={() => toggleCheck(item)}
                  style={styles.checkboxTouch}
                  hitSlop={8}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: item.checked }}
                >
                  <View style={[styles.checkbox, item.checked && styles.checkboxActive]}>
                    {item.checked && <FontAwesome name="check" size={10} color={tc("#0f1115")} />}
                  </View>
                </Pressable>
                <Pressable style={styles.itemBody} onPress={() => openEdit(item)}>
                  <Text
                    style={[styles.itemText, item.checked && styles.strikethrough]}
                    numberOfLines={2}
                  >
                    {item.quantity ? <Text style={styles.qtyText}>{item.quantity} </Text> : null}
                    {item.name}
                  </Text>
                  {activeList === "grocery" && !byDish && item.recipeTitle ? (
                    <Text style={styles.sourceText} numberOfLines={1}>
                      for {item.recipeTitle}
                    </Text>
                  ) : activeList === "grocery" && byDish && item.aisle && item.aisle !== "Other" ? (
                    <Text style={styles.sourceText} numberOfLines={1}>
                      {item.aisle}
                    </Text>
                  ) : null}
                </Pressable>
                <Pressable
                  onPress={() => deleteItem(item.id)}
                  style={styles.deleteBtn}
                  hitSlop={12}
                  accessibilityLabel={`Delete ${item.name}`}
                >
                  <Ionicons name="trash-outline" size={18} color={tc("#52525b")} />
                </Pressable>
              </View>
            )}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <View style={styles.emptyIconBg}>
                  <FontAwesome
                    name={activeList === "grocery" ? "shopping-basket" : "list-ul"}
                    size={24}
                    color="#f59e0b"
                  />
                </View>
                <Text style={styles.emptyTitle}>
                  {activeList === "grocery" ? "Nothing to buy yet" : "Nothing to prep yet"}
                </Text>
                <Text style={styles.emptySubtitle}>
                  {activeList === "grocery"
                    ? "Add items above, or open any recipe and tap “Add to Grocery List”."
                    : "Open a recipe and tap “Prep this dish”, or pick a dish above and add tasks like “Marinate chicken overnight”."}
                </Text>
              </View>
            }
          />
        )}
      </KeyboardAvoidingView>

      {/* Edit item */}
      <Modal visible={!!editing} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{tr("Edit item")}</Text>
            <Text style={styles.modalLabel}>{tr("Item")}</Text>
            <TextInput
              style={styles.modalInput}
              value={editName}
              onChangeText={setEditName}
              maxLength={200}
              placeholderTextColor="#71717a"
            />
            <Text style={styles.modalLabel}>{tr("Quantity")}</Text>
            <TextInput
              style={styles.modalInput}
              value={editQty}
              onChangeText={setEditQty}
              placeholder={tr("e.g. 2 lbs")}
              placeholderTextColor="#71717a"
              maxLength={40}
            />
            <Pressable style={styles.moveBtn} onPress={moveEditing}>
              <FontAwesome name="exchange" size={12} color="#f59e0b" />
              <Text style={styles.moveText}>
                Move to {editing?.list === "grocery" ? "Prep" : "Grocery"} list
              </Text>
            </Pressable>
            <View style={styles.modalActions}>
              <Pressable style={styles.modalSecondary} onPress={() => setEditing(null)}>
                <Text style={styles.modalSecondaryText}>{tr("Cancel")}</Text>
              </Pressable>
              <Pressable
                style={[styles.modalPrimary, !editName.trim() && styles.addBtnDisabled]}
                onPress={saveEdit}
                disabled={!editName.trim()}
              >
                <Text style={styles.modalPrimaryText}>{tr("Save")}</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = themedStyles({
  safeArea: { flex: 1, backgroundColor: "#0f1115" },
  container: { flex: 1, backgroundColor: "#0f1115" },
  pressed: { opacity: 0.7 },
  loadingContainer: { flex: 1, justifyContent: "center", alignItems: "center" },

  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  segment: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: "#181b20",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#27272a",
    padding: 3,
    gap: 3,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 9,
  },
  segmentBtnActive: { backgroundColor: "#f59e0b" },
  segmentText: { color: "#a1a1aa", fontWeight: "700", fontSize: 13 },
  segmentTextActive: { color: "#0f1115" },
  menuBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
    alignItems: "center",
    justifyContent: "center",
  },

  progressBarBackground: {
    height: 6,
    backgroundColor: "#27272a",
    borderRadius: 3,
    marginHorizontal: 20,
    marginBottom: 12,
    overflow: "hidden",
  },
  progressBarFill: { height: "100%", backgroundColor: "#f59e0b", borderRadius: 3 },

  inputContainer: {
    flexDirection: "row",
    paddingHorizontal: 20,
    gap: 8,
    marginBottom: 8,
  },
  input: {
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 46,
    color: "#f4f4f5",
    fontSize: 15,
  },
  qtyInput: { width: 70, paddingHorizontal: 10, textAlign: "center" },
  addBtn: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: "#f59e0b",
    alignItems: "center",
    justifyContent: "center",
  },
  addBtnDisabled: { opacity: 0.4 },

  listContent: { paddingHorizontal: 20, paddingBottom: 40 },
  groupRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 20, marginBottom: 10 },
  dishChips: { alignItems: "center", gap: 8, paddingHorizontal: 20, paddingBottom: 10 },
  groupLabel: { color: "#71717a", fontSize: 12, fontWeight: "700" },
  groupChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
    maxWidth: 200,
  },
  groupChipActive: { backgroundColor: "#f59e0b", borderColor: "#f59e0b" },
  groupChipText: { color: "#a1a1aa", fontSize: 12, fontWeight: "700" },
  groupChipTextActive: { color: "#111318" },
  dishHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 18,
    marginBottom: 8,
    padding: 10,
    borderRadius: 16,
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#f59e0b40",
  },
  dishThumb: { width: 48, height: 48, borderRadius: 12 },
  dishThumbFallback: { backgroundColor: "#0f1115", alignItems: "center", justifyContent: "center" },
  dishTitle: { color: "#f4f4f5", fontSize: 16, fontWeight: "900" },
  dishSub: { color: "#a1a1aa", fontSize: 12, fontWeight: "600", marginTop: 2 },
  dishBar: { height: 4, borderRadius: 2, backgroundColor: "#27272a", marginTop: 6, overflow: "hidden" },
  dishBarFill: { height: 4, backgroundColor: "#f59e0b" },
  dishMenuBtn: { padding: 6 },
  sectionHeader: {
    color: "#a1a1aa",
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginTop: 16,
    marginBottom: 8,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#181b20",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#27272a",
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 8,
    gap: 12,
  },
  cardChecked: { opacity: 0.55 },
  checkboxTouch: { padding: 2 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: "#52525b",
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxActive: { backgroundColor: "#f59e0b", borderColor: "#f59e0b" },
  itemBody: { flex: 1 },
  itemText: { color: "#f4f4f5", fontSize: 15, fontWeight: "500" },
  qtyText: { color: "#f59e0b", fontWeight: "800" },
  sourceText: { color: "#71717a", fontSize: 12, marginTop: 2 },
  strikethrough: { textDecorationLine: "line-through", color: "#71717a" },
  deleteBtn: { padding: 4 },

  emptyContainer: { alignItems: "center", marginTop: 60, paddingHorizontal: 30 },
  emptyIconBg: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  emptyTitle: { color: "#f4f4f5", fontSize: 17, fontWeight: "800" },
  emptySubtitle: {
    color: "#a1a1aa",
    fontSize: 14,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 20,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.6)",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    backgroundColor: "#181b20",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#27272a",
    padding: 20,
  },
  modalTitle: { color: "#f4f4f5", fontSize: 18, fontWeight: "800", marginBottom: 12 },
  modalLabel: { color: "#a1a1aa", fontSize: 12, fontWeight: "700", marginBottom: 6, marginTop: 6 },
  modalInput: {
    backgroundColor: "#0f1115",
    borderWidth: 1,
    borderColor: "#27272a",
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 46,
    color: "#f4f4f5",
    fontSize: 15,
  },
  moveBtn: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16 },
  moveText: { color: "#f59e0b", fontWeight: "700", fontSize: 14 },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 20 },
  modalSecondary: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#27272a",
    alignItems: "center",
    justifyContent: "center",
  },
  modalSecondaryText: { color: "#f4f4f5", fontWeight: "700" },
  modalPrimary: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: "#f59e0b",
    alignItems: "center",
    justifyContent: "center",
  },
  modalPrimaryText: { color: "#0f1115", fontWeight: "800" },
});
