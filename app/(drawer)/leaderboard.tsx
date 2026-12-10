import React, { useEffect } from "react";
import {
  View,
  Text,
  ScrollView,
  Image,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
  Pressable,
} from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useRouter } from "expo-router";
import { getAuth } from "firebase/auth";
import ScreenHeader from "../../components/ScreenHeader";
import {
  LeaderboardEntry,
  POINTS,
  refreshMyStats,
  useCookCount,
  useLeaderboard,
  useMyStanding,
} from "../../lib/leaderboard";
import { themedStyles, tc, statusBarStyle, useThemeMode } from "../../lib/theme";
import { useT, useLang, tr } from "../../lib/i18n";

const MEDALS = ["#f59e0b", "#a1a1aa", "#b45309"];

function Avatar({ entry, size = 40 }: { entry: LeaderboardEntry; size?: number }) {
  useThemeMode();
  const dims = { width: size, height: size, borderRadius: size / 2 };
  if (entry.photoURL?.startsWith("http")) {
    return <Image source={{ uri: entry.photoURL }} style={[styles.avatar, dims]} />;
  }
  return (
    <View style={[styles.avatar, styles.avatarFallback, dims]}>
      <Text style={[styles.avatarInitial, { fontSize: size * 0.42 }]}>
        {(entry.displayName || "C").charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

function Row({ entry, rank, isMe }: { entry: LeaderboardEntry; rank: number; isMe: boolean }) {
  useThemeMode();
  const router = useRouter();
  const medal = MEDALS[rank - 1];
  return (
    <Pressable
      style={[styles.row, isMe && styles.rowMe]}
      onPress={() => router.push((isMe ? "/profile" : `/chef/${entry.uid}`) as any)}
    >
      <View style={styles.rankBox}>
        {medal ? (
          <FontAwesome name="trophy" size={18} color={medal} />
        ) : (
          <Text style={styles.rankText}>{rank}</Text>
        )}
      </View>
      <Avatar entry={entry} />
      <View style={styles.rowBody}>
        <Text style={styles.name} numberOfLines={1}>
          {entry.displayName}
          {isMe ? <Text style={styles.you}>  {tr("(you)")}</Text> : null}
        </Text>
        <Text style={styles.breakdown} numberOfLines={1}>
          {entry.stats.recipes} recipes · {entry.stats.saves} saves · {entry.stats.lessons} lessons
        </Text>
      </View>
      <Text style={styles.points}>{entry.points.toLocaleString()}</Text>
    </Pressable>
  );
}

export default function LeaderboardScreen() {
  useLang();
  useThemeMode();
  const t = useT();
  const router = useRouter();
  const uid = getAuth().currentUser?.uid;
  const { entries, loading } = useLeaderboard(50);
  const { me, rank } = useMyStanding(uid);
  const cooks = useCookCount();
  useEffect(() => {
    refreshMyStats();
  }, []);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle={statusBarStyle()} backgroundColor={tc("#0f1115")} />
      <ScreenHeader title={t("leaderboard.title")} subtitle={t("leaderboard.subtitle")} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Your standing */}
        <View style={styles.meCard}>
          <View style={styles.meTop}>
            <View>
              <Text style={styles.meLabel}>{t("leaderboard.yourPoints")}</Text>
              <Text style={styles.mePoints}>{(me?.points || 0).toLocaleString()}</Text>
            </View>
            <View style={styles.meRank}>
              <Text style={styles.meLabel}>{t("leaderboard.rank")}</Text>
              <Text style={styles.meRankText}>{rank ? `#${rank}` : "—"}</Text>
            </View>
          </View>
          {cooks ? (
            <Text style={styles.cooks}>
              <FontAwesome name="users" size={12} color="#f59e0b" /> {cooks.toLocaleString()} cooks on GASTRO
            </Text>
          ) : null}
        </View>

        {/* How to earn */}
        <Text style={styles.section}>{t("leaderboard.howToEarn")}</Text>
        <View style={styles.earnRow}>
          {[
            ["cutlery", `+${POINTS.recipe}`, t("leaderboard.shareRecipe"), () => router.push("/(drawer)/(tabs)/three" as any)],
            ["heart", `+${POINTS.save}`, t("leaderboard.saved"), null],
            ["graduation-cap", `+${POINTS.lesson}`, t("leaderboard.lesson"), () => router.push("/masterclassLibrary" as any)],
          ].map(([icon, pts, label, go]: any) => (
            <Pressable key={label} style={styles.earn} onPress={go || undefined} disabled={!go}>
              <FontAwesome name={icon} size={16} color="#f59e0b" />
              <Text style={styles.earnPts}>{pts}</Text>
              <Text style={styles.earnLabel}>{label}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.section}>{t("leaderboard.topCooks")}</Text>
        {loading ? (
          <ActivityIndicator color="#f59e0b" style={{ marginTop: 30 }} />
        ) : entries.length ? (
          <View style={styles.list}>
            {entries.map((e, i) => (
              <Row key={e.uid} entry={e} rank={i + 1} isMe={e.uid === uid} />
            ))}
          </View>
        ) : (
          <View style={styles.empty}>
            <FontAwesome name="trophy" size={28} color="#f59e0b" />
            <Text style={styles.emptyTitle}>{tr("The board is wide open")}</Text>
            <Text style={styles.emptySub}>{tr("Share a recipe or finish a lesson to claim the top spot.")}</Text>
          </View>
        )}
        <Text style={styles.footnote}>{tr("Points update a few seconds after each contribution.")}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = themedStyles({
  container: { flex: 1, backgroundColor: "#0f1115" },
  content: { paddingHorizontal: 20, paddingBottom: 48 },
  meCard: {
    backgroundColor: "#181b20",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#27272a",
    padding: 18,
  },
  meTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  meLabel: { color: "#71717a", fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  mePoints: { color: "#f59e0b", fontSize: 36, fontWeight: "900", marginTop: 2 },
  meRank: { alignItems: "flex-end" },
  meRankText: { color: "#f4f4f5", fontSize: 28, fontWeight: "900", marginTop: 2 },
  cooks: { color: "#a1a1aa", fontSize: 13, fontWeight: "600", marginTop: 12 },
  section: {
    color: "#f4f4f5",
    fontSize: 16,
    fontWeight: "800",
    marginTop: 24,
    marginBottom: 10,
  },
  earnRow: { flexDirection: "row", gap: 10 },
  earn: {
    flex: 1,
    backgroundColor: "#181b20",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#27272a",
    padding: 12,
    alignItems: "center",
    gap: 4,
  },
  earnPts: { color: "#f4f4f5", fontSize: 18, fontWeight: "900" },
  earnLabel: { color: "#a1a1aa", fontSize: 11, fontWeight: "600", textAlign: "center" },
  list: {
    backgroundColor: "#181b20",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#27272a",
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#27272a",
  },
  rowMe: { backgroundColor: "#f59e0b14" },
  rankBox: { width: 26, alignItems: "center" },
  rankText: { color: "#71717a", fontSize: 15, fontWeight: "800" },
  avatar: { backgroundColor: "#27272a" },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
  avatarInitial: { color: "#f59e0b", fontWeight: "900" },
  rowBody: { flex: 1 },
  name: { color: "#f4f4f5", fontSize: 15, fontWeight: "800" },
  you: { color: "#f59e0b", fontSize: 12, fontWeight: "700" },
  breakdown: { color: "#71717a", fontSize: 12, marginTop: 2 },
  points: { color: "#f59e0b", fontSize: 16, fontWeight: "900" },
  empty: { alignItems: "center", paddingVertical: 32, gap: 8 },
  emptyTitle: { color: "#f4f4f5", fontSize: 17, fontWeight: "800" },
  emptySub: { color: "#a1a1aa", fontSize: 14, textAlign: "center" },
  footnote: { color: "#52525b", fontSize: 11, textAlign: "center", marginTop: 16 },
});
