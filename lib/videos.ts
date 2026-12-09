// lib/videos.ts
// GASTRO's Videos tab. Videos are curated in the Firebase console
// (collection `videos`); see the planning doc for the fields.
import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "./firebase";

export type VideoSeries = "originals" | "creators" | "masterclass";

export type Video = {
  id: string;
  title: string;
  youtubeId: string;
  series: VideoSeries;
  creatorName: string;
  channelUrl?: string;
  recipeId?: string;
  label?: "Sponsored" | "Partner" | string;
  featured?: boolean;
  order: number;
  duration?: string;
};

export const SERIES: { key: VideoSeries; title: string; subtitle: string }[] = [
  { key: "originals", title: "GASTRO Originals", subtitle: "Fridge to Fork, Crew Cook and more" },
  { key: "masterclass", title: "Masterclass Minutes", subtitle: "One technique, done right" },
  { key: "creators", title: "Creator Kitchen", subtitle: "Cooks we love, in their own kitchens" },
];

export const thumbnailFor = (youtubeId: string) => `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;

/** Accepts a bare id or any YouTube link and returns the 11-character id. */
export function youtubeIdFrom(raw: string) {
  const s = String(raw || "").trim();
  const m = s.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : /^[A-Za-z0-9_-]{11}$/.test(s) ? s : "";
}

export function useVideos() {
  const [videos, setVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, "videos"), where("active", "==", true)),
        (snap) => {
          const list = snap.docs
            .map((d) => {
              const v = d.data() as any;
              return {
                id: d.id,
                title: String(v.title || "Untitled"),
                youtubeId: youtubeIdFrom(v.youtubeId || v.url || ""),
                series: (["originals", "creators", "masterclass"].includes(v.series) ? v.series : "originals") as VideoSeries,
                creatorName: String(v.creatorName || "GASTRO"),
                channelUrl: v.channelUrl || undefined,
                recipeId: v.recipeId || undefined,
                label: v.label || undefined,
                featured: v.featured === true,
                order: Number(v.order) || 1000,
                duration: v.duration || undefined,
              } as Video;
            })
            .filter((v) => v.youtubeId)
            .sort((a, b) => a.order - b.order);
          setVideos(list);
          setLoading(false);
        },
        (err) => {
          console.error("Videos error:", err);
          setLoading(false);
        }
      ),
    []
  );
  return { videos, loading };
}
