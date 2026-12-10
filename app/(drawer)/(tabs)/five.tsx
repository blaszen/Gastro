import React, { useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Image,
  Pressable,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
  Modal,
  Linking,
  useWindowDimensions,
} from "react-native";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import YoutubePlayer from "react-native-youtube-iframe";
import { useRouter } from "expo-router";
import TabHeader from "../../../components/TabHeader";
import { SERIES, Video, thumbnailFor, useVideos } from "../../../lib/videos";
import { useT, useLang, tr } from "../../../lib/i18n";
import { SUPPORT_EMAIL } from "../../../lib/appInfo";
import { themedStyles, tc, statusBarStyle, useThemeMode } from "../../../lib/theme";


function Badge({ label }: { label?: string }) {
  useThemeMode();
  if (!label) return null;
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>{label}</Text>
    </View>
  );
}

function VideoCard({ video, onPress, wide }: { video: Video; onPress: () => void; wide?: boolean }) {
  useThemeMode();
  return (
    <Pressable style={[styles.card, wide && styles.cardWide]} onPress={onPress} accessibilityLabel={`Play ${video.title}`}>
      <View>
        <Image source={{ uri: thumbnailFor(video.youtubeId) }} style={[styles.thumb, wide && styles.thumbWide]} />
        <View style={styles.playDot}>
          <FontAwesome name="play" size={wide ? 18 : 12} color="#111318" style={{ marginLeft: 2 }} />
        </View>
        {video.duration ? (
          <View style={styles.duration}>
            <Text style={styles.durationText}>{video.duration}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.cardBody}>
        <Text style={[styles.cardTitle, wide && styles.cardTitleWide]} numberOfLines={2}>
          {video.title}
        </Text>
        <View style={styles.cardMeta}>
          <Text style={styles.creator} numberOfLines={1}>
            {video.creatorName}
          </Text>
          <Badge label={video.label} />
        </View>
      </View>
    </Pressable>
  );
}

export default function VideosScreen() {
  useLang();
  useThemeMode();
  const t = useT();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { videos, loading } = useVideos();
  const [playing, setPlaying] = useState<Video | null>(null);

  const featured = videos.find((v) => v.featured) || videos[0];
  const playerHeight = Math.round(((width - 40) * 9) / 16);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle={statusBarStyle()} backgroundColor={tc("#0f1115")} />
      <TabHeader title={t("videos.title")} subtitle={t("videos.subtitle")} />

      {loading ? (
        <ActivityIndicator color="#f59e0b" style={{ marginTop: 40 }} />
      ) : videos.length === 0 ? (
        <ScrollView contentContainerStyle={styles.emptyWrap}>
          <View style={styles.emptyIcon}>
            <FontAwesome name="video-camera" size={28} color="#f59e0b" />
          </View>
          <Text style={styles.emptyTitle}>{t("videos.comingTitle")}</Text>
          <Text style={styles.emptyText}>{t("videos.comingBody")}</Text>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {featured ? (
            <>
              <Text style={styles.kicker}>{t("videos.featured")}</Text>
              <VideoCard video={featured} wide onPress={() => setPlaying(featured)} />
            </>
          ) : null}

          {SERIES.map((series) => {
            const list = videos.filter((v) => v.series === series.key && v.id !== featured?.id);
            if (!list.length) return null;
            return (
              <View key={series.key} style={styles.section}>
                <Text style={styles.sectionTitle}>{t(`videos.series.${series.key}`)}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
                  {list.map((v) => (
                    <VideoCard key={v.id} video={v} onPress={() => setPlaying(v)} />
                  ))}
                </ScrollView>
              </View>
            );
          })}

          <Pressable
            style={styles.creatorCta}
            onPress={() =>
              Linking.openURL(
                `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Feature my cooking videos on GASTRO")}&body=${encodeURIComponent(
                  "Hi GASTRO team,\n\nMy channel: \nA video I'd like featured: \n\nThanks!"
                )}`
              ).catch(() => {})
            }
          >
            <FontAwesome name="youtube-play" size={20} color="#f59e0b" />
            <View style={{ flex: 1 }}>
              <Text style={styles.ctaTitle}>{t("videos.creatorTitle")}</Text>
              <Text style={styles.ctaSub}>{t("videos.creatorBody")}</Text>
            </View>
            <FontAwesome name="chevron-right" size={12} color={tc("#71717a")} />
          </Pressable>
        </ScrollView>
      )}

      {/* Player */}
      <Modal visible={!!playing} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setPlaying(null)}>
        {playing ? (
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Badge label={playing.label} />
              <View style={{ flex: 1 }} />
              <Pressable onPress={() => setPlaying(null)} hitSlop={10} accessibilityLabel={tr("Close video")}>
                <Text style={styles.done}>{t("common.done")}</Text>
              </Pressable>
            </View>
            <View style={styles.playerWrap}>
              <YoutubePlayer height={playerHeight} videoId={playing.youtubeId} play />
            </View>
            <Text style={styles.playerTitle}>{playing.title}</Text>
            <Text style={styles.playerCreator}>{playing.creatorName}</Text>
            {playing.label ? <Text style={styles.disclosure}>{t("videos.disclosure")}</Text> : null}
            <View style={styles.actions}>
              {playing.recipeId ? (
                <Pressable
                  style={styles.primaryBtn}
                  onPress={() => {
                    const id = playing.recipeId;
                    setPlaying(null);
                    router.push((/^\d+$/.test(id!) ? `/spoon/${id}` : `/recipe/${id}`) as any);
                  }}
                >
                  <FontAwesome name="cutlery" size={14} color="#111318" />
                  <Text style={styles.primaryText}>{t("videos.openRecipe")}</Text>
                </Pressable>
              ) : null}
              {playing.channelUrl ? (
                <Pressable style={styles.secondaryBtn} onPress={() => Linking.openURL(playing.channelUrl!).catch(() => {})}>
                  <FontAwesome name="youtube-play" size={14} color="#f59e0b" />
                  <Text style={styles.secondaryText}>{t("videos.channel")}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}
      </Modal>
    </SafeAreaView>
  );
}

const styles = themedStyles({
  safeArea: { flex: 1, backgroundColor: "#0f1115" },
  content: { paddingHorizontal: 20, paddingBottom: 48 },
  kicker: { color: "#f59e0b", fontSize: 11, fontWeight: "900", letterSpacing: 1.2, marginBottom: 8 },
  section: { marginTop: 24 },
  sectionTitle: { color: "#f4f4f5", fontSize: 17, fontWeight: "900", marginBottom: 10 },
  row: { gap: 12, paddingRight: 20 },
  card: { width: 220 },
  cardWide: { width: "100%" },
  thumb: { width: 220, height: 124, borderRadius: 14, backgroundColor: "#27272a" },
  thumbWide: { width: "100%", height: 200, borderRadius: 18 },
  playDot: {
    position: "absolute",
    alignSelf: "center",
    top: "50%",
    marginTop: -20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#fbbf24",
    alignItems: "center",
    justifyContent: "center",
  },
  duration: {
    position: "absolute",
    right: 8,
    bottom: 8,
    backgroundColor: "rgba(0,0,0,0.75)",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  durationText: { color: "#ffffff", fontSize: 11, fontWeight: "700" },
  cardBody: { paddingTop: 8 },
  cardTitle: { color: "#f4f4f5", fontSize: 14, fontWeight: "800" },
  cardTitleWide: { fontSize: 17 },
  cardMeta: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  creator: { color: "#a1a1aa", fontSize: 12, fontWeight: "600", flexShrink: 1 },
  badge: { backgroundColor: "rgba(245, 158, 11, 0.15)", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { color: "#f59e0b", fontSize: 10, fontWeight: "900", letterSpacing: 0.5 },
  creatorCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 28,
    padding: 16,
    borderRadius: 18,
    backgroundColor: "#181b20",
    borderWidth: 1,
    borderColor: "#27272a",
  },
  ctaTitle: { color: "#f4f4f5", fontSize: 14, fontWeight: "800" },
  ctaSub: { color: "#a1a1aa", fontSize: 12, marginTop: 2 },
  emptyWrap: { alignItems: "center", padding: 32, paddingTop: 60 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#181b20",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  emptyTitle: { color: "#f4f4f5", fontSize: 18, fontWeight: "900", textAlign: "center" },
  emptyText: { color: "#a1a1aa", fontSize: 14, textAlign: "center", marginTop: 8, lineHeight: 20 },
  sheet: { flex: 1, backgroundColor: "#0f1115", paddingHorizontal: 20 },
  sheetHeader: { flexDirection: "row", alignItems: "center", paddingVertical: 16 },
  done: { color: "#f59e0b", fontSize: 15, fontWeight: "800" },
  playerWrap: { borderRadius: 16, overflow: "hidden", backgroundColor: "#000000" },
  playerTitle: { color: "#f4f4f5", fontSize: 20, fontWeight: "900", marginTop: 16 },
  playerCreator: { color: "#a1a1aa", fontSize: 14, fontWeight: "600", marginTop: 4 },
  disclosure: { color: "#71717a", fontSize: 12, marginTop: 8 },
  actions: { flexDirection: "row", gap: 10, marginTop: 20 },
  primaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#fbbf24",
  },
  primaryText: { color: "#111318", fontSize: 15, fontWeight: "900" },
  secondaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#f59e0b55",
  },
  secondaryText: { color: "#f59e0b", fontSize: 15, fontWeight: "800" },
});
