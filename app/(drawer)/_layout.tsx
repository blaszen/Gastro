import React, { useState } from "react";
import { View, Text, StyleSheet, Pressable, Image, StatusBar, Alert } from "react-native";
import { logOut } from "../../lib/account";
import PushPrompt from "../../components/PushPrompt";
import NamePrompt from "../../components/NamePrompt";
import { useT } from "../../lib/i18n";
import { Drawer } from "expo-router/drawer";
import { DrawerContentScrollView } from "@react-navigation/drawer";
import { useRouter, usePathname } from "expo-router";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { getAuth } from "firebase/auth";
import { useNotificationBadge } from "../../lib/notifications";
import { useUnreadChatCount, useIncomingRequests } from "../../lib/social";
import { themedStyles, tc, statusBarStyle, useThemeMode } from "../../lib/theme";

// Daily Tips & Chef Wisdom Collection
const CHEF_WISDOM = [
  {
    type: "KITCHEN TIP",
    content: "Hot pan, cold oil. Always let your stainless steel preheat before adding fat to build a non-stick surface.",
    author: "Kitchen Pro Tip",
  },
  {
    type: "CHEF QUOTE",
    content: "Cookery is not chemistry. It is an art. It requires instinct and taste rather than exact measurements.",
    author: "Marcel Boulestin",
  },
  {
    type: "BATCH PREP",
    content: "Taste at room temperature. Cold dulls flavors, so season your chilled preps slightly higher than warm dishes.",
    author: "Prep Rule",
  },
  {
    type: "CHEF QUOTE",
    content: "A recipe has no soul. You, as the cook, must bring soul to the recipe.",
    author: "Thomas Keller",
  },
  {
    type: "PLATING TIP",
    content: "Odd numbers look more natural on a plate. Group proteins or garnishes in 3s or 5s for better visual flow.",
    author: "Plating Logic",
  },
  {
    type: "CHEF QUOTE",
    content: "Good food is very often, even most often, simple food.",
    author: "Anthony Bourdain",
  },
  {
    type: "EFFICIENCY",
    content: "Clean as you go isn't just about hygiene—it keeps your station mental space clear during heavy rushes.",
    author: "Line Wisdom",
  },
];

function CustomDrawerContent(props: any) {
  useThemeMode();
  const t = useT();
  const router = useRouter();
  const currentPath = usePathname();

  // User Profile State
  const auth = getAuth();
  const currentUser = auth.currentUser;
  const userEmail = currentUser?.email || "Chef Guest";
  const displayName = currentUser?.displayName || userEmail.split("@")[0];


  // Rotating Tip State (Calculates day-of-year index by default)
  const getDayOfYearIndex = () => {
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 0);
    const diff = now.getTime() - start.getTime();
    const oneDay = 1000 * 60 * 60 * 24;
    const day = Math.floor(diff / oneDay);
    return day % CHEF_WISDOM.length;
  };

  const [tipIndex, setTipIndex] = useState(getDayOfYearIndex());

  const handleNextTip = () => {
    setTipIndex((prev) => (prev + 1) % CHEF_WISDOM.length);
  };

  const currentWisdom = CHEF_WISDOM[tipIndex];

  const unreadCount = useNotificationBadge(currentUser?.uid);
  const unreadChats = useUnreadChatCount(currentUser?.uid);
  const friendRequests = useIncomingRequests(currentUser?.uid).length;

  const menuItems = [
    {
      label: t("menu.home"),
      icon: "cutlery",
      path: "/(drawer)/(tabs)",
      badge: 0,
      action: () => {
        props.navigation.closeDrawer();
        router.push("/(drawer)/(tabs)");
      },
    },
    {
      label: t("menu.messages"),
      icon: "comments",
      path: "/messages",
      badge: unreadChats + friendRequests,
      action: () => {
        props.navigation.closeDrawer();
        router.push("/messages" as any);
      },
    },
    {
      label: t("menu.notifications"),
      icon: "bell",
      path: "/notifications",
      badge: unreadCount,
      action: () => {
        props.navigation.closeDrawer();
        router.push("/notifications" as any);
      },
    },
    {
      label: t("menu.profile"),
      icon: "user-o",
      path: "/profile",
      badge: 0,
      action: () => {
        props.navigation.closeDrawer();
        router.push("/profile" as any);
      },
    },
    {
      label: t("menu.recipes"),
      icon: "book",
      path: "/recipes",
      badge: 0,
      action: () => {
        props.navigation.closeDrawer();
        router.push("/recipes" as any);
      },
    },
    {
      label: t("menu.favorites"),
      icon: "bookmark",
      path: "/favorites",
      badge: 0,
      action: () => {
        props.navigation.closeDrawer();
        router.push("/favorites" as any);
      },
    },
    {
      label: t("menu.community"),
      icon: "globe",
      path: "/community",
      badge: 0,
      action: () => {
        props.navigation.closeDrawer();
        router.push("/community" as any);
      },
    },
    {
      label: t("menu.leaderboard"),
      icon: "trophy",
      path: "/leaderboard",
      badge: 0,
      action: () => {
        props.navigation.closeDrawer();
        router.push("/leaderboard" as any);
      },
    },
    {
      label: t("menu.masterclass"),
      icon: "graduation-cap",
      path: "/masterclassLibrary",
      badge: 0,
      action: () => {
        props.navigation.closeDrawer();
        router.push("/masterclassLibrary" as any);
      },
    },
    {
      label: t("menu.services"),
      icon: "handshake-o",
      path: "/services",
      badge: 0,
      action: () => {
        props.navigation.closeDrawer();
        router.push("/services" as any);
      },
    },
    {
      label: t("menu.grocery"),
      icon: "shopping-basket",
      path: "/grocery",
      badge: 0,
      action: () => {
        props.navigation.closeDrawer();
        router.push("/grocery" as any);
      },
    },
    {
      label: t("menu.settings"),
      icon: "sliders",
      path: "/settings",
      badge: 0,
      action: () => {
        props.navigation.closeDrawer();
        router.push("/(drawer)/settings" as any);
      },
    },
  ];

  return (
    <View style={styles.outerContainer}>
      <StatusBar barStyle={statusBarStyle()} backgroundColor={tc("#0f1115")} />
      <DrawerContentScrollView
        {...props}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.brandTitle}>
            Gastro<Text style={styles.brandDot}>.</Text>
          </Text>
          <Text style={styles.brandSubtitle}>Community Culinary Hub</Text>
        </View>

        {/* Profile Header */}
        <Pressable
          style={styles.profileRow}
          onPress={() => {
            props.navigation.closeDrawer();
            router.push("/profile" as any);
          }}
        >
          {currentUser?.photoURL?.startsWith("http") ? (
            <Image source={{ uri: currentUser.photoURL }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.avatarInitial}>
                {displayName.charAt(0).toUpperCase()}
              </Text>
            </View>
          )}
          <View style={styles.profileInfo}>
            <Text style={styles.profileName} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={styles.profileEmail} numberOfLines={1}>
              {userEmail}
            </Text>
            <View style={styles.badgePill}>
              <FontAwesome name="star" size={9} color="#f59e0b" />
              <Text style={styles.badgeText}>View profile</Text>
            </View>
          </View>
        </Pressable>

        {/* Section Title */}
        <Text style={styles.sectionTitle}>EXPLORE</Text>

        {/* Navigation List */}
        <View style={styles.menuContainer}>
          {menuItems.map((item, index) => {
            const isActive = currentPath.includes(item.path);

            return (
              <Pressable
                key={index}
                style={[styles.navItem, isActive && styles.navItemActive]}
                onPress={item.action}
              >
                <View style={styles.navRow}>
                  <View
                    style={[
                      styles.iconWrapper,
                      isActive && styles.iconWrapperActive,
                    ]}
                  >
                    <FontAwesome
                      name={item.icon as any}
                      size={15}
                      color={isActive ? "#f59e0b" : tc("#a1a1aa")}
                    />
                  </View>
                  <Text
                    style={[
                      styles.navLabel,
                      isActive && styles.navLabelActive,
                    ]}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>

                  {item.badge > 0 && (
                    <View style={styles.notificationBadge}>
                      <Text style={styles.notificationBadgeText}>
                        {item.badge > 9 ? "9+" : item.badge}
                      </Text>
                    </View>
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
      </DrawerContentScrollView>

      {/* Rotating Daily Culinary Wisdom Card */}
      <View style={styles.footer}>
        <View style={styles.wisdomCard}>
          <View style={styles.wisdomHeader}>
            <View style={styles.wisdomBadge}>
              <FontAwesome name="lightbulb-o" size={12} color="#f59e0b" />
              <Text style={styles.wisdomBadgeText}>{currentWisdom.type}</Text>
            </View>
            <Pressable onPress={handleNextTip} style={styles.refreshBtn} hitSlop={8}>
              <FontAwesome name="refresh" size={11} color="#71717a" />
            </Pressable>
          </View>

          <Text style={styles.wisdomText}>"{currentWisdom.content}"</Text>
          <Text style={styles.wisdomAuthor}>— {currentWisdom.author}</Text>
        </View>

        <Pressable
          style={styles.logoutBtn}
          onPress={() =>
            Alert.alert(t("menu.logoutConfirm"), undefined, [
              { text: t("common.cancel"), style: "cancel" },
              {
                text: t("menu.logout"),
                style: "destructive",
                onPress: async () => {
                  props.navigation.closeDrawer();
                  try {
                    await logOut();
                    router.replace("/auth/login");
                  } catch (err) {
                    console.error("Logout error:", err);
                    Alert.alert("Error", "Couldn't log out. Please try again.");
                  }
                },
              },
            ])
          }
          accessibilityRole="button"
          accessibilityLabel="Log out"
        >
          <FontAwesome name="sign-out" size={15} color="#ef4444" />
          <Text style={styles.logoutText}>{t("menu.logout")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function DrawerLayout() {
  useThemeMode();
  return (
    <>
    <PushPrompt uid={getAuth().currentUser?.uid} />
    <NamePrompt uid={getAuth().currentUser?.uid} />
    <Drawer
      initialRouteName="(tabs)"
      drawerContent={(props) => <CustomDrawerContent {...props} />}
      screenOptions={{
        headerShown: false,
        drawerStyle: {
          backgroundColor: tc("#0f1115"),
          width: "78%",
        },
      }}
    >
      <Drawer.Screen name="(tabs)" options={{ title: "Home" }} />
      <Drawer.Screen name="messages" options={{ title: "Messages" }} />
      <Drawer.Screen name="notifications" options={{ title: "Notifications" }} />
      <Drawer.Screen name="profile" options={{ title: "Profile" }} />
      <Drawer.Screen name="recipes" options={{ title: "Recipes" }} />
      <Drawer.Screen name="community" options={{ title: "Community Feed" }} />
      <Drawer.Screen name="grocery" options={{ title: "Grocery" }} />
      <Drawer.Screen name="masterclassLibrary" options={{ title: "Masterclass" }} />
      <Drawer.Screen name="services" options={{ title: "Culinary Services" }} />
      <Drawer.Screen name="settings" options={{ title: "Settings" }} />
      <Drawer.Screen name="about" options={{ title: "About" }} />
      <Drawer.Screen name="legal" options={{ title: "Legal" }} />
      <Drawer.Screen name="leaderboard" options={{ title: "Leaderboard" }} />
      <Drawer.Screen name="favorites" options={{ title: "Favorites" }} />
    </Drawer>
    </>
  );
}

const styles = themedStyles({
  avatarFallback: {
    backgroundColor: "#27272a",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: {
    color: "#f59e0b",
    fontSize: 18,
    fontWeight: "800",
  },
  outerContainer: {
    flex: 1,
    backgroundColor: "#0f1115",
  },
  scrollContent: {
    paddingTop: 50,
    paddingHorizontal: 20,
  },
  header: {
    marginBottom: 24,
  },
  brandTitle: {
    fontSize: 28,
    fontWeight: "800",
    color: "#f4f4f5",
    letterSpacing: -0.8,
  },
  brandDot: {
    color: "#f59e0b",
  },
  brandSubtitle: {
    fontSize: 12,
    color: "#71717a",
    fontWeight: "500",
    marginTop: 2,
  },
  profileRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
    padding: 12,
    borderRadius: 18,
    marginBottom: 28,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    marginRight: 12,
  },
  profileInfo: {
    flex: 1,
    justifyContent: "center",
    gap: 2,
  },
  profileName: {
    fontSize: 15,
    fontWeight: "700",
    color: "#f4f4f5",
  },
  profileEmail: {
    fontSize: 11,
    color: "#a1a1aa",
    marginBottom: 2,
  },
  badgePill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.25)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    alignSelf: "flex-start",
    gap: 4,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#f59e0b",
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    color: "#52525b",
    letterSpacing: 1.2,
    marginBottom: 12,
    paddingLeft: 4,
  },
  menuContainer: {
    width: "100%",
    gap: 4,
  },
  navItem: {
    borderRadius: 14,
    width: "100%",
    borderWidth: 1,
    borderColor: "transparent",
  },
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 12,
    width: "100%",
  },
  navItemActive: {
    backgroundColor: "#181b20",
    borderColor: "#27272a",
  },
  navItemPressed: {
    backgroundColor: "#181b20",
    opacity: 0.8,
  },
  iconWrapper: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  iconWrapperActive: {
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    borderColor: "rgba(245, 158, 11, 0.3)",
  },
  navLabel: {
    fontSize: 15,
    fontWeight: "600",
    color: "#a1a1aa",
    flex: 1,
  },
  navLabelActive: {
    color: "#f59e0b",
    fontWeight: "700",
  },
  notificationBadge: {
    backgroundColor: "#f59e0b",
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 6,
  },
  notificationBadgeText: {
    color: "#0f1115",
    fontSize: 11,
    fontWeight: "800",
  },
  footer: {
    padding: 20,
    paddingBottom: 32,
  },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 44,
    marginTop: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.35)",
    backgroundColor: "rgba(239, 68, 68, 0.08)",
  },
  logoutText: { color: "#ef4444", fontSize: 14, fontWeight: "800" },
  wisdomCard: {
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
    padding: 14,
    borderRadius: 16,
  },
  wisdomHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  wisdomBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 0.5,
    borderColor: "rgba(245, 158, 11, 0.3)",
  },
  wisdomBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    color: "#f59e0b",
    letterSpacing: 0.8,
  },
  refreshBtn: {
    padding: 4,
  },
  wisdomText: {
    fontSize: 12,
    color: "#d4d4d8",
    lineHeight: 17,
    fontStyle: "italic",
  },
  wisdomAuthor: {
    fontSize: 10,
    fontWeight: "700",
    color: "#a1a1aa",
    marginTop: 6,
    textAlign: "right",
  },
});