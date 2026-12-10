import React from "react";
import { Text, StyleSheet, ScrollView, SafeAreaView, StatusBar, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import ScreenHeader from "../../components/ScreenHeader";
import { SUPPORT_EMAIL } from "../../lib/appInfo";
import { themedStyles, tc, statusBarStyle, useThemeMode } from "../../lib/theme";
import { tr, useLang } from "../../lib/i18n";

// NOTE: Review these documents before public release; they describe what the
// app does today but are not legal advice.
const UPDATED = "December 9, 2026";

const PRIVACY: { h: string; p: string }[] = [
  {
    h: "What we collect",
    p: "Your email address and password (handled by Firebase Authentication), or, if you choose Sign in with Apple or Google, the name and email that service shares with us (with Apple you can hide your real email; we never receive your Apple or Google password or contacts). We also keep the display name and profile details you choose to add, your profile photo, the recipes, photos, grocery and prep lists you create, your favorites, friend connections, chat messages and Masterclass lesson progress.",
  },
  {
    h: "How we use it",
    p: "To run your account and show your content in the app. Public recipes are visible to other signed-in users in the Community Feed; private recipes are visible only to you. Your display name, email and photo are visible to other users so they can find and connect with you.",
  },
  {
    h: "Service providers",
    p: "Data is stored with Google Firebase (authentication, database and file storage). Recipe searches are sent to Spoonacular through our server; your account details are not shared with Spoonacular. If you use Generate with AI, the text you type is sent through our server to Google's Gemini model on Google Cloud to write the recipe; it isn't linked to your name or email. Recipes saved without a photo get an AI-generated food photo: the recipe's title and ingredients (never your name or email) are sent to Google's Gemini image model on Google Cloud. When you tap Translate, the recipe text is sent to Google's Gemini model to translate it. Videos in the Videos tab play through YouTube's player, so YouTube's own privacy policy applies while a video plays.",
  },
  {
    h: "What we don't do",
    p: "We don't sell your data, show third-party ads, or track you across other apps and websites.",
  },
  {
    h: "Notifications",
    p: "If you turn on push notifications, we store a device token so we can tell you about new messages, friend requests and saves of your recipes. Notifications are sent through Expo's push service and Apple. We may also show an occasional \"what's for dinner?\" reminder that is scheduled on your phone itself, only if you haven't opened GASTRO for a few days; turn it off in Settings → Notifications. You can turn all notifications off anytime in your iPhone Settings, and the token is removed when you sign out or delete your account.",
  },
  {
    h: "Leaderboard",
    p: "We calculate contribution points from the public recipes you share, how often other cooks save them and the Masterclass lessons you finish. Your display name, photo and points can appear on the in-app leaderboard, visible to other signed-in users.",
  },
  {
    h: "Deleting your data",
    p: "You can delete your account at any time in Settings → Delete Account. This removes your profile, recipes, lists, favorites, friend connections, lesson progress and uploaded photos. Messages you sent in shared chats may remain visible to the other person.",
  },
  {
    h: "Contact",
    p: `Questions about privacy? Email ${SUPPORT_EMAIL}.`,
  },
];

const TERMS: { h: string; p: string }[] = [
  {
    h: "Using GASTRO",
    p: "You must provide accurate account information and keep your password secure. You're responsible for activity on your account.",
  },
  {
    h: "Your content",
    p: "You own the recipes and photos you post. By publishing a recipe publicly you allow other GASTRO users to view it and share it within the app. Only post content you have the right to share.",
  },
  {
    h: "Community rules",
    p: "GASTRO has zero tolerance for objectionable content or abusive users. Don't post or send anything illegal, hateful, harassing, sexually explicit, or that infringes someone else's rights. You can report any recipe and block any chef from inside the app. We review reports within 24 hours, remove offending content and suspend accounts that break these rules.",
  },
  {
    h: "Recipes and safety",
    p: "Recipes are shared by users and third parties and are provided for general information. Check ingredients for allergens and follow safe food-handling practices.",
  },
  {
    h: "Availability",
    p: "We work to keep GASTRO running but can't guarantee it will always be available or error-free. Features may change over time.",
  },
  {
    h: "Ending your account",
    p: "You can delete your account at any time from Settings. We may end access for accounts that violate these terms.",
  },
  {
    h: "Contact",
    p: `Questions about these terms? Email ${SUPPORT_EMAIL}.`,
  },
];

export default function LegalScreen() {
  useLang();
  useThemeMode();
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const isTerms = doc === "terms";
  const sections = isTerms ? TERMS : PRIVACY;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle={statusBarStyle()} backgroundColor={tc("#0f1115")} />
      <ScreenHeader title={isTerms ? "Terms of Service" : "Privacy Policy"} subtitle={`Updated ${UPDATED}`} />
      <ScrollView contentContainerStyle={styles.content}>
        {sections.map((s) => (
          <View key={s.h} style={styles.section}>
            <Text style={styles.heading}>{tr(s.h)}</Text>
            <Text style={styles.body}>{tr(s.p)}</Text>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = themedStyles({
  safeArea: { flex: 1, backgroundColor: "#0f1115" },
  content: { padding: 20, paddingTop: 4, paddingBottom: 48 },
  section: { marginBottom: 20 },
  heading: { color: "#f4f4f5", fontSize: 16, fontWeight: "800", marginBottom: 6 },
  body: { color: "#a1a1aa", fontSize: 14, lineHeight: 21 },
});
